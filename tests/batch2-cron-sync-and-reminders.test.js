// FriesGo Global Batch 2 — Workflow Single-Trigger & Concurrency, Unbounded sync-sources Pagination & 27-Day Stale Reminders TDD Suite
// Strictly uses in-memory Node SQLite (all 0001 + 0004..0012 migrations) + real Worker fetch + static workflow/frontend assertions.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";

import worker from "../workers/friesgo-api/src/index.js";
import { generateTotpCode } from "../workers/friesgo-api/src/totp.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function createFullSchemaD1() {
  const raw = new DatabaseSync(":memory:");
  const migDir = path.join(ROOT, "workers", "friesgo-api", "migrations");
  const files = [
    "0001_init.sql",
    "0004_v3_slice1_orgs_acq_dispatch.sql",
    "0005_v3_1_social_assist.sql",
    "0006_v3_1_collab_and_targets.sql",
    "0007_v3_2_intel_warehouse.sql",
    "0008_v4_autosocial_harvest.sql",
    "0009_v4_enrichment_and_rfq_visits.sql",
    "0010_v4_outreach_and_roi.sql",
    "0011_v5_self_evolving_flywheel.sql",
    "0012_v6_unified_pool_and_triage.sql",
  ];
  for (const f of files) {
    raw.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }

  function wrapStmt(sql, params = []) {
    return {
      bind(...args) {
        return wrapStmt(sql, args);
      },
      async first() {
        const row = raw.prepare(sql).get(...params);
        return row === undefined ? null : { ...row };
      },
      async all() {
        const rows = raw.prepare(sql).all(...params);
        return { results: rows.map((r) => ({ ...r })), success: true };
      },
      async run() {
        const info = raw.prepare(sql).run(...params);
        return {
          success: true,
          meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) },
        };
      },
    };
  }

  return {
    raw,
    prepare(sql) {
      return wrapStmt(sql, []);
    },
    async batch(stmts) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const st of stmts) results.push(await st.run());
        raw.exec("COMMIT");
        return results;
      } catch (e) {
        try { raw.exec("ROLLBACK"); } catch {}
        throw e;
      }
    },
  };
}

function makeEnv(db, overrides = {}) {
  return {
    DB: db,
    ENVIRONMENT: "staging",
    V3_SLICE1_ENABLED: "1",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io,http://127.0.0.1",
    AUTH_PEPPER: "batch2_test_pepper_32_chars_minimum_1234",
    TOTP_ENC_KEY: Buffer.alloc(32, 9).toString("base64"),
    BOOTSTRAP_SECRET: "batch2_boot_secret_one_time_9876543210",
    OPS_SERVICE_TOKEN: "batch2_ops_service_token_secret_987654321",
    LOCK_TTL_SECONDS: "600",
    SESSION_TTL_DAYS: "30",
    ...overrides,
  };
}

async function req(env, method, pathname, { token, orgId, memId, body, headers = {}, origin = "https://jasunmr389-ship-it.github.io" } = {}) {
  const hdrs = { ...headers };
  if (origin) hdrs.Origin = origin;
  if (token) hdrs.Authorization = `Bearer ${token}`;
  if (orgId) hdrs["X-FG-Org-Id"] = orgId;
  if (memId) hdrs["X-FG-Membership-Id"] = memId;
  if (body !== undefined) hdrs["Content-Type"] = "application/json";
  const r = await worker.fetch(
    new Request(`https://api.test${pathname}`, {
      method,
      headers: hdrs,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
    env
  );
  const text = await r.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: r.status, headers: r.headers, json };
}

async function setupBossAndUsers(env, db) {
  const boot = await req(env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss", display_name: "总负责人", password: "BossPassword123" },
  });
  assert.equal(boot.status, 201);
  const bossLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "boss", password: "BossPassword123" },
  });
  const bossToken = bossLogin.json.token;

  const setup = await req(env, "POST", "/api/auth/totp/setup", { token: bossToken });
  const bossSecret = setup.json.secretBase32;
  const recoveryCodes = setup.json.recoveryCodes;
  const confirm = await req(env, "POST", "/api/auth/totp/confirm", {
    token: bossToken,
    body: { totp_code: await generateTotpCode(bossSecret) },
  });
  assert.equal(confirm.status, 200);

  const cAlice = await req(env, "POST", "/api/admin/employees", {
    token: bossToken,
    body: { login_id: "alice", display_name: "业务员A", role: "staff", password: "AlicePassword123", totp_code: recoveryCodes[0] },
  });
  assert.equal(cAlice.status, 201);
  const aLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "alice", password: "AlicePassword123" },
  });

  const now = new Date().toISOString();
  for (const [id, empId, role] of [
    ["mem_boss", boot.json.employee.id, "super_admin"],
    ["mem_alice", cAlice.json.employee.id, "staff"],
  ]) {
    db.raw
      .prepare(
        `INSERT OR IGNORE INTO org_memberships (id, org_id, employee_id, role, status, can_finance_settle, created_at, updated_at)
         VALUES (?, 'org_friesgo_main', ?, ?, 'active', 0, ?, ?)`
      )
      .run(id, empId, role, now, now);
  }

  return {
    bossId: boot.json.employee.id,
    bossToken,
    aliceId: cAlice.json.employee.id,
    aliceToken: aLogin.json.token,
  };
}

// =========================================================================
// 1. Decision 5A (Part 1): Workflow Dual-Trigger Elimination & Concurrency
// =========================================================================
test("Batch 2 [5A-Workflows]: Removes duplicate GHA schedules on CF-dispatched workflows, sets concurrency across all 7 workflows & paginates sync-sources", () => {
  const wfDir = path.join(ROOT, ".github", "workflows");
  const allWorkflows = fs.readdirSync(wfDir).filter((f) => f.endsWith(".yml")).sort();
  assert.equal(allWorkflows.length, 7, "Expected 7 workflow YAML files");

  const dailyYml = fs.readFileSync(path.join(wfDir, "daily-radar.yml"), "utf8");
  const socialYml = fs.readFileSync(path.join(wfDir, "social-auto-harvest.yml"), "utf8");
  const dataHealthYml = fs.readFileSync(path.join(wfDir, "data-health.yml"), "utf8");
  const monthlyYml = fs.readFileSync(path.join(wfDir, "monthly-trade-data.yml"), "utf8");
  const evolveYml = fs.readFileSync(path.join(wfDir, "social-self-evolve.yml"), "utf8");

  // 1a. daily-radar.yml and social-auto-harvest.yml MUST NOT have active GitHub schedule/cron triggers (owned solely by Cloudflare Cron)
  assert.equal(/^\s*schedule:\s*$/m.test(dailyYml), false, "daily-radar.yml must NOT have GitHub schedule: (triggered via CF cron dispatcher)");
  assert.equal(/^\s*-\s*cron:/m.test(dailyYml), false, "daily-radar.yml must NOT have active - cron: entry");
  assert.equal(/^\s*schedule:\s*$/m.test(socialYml), false, "social-auto-harvest.yml must NOT have GitHub schedule: (triggered via CF cron dispatcher)");
  assert.equal(/^\s*-\s*cron:/m.test(socialYml), false, "social-auto-harvest.yml must NOT have active - cron: entry");

  // 1b. Standalone scheduled workflows must keep their schedules
  assert.ok(/^\s*schedule:\s*$/m.test(dataHealthYml), "data-health.yml must retain its schedule");
  assert.ok(/^\s*schedule:\s*$/m.test(monthlyYml), "monthly-trade-data.yml must retain its schedule");
  assert.ok(/^\s*schedule:\s*$/m.test(evolveYml), "social-self-evolve.yml must retain its schedule");

  // 1c. ALL 7 workflows MUST declare concurrency: with cancel-in-progress: false
  for (const wfName of allWorkflows) {
    const src = fs.readFileSync(path.join(wfDir, wfName), "utf8");
    assert.ok(/^concurrency:\s*$/m.test(src), `${wfName} must configure top-level concurrency: block`);
    assert.ok(src.includes("cancel-in-progress: false"), `${wfName} must set cancel-in-progress: false`);
  }

  // 1d. daily-radar.yml and social-auto-harvest.yml sync-sources steps must paginate via has_more / cursor
  assert.ok(
    dailyYml.includes("has_more") && dailyYml.includes("intel_cursor"),
    "daily-radar.yml sync-sources step must paginate until has_more is false"
  );
  assert.ok(
    socialYml.includes("has_more") && socialYml.includes("social_cursor"),
    "social-auto-harvest.yml sync-sources step must paginate until has_more is false"
  );
});

// =========================================================================
// 2. Decision 5A (Part 2): Fix 500-row sync-sources truncation & RAM full-load
// =========================================================================
test("Batch 2 [5A-Sync]: Paginates sync-sources beyond 520 claimed rows without full-table memory preload", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  await setupBossAndUsers(env, db);

  const now = new Date().toISOString();

  // Seed 520 ALREADY-CLAIMED old intel_buyers that sit alphabetically BEFORE the new unclaimed buyers!
  // Previously: `SELECT * FROM intel_buyers ... LIMIT 500` would return ONLY already-claimed rows (unless award_count sorted first)
  // AND even with award_count sorting, >500 new unclaimed buyers would still be truncated!
  // Also create 520 claimed rows with high award_count=5 so they fill the first 500 rows completely!
  db.raw.exec("BEGIN IMMEDIATE");
  const insComp = db.raw.prepare(
    `INSERT INTO companies (id, org_id, canonical_name, norm_name, country_en, website_domain, created_by, updated_by, created_at, updated_at)
     VALUES (?, 'org_friesgo_main', ?, ?, 'Chile', ?, 'boss', 'boss', ?, ?)`
  );
  const insBuyer = db.raw.prepare(
    `INSERT INTO intel_buyers (
       buyer_key, buyer_name, buyer_role, country_en, country_cn, region,
       contact_email, contact_phone, has_contact, product_tags,
       project_count, award_count, design_count, latest_project_uid, latest_project_date,
       latest_project_title, latest_amount, claimed_company_id, first_seen_at, last_seen_at
     ) VALUES (?, ?, 'epc_contractor', 'Chile', '智利', '南美', ?, ?, 1, 'valve', 5, 5, 0, 'u_old', '2025-01-01', 'Old Valve Award', '$1M', ?, ?, ?)`
  );
  for (let i = 0; i < 520; i++) {
    const pad = String(i).padStart(4, "0");
    const cid = `cmp_old_${pad}`;
    insComp.run(cid, `Old Claimed EPC ${pad}`, `old claimed epc ${pad}`, `old${pad}.cl`, now, now);
    insBuyer.run(`bk_00_${pad}`, `Old Claimed EPC ${pad}`, `old${pad}@old${pad}.cl`, `+5691000${pad}`, cid, now, now);
  }

  // Insert 30 NEW unclaimed buyers (28 valid + 2 non-industrial noise that get skipped)
  const insNewBuyer = db.raw.prepare(
    `INSERT INTO intel_buyers (
       buyer_key, buyer_name, buyer_role, country_en, country_cn, region,
       contact_email, contact_phone, has_contact, product_tags,
       project_count, award_count, design_count, latest_project_uid, latest_project_date,
       latest_project_title, latest_amount, claimed_company_id, first_seen_at, last_seen_at
     ) VALUES (?, ?, 'epc_contractor', 'Peru', '秘鲁', '南美', ?, ?, 1, ?, 1, 0, 0, 'u_new', '2026-12-03', ?, '$500k', '', ?, ?)`
  );
  for (let i = 0; i < 28; i++) {
    const pad = String(i).padStart(4, "0");
    insNewBuyer.run(
      `bk_99_${pad}`,
      `New Unclaimed Water EPC ${pad}`,
      `proc@newwater${pad}.pe`,
      `+5198700${pad}`,
      "valve",
      "Municipal Gate Valve Supply",
      now,
      now
    );
  }
  // 2 skipped non-industrial buyers placed mid-batch to confirm cursor still advances cleanly without infinite loop
  insNewBuyer.run("bk_99_0015a", "BeIN Media Group Broadcasting", "info@bein.qa", "+9745550001", "infra", "Football League Broadcasting Rights", now, now);
  insNewBuyer.run("bk_99_0016a", "X", "x@x.com", "+1234567890", "infra", "Short Invalid Name", now, now);

  // Also insert 10 unclaimed high-intent social leads
  const insSoc = db.raw.prepare(
    `INSERT INTO social_harvest_leads (
       lead_uid, org_id, platform, source_mode, watchlist_handle, country_en, country_cn, lang, tier,
       product_category, product_tags, intent_grade, intent_score, author_name, author_handle, author_profile_url,
       comment_text, comment_zh, post_title, post_url, published_at, contact_phone, contact_whatsapp,
       contact_email, contact_website, has_contact, suggested_reply, feedback_status, notified_s_tier,
       first_seen_at, last_seen_at, seen_count
     ) VALUES (?, 'org_friesgo_main', 'linkedin', 'linkedin_public_rfq', 'hl', 'UAE', '阿联酋', 'en', 'T1',
       'valve_pipe', 'valve_pipe', 'A', 90, ?, ?, 'https://www.linkedin.com/in/demo',
       'Urgent need DN200 PN16 gate valves', '急寻 DN200 PN16 闸阀', 'Valve RFQ', ?, ?, '', ?,
       ?, '', 1, '', '', 0, ?, ?, 1)`
  );
  for (let i = 0; i < 10; i++) {
    const pad = String(i).padStart(3, "0");
    insSoc.run(
      `sh_new_${pad}`,
      `Gulf MEP Buyer ${pad}`,
      `gulfmep_${pad}`,
      `https://www.linkedin.com/posts/gulf-valve-${pad}`,
      now,
      `+971501112${pad}`,
      `buyer${pad}@gulfmep${pad}.ae`,
      now,
      now
    );
  }
  db.raw.exec("COMMIT");

  // Run cursor pagination loop via POST /api/companies/sync-sources
  let intelCursor = "";
  let socialCursor = "";
  let totalIntelInserted = 0;
  let totalIntelSkipped = 0;
  let totalSocialInserted = 0;
  let loops = 0;
  let hasMore = true;

  while (hasMore && loops < 20) {
    loops++;
    const r = await req(env, "POST", "/api/companies/sync-sources", {
      headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
      body: {
        include_intel: true,
        include_social: true,
        batch_size: 20,
        intel_cursor: intelCursor,
        social_cursor: socialCursor,
      },
    });
    assert.equal(r.status, 200);
    const s = r.json.synced;
    assert.ok("has_more" in s, "sync-sources response must expose synced.has_more");
    assert.ok("remaining_intel" in s && "remaining_social" in s, "sync-sources must expose remaining counts");
    totalIntelInserted += s.intel_inserted;
    totalIntelSkipped += s.intel_skipped;
    totalSocialInserted += s.social_inserted;
    hasMore = Boolean(s.has_more);
    intelCursor = s.next_intel_cursor || intelCursor;
    socialCursor = s.next_social_cursor || socialCursor;
  }

  assert.equal(hasMore, false, "Cursor pagination must complete cleanly without infinite loop");
  assert.equal(totalIntelInserted, 28, "All 28 valid unclaimed intel buyers past row 500 must be inserted");
  assert.equal(totalIntelSkipped, 2, "The 2 non-industrial/invalid buyers must be skipped cleanly");
  assert.equal(totalSocialInserted, 10, "All 10 unclaimed social leads must be inserted");

  // Verify static implementation no longer hardcodes unconditional full-table loads or single 500-row cap
  const companiesSrc = fs.readFileSync(path.join(ROOT, "workers/friesgo-api/src/routes/companies.js"), "utf8");
  assert.ok(
    !companiesSrc.includes("SELECT id, norm_name, country_en, website_domain FROM companies WHERE"),
    "sync-sources must not preload the entire companies table into RAM"
  );
  assert.ok(
    !companiesSrc.includes("SELECT * FROM intel_buyers ORDER BY award_count DESC, has_contact DESC, project_count DESC LIMIT 500"),
    "sync-sources must not hard-truncate intel_buyers at 500 unfiltered rows"
  );

  const hubSrc = fs.readFileSync(path.join(ROOT, "js/fg-v6-crm-hub.js"), "utf8");
  assert.ok(
    hubSrc.includes("has_more") && hubSrc.includes("intel_cursor"),
    "fg-v6-crm-hub.js 1-click sync must paginate across all batches using has_more & cursors"
  );
});

// =========================================================================
// 3. Decision 6: 27-Day Stale Follow-Up Reminders (ZERO Auto-Reclaim)
// =========================================================================
test("Batch 2 [Dec6-Reminders]: Surfaces 27d+ stale active companies & stale-reminders API WITHOUT auto-reclaiming to pool", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  const users = await setupBossAndUsers(env, db);

  const daysAgoIso = (d) => new Date(Date.now() - d * 86400 * 1000).toISOString();

  // Seed 4 companies in org_friesgo_main
  db.raw.exec("BEGIN IMMEDIATE");
  const insComp = db.raw.prepare(
    `INSERT INTO companies (
       id, org_id, canonical_name, norm_name, country_en, pool_stage, stage,
       opt_out_status, compliance_status, derived_contact_status,
       created_by, updated_by, created_at, updated_at
     ) VALUES (?, 'org_friesgo_main', ?, ?, 'Saudi Arabia', ?, ?, 'none', 'approved', 'following_up', ?, ?, ?, ?)`
  );
  // 1. Stale 30d active company (contact event 30d ago) -> MUST trigger reminder
  insComp.run("cmp_stale_30d", "Riyadh Stale EPC", "riyadh stale epc", "active", "有意向", users.aliceId, users.aliceId, daysAgoIso(35), daysAgoIso(35));
  db.raw
    .prepare(
      `INSERT INTO contact_events (event_id, company_id, contact_id, employee_id, employee_name, channel, action_outcome, summary, occurred_at, created_at)
       VALUES ('ev_stale_1', 'cmp_stale_30d', '', ?, '业务员A', 'email', 'replied', 'Asked for catalog', ?, ?)`
    )
    .run(users.aliceId, daysAgoIso(30), daysAgoIso(30));

  // 2. Fresh 5d active company (contact event 5d ago) -> MUST NOT trigger
  insComp.run("cmp_fresh_5d", "Jeddah Fresh EPC", "jeddah fresh epc", "active", "推进中", users.aliceId, users.aliceId, daysAgoIso(20), daysAgoIso(20));
  db.raw
    .prepare(
      `INSERT INTO contact_events (event_id, company_id, contact_id, employee_id, employee_name, channel, action_outcome, summary, occurred_at, created_at)
       VALUES ('ev_fresh_1', 'cmp_fresh_5d', '', ?, '业务员A', 'whatsapp', 'replied', 'Reviewing PI', ?, ?)`
    )
    .run(users.aliceId, daysAgoIso(5), daysAgoIso(5));

  // 3. Terminal won deal 40d ago -> MUST NOT trigger
  insComp.run("cmp_won_40d", "Dammam Won Client", "dammam won client", "active", "已成交", users.aliceId, users.aliceId, daysAgoIso(40), daysAgoIso(40));

  // 4. Verified pool (not active) 40d ago -> MUST NOT trigger
  insComp.run("cmp_pool_40d", "Jubail Unclaimed Pool", "jubail unclaimed pool", "verified_pool", "待开发", users.bossId, users.bossId, daysAgoIso(40), daysAgoIso(40));
  db.raw.exec("COMMIT");

  // 3a. Dedicated read-only reminders endpoint
  const rem = await req(env, "GET", "/api/companies/stale-reminders?days=27", { token: users.aliceToken });
  assert.equal(rem.status, 200, "GET /api/companies/stale-reminders must return 200");
  assert.equal(rem.json.ok, true);
  assert.equal(rem.json.threshold_days, 27);
  assert.equal(rem.json.auto_reclaim_enabled, false, "Auto-reclaim MUST remain explicitly disabled (Decision 6)");
  assert.equal(rem.json.total_stale, 1);
  assert.equal(rem.json.items.length, 1);
  assert.equal(rem.json.items[0].id, "cmp_stale_30d");
  assert.ok(rem.json.items[0].stale_days >= 30);

  // 3b. List endpoint includes bucketCounts.stale_27d and supports stale_only=1 filter
  const listCounts = await req(env, "GET", "/api/companies?include_counts=1", { token: users.aliceToken });
  assert.equal(listCounts.status, 200);
  assert.equal(listCounts.json.bucketCounts.stale_27d, 1, "bucketCounts.stale_27d must equal 1");

  const listStaleOnly = await req(env, "GET", "/api/companies?stale_only=1&include_counts=1", { token: users.aliceToken });
  assert.equal(listStaleOnly.status, 200);
  assert.equal(listStaleOnly.json.items.length, 1);
  assert.equal(listStaleOnly.json.items[0].id, "cmp_stale_30d");
  assert.equal(listStaleOnly.json.items[0].is_stale_27d, true);
  assert.ok(listStaleOnly.json.items[0].stale_days >= 30);

  // 3c. Verify ZERO auto-reclaim mutation occurred!
  const staleDbRow = db.raw.prepare("SELECT pool_stage, stage FROM companies WHERE id = 'cmp_stale_30d'").get();
  assert.equal(staleDbRow.pool_stage, "active", "27d reminder must NOT auto-reclaim pool_stage back to verified_pool");
  assert.equal(staleDbRow.stage, "有意向");

  // 3d. Frontend integration checks
  const cloudJs = fs.readFileSync(path.join(ROOT, "js/fg-cloud.js"), "utf8");
  const cloudUiJs = fs.readFileSync(path.join(ROOT, "js/fg-cloud-ui.js"), "utf8");
  const hubJs = fs.readFileSync(path.join(ROOT, "js/fg-v6-crm-hub.js"), "utf8");
  assert.ok(cloudJs.includes("stale_only"), "fg-cloud.js must pass stale_only filter param");
  assert.ok(cloudUiJs.includes("is_stale_27d"), "fg-cloud-ui.js must render 27d stale badge on cards");
  assert.ok(hubJs.includes("stale_27d") && hubJs.includes("v6Stale27dBanner"), "fg-v6-crm-hub.js must render 27d gentle reminder banner");
});
