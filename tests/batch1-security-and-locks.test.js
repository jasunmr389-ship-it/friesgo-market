// FriesGo Global Batch 1 — Security, XSS, Self-Lockout, Public Intake, Tenant Isolation & 2FA Replay TDD Suite
// Strictly uses in-memory Node SQLite (all 0001..0012 migrations) + real Worker fetch + static frontend checks.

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
    AUTH_PEPPER: "batch1_test_pepper_32_chars_minimum_1234",
    TOTP_ENC_KEY: Buffer.alloc(32, 9).toString("base64"),
    BOOTSTRAP_SECRET: "batch1_boot_secret_one_time_9876543210",
    OPS_SERVICE_TOKEN: "batch1_ops_service_token_secret_987654321",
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
  assert.equal(boot.status, 201, "bootstrap boss");
  const bossLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "boss", password: "BossPassword123", device_label: "Boss-Setup" },
  });
  assert.equal(bossLogin.status, 200);
  const bossToken = bossLogin.json.token;

  const setup = await req(env, "POST", "/api/auth/totp/setup", { token: bossToken });
  assert.equal(setup.status, 200);
  const bossSecret = setup.json.secretBase32;
  const recoveryCodes = setup.json.recoveryCodes;

  const confirmCode = await generateTotpCode(bossSecret);
  const confirm = await req(env, "POST", "/api/auth/totp/confirm", {
    token: bossToken,
    body: { totp_code: confirmCode },
  });
  assert.equal(confirm.status, 200);

  // Create staff A, staff B, manager M using recovery codes so no TOTP step interference
  const cStaffA = await req(env, "POST", "/api/admin/employees", {
    token: bossToken,
    body: { login_id: "alice", display_name: "业务员A", role: "staff", password: "AlicePassword123", totp_code: recoveryCodes[0] },
  });
  assert.equal(cStaffA.status, 201);

  const cStaffB = await req(env, "POST", "/api/admin/employees", {
    token: bossToken,
    body: { login_id: "bob", display_name: "业务员B", role: "staff", password: "BobPassword123", totp_code: recoveryCodes[1] },
  });
  assert.equal(cStaffB.status, 201);

  const cMgr = await req(env, "POST", "/api/admin/employees", {
    token: bossToken,
    body: { login_id: "mgr", display_name: "主管M", role: "manager", password: "ManagerPassword123", totp_code: recoveryCodes[2] },
  });
  assert.equal(cMgr.status, 201);

  const aliceLogin1 = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "alice", password: "AlicePassword123", device_label: "Alice-Desktop" },
  });
  const aliceLogin2 = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "alice", password: "AlicePassword123", device_label: "Alice-Mobile" },
  });
  const bobLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "bob", password: "BobPassword123", device_label: "Bob-Desktop" },
  });
  const mgrLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "mgr", password: "ManagerPassword123", device_label: "Mgr-Desktop" },
  });

  // Seed main org memberships cleanly
  const now = new Date().toISOString();
  for (const [id, empId, role] of [
    ["mem_boss", boot.json.employee.id, "super_admin"],
    ["mem_alice", cStaffA.json.employee.id, "staff"],
    ["mem_bob", cStaffB.json.employee.id, "staff"],
    ["mem_mgr", cMgr.json.employee.id, "manager"],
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
    bossSecret,
    recoveryCodes,
    aliceId: cStaffA.json.employee.id,
    aliceToken1: aliceLogin1.json.token,
    aliceToken2: aliceLogin2.json.token,
    bobId: cStaffB.json.employee.id,
    bobToken: bobLogin.json.token,
    mgrId: cMgr.json.employee.id,
    mgrToken: mgrLogin.json.token,
  };
}

// =========================================================================
// 1. P0-01: Stored DOM XSS (javascript: URI injection) — Backend + Frontend
// =========================================================================
test("Batch 1 [P0-01]: Blocks/sanitizes javascript: URIs across backend & frontend href sinks", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  const users = await setupBossAndUsers(env, db);

  // 1a. POST /api/companies must reject javascript: website
  const badComp = await req(env, "POST", "/api/companies", {
    token: users.aliceToken1,
    body: {
      canonical_name: "XSS Test Valves Co",
      country_en: "Germany",
      website: "javascript:alert(document.cookie)",
    },
  });
  assert.equal(badComp.status, 400, "POST /api/companies must reject javascript: website");

  // Create legitimate company, then attempt PATCH with javascript: website and javascript: dd.source_urls
  const okComp = await req(env, "POST", "/api/companies", {
    token: users.mgrToken,
    body: {
      canonical_name: "Valid Valves GmbH",
      country_en: "Germany",
      website: "https://validvalves.example.com",
    },
  });
  assert.equal(okComp.status, 201);
  const compId = okComp.json.company.id;

  const badPatch = await req(env, "PATCH", `/api/companies/${compId}`, {
    token: users.mgrToken,
    body: { website: "JavaScript:alert(1)" },
  });
  assert.equal(badPatch.status, 400, "PATCH /api/companies/:id must reject javascript: website");

  // 1b. profile-apply must strip dangerous source_urls & javascript: website
  const profApply = await req(env, "POST", "/api/internal/companies/profile-apply", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: {
      updates: [
        {
          id: compId,
          website: "javascript:alert(1)",
          profile: {
            profile_v: 1,
            summary_zh: "安全测试档案",
            source_urls: [
              "javascript:alert(document.domain)",
              "data:text/html,<script>alert(1)</script>",
              "https://validvalves.example.com/about",
            ],
          },
        },
      ],
    },
  });
  assert.equal(profApply.status, 200);
  const det = await req(env, "GET", `/api/companies/${compId}`, { token: users.aliceToken1 });
  assert.equal(det.status, 200);
  assert.deepEqual(
    det.json.company.dd.source_urls,
    ["https://validvalves.example.com/about"],
    "profile-apply must strip non-http(s) source_urls"
  );

  // 1c. intel ingest must sanitize malicious url in intel_archive_items
  const ingestRes = await req(env, "POST", "/api/internal/intel/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": env.ENVIRONMENT },
    body: {
      feed: {
        items: [
          {
            source: "UNGM",
            country: "Germany",
            title: "Pipeline Gate Valve Tender",
            buyer: "Berlin Water Authority",
            url: "javascript:alert('xss')",
          },
        ],
      },
    },
  });
  assert.equal(ingestRes.status, 200);
  const itemRow = db.raw.prepare("SELECT source_url FROM intel_archive_items ORDER BY first_seen_at DESC LIMIT 1").get();
  assert.equal(itemRow.source_url, "", "intel ingest must strip javascript: url");

  // 1d. social watchlist POST must reject javascript: profile_url
  const badWl = await req(env, "POST", "/api/social-harvest/watchlists", {
    token: users.mgrToken,
    body: {
      platform: "youtube",
      handle_or_name: "Evil Channel",
      profile_url: "javascript:alert(1)",
    },
  });
  assert.equal(badWl.status, 400, "watchlist POST must reject javascript: URL");

  // 1e. Frontend rendering sinks must sanitize href via safeHttpUrl / safeHref
  const cloudUiSrc = fs.readFileSync(path.join(ROOT, "js/fg-cloud-ui.js"), "utf8");
  const intelUiSrc = fs.readFileSync(path.join(ROOT, "js/fg-intel-ui.js"), "utf8");
  const socialUiSrc = fs.readFileSync(path.join(ROOT, "js/fg-auto-social.js"), "utf8");

  assert.ok(
    !cloudUiSrc.includes(`href="' + esc(u) + '"`),
    "fg-cloud-ui.js must not interpolate raw ddProf.source_urls into href without safeHttpUrl sanitization"
  );
  assert.ok(
    !intelUiSrc.includes(`href="' + esc(it.source_url) + '"`) && !intelUiSrc.includes(`href="' + esc(p.url) + '"`),
    "fg-intel-ui.js must sanitize it.source_url and p.url with safeHttpUrl/safeHref"
  );
  assert.ok(
    !socialUiSrc.includes(`href="' + esc(ld.contact_website) + '"`) &&
      !socialUiSrc.includes(`href="' + esc(ld.post_url) + '"`) &&
      !socialUiSrc.includes(`href="' + esc(it.profile_url) + '"`) &&
      !socialUiSrc.includes(`href="' + esc(trackedRfqUrl) + '"`),
    "fg-auto-social.js must sanitize contact_website, post_url, profile_url and trackedRfqUrl"
  );
});

// =========================================================================
// 2. P0-04: Triage -> AcquireLock 10-Min Self-Lockout & TOCTOU & BJT Time
// =========================================================================
test("Batch 1 [P0-04]: Eliminates triage->acquireLock self-lockout, enforces multi-device/colleague lock, formats UTC+8", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  const users = await setupBossAndUsers(env, db);

  const cr = await req(env, "POST", "/api/companies", {
    token: users.aliceToken1,
    body: { canonical_name: "Arabia Industrial Piping Co", country_en: "Saudi Arabia", website: "https://arabia-piping.example" },
  });
  assert.equal(cr.status, 201);
  const compId = cr.json.company.id;

  // Step 1: Alice clicks triage -> "interested" on Desktop (session 1)
  const triageRes = await req(env, "POST", `/api/companies/${compId}/triage`, {
    token: users.aliceToken1,
    body: { action: "interested" },
  });
  assert.equal(triageRes.status, 200);
  assert.ok(triageRes.json.lock_id && triageRes.json.lock_id.startsWith("lck_"), "triage must return created lock_id");

  // Step 2: Alice IMMEDIATELY clicks "获取10分钟防重锁" on the SAME session -> MUST return 200, NOT 409!
  const acqSameSession = await req(env, "POST", "/api/locks/acquire", {
    token: users.aliceToken1,
    body: { company_id: compId, channel: "email" },
  });
  assert.equal(acqSameSession.status, 200, "Same employee & session upgrading crm_triage lock MUST succeed with 200");
  assert.ok(acqSameSession.json.lock && acqSameSession.json.lock.lock_id);

  // Step 3: Same employee Alice on Mobile (session 2) while channel=email outreach lock active -> MUST get 409 sameUserOtherDevice!
  const acqOtherDev = await req(env, "POST", "/api/locks/acquire", {
    token: users.aliceToken2,
    body: { company_id: compId, channel: "whatsapp" },
  });
  assert.equal(acqOtherDev.status, 409, "Same user on another device must still be blocked with 409");
  assert.equal(acqOtherDev.json.holder.same_user_other_device, true);
  assert.ok(
    !acqOtherDev.json.error.includes("T") || !/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z/.test(acqOtherDev.json.error),
    "409 error must format expiry in UTC+8 Beijing time rather than raw UTC ISO Z"
  );

  // Step 4: Colleague Bob tries acquireLock -> 409 with Beijing Time
  const acqBob = await req(env, "POST", "/api/locks/acquire", {
    token: users.bobToken,
    body: { company_id: compId, channel: "email" },
  });
  assert.equal(acqBob.status, 409);
  assert.ok(
    !/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z/.test(acqBob.json.error),
    "Colleague 409 message must not leak raw UTC ISO Z timestamp"
  );

  // Step 5: Colleague Bob tries triage -> 409 (cannot steal Alice's lock)
  const bobTriage = await req(env, "POST", `/api/companies/${compId}/triage`, {
    token: users.bobToken,
    body: { action: "quoted" },
  });
  assert.equal(bobTriage.status, 409, "Another staff must not steal lock via triage");
});

// =========================================================================
// 3. P1-04: Public Intake Production Turnstile Fail-Closed & IP Rate Limiting
// =========================================================================
test("Batch 1 [P1-04]: Enforces production Turnstile Fail-Closed, IP rate limiting, and catalog siteKey", async () => {
  const db = createFullSchemaD1();

  // 3a. Production environment without TURNSTILE_SECRET_KEY MUST fail closed (503)
  const prodNoTsEnv = makeEnv(db, { ENVIRONMENT: "production", TURNSTILE_SECRET_KEY: "" });
  const prodRfq = await req(prodNoTsEnv, "POST", "/api/public/rfq", {
    headers: { "CF-Connecting-IP": "203.0.113.10" },
    body: {
      demandSummary: "Need DN200 PN16 ductile iron gate valves",
      country_en: "Saudi Arabia",
      contactChannel: "email",
      contactValue: "buyer@riyadhwater.sa",
      privacyConsent: true,
    },
  });
  assert.equal(prodRfq.status, 503, "Production /api/public/rfq without TURNSTILE_SECRET_KEY must fail closed 503");
  assert.equal(prodRfq.json.code, "TURNSTILE_NOT_CONFIGURED");

  const prodApp = await req(prodNoTsEnv, "POST", "/api/public/applications", {
    headers: { "CF-Connecting-IP": "203.0.113.11" },
    body: {
      app_type: "partner",
      partner_mode: "referrer",
      applicant_name: "Tariq Ali",
      contact_channel: "email",
      contact_value: "tariq@partner.sa",
      privacyConsent: true,
    },
  });
  assert.equal(prodApp.status, 503, "Production /api/public/applications without TURNSTILE_SECRET_KEY must fail closed 503");

  // 3b. Staging catalog exposes turnstile.siteKey when configured
  const stgTsEnv = makeEnv(db, {
    ENVIRONMENT: "staging",
    TURNSTILE_SITE_KEY: "0x4AAAAAAAtestsitekey",
    TURNSTILE_SECRET_KEY: "0x4AAAAAAAtestsecret",
    __TURNSTILE_VERIFY_FN: async (tok) => ({ ok: tok === "valid_ts_token" }),
  });
  const cat = await req(stgTsEnv, "GET", "/api/public/catalog");
  assert.equal(cat.status, 200);
  assert.equal(cat.json.turnstile && cat.json.turnstile.enabled, true);
  assert.equal(cat.json.turnstile && cat.json.turnstile.siteKey, "0x4AAAAAAAtestsitekey");

  // 3c. IP rate limiting across all 4 public POST routes
  const rlEnv = makeEnv(db, {
    ENVIRONMENT: "staging",
    TURNSTILE_SECRET_KEY: "",
    PUBLIC_RL_RFQ_MAX: "3",
    PUBLIC_RL_APP_MAX: "3",
    PUBLIC_RL_STATUS_MAX: "3",
    PUBLIC_RL_VISIT_MAX: "3",
  });
  for (let i = 0; i < 3; i++) {
    const okR = await req(rlEnv, "POST", "/api/public/rfq", {
      headers: { "CF-Connecting-IP": "198.51.100.44" },
      body: {
        demandSummary: `Request valves batch ${i} DN100`,
        country_en: "UAE",
        contactChannel: "email",
        contactValue: `b${i}@uae.example`,
        privacyConsent: true,
      },
    });
    assert.equal(okR.status, 201);
  }
  const throttledRfq = await req(rlEnv, "POST", "/api/public/rfq", {
    headers: { "CF-Connecting-IP": "198.51.100.44" },
    body: {
      demandSummary: "Request valves batch 4 DN100",
      country_en: "UAE",
      contactChannel: "email",
      contactValue: "b4@uae.example",
      privacyConsent: true,
    },
  });
  assert.equal(throttledRfq.status, 429, "4th /api/public/rfq from same IP must return 429 RATE_LIMITED");
  assert.equal(throttledRfq.json.code, "RATE_LIMITED");
  assert.ok(Number(throttledRfq.headers.get("Retry-After")) >= 1);

  for (let i = 0; i < 4; i++) {
    const rApp = await req(rlEnv, "POST", "/api/public/applications", {
      headers: { "CF-Connecting-IP": "198.51.100.55" },
      body: {
        app_type: "tool_trial",
        applicant_name: `Trial User ${i}`,
        contact_channel: "email",
        contact_value: `t${i}@trial.example`,
        privacyConsent: true,
      },
    });
    if (i < 3) assert.equal(rApp.status, 201);
    else assert.equal(rApp.status, 429, "4th /api/public/applications from same IP must return 429");
  }

  for (let i = 0; i < 4; i++) {
    const rSt = await req(rlEnv, "POST", "/api/public/applications/status", {
      headers: { "CF-Connecting-IP": "198.51.100.66" },
      body: { application_no: "FG-APP-NONE", lookup_secret: "fglk_none" },
    });
    if (i < 3) assert.equal(rSt.status, 404);
    else assert.equal(rSt.status, 429, "4th /api/public/applications/status must return 429");
  }

  for (let i = 0; i < 4; i++) {
    const rVis = await req(rlEnv, "POST", "/api/public/rfq-visit", {
      headers: { "CF-Connecting-IP": "198.51.100.77", "User-Agent": "Mozilla/5.0 Chrome/120" },
      body: { leadRef: `lead_${i}`, eventType: "click_whatsapp", dwellMs: 12000 },
    });
    if (i < 3) assert.ok(rVis.status === 200 || rVis.status === 201);
    else assert.equal(rVis.status, 429, "4th /api/public/rfq-visit must return 429");
  }

  // 3d. Static HTML verification: rfq.html & join.html wire turnstile_token + Turnstile slot
  const rfqHtml = fs.readFileSync(path.join(ROOT, "rfq.html"), "utf8");
  const joinHtml = fs.readFileSync(path.join(ROOT, "join.html"), "utf8");
  assert.ok(rfqHtml.includes("rfqTurnstileSlot") && rfqHtml.includes("turnstile_token"), "rfq.html must include Turnstile slot & token");
  assert.ok(joinHtml.includes("turnstileSlot") && joinHtml.includes("turnstile_token") && joinHtml.includes("/api/public/catalog"), "join.html must load catalog turnstile config & send turnstile_token");
});

// =========================================================================
// 4. Tenant Isolation + Partner Least Privilege + Quote/Log IDOR + Compliance Role
// =========================================================================
test("Batch 1 [P0-02/P0-03/P1-01/P1-02/P2-01]: Multi-tenant isolation, Partner least privilege, Quote/Compliance IDOR, Staff approval block", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  const users = await setupBossAndUsers(env, db);

  // Create main company 1 & 2
  const m1 = await req(env, "POST", "/api/companies", {
    token: users.mgrToken,
    body: { canonical_name: "Main Corp One", country_en: "Chile", website: "https://mainone.cl", opt_out_status: "all_blocked", email: "optout@mainone.cl" },
  });
  const m2 = await req(env, "POST", "/api/companies", {
    token: users.mgrToken,
    body: { canonical_name: "Main Corp Two", country_en: "Peru", website: "https://maintwo.pe" },
  });
  assert.equal(m1.status, 201);
  assert.equal(m2.status, 201);
  const cmp1 = m1.json.company.id;
  const cmp2 = m2.json.company.id;

  // Create an independent_trial org + independent_user + trial company + trial signal
  const now = new Date().toISOString();
  db.raw.prepare("INSERT INTO orgs (id, org_type, name, status, created_at, updated_at) VALUES ('org_ind_trial_1', 'independent_trial', 'Trial Workspace 1', 'active', ?, ?)").run(now, now);
  db.raw.prepare("INSERT INTO employees (id, login_id, display_name, role, status, pwd_hash, pwd_salt, pwd_iter, created_at, updated_at) VALUES ('emp_ind_1', 'ind_user_1', '独立试用员1', 'staff', 'active', 'x', 'y', 1, ?, ?)").run(now, now);
  db.raw.prepare("INSERT INTO org_memberships (id, org_id, employee_id, role, status, created_at, updated_at) VALUES ('mem_ind_1', 'org_ind_trial_1', 'emp_ind_1', 'independent_user', 'active', ?, ?)").run(now, now);
  db.raw.prepare("INSERT INTO companies (id, org_id, canonical_name, norm_name, country_en, website_domain, created_by, updated_by, created_at, updated_at) VALUES ('cmp_ind_1', 'org_ind_trial_1', 'Secret Trial Buyer SA', 'secret trial buyer', 'Brazil', 'secrettrial.br', 'emp_ind_1', 'emp_ind_1', ?, ?)").run(now, now);
  db.raw.prepare("INSERT INTO audit_logs (id, actor_id, actor_name, action, target_type, target_id, diff_summary, created_at) VALUES ('aud_ind_1', 'emp_ind_1', '独立试用员1', 'V3_TEST', 'company', 'cmp_ind_1', 'org=org_ind_trial_1 secret trial data', ?)").run(now);

  // Seed a Partner user in org_friesgo_main
  const cPartner = await req(env, "POST", "/api/admin/employees", {
    token: users.bossToken,
    body: { login_id: "partner1", display_name: "海外伙伴P", role: "staff", password: "PartnerPassword123", totp_code: users.recoveryCodes[3] },
  });
  assert.equal(cPartner.status, 201);
  const partnerId = cPartner.json.employee.id;
  db.raw.prepare("INSERT INTO org_memberships (id, org_id, employee_id, role, status, partner_ref_code, created_at, updated_at) VALUES ('mem_partner1', 'org_friesgo_main', ?, 'partner_referrer', 'active', 'PREF01', ?, ?)").run(partnerId, now, now);
  const pLogin = await req(env, "POST", "/api/auth/login", { body: { login_id: "partner1", password: "PartnerPassword123" } });
  const partnerToken = pLogin.json.token;

  // 4a. profile-queue & profile-apply MUST NOT expose or mutate cmp_ind_1
  const pq = await req(env, "GET", "/api/internal/companies/profile-queue?limit=100&force=1", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
  });
  assert.equal(pq.status, 200);
  assert.equal((pq.json.items || []).some((x) => x.id === "cmp_ind_1"), false, "profile-queue must not return independent_trial company");

  const pa = await req(env, "POST", "/api/internal/companies/profile-apply", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: {
      soft_delete_non_target: true,
      updates: [{ id: "cmp_ind_1", profile: { summary_zh: "篡改", is_target_buyer: false } }],
    },
  });
  assert.equal(pa.status, 200);
  const indRowAfter = db.raw.prepare("SELECT dd_json, deleted_at FROM companies WHERE id = 'cmp_ind_1'").get();
  assert.equal(indRowAfter.deleted_at, null, "profile-apply must not soft-delete independent_trial company");
  assert.ok(!String(indRowAfter.dd_json || "").includes("篡改"), "profile-apply must not mutate independent_trial company");

  // 4b. sync-sources MUST NOT match cmp_ind_1's domain ('secrettrial.br') and MUST tag new rows with org_friesgo_main
  db.raw
    .prepare(
      `INSERT INTO intel_buyers (buyer_key, buyer_name, country_en, buyer_role, product_tags, contact_email, project_count, award_count, has_contact, first_seen_at, last_seen_at)
       VALUES ('bk_cross', 'Secret Trial Buyer SA', 'Brazil', 'epc', 'valves', 'proc@secrettrial.br', 2, 1, 1, ?, ?)`
    )
    .run(now, now);
  const syncRes = await req(env, "POST", "/api/companies/sync-sources", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: { include_intel: true, include_social: false },
  });
  assert.equal(syncRes.status, 200);
  const bkCross = db.raw.prepare("SELECT claimed_company_id FROM intel_buyers WHERE buyer_key = 'bk_cross'").get();
  assert.notEqual(bkCross.claimed_company_id, "cmp_ind_1", "sync-sources must never link main buyer to independent_trial company");
  if (bkCross.claimed_company_id) {
    const linkedComp = db.raw.prepare("SELECT org_id FROM companies WHERE id = ?").get(bkCross.claimed_company_id);
    assert.equal(linkedComp.org_id, "org_friesgo_main");
  }

  // 4c. admin.js MUST exclude independent_user, org_ind_trial_1 audit logs & tenant data in employees/audit-logs/export-backup
  const admEmps = await req(env, "GET", "/api/admin/employees", { token: users.bossToken });
  assert.equal(admEmps.status, 200);
  assert.equal(admEmps.json.employees.some((e) => e.id === "emp_ind_1"), false, "GET /api/admin/employees must exclude independent_user");

  const patchInd = await req(env, "PATCH", "/api/admin/employees/emp_ind_1", {
    token: users.bossToken,
    body: { status: "disabled", totp_code: users.recoveryCodes[4] },
  });
  assert.equal(patchInd.status, 404, "PATCH /api/admin/employees/:indUserId must be 404");

  const admLogs = await req(env, "GET", "/api/admin/audit-logs?limit=100", { token: users.bossToken });
  assert.equal(admLogs.status, 200);
  assert.equal(admLogs.json.logs.some((l) => l.id === "aud_ind_1"), false, "GET /api/admin/audit-logs must not expose independent_trial logs");

  const exp = await req(env, "POST", "/api/admin/export-backup", {
    token: users.bossToken,
    body: { totp_code: users.recoveryCodes[5] },
  });
  assert.equal(exp.status, 200);
  assert.equal((exp.json.tables.companies || []).some((c) => c.id === "cmp_ind_1"), false, "export-backup must not contain independent_trial companies");
  assert.equal((exp.json.tables.orgs || []).some((o) => o.id === "org_ind_trial_1"), false, "export-backup must not contain independent_trial orgs");

  // 4d. Partner least privilege in v3_workspace.js
  // Create a main-org project & discovery task as manager
  const mainPrj = await req(env, "POST", "/api/v3/projects", {
    token: users.mgrToken,
    orgId: "org_friesgo_main",
    body: { title: "Internal Main Pipeline Project", country_en: "Chile" },
  });
  assert.equal(mainPrj.status, 201);
  const mainTask = await req(env, "POST", "/api/v3/acq/tasks", {
    token: users.mgrToken,
    orgId: "org_friesgo_main",
    body: { platform: "linkedin", title: "Internal LI Campaign", actual_spend_minor: 5000, spend_currency: "USD" },
  });
  assert.equal(mainTask.status, 201);

  const pGetPrj = await req(env, "GET", "/api/v3/projects", { token: partnerToken, orgId: "org_friesgo_main", memId: "mem_partner1" });
  assert.equal(pGetPrj.status, 200);
  assert.equal((pGetPrj.json.projects || []).some((p) => p.id === mainPrj.json.project.id), false, "Partner must not see unrelated main-org projects");

  const pPostPrj = await req(env, "POST", "/api/v3/projects", { token: partnerToken, orgId: "org_friesgo_main", memId: "mem_partner1", body: { title: "Partner Hijack Project" } });
  assert.equal(pPostPrj.status, 403, "Partner must get 403 on POST /api/v3/projects");

  const pPostPart = await req(env, "POST", `/api/v3/projects/${mainPrj.json.project.id}/participants`, {
    token: partnerToken, orgId: "org_friesgo_main", memId: "mem_partner1", body: { company_id: cmp1, buyer_role: "epc" },
  });
  assert.equal(pPostPart.status, 403, "Partner must get 403 on POST /api/v3/projects/:id/participants");

  const pOptOut = await req(env, "POST", `/api/v3/companies/${cmp2}/opt-out`, {
    token: partnerToken, orgId: "org_friesgo_main", memId: "mem_partner1", body: { reason: "malicious saboteur" },
  });
  assert.ok(pOptOut.status === 403 || pOptOut.status === 404, "Partner must not opt-out unowned company");

  const pGetTasks = await req(env, "GET", "/api/v3/acq/tasks", { token: partnerToken, orgId: "org_friesgo_main", memId: "mem_partner1" });
  assert.equal(pGetTasks.status, 403, "Partner must get 403 on GET /api/v3/acq/tasks");

  const pGetEff = await req(env, "GET", `/api/v3/acq/tasks/${mainTask.json.task.id}/efforts`, { token: partnerToken, orgId: "org_friesgo_main", memId: "mem_partner1" });
  assert.equal(pGetEff.status, 403, "Partner must get 403 on GET /api/v3/acq/tasks/:id/efforts");

  const pParsePaste = await req(env, "POST", "/api/v3/acq/signals/parse-paste", {
    token: partnerToken,
    orgId: "org_friesgo_main",
    memId: "mem_partner1",
    body: { raw_text: "Looking for valves contact optout@mainone.cl immediately" },
  });
  assert.equal(pParsePaste.status, 200);
  assert.equal(
    (pParsePaste.json.candidates || []).some((c) => c.advisory && c.advisory.possibleOptOutBlocked),
    false,
    "Partner parse-paste must not leak org-wide opt-out contact oracle"
  );

  const pSupport = await req(env, "POST", "/api/v3/support-requests", {
    token: partnerToken,
    orgId: "org_friesgo_main",
    memId: "mem_partner1",
    body: { request_type: "quotation", title: "Probe cmp2", company_id: cmp2 },
  });
  assert.ok(pSupport.status === 403 || pSupport.status === 404, "Partner must not attach support request to unowned company");

  // 4e. Quote & Compliance Log cross-company IDOR
  const q1 = await req(env, "POST", `/api/companies/${cmp1}/quotes`, {
    token: users.mgrToken,
    body: { quote_id: "qt_fixed_1", quote_tier: "indicative", ref_no: "REF-CMP1", payload: { fob: 1000, qty: 10 } },
  });
  assert.equal(q1.status, 201);

  const qIdor = await req(env, "POST", `/api/companies/${cmp2}/quotes`, {
    token: users.mgrToken,
    body: { quote_id: "qt_fixed_1", quote_tier: "indicative", ref_no: "HIJACKED", payload: { fob: 9999, qty: 1 } },
  });
  assert.equal(qIdor.status, 403, "Cross-company quote_id overwrite must return 403");
  const q1Row = db.raw.prepare("SELECT company_id, ref_no FROM quote_records WHERE quote_id = 'qt_fixed_1'").get();
  assert.equal(q1Row.ref_no, "REF-CMP1", "Original quote_record must remain intact");

  const cl1 = await req(env, "POST", `/api/companies/${cmp1}/compliance-logs`, {
    token: users.mgrToken,
    body: { log_id: "pcl_fixed_1", order_ref: "ORD-CMP1", decision: "review", checks: { sanctions: true } },
  });
  assert.equal(cl1.status, 201);

  const clIdor = await req(env, "POST", `/api/companies/${cmp2}/compliance-logs`, {
    token: users.mgrToken,
    body: { log_id: "pcl_fixed_1", order_ref: "HIJACKED", decision: "blocked", checks: { sanctions: false } },
  });
  assert.equal(clIdor.status, 403, "Cross-company log_id overwrite must return 403");

  // 4f. Staff cannot self-approve compliance_status; manager can
  const staffApprove = await req(env, "PATCH", `/api/companies/${cmp2}`, {
    token: users.aliceToken1,
    body: { compliance_status: "approved" },
  });
  assert.equal(staffApprove.status, 403, "staff must not approve compliance_status");

  const mgrApprove = await req(env, "PATCH", `/api/companies/${cmp2}`, {
    token: users.mgrToken,
    body: { compliance_status: "approved" },
  });
  assert.equal(mgrApprove.status, 200, "manager must be allowed to approve compliance_status");
});

// =========================================================================
// 5. P1-03: 2FA Replay Protection & Admin 2FA Rate Limiting
// =========================================================================
test("Batch 1 [P1-03]: Enforces atomic TOTP replay rejection on confirm+login & rate limits admin 2FA brute force", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);

  const boot = await req(env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss", display_name: "总负责人", password: "BossPassword123" },
  });
  assert.equal(boot.status, 201);
  const bossLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "boss", password: "BossPassword123", device_label: "Boss-Setup" },
  });
  assert.equal(bossLogin.status, 200);
  const bossToken = bossLogin.json.token;
  const setup = await req(env, "POST", "/api/auth/totp/setup", { token: bossToken });
  const bossSecret = setup.json.secretBase32;

  // Confirm once, then verify duplicate confirm is blocked (409)
  const stepCode = await generateTotpCode(bossSecret);
  const confirm = await req(env, "POST", "/api/auth/totp/confirm", {
    token: bossToken,
    body: { totp_code: stepCode },
  });
  assert.equal(confirm.status, 200);

  const dupConfirm = await req(env, "POST", "/api/auth/totp/confirm", {
    token: bossToken,
    body: { totp_code: stepCode },
  });
  assert.equal(dupConfirm.status, 409, "Duplicate /totp/confirm must return 409 TOTP_ALREADY_ENABLED");
  assert.equal(dupConfirm.json.code, "TOTP_ALREADY_ENABLED");

  // Atomic concurrent login replay: two simultaneous logins with identical live TOTP -> strictly 1 wins (200), 1 rejected (401)
  const [conc1, conc2] = await Promise.all([
    req(env, "POST", "/api/auth/login", {
      headers: { "CF-Connecting-IP": "10.0.0.2" },
      body: { login_id: "boss", password: "BossPassword123", totp_code: stepCode },
    }),
    req(env, "POST", "/api/auth/login", {
      headers: { "CF-Connecting-IP": "10.0.0.2" },
      body: { login_id: "boss", password: "BossPassword123", totp_code: stepCode },
    }),
  ]);
  assert.deepEqual([conc1.status, conc2.status].sort(), [200, 401], "Concurrent login with same TOTP must let only 1 succeed atomically");
  const replaySeq = await req(env, "POST", "/api/auth/login", {
    headers: { "CF-Connecting-IP": "10.0.0.2" },
    body: { login_id: "boss", password: "BossPassword123", totp_code: stepCode },
  });
  assert.equal(replaySeq.status, 401, "Subsequent login with already-used TOTP must return 401");
  assert.equal(replaySeq.json.code, "TOTP_REPLAY_REJECTED");

  // Same admin request replay protection (same actor + path + body + totp_code within same step)
  const adminCode = await generateTotpCode(bossSecret, Date.now() + 30000);
  // Test future-step rejection? Wait: generateTotpCode for +0ms works in current window; let's use a 1-step-ahead secret or clock?
  // Wait: verifyTotpCodeWithStep checks window +-1! So step = now + 30s IS valid in window=+1!
  const rep1 = await req(env, "POST", "/api/admin/employees", {
    token: bossToken,
    body: { login_id: "repuser1", display_name: "重放测试1", role: "staff", password: "RepPassword123", totp_code: adminCode },
  });
  assert.equal(rep1.status, 201);

  // Exact replay of an idempotent/lookup admin call (e.g., export-backup with identical body & totp_code) must fail 403 ADMIN_TOTP_REPLAYED!
  const expCode = await generateTotpCode(bossSecret, Date.now() - 30000); // window=-1, still valid!
  const exp1 = await req(env, "POST", "/api/admin/export-backup", {
    token: bossToken,
    body: { totp_code: expCode },
  });
  assert.equal(exp1.status, 200);
  const expReplay = await req(env, "POST", "/api/admin/export-backup", {
    token: bossToken,
    body: { totp_code: expCode },
  });
  assert.equal(expReplay.status, 403, "Replaying identical admin action+TOTP in same step must be blocked");
  assert.equal(expReplay.json.code, "ADMIN_TOTP_REPLAYED");

  // Admin 2FA brute-force rate limiting: 5 bad TOTP guesses -> 6th call with VALID code still returns 429!
  for (let i = 0; i < 5; i++) {
    const bad = await req(env, "POST", "/api/admin/export-backup", {
      token: bossToken,
      body: { totp_code: "000000" },
    });
    assert.equal(bad.status, 403);
  }
  const lockedOut = await req(env, "POST", "/api/admin/export-backup", {
    token: bossToken,
    body: { totp_code: boot.json.recoveryCodes ? boot.json.recoveryCodes[0] : setup.json.recoveryCodes[0] },
  });
  assert.equal(lockedOut.status, 429, "After 5 failed admin TOTP attempts, 6th must return 429 ADMIN_TOTP_RATE_LIMITED");
  assert.equal(lockedOut.json.code, "ADMIN_TOTP_RATE_LIMITED");
});
