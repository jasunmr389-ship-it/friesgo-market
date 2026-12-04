// FriesGo Global Batch 3 — End-to-End Origin Provenance & Backfill Dry-Run/Apply TDD Suite
// Strictly uses in-memory Node SQLite (0001 + 0004..0012) + real Worker fetch + static frontend checks.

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
    AUTH_PEPPER: "batch3_test_pepper_32_chars_minimum_1234",
    TOTP_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
    BOOTSTRAP_SECRET: "batch3_boot_secret_one_time_9876543210",
    OPS_SERVICE_TOKEN: "batch3_ops_service_token_secret_987654321",
    LOCK_TTL_SECONDS: "600",
    SESSION_TTL_DAYS: "30",
    ...overrides,
  };
}

async function req(env, method, pathname, { token, body, headers = {}, origin = "https://jasunmr389-ship-it.github.io" } = {}) {
  const hdrs = { ...headers };
  if (origin) hdrs.Origin = origin;
  if (token) hdrs.Authorization = `Bearer ${token}`;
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

async function setupBossAndStaff(env, db) {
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
  const recoveryCodes = setup.json.recoveryCodes;
  const confirm = await req(env, "POST", "/api/auth/totp/confirm", {
    token: bossToken,
    body: { totp_code: await generateTotpCode(setup.json.secretBase32) },
  });
  assert.equal(confirm.status, 200);

  const cStaff = await req(env, "POST", "/api/admin/employees", {
    token: bossToken,
    body: { login_id: "alice", display_name: "业务员A", role: "staff", password: "AlicePassword123", totp_code: recoveryCodes[0] },
  });
  assert.equal(cStaff.status, 201);
  const sLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "alice", password: "AlicePassword123" },
  });

  const now = new Date().toISOString();
  for (const [id, empId, role] of [
    ["mem_boss", boot.json.employee.id, "super_admin"],
    ["mem_alice", cStaff.json.employee.id, "staff"],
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
    staffId: cStaff.json.employee.id,
    staffToken: sLogin.json.token,
  };
}

// =========================================================================
// 1. sync-sources resolves real HTTP tender URLs from intel_archive_items & social_harvest_leads
// =========================================================================
test("Batch 3 [Sync-Provenance]: sync-sources stores real tender & social post HTTP URLs and surfaces origin_* in list/detail", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  const users = await setupBossAndStaff(env, db);
  const now = new Date().toISOString();
  const tenderUrl = "https://projects.worldbank.org/en/projects-operations/procurement-detail/OP00999999";
  const socialPostUrl = "https://www.linkedin.com/posts/demo-valve-rfq";

  db.raw
    .prepare(
      `INSERT INTO intel_archive_items (
         item_uid, source_key, cat, cat_label, country_en, country_cn, region,
         product_tags, title, title_cn, summary, buyer_name, buyer_key, buyer_role,
         contact_email, contact_phone, has_contact, amount, item_date, deadline,
         proc_group, source_name, source_url, products_cn, angle_cn, raw_json,
         first_seen_at, last_seen_at, seen_count
       ) VALUES (
         'item_op999', 'worldbank', 'award', '中标', 'Peru', '秘鲁', '南美',
         'valve', 'Gate Valve Supply Tender', '闸阀采购中标', 'Supply of DN200 gate valves',
         'Andes Water EPC SAC', 'bk_andes_1', 'epc_contractor', '', '', 0, '$1.2M', '2026-12-01', '',
         'Goods', 'World Bank', ?, '工业阀门', '核对DN200法兰', '{}', ?, ?, 1
       )`
    )
    .run(tenderUrl, now, now);

  db.raw
    .prepare(
      `INSERT INTO intel_buyers (
         buyer_key, buyer_name, buyer_role, country_en, country_cn, region,
         contact_email, contact_phone, has_contact, product_tags,
         project_count, award_count, design_count, latest_project_uid, latest_project_date,
         latest_project_title, latest_amount, claimed_company_id, first_seen_at, last_seen_at
       ) VALUES (
         'bk_andes_1', 'Andes Water EPC SAC', 'epc_contractor', 'Peru', '秘鲁', '南美',
         '', '', 0, 'valve', 1, 1, 0, 'item_op999', '2026-12-01',
         'Gate Valve Supply Tender', '$1.2M', '', ?, ?
       )`
    )
    .run(now, now);

  db.raw
    .prepare(
      `INSERT INTO social_harvest_leads (
         lead_uid, org_id, platform, source_mode, watchlist_handle, country_en, country_cn, lang, tier,
         product_category, product_tags, intent_grade, intent_score, author_name, author_handle, author_profile_url,
         comment_text, comment_zh, post_title, post_url, published_at, contact_phone, contact_whatsapp,
         contact_email, contact_website, has_contact, suggested_reply, feedback_status, notified_s_tier,
         first_seen_at, last_seen_at, seen_count
       ) VALUES (
         'sh_prov_1', 'org_friesgo_main', 'linkedin', 'linkedin_public_rfq', 'hl', 'UAE', '阿联酋', 'en', 'T1',
         'valve_pipe', 'valve_pipe', 'A', 92, 'Emirates Pipe EPC', 'emirates_pipe', 'https://www.linkedin.com/in/emirates-pipe',
         'Need DN300 butterfly valves CIF Jebel Ali', '急寻DN300蝶阀CIF杰贝阿里', 'Valve RFQ', ?,
         ?, '', '+971509998877', 'rfq@emiratespipe.ae', '', 1, '', '', 0, ?, ?, 1
       )`
    )
    .run(socialPostUrl, now, now, now);

  const syncRes = await req(env, "POST", "/api/companies/sync-sources", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: { include_intel: true, include_social: true },
  });
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.json.synced.intel_inserted, 1);
  assert.equal(syncRes.json.synced.social_inserted, 1);

  const list = await req(env, "GET", "/api/companies?include_counts=1", { token: users.staffToken });
  assert.equal(list.status, 200);
  assert.equal(list.json.items.length, 2);

  const intelComp = list.json.items.find((x) => x.canonical_name === "Andes Water EPC SAC");
  const socialComp = list.json.items.find((x) => x.canonical_name.includes("Emirates Pipe EPC"));
  assert.ok(intelComp && socialComp);

  assert.equal(intelComp.origin_url, tenderUrl, "Intel buyer list item must expose exact World Bank tender URL as origin_url");
  assert.equal(intelComp.origin_label, "查看标讯原文");
  assert.equal(socialComp.origin_url, socialPostUrl, "Social lead list item must expose exact post URL as origin_url");
  assert.equal(socialComp.origin_label, "查看社媒原帖");

  const metaIntel = db.raw.prepare("SELECT evidence_url FROM company_pool_meta WHERE company_id = ?").get(intelComp.id);
  const srcIntel = db.raw.prepare("SELECT source_url FROM source_evidences WHERE company_id = ?").get(intelComp.id);
  assert.equal(metaIntel.evidence_url, tenderUrl);
  assert.equal(srcIntel.source_url, tenderUrl, "source_evidences.source_url must store real tender URL, not opaque intel_buyer:*");

  const detIntel = await req(env, "GET", `/api/companies/${encodeURIComponent(intelComp.id)}`, { token: users.staffToken });
  assert.equal(detIntel.status, 200);
  assert.equal(detIntel.json.origin.origin_url, tenderUrl);
  assert.equal(detIntel.json.company.origin_url, tenderUrl);
});

// =========================================================================
// 2. Direct claims (intel_warehouse & auto_social) populate pool_meta + source_evidences
// =========================================================================
test("Batch 3 [Direct-Claim]: POST /api/intel/items/:uid/claim and /api/social-harvest/leads/:uid/claim persist origin URLs", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  const users = await setupBossAndStaff(env, db);
  const now = new Date().toISOString();
  const itemUrl = "https://www.adb.org/projects/tenders/demo-12345";
  const ytUrl = "https://www.youtube.com/watch?v=prov98765";

  db.raw
    .prepare(
      `INSERT INTO intel_archive_items (
         item_uid, source_key, cat, cat_label, country_en, country_cn, region,
         product_tags, title, title_cn, summary, buyer_name, buyer_key, buyer_role,
         contact_email, contact_phone, has_contact, amount, item_date, deadline,
         proc_group, source_name, source_url, products_cn, angle_cn, raw_json,
         first_seen_at, last_seen_at, seen_count
       ) VALUES (
         'item_claim_1', 'adb', 'tender', '招标', 'Vietnam', '越南', '东南亚',
         'pump', 'Municipal Pump Station', '市政泵站招标', 'Horizontal pumps',
         'Hanoi Water Authority', 'bk_hanoi_1', 'utility_owner', '', '', 0, '$2M', '2026-12-01', '',
         'Goods', 'ADB', ?, '工业水泵', '核对扬程', '{}', ?, ?, 1
       )`
    )
    .run(itemUrl, now, now);

  db.raw
    .prepare(
      `INSERT INTO social_harvest_leads (
         lead_uid, org_id, platform, source_mode, watchlist_handle, country_en, country_cn, lang, tier,
         product_category, product_tags, intent_grade, intent_score, author_name, author_handle, author_profile_url,
         comment_text, comment_zh, post_title, post_url, published_at, contact_phone, contact_whatsapp,
         contact_email, contact_website, has_contact, suggested_reply, feedback_status, notified_s_tier,
         first_seen_at, last_seen_at, seen_count
       ) VALUES (
         'sh_claim_1', 'org_friesgo_main', 'youtube', 'keyword_discovery', 'yt_hl', 'Egypt', '埃及', 'ar', 'T1',
         'valve_pipe', 'valve_pipe', 'A', 88, 'Cairo Flow Contracting', 'cairo_flow', 'https://www.youtube.com/@cairo_flow',
         'Price for DN150 check valve?', 'DN150止回阀多少钱', 'Valve Video', ?,
         ?, '', '+201001234567', '', '', 1, '', '', 0, ?, ?, 1
       )`
    )
    .run(ytUrl, now, now, now);

  const c1 = await req(env, "POST", "/api/intel/items/item_claim_1/claim", { token: users.staffToken, body: {} });
  assert.equal(c1.status, 201);
  const det1 = await req(env, "GET", `/api/companies/${encodeURIComponent(c1.json.companyId)}`, { token: users.staffToken });
  assert.equal(det1.status, 200);
  assert.equal(det1.json.origin.origin_url, itemUrl);
  assert.equal(det1.json.pool_meta?.evidence_url, itemUrl);

  const c2 = await req(env, "POST", "/api/social-harvest/leads/sh_claim_1/claim", { token: users.staffToken, body: {} });
  assert.equal(c2.status, 201);
  const det2 = await req(env, "GET", `/api/companies/${encodeURIComponent(c2.json.companyId)}`, { token: users.staffToken });
  assert.equal(det2.status, 200);
  assert.equal(det2.json.origin.origin_url, ytUrl);
  assert.equal(det2.json.pool_meta?.evidence_url, ytUrl);
});

// =========================================================================
// 3. Backfill Preview (dry_run: true), Upgrade Homepage, Idempotency & RBAC/XSS Guards
// =========================================================================
test("Batch 3 [Backfill-Preview]: Safe dry-run preview, RBAC 403 for staff, homepage upgrade & idempotent apply", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  const users = await setupBossAndStaff(env, db);
  const now = new Date().toISOString();

  const urlMissing = "https://projects.worldbank.org/en/projects-operations/procurement-detail/OP00111111";
  const urlHome = "https://projects.worldbank.org/en/projects-operations/procurement-detail/OP00222222";
  const urlGood = "https://www.linkedin.com/posts/already-good";

  db.raw.exec("BEGIN IMMEDIATE");
  const insComp = db.raw.prepare(
    `INSERT INTO companies (id, org_id, canonical_name, norm_name, country_en, website, website_domain, pool_stage, note, created_by, updated_by, created_at, updated_at)
     VALUES (?, 'org_friesgo_main', ?, ?, 'Portugal', ?, ?, 'verified_pool', ?, ?, ?, ?, ?)`
  );
  insComp.run("cmp_leg_missing", "Legacy Missing EPC", "legacy missing epc", "", "", "[商机总库自动汇入]", users.bossId, users.bossId, now, now);
  insComp.run("cmp_leg_home", "Legacy Homepage EPC", "legacy homepage epc", "https://outlook.pt", "outlook.pt", "[商机总库自动汇入]", users.bossId, users.bossId, now, now);
  insComp.run("cmp_leg_ok", "Legacy LinkedIn Buyer", "legacy linkedin buyer", urlGood, "", "[社媒热盘]", users.bossId, users.bossId, now, now);
  insComp.run("cmp_leg_none", "Legacy Manual Unrecoverable", "legacy manual unrecoverable", "", "", "恶意见习链接 javascript:alert(1) 无原文", users.bossId, users.bossId, now, now);

  const insMeta = db.raw.prepare(
    `INSERT INTO company_pool_meta (company_id, org_id, source_channel, source_ref_id, evidence_url, created_at, updated_at)
     VALUES (?, 'org_friesgo_main', ?, ?, ?, ?, ?)`
  );
  insMeta.run("cmp_leg_missing", "intel_buyer", "bk_leg_1", "", now, now);
  insMeta.run("cmp_leg_home", "intel_buyer", "bk_leg_2", "https://outlook.pt", now, now);
  insMeta.run("cmp_leg_ok", "social_linkedin", "sh_leg_ok", urlGood, now, now);
  insMeta.run("cmp_leg_none", "manual", "", "", now, now);

  db.raw
    .prepare(
      `INSERT INTO source_evidences (id, company_id, field_scope, source_type, source_url, license_class, verified_by, verified_at, created_at)
       VALUES ('src_leg_1', 'cmp_leg_missing', 'company', 'worldbank', 'intel_buyer:bk_leg_1', 'independent', ?, ?, ?)`
    )
    .run(users.bossId, now, now);

  const insItem = db.raw.prepare(
    `INSERT INTO intel_archive_items (
       item_uid, source_key, cat, title, buyer_name, buyer_key, source_url, first_seen_at, last_seen_at
     ) VALUES (?, 'worldbank', 'award', ?, ?, ?, ?, ?, ?)`
  );
  insItem.run("ia_leg_1", "Legacy Missing Tender", "Legacy Missing EPC", "bk_leg_1", urlMissing, now, now);
  insItem.run("ia_leg_2", "Legacy Home Tender", "Legacy Homepage EPC", "bk_leg_2", urlHome, now, now);

  const insBuyer = db.raw.prepare(
    `INSERT INTO intel_buyers (buyer_key, buyer_name, latest_project_uid, claimed_company_id, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  insBuyer.run("bk_leg_1", "Legacy Missing EPC", "ia_leg_1", "cmp_leg_missing", now, now);
  insBuyer.run("bk_leg_2", "Legacy Homepage EPC", "ia_leg_2", "cmp_leg_home", now, now);
  db.raw.exec("COMMIT");

  // 3a. Staff role MUST receive 403
  const staffDeny = await req(env, "POST", "/api/companies/backfill-provenance", {
    token: users.staffToken,
    body: { dry_run: true },
  });
  assert.equal(staffDeny.status, 403, "Only super_admin / ops token may call backfill-provenance");

  // 3b. Dry-run preview (default dry_run: true) performs ZERO DB writes
  const preview = await req(env, "POST", "/api/companies/backfill-provenance", {
    token: users.bossToken,
    body: {},
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.json.dry_run, true);
  assert.equal(preview.json.summary.total_scanned, 4);
  assert.equal(preview.json.summary.can_fill_missing, 1);
  assert.equal(preview.json.summary.can_upgrade_homepage, 1);
  assert.equal(preview.json.summary.already_has_origin, 1);
  assert.equal(preview.json.summary.unrecoverable, 1);
  assert.equal(preview.json.updated_count, 0);

  const beforeMeta = db.raw.prepare("SELECT evidence_url FROM company_pool_meta WHERE company_id = 'cmp_leg_missing'").get();
  assert.equal(beforeMeta.evidence_url, "", "dry_run preview must not mutate DB");

  // 3c. Apply backfill
  const applyRes = await req(env, "POST", "/api/companies/backfill-provenance", {
    token: users.bossToken,
    body: { dry_run: false, upgrade_homepage: true },
  });
  assert.equal(applyRes.status, 200);
  assert.equal(applyRes.json.dry_run, false);
  assert.equal(applyRes.json.updated_count, 2);

  const m1 = db.raw.prepare("SELECT evidence_url FROM company_pool_meta WHERE company_id = 'cmp_leg_missing'").get();
  const m2 = db.raw.prepare("SELECT evidence_url FROM company_pool_meta WHERE company_id = 'cmp_leg_home'").get();
  const s1 = db.raw.prepare("SELECT source_url FROM source_evidences WHERE company_id = 'cmp_leg_missing' AND source_url LIKE 'http%'").get();
  const detNone = await req(env, "GET", "/api/companies/cmp_leg_none", { token: users.staffToken });
  assert.equal(m1.evidence_url, urlMissing);
  assert.equal(s1?.source_url, urlMissing);
  assert.equal(m2.evidence_url, urlHome);
  assert.equal(detNone.json.origin.origin_url, "", "javascript: URLs in note must never be surfaced as origin_url");

  // 3d. Idempotent second apply updates 0 rows
  const applyAgain = await req(env, "POST", "/api/companies/backfill-provenance", {
    token: users.bossToken,
    body: { dry_run: false, upgrade_homepage: true },
  });
  assert.equal(applyAgain.status, 200);
  assert.equal(applyAgain.json.updated_count, 0, "Repeated apply must be strictly idempotent");
});

// =========================================================================
// 4. Frontend detail & API client static wiring checks
// =========================================================================
test("Batch 3 [Frontend-Detail]: fg-cloud-ui.js renders clickable origin_url via safeHref & fg-cloud.js exports backfillProvenance", () => {
  const cloudJs = fs.readFileSync(path.join(ROOT, "js/fg-cloud.js"), "utf8");
  const cloudUiJs = fs.readFileSync(path.join(ROOT, "js/fg-cloud-ui.js"), "utf8");
  assert.ok(cloudJs.includes("backfillProvenance"), "fg-cloud.js must expose backfillProvenance");
  assert.ok(cloudUiJs.includes("origin_url") && cloudUiJs.includes("safeHref"), "fg-cloud-ui.js detail must safely render origin_url via safeHref");
});
