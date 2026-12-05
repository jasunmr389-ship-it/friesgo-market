#!/usr/bin/env node
"use strict";
// FriesGo Global V6.0 Unified Engineering Upgrade Verification Suite:
// 1. Additive 0012_v6_unified_pool_and_triage.sql migration & dynamic schemaVersion=12 / version=v6.0
// 2. Unified Customer Pool Backfill & Idempotent Sync (POST /api/companies/sync-sources) + phone_last9 dedup
// 3. Inline 1-Click Triage (POST /api/companies/:id/triage), Plan B +90d wake, Direct Peer -> social_negative_rules feedback & 5-bucket counts
// 4. Full V7..V12 Logical Backup & Roundtrip Restore (including composite PK social_reply_variants & company_pool_meta)
// 5. Universal 9-Product Playbook Engine (js/fg-playbooks-v6.js): Physical Gate, 3-Class Peer Filter, Belarus/Russia Compliance,
//    HBBV <-> Danfoss/IMI TA Cross-Ref & EN 558-1 DN200 compact warning, Chrome Webmail (zero mailto & zero Telegram), Landed-Cost & Boss 6-KPI Board
// 6. Python Harvester V6.0 gates (TikTok short inquiry boost, retail hardware veto, radar news spam shield)
// 7. Static/PWA/Cron invariants: SW Network-First for /data/*, zero href="mailto:", index.html < 320 KB, Cron 06:30/07:50/08:00 & */6 social dispatch

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");

function createD1Adapter(sqliteDb) {
  function makeStmt(sql, boundArgs = []) {
    return {
      bind(...args) {
        return makeStmt(sql, args);
      },
      async first(col) {
        const row = sqliteDb.prepare(sql).get(...boundArgs);
        if (!row) return null;
        return col ? row[col] : { ...row };
      },
      async all() {
        const results = sqliteDb.prepare(sql).all(...boundArgs).map((r) => ({ ...r }));
        return { results, success: true };
      },
      async run() {
        const info = sqliteDb.prepare(sql).run(...boundArgs);
        return {
          success: true,
          meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) },
        };
      },
    };
  }
  return {
    prepare(sql) {
      return makeStmt(sql);
    },
    async batch(stmts) {
      sqliteDb.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        sqliteDb.exec("COMMIT");
        return out;
      } catch (err) {
        sqliteDb.exec("ROLLBACK");
        throw err;
      }
    },
  };
}

function createV12Db() {
  const raw = new DatabaseSync(":memory:");
  const migrations = [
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
  for (const file of migrations) {
    raw.exec(fs.readFileSync(path.join(ROOT, "workers/friesgo-api/migrations", file), "utf8"));
  }
  return { raw, db: createD1Adapter(raw) };
}

async function callApi(worker, env, method, pathname, { token, headers = {}, body } = {}) {
  const reqHeaders = new Headers(headers);
  if (token) reqHeaders.set("Authorization", `Bearer ${token}`);
  if (body !== undefined && !reqHeaders.has("Content-Type")) {
    reqHeaders.set("Content-Type", "application/json");
  }
  const req = new Request(`https://api.test${pathname}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  const res = await worker.fetch(req, env);
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

(async () => {
  console.log("=== FriesGo Global V6.0 Unified Engineering Upgrade Verification Suite ===");

  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const worker = workerMod.default;

  const { raw, db } = createV12Db();
  const env = {
    DB: db,
    AUTH_PEPPER: "v6_test_pepper_secure_2026",
    TOTP_ENC_KEY: crypto.randomBytes(32).toString("base64"),
    BOOTSTRAP_SECRET: "v6_boot_secret_2026",
    OPS_SERVICE_TOKEN: "v6_ops_token_secret_2026",
    V3_SLICE1_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    ENVIRONMENT: "test",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
  };

  // V6.0-1: Health check reports schemaVersion=12 and version=v6.0
  const health = await callApi(worker, env, "GET", "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.schemaVersion, 12, "0012 migration must report schemaVersion=12");
  assert.equal(health.data.version, "v6.0", "0012 + V3 enabled must report version=v6.0");
  assert.equal(health.data.schemaReady, true);
  console.log("  PASS V6.0-1: 0012 additive migration & dynamic schemaVersion=12 / version=v6.0 verified");

  // Bootstrap super_admin + TOTP
  const boot = await callApi(worker, env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "admin_v6", display_name: "Boss V6", password: "StrongPassword#2026!" },
  });
  assert.equal(boot.status, 201);
  const loginRes = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "admin_v6", password: "StrongPassword#2026!" },
  });
  assert.equal(loginRes.status, 200);
  const adminTok = loginRes.data.token;
  const totpSetup = await callApi(worker, env, "POST", "/api/auth/totp/setup", { token: adminTok });
  const totpConfirm = await callApi(worker, env, "POST", "/api/auth/totp/confirm", {
    token: adminTok,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });
  assert.equal(totpConfirm.status, 200);
  const recoveryCodes = totpSetup.data.recoveryCodes || [];
  assert.ok(recoveryCodes.length >= 4);

  // V6.0-2: Seed intel_buyers + social_harvest_leads + composite-PK social_reply_variants -> Sync to Unified Pool
  const now = new Date().toISOString();
  raw.prepare(
    `INSERT INTO intel_buyers (buyer_key, buyer_name, buyer_role, country_en, country_cn, region, contact_email, contact_phone, has_contact, product_tags, project_count, award_count, design_count, latest_project_uid, latest_project_date, latest_project_title, latest_amount, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run("bk_kz_1", "TOO KazTeploSkid", "epc_contractor", "Kazakhstan", "哈萨克斯坦", "中亚", "tender@kazteplo.kz", "+7 701 555-88-99", 1, "heating,valve", 3, 2, 0, "it1", "2026-12-01", "Astana BTP District Heating Retrofit", "$4.2M", now, now);

  raw.prepare(
    `INSERT INTO intel_buyers (buyer_key, buyer_name, buyer_role, country_en, country_cn, region, contact_email, contact_phone, has_contact, product_tags, project_count, award_count, design_count, latest_project_uid, latest_project_date, latest_project_title, latest_amount, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run("bk_by_1", "MinskTeploEnergo OAO", "project_owner", "Belarus", "白俄罗斯", "东欧", "zakup@minskteplo.by", "+375 29 333 22 11", 1, "heating", 2, 1, 0, "it2", "2026-12-02", "Minsk Heating Pipe Upgrade", "$2.1M", now, now);

  raw.prepare(
    `INSERT INTO intel_buyers (buyer_key, buyer_name, buyer_role, country_en, country_cn, region, contact_email, contact_phone, has_contact, product_tags, project_count, award_count, design_count, latest_project_uid, latest_project_date, latest_project_title, latest_amount, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run("bk_ru_1", "MosValveSanctioned", "epc_contractor", "Russia", "俄罗斯", "东欧", "info@mosvalve.ru", "+7 495 111 22 33", 1, "valve", 1, 0, 0, "it3", "2026-12-02", "Blocked RU Project", "$1M", now, now);

  raw.prepare(
    `INSERT INTO social_harvest_leads (lead_uid, org_id, platform, source_mode, country_en, country_cn, lang, tier, product_category, product_tags, intent_grade, intent_score, author_name, author_handle, comment_text, post_title, post_url, contact_whatsapp, has_contact, first_seen_at, last_seen_at)
     VALUES (?, 'org_friesgo_main', 'tiktok', 'keyword_discovery', 'Indonesia', '印度尼西亚', 'id', 'T1', 'valve_pipe', 'valve_pipe', 'A', 86, 'CV Karya MEP', '@karyamep', 'berapa harga DN150 PN16?', 'HDPE Valve Factory', 'https://tiktok.com/@x/video/1', '+62 812 9988 7766', 1, ?, ?)`
  ).run("sh_tt_1", now, now);

  raw.prepare(
    `INSERT INTO social_reply_variants (org_id, lang, variant_key, impressions, copy_clicks, wa_clicks, claimed_count, replied_count, win_score, updated_at)
     VALUES ('org_friesgo_main', 'en', 'v6_track2_pain', 12, 5, 3, 2, 1, 2.4, ?)`
  ).run(now);

  // Sync via OPS token (run 1)
  const sync1 = await callApi(worker, env, "POST", "/api/companies/sync-sources", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: { include_intel: true, include_social: true },
  });
  assert.equal(sync1.status, 200);
  assert.equal(sync1.data.synced.intel_inserted, 3);
  assert.equal(sync1.data.synced.social_inserted, 1);
  assert.equal(sync1.data.synced.total_companies_now, 4);

  // Sync via Bearer token (run 2 -> strictly idempotent, 0 new inserts!)
  const sync2 = await callApi(worker, env, "POST", "/api/companies/sync-sources", {
    token: adminTok,
    body: { include_intel: true, include_social: true },
  });
  assert.equal(sync2.status, 200);
  assert.equal(sync2.data.synced.intel_inserted, 0);
  assert.equal(sync2.data.synced.social_inserted, 0);
  assert.equal(sync2.data.synced.total_companies_now, 4);

  // Verify Belarus gets compliance_status=review and Russia gets compliance_status=blocked
  const listAll = await callApi(worker, env, "GET", "/api/companies?include_counts=1&limit=50", { token: adminTok });
  assert.equal(listAll.status, 200);
  assert.equal(listAll.data.total, 4);
  assert.equal(listAll.data.bucketCounts.total, 4);
  const byRow = listAll.data.items.find((x) => x.country_en === "Belarus");
  const ruRow = listAll.data.items.find((x) => x.country_en === "Russia");
  const kzRow = listAll.data.items.find((x) => x.country_en === "Kazakhstan");
  assert.equal(byRow.compliance_status, "review", "Belarus must be marked review for local-currency compliance");
  assert.equal(ruRow.compliance_status, "blocked", "Russia must be strictly blocked");
  assert.equal(kzRow.pool_meta.phone_last9, "015558899", "Phone last 9 digits must be normalized (+77015558899 -> 015558899)");

  // Verify cross-format phone_last9 dedup catches 8 (701) 555 88 99!
  const dedup = await callApi(worker, env, "POST", "/api/companies/dedupe-batch", {
    token: adminTok,
    body: { items: [{ canonical_name: "Another Kaz Subsidiary", country_en: "Kazakhstan", phone: "8 (701) 555 88 99" }] },
  });
  assert.equal(dedup.status, 200);
  assert.equal(dedup.data.results[0].status, "suspect_duplicate", "Cross-format phone_last9 duplicate must be flagged");
  console.log("  PASS V6.0-2: Unified pool idempotent sync, Belarus review / Russia block, and cross-format phone_last9 dedup verified");

  // V6.0-3: Inline 1-Click Triage (interested -> plan_b -> direct_peer -> negative rule feedback)
  const trInt = await callApi(worker, env, "POST", `/api/companies/${kzRow.id}/triage`, {
    token: adminTok,
    body: { action: "interested", reason: "Asked for DN150 SPF45 quote" },
  });
  assert.equal(trInt.status, 200);
  assert.equal(trInt.data.company.stage, "有意向");
  assert.equal(trInt.data.company.pool_stage, "active");

  const trPlanB = await callApi(worker, env, "POST", `/api/companies/${byRow.id}/triage`, {
    token: adminTok,
    body: { action: "plan_b", reason: "Has European stock now, revisit next quarter" },
  });
  assert.equal(trPlanB.status, 200);
  assert.equal(trPlanB.data.company.stage, "Plan B 备选");
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(trPlanB.data.pool_meta.plan_b_wake_at), "Plan B must set +90d wake date");

  const ttRow = listAll.data.items.find((x) => x.country_en === "Indonesia");
  const trPeer = await callApi(worker, env, "POST", `/api/companies/${ttRow.id}/triage`, {
    token: adminTok,
    body: { action: "direct_peer", reason: "Verified competing valve factory" },
  });
  assert.equal(trPeer.status, 200);
  assert.equal(trPeer.data.pool_meta.peer_class, "direct_peer");
  assert.equal(trPeer.data.company.opt_out_status, "marketing_blocked");
  assert.equal(trPeer.data.negative_rule_added, true, "Direct peer triage must auto-feed social_negative_rules");

  const planBList = await callApi(worker, env, "GET", "/api/companies?bucket=plan_b&include_counts=1", { token: adminTok });
  assert.equal(planBList.data.total, 1);
  assert.equal(planBList.data.bucketCounts.plan_b, 1);
  assert.equal(planBList.data.bucketCounts.peer, 1);
  console.log("  PASS V6.0-3: Inline 1-click triage, Plan B +90d bucket, Direct Peer negative-rule feedback & bucketCounts verified");

  // V6.0-4: Full V7..V12 Backup & Roundtrip Restore (including composite-PK social_reply_variants & company_pool_meta)
  const exp = await callApi(worker, env, "POST", "/api/admin/export-backup", {
    token: adminTok,
    body: { totp_code: recoveryCodes[0] },
  });
  assert.equal(exp.status, 200);
  assert.equal(exp.data.schemaVersion, 12);
  assert.equal(exp.data.backupVersion, "v6.0-full-backup-12");
  assert.equal(exp.data.counts.intel_buyers, 3);
  assert.equal(exp.data.counts.social_harvest_leads, 1);
  assert.equal(exp.data.counts.company_pool_meta, 4);
  assert.equal(exp.data.counts.social_reply_variants, 1);
  assert.ok(exp.data.counts.social_negative_rules >= 1);

  const rst = await callApi(worker, env, "POST", "/api/admin/restore-backup", {
    token: adminTok,
    body: {
      totp_code: recoveryCodes[1],
      confirmPhrase: "RESTORE_CONFIRM",
      counts: exp.data.counts,
      snapshotSha256: exp.data.snapshotSha256,
      tables: exp.data.tables,
    },
  });
  assert.equal(rst.status, 200, `Restore failed: ${JSON.stringify(rst.data)}`);
  assert.equal(rst.data.reconciled, true);
  assert.equal(rst.data.restoredCounts.company_pool_meta, 4);
  assert.equal(rst.data.restoredCounts.social_reply_variants, 1);

  const postVer = await callApi(worker, env, "POST", "/api/admin/post-restore-verify", {
    token: adminTok,
    body: { totp_code: recoveryCodes[2], expectedJobId: rst.data.jobId, expectedSnapshotSha256: exp.data.snapshotSha256 },
  });
  assert.equal(postVer.status, 200);
  assert.equal(postVer.data.report.restoreFreezeCleared, true);
  console.log("  PASS V6.0-4: Full V7..V12 backup & roundtrip restore (incl. composite PK social_reply_variants & company_pool_meta) verified");

  // V6.0-5: Universal 9-Product Playbooks, HBBV Cross-Ref, Webmail Zero-Telegram, Landed-Cost & Boss 6-KPI
  require(path.join(ROOT, "js/fg-playbooks-v6.js"));
  const pb = globalThis.FG_PLAYBOOKS_V6;
  assert.equal(pb.listPlaybooks().length, 9, "Must cover all 9 product lines");
  for (const key of ["all", "valve_balance", "valve_pump", "xps_board", "steel_fastener", "cable_power", "machinery", "mining", "agri"]) {
    const p = pb.getPlaybook(key);
    assert.ok(p.hostFactories.length >= 2 && p.competitorSkus.length >= 2 && p.siteHashtags.length >= 4, `Playbook ${key} incomplete`);
  }
  assert.equal(pb.evaluatePhysicalGate("Продажа сантехника Valtec 1/2\"", "valve_balance").grade, "retail_reject");
  assert.equal(pb.evaluatePhysicalGate("Монтаж БТП и ИТП, Danfoss MSV-F2 DN150 PN16", "valve_balance").grade, "industrial");
  assert.equal(pb.evaluatePhysicalGate("300 kPa cold storage XPS insulation 40HQ", "xps_board").grade, "industrial");
  assert.equal(pb.checkComplianceV6("Belarus", "Minsk BTP", "").level, "amber");
  assert.equal(pb.checkComplianceV6("Russia", "Moscow", "").level, "red");
  assert.equal(pb.checkComplianceV6("Kazakhstan", "mail@factory.ru", "").russiaReexportRisk, "suspect");

  const xref = pb.lookupValveCrossRef("MSV-F2 DN200");
  assert.equal(xref.series[0].hbbv, "SPF45");
  assert.equal(xref.lengthRow.hbbv, 495);
  assert.equal(xref.lengthRow.dropIn, false, "DN200 must honestly flag compact 495mm vs 600mm");
  assert.equal(pb.lookupValveCrossRef("DN150").lengthRow.hbbv, 480);
  assert.equal(pb.lookupValveCrossRef("DN150").lengthRow.dropIn, true);

  const wmUrl = pb.buildChromeWebmailUrl("gmail", {
    to: "buyer@kazteplo.kz",
    subject: "HBBV Technical Match",
    body: "Hello,\nLine 1\nTelegram: @should_be_stripped\nhttps://t.me/also_stripped\nBest regards",
  });
  assert.ok(wmUrl.startsWith("https://mail.google.com/mail/"), "Must use Chrome Webmail URL, never mailto:");
  assert.ok(!/telegram|t\.me/i.test(decodeURIComponent(wmUrl)), "Formal webmail body must strip Telegram");

  const lcPass = pb.evaluateLandedCostCheck({ landedUsd: 40, distributorMarginPct: 25, competitorLocalUsd: 60 });
  assert.equal(lcPass.pass, true);
  const lcFail = pb.evaluateLandedCostCheck({ landedUsd: 55, distributorMarginPct: 25, competitorLocalUsd: 60 });
  assert.equal(lcFail.pass, false);

  const kpi = pb.computeBossSixKpis([
    { country_en: "Kazakhstan", stage: "有意向" },
    { country_en: "Kazakhstan", stage: "已报价" },
    { country_en: "UAE", stage: "同行过滤", pool_meta: { peer_class: "direct_peer" } },
  ]);
  assert.equal(kpi.peerAlert, true, "Peer rate 33.3% > 5% must trigger yellow alert");
  console.log("  PASS V6.0-5: Universal 9-product playbooks, HBBV cross-ref, zero-Telegram webmail, landed-cost & Boss 6-KPI verified");

  // V6.0-6: Python Harvester V6.0 Gates & Radar Noise Filter
  const pyOut = execFileSync(
    "python3",
    [
      "-c",
      `
import scripts.harvest_social as hs, scripts.fetch_radar as fr
# TikTok short inquiry boost
tt = hs.rule_score_comment({"platform": "tiktok", "commentText": "berapa?", "postTitle": "Industrial Valve DN150 PN16 Factory", "countryHint": "Indonesia"})
assert tt and tt["intentGrade"] in ("A", "B"), f"TikTok short inquiry should promote to A/B, got {tt}"
# Physical-grade retail veto
ret = hs.rule_score_comment({"platform": "youtube", "commentText": "Where to buy kitchen faucet for my bathroom sink?", "postTitle": "Home Plumbing"})
assert ret and ret["intentGrade"] == "C", f"Retail hardware should drop to C, got {ret}"
# Radar spam shield
assert fr.NEWS_SPAM_PAT.search("证券之星：某阀门板块异动"), "Must block 证券之星"
assert fr.NEWS_SPAM_PAT.search("خبرگزاری مهر گزارش داد"), "Must block Farsi spam"
print("PY_V6_GATES_OK")
      `,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.ok(pyOut.includes("PY_V6_GATES_OK"));
  console.log("  PASS V6.0-6: Python TikTok short-inquiry boost, Physical-Grade retail veto & radar spam shield verified");

  // V6.0-7: Static/PWA/Cron Invariants
  const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const swJs = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const fgAutoSocialJs = fs.readFileSync(path.join(ROOT, "js/fg-auto-social.js"), "utf8");
  const fgV6HubJs = fs.readFileSync(path.join(ROOT, "js/fg-v6-crm-hub.js"), "utf8");
  const cronJs = fs.readFileSync(path.join(ROOT, "workers/friesgo-cron-dispatcher/src/index.js"), "utf8");
  const cronToml = fs.readFileSync(path.join(ROOT, "workers/friesgo-cron-dispatcher/wrangler.example.toml"), "utf8");
  assert.ok(Buffer.byteLength(indexHtml, "utf8") < 320 * 1024, "index.html must stay < 320 KB");
  assert.ok(!/href=["']mailto:/i.test(indexHtml), "index.html must contain zero mailto: hrefs");
  assert.ok(/friesgo-shell-v(?:6|7)\./.test(swJs) && swJs.includes("fg-playbooks-v6.js"), "sw.js must precache V6+/V7 modules");
  assert.ok(swJs.includes("isLiveData") && swJs.includes("Network-First"), "sw.js must use Network-First for /data/* live feeds");
  assert.ok(fgAutoSocialJs.includes("telegram") && fgAutoSocialJs.includes("linkedin"), "fg-auto-social.js must expose Telegram & LinkedIn filters");
  assert.ok(fgV6HubJs.includes("social_telegram") && fgV6HubJs.includes("social_linkedin") && fgV6HubJs.includes("social_kept_hot_inbox"), "fg-v6-crm-hub.js must expose Telegram/LinkedIn filters & hot-inbox feedback");
  assert.ok(cronToml.includes("0,30 22 * * *") && cronToml.includes("25,35,50 23 * * *") && cronToml.includes("15 */6 * * *"), "Cron must schedule 4 compact triggers covering 06:00/06:30, 07:25/07:35/07:50, 08:00 and */6 social dispatch");
  assert.ok(cronJs.includes("social-auto-harvest.yml") && cronJs.includes("dispatchGithubWorkflow"), "Cron dispatcher must dispatch social-auto-harvest.yml");
  console.log("  PASS V6.0-7: PWA Network-First data cache, index.html < 320KB, zero mailto:, and Cron self-heal/social dispatch verified");

  // V6.1-1: Cold/Hot Social Sync Isolation, Honest email_verify_level & Telegram Platform Ingest
  const tgIngest = await callApi(worker, env, "POST", "/api/internal/social-harvest/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": env.ENVIRONMENT },
    body: {
      leads: [
        {
          leadUid: "sh_tg_cold_1",
          platform: "telegram",
          sourceMode: "comment_only",
          countryEn: "Kazakhstan",
          countryCn: "哈萨克斯坦",
          lang: "ru",
          tier: "T1",
          productCategory: "valve_pipe",
          intentGrade: "A",
          intentScore: 84,
          authorName: "@cold_handle_only",
          authorHandle: "cold_handle_only",
          commentText: "Цена на задвижки DN150?",
          postTitle: "TG Handle Only",
          postUrl: "https://t.me/s/tender_kz/999",
        },
        {
          leadUid: "sh_ig_ent_1",
          platform: "instagram",
          sourceMode: "ig_contractor_profile",
          countryEn: "United Arab Emirates",
          countryCn: "阿联酋",
          lang: "en",
          tier: "T1",
          productCategory: "valve_pipe",
          intentGrade: "B",
          intentScore: 74,
          authorName: "Gulf District Cooling MEP",
          authorHandle: "gulf_mep_dubai",
          commentText: "[IG工地工程商/发帖主体 #districtcooling] Installing DN200 PN16 balancing valves",
          postTitle: "[IG工地实拍 #districtcooling] Chiller plant",
          postUrl: "https://www.instagram.com/p/test123/",
          contactEmail: "bids@gulfmep-example.ae",
          emailMxValid: true,
        },
      ],
      run: { triggerSource: "test", tierScope: "T1", platforms: ["telegram", "instagram"], scannedComments: 2, estApifyUsd: 0.03, status: "ok" },
    },
  });
  assert.equal(tgIngest.status, 200, "Telegram & IG entity ingest must succeed");

  const syncV61 = await callApi(worker, env, "POST", "/api/companies/sync-sources", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: { include_intel: false, include_social: true },
  });
  assert.equal(syncV61.status, 200);
  assert.equal(syncV61.data.synced.social_kept_hot_inbox, 1, "Handle-only social lead without contact/entity must stay in hot inbox");
  assert.equal(syncV61.data.synced.social_inserted, 1, "IG contractor profile entity lead must sync into companies");

  const coldCompany = raw.prepare("SELECT id FROM companies WHERE canonical_name LIKE '%cold_handle_only%'").get();
  assert.equal(coldCompany, undefined, "Handle-only social lead must NOT pollute companies table");
  const igCt = raw.prepare("SELECT email_verify_level, verified_at FROM company_contacts WHERE email = 'bids@gulfmep-example.ae'").get();
  assert.equal(igCt.email_verify_level, "mx_ok", "MX-verified social email must store mx_ok, never hardcoded verified");

  // Also test guessed email level when emailMxValid is false/absent
  await callApi(worker, env, "POST", "/api/internal/social-harvest/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": env.ENVIRONMENT },
    body: {
      leads: [
        {
          leadUid: "sh_li_rfq_1",
          platform: "linkedin",
          sourceMode: "linkedin_public_rfq",
          countryEn: "Saudi Arabia",
          countryCn: "沙特阿拉伯",
          lang: "en",
          tier: "T1",
          productCategory: "building_materials",
          intentGrade: "A",
          intentScore: 86,
          authorName: "Riyadh MEP Procurement",
          authorHandle: "riyadh_mep",
          commentText: "RFQ for 5000 sqm XPS insulation board in Riyadh",
          postTitle: "[LinkedIn RFQ] Riyadh MEP",
          postUrl: "https://www.linkedin.com/posts/test-rfq",
          contactEmail: "info@riyadh-mep-example.sa",
          emailMxValid: false,
        },
      ],
      run: { triggerSource: "test", tierScope: "T1", platforms: ["linkedin"], scannedComments: 1, estApifyUsd: 0.0, status: "ok" },
    },
  });
  const syncV61b = await callApi(worker, env, "POST", "/api/companies/sync-sources", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: { include_intel: false, include_social: true },
  });
  assert.equal(syncV61b.data.synced.social_inserted, 1);
  const liCt = raw.prepare("SELECT email_verify_level, verified_at FROM company_contacts WHERE email = 'info@riyadh-mep-example.sa'").get();
  assert.equal(liCt.email_verify_level, "guessed", "Unverified social email must store guessed, never hardcoded verified");
  assert.equal(liCt.verified_at, null);
  console.log("  PASS V6.1-1: Social Cold/Hot isolation, honest email_verify_level & Telegram/LinkedIn/IG entity ingest verified");

  // V6.1-2: Python V6.1 Harvester Enhancements (Zero-quota YouTube RSS, China peer veto, Reddit 12-sub + XPS classification, IG/FB/TG/LI scoring)
  const pyV61 = execFileSync(
    "python3",
    [
      "-c",
      `
import inspect
import scripts.harvest_social as hs
yt_src = inspect.getsource(hs.harvest_youtube_free)
assert "youtube/v3/search" not in inspect.getsource(hs.fetch_youtube_channel_videos_zero_quota), "Watchlist fetcher must never call search.list"
assert "fetch_youtube_channel_videos_zero_quota" in yt_src, "harvest_youtube_free must use zero-quota watchlist fetcher"
assert hs.is_chinese_factory_peer("Made in China Wenzhou Valve Co., Ltd WeChat: abc", "wenzhou_valve"), "Must filter Chinese factory peer"
assert not hs.is_chinese_factory_peer("TOO KazTeploSkid looking for DN150 PN16 balancing valve RFQ in Astana", "kazteplo"), "Must keep real local buyer"
assert "CommercialHVAC" in hs.REDDIT_INDUSTRIAL_SUB_LIST and "buildingscience" in hs.REDDIT_INDUSTRIAL_SUB_LIST and "Plumbing" not in hs.REDDIT_INDUSTRIAL_SUB_LIST
assert hs.detect_product_category("Need 3000m2 XPS extruded polystyrene thermal insulation board") == "building_materials"
ig_ent = hs.rule_score_comment({"platform": "instagram", "sourceMode": "ig_contractor_profile", "commentText": "[IG工地工程商/发帖主体 #districtcooling] Installing DN200 PN16 balancing valves", "postTitle": "Chiller plant", "countryHint": "United Arab Emirates"})
assert ig_ent and ig_ent["intentGrade"] in ("A", "B"), f"IG contractor profile must score A/B, got {ig_ent}"
fb_ent = hs.rule_score_comment({"platform": "facebook", "sourceMode": "fb_advertiser_page", "commentText": "[FB活跃投放本地分销商/工程商] HDPE PE100 PN16 pipes in Riyadh", "postTitle": "FB Advertiser", "countryHint": "Saudi Arabia"})
assert fb_ent and fb_ent["intentGrade"] in ("A", "B"), f"FB advertiser page must score A/B, got {fb_ent}"
tg_item = hs.rule_score_comment({"platform": "telegram", "sourceMode": "telegram_public_channel", "commentText": "Куплю задвижки Ду150 Ру16 и ПНД трубы для ИТП в Астане +7 701 555 88 99", "postTitle": "TG", "countryHint": "Kazakhstan"})
assert tg_item and tg_item["intentGrade"] == "A", f"Telegram procurement post with phone must score A, got {tg_item}"
print("PY_V61_OK")
      `,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.ok(pyV61.includes("PY_V61_OK"));
  console.log("  PASS V6.1-2: Zero-quota YouTube RSS, China peer filter, Reddit 12-sub/XPS classification & IG/FB/TG/LI scoring verified");

  // V6.2-1: Cross-Day WeChat Featured-Item Rotation (JS ops_ledger + Python dispatch_radar_notify)
  const opsLedger = await import(pathToFileURL(path.join(ROOT, "workers/shared/ops_ledger.js")).href);
  const sampleFeed = {
    updatedDate: "2026-12-04",
    updatedCn: "2026-12-04 06:01 北京时间",
    stats: { total: 4, award: 2, loan: 2, news: 0, weather: 0 },
    items: [
      { id: "aw_old", cat: "award", country: "Vietnam", countryCn: "越南", contractor: "MINH QUANG COMPANY LIMITED", awardDate: "2026-11-30" },
      { id: "aw_new", cat: "award", country: "Sri Lanka", countryCn: "斯里兰卡", contractor: "FRESH HYDRO LTD", awardDate: "2026-11-29" },
      { id: "ln_old", cat: "loan", country: "Nigeria", countryCn: "尼日利亚", title: "Nigeria Solar Poultry", deadline: "2026-12-20" },
      { id: "ln_new", cat: "loan", country: "Kazakhstan", countryCn: "哈萨克斯坦", title: "Astana Heating Pipe", deadline: "2026-12-25" },
    ],
  };
  const rotatedJs = opsLedger.buildFrozenEditionPayload({
    feed: sampleFeed,
    publicUrl: "https://example.test/friesgo",
    editionId: "2026-12-04:morning_0725",
    excludeIds: ["aw_old"],
    excludeHeadlines: ["中标商[越南]MINH QUANG COMPA；Nigeria Solar Poultry"],
  });
  assert.equal(rotatedJs.primaryItemId, "aw_new", "JS rotation must skip previously featured award");
  assert.ok(rotatedJs.templateData.leads.value.includes("FRESH HYDRO LTD"), "JS rotation must pick fresh award");
  assert.ok(rotatedJs.templateData.leads.value.includes("Astana Heating Pipe"), "JS rotation must pick fresh loan");

  // V6.2-2: Multi-User Triage Lock Guard (409 LOCKED_BY_OTHER for non-admin, auto-lock on interested, release on plan_b)
  const empCreate = await callApi(worker, env, "POST", "/api/admin/employees", {
    token: adminTok,
    body: {
      totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32),
      login_id: "sales_v62",
      display_name: "Sales V62",
      role: "staff",
      password: "SalesPassword#2026!",
    },
  });
  assert.equal(empCreate.status, 201);
  raw.prepare("UPDATE employees SET must_reset_pwd = 0 WHERE login_id = 'sales_v62'").run();
  const salesLogin = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "sales_v62", password: "SalesPassword#2026!" },
  });
  assert.equal(salesLogin.status, 200);
  const salesTok = salesLogin.data.token;

  // Admin moves kzRow into interested -> must auto-acquire contact_locks; non-admin must get 409 LOCKED_BY_OTHER
  const adminInt = await callApi(worker, env, "POST", `/api/companies/${kzRow.id}/triage`, {
    token: adminTok,
    body: { action: "interested", reason: "Admin following up" },
  });
  assert.equal(adminInt.status, 200);
  const lockedRow = raw.prepare("SELECT employee_id FROM contact_locks WHERE company_id = ?").get(kzRow.id);
  assert.ok(lockedRow, "interested triage must acquire contact_locks when unlocked");

  const salesBlocked = await callApi(worker, env, "POST", `/api/companies/${kzRow.id}/triage`, {
    token: salesTok,
    body: { action: "direct_peer", reason: "Trying to overwrite colleague's locked customer" },
  });
  assert.equal(salesBlocked.status, 409, "Non-admin colleague must be blocked with 409 on locked company triage");
  assert.equal(salesBlocked.data.code, "LOCKED_BY_OTHER");

  const adminRelease = await callApi(worker, env, "POST", `/api/companies/${kzRow.id}/triage`, {
    token: adminTok,
    body: { action: "plan_b", reason: "Defer 90d and release lock" },
  });
  assert.equal(adminRelease.status, 200);
  const releasedRow = raw.prepare("SELECT employee_id FROM contact_locks WHERE company_id = ?").get(kzRow.id);
  assert.equal(releasedRow, undefined, "plan_b triage must release contact_locks");

  // V6.2-3: Python cross-day WeChat rotation + Telegram active channels + Trade-data year regression guard
  const pyV62 = execFileSync(
    "python3",
    [
      "-c",
      `
import json
import scripts.dispatch_radar_notify as dn
import scripts.harvest_social as hs
import scripts.update_trade_data as utd

feed = ${JSON.stringify(sampleFeed)}
url, tpl = dn.build_wechat_template_data(feed, "https://example.test/friesgo", exclude_ids=["aw_old"], exclude_headlines=["MINH QUANG", "Nigeria Solar Poultry"])
assert "FRESH HYDRO LTD" in tpl["leads"]["value"] and "Astana Heating Pipe" in tpl["leads"]["value"], f"Python rotation failed: {tpl}"
assert any(ch[0] == "zakupki_kz" for ch in hs.TELEGRAM_INDUSTRIAL_CHANNELS), "Active Telegram channels must include zakupki_kz"

new_td = {"Vietnam": {"ind": {"y": 2023, "v": 71.1}}, "United Arab Emirates": {"ind": {"y": 2023, "v": 43.0}}}
old_td = {"Vietnam": {"ind": {"y": 2024, "v": 87.523, "growth": 12.5}}, "United Arab Emirates": {"ind": {"y": 2024, "v": 42.23, "growth": 5.8}}}
kept = utd.preserve_newer_years(new_td, old_td)
assert len(kept) == 2 and new_td["Vietnam"]["ind"]["y"] == 2024 and new_td["United Arab Emirates"]["ind"]["y"] == 2024
print("PY_V62_OK")
      `,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.ok(pyV62.includes("PY_V62_OK"));
  const dailyRadarYml = fs.readFileSync(path.join(ROOT, ".github/workflows/daily-radar.yml"), "utf8");
  assert.ok(dailyRadarYml.includes("trigger_worker_send_now"), "daily-radar.yml must expose guarded Worker resend trigger");
  console.log("  PASS V6.2-1..3: Cross-day WeChat rotation, triage lock guard & trade-data no-regression guard verified");

  // V6.3-1: Unified LinkedIn Multi-Source Harvester (Tavily + Serper + Brave + Apify harvestapi~linkedin-post-search) & Dedup
  const pyV63 = execFileSync(
    "python3",
    [
      "-c",
      `
import os, scripts.harvest_social as hs
assert hs.APIFY_ACTORS.get("linkedin_posts") == "harvestapi~linkedin-post-search"
assert len(hs.LINKEDIN_NATIVE_RFQ_QUERIES) >= 3

orig_http_json = hs.http_json
orig_http_text = hs.http_text
try:
    os.environ["TAVILY_API_KEY"] = "tv_test_key"
    os.environ["SERPER_API_KEY"] = "sp_test_key"
    os.environ["BRAVE_API_KEY"] = "br_test_key"

    def fake_http_json(url, method="GET", headers=None, payload=None, timeout=25):
        if "api.tavily.com" in url:
            return 200, {"results": [
                {"url": "https://www.linkedin.com/posts/buyer-kz_1001", "title": "Astana EPC Procurement", "content": "RFQ for DN150 PN16 balancing valve in Kazakhstan, looking for supplier"},
                {"url": "https://www.linkedin.com/posts/cn-peer_999", "title": "Wenzhou Valve Co., Ltd", "content": "Made in China gate valve DN150 PN16 factory WeChat: 123"},
            ]}
        if "google.serper.dev" in url:
            return 200, {"organic": [
                {"link": "https://www.linkedin.com/posts/buyer-kz_1001?trk=feed", "title": "Astana EPC Duplicate", "snippet": "RFQ for DN150 PN16 balancing valve in Kazakhstan"},
                {"link": "https://www.linkedin.com/posts/uae-mep_2002", "title": "Dubai MEP Contractor", "snippet": "BOQ urgent need supplier for district cooling HDPE PE100 pipe in Dubai"},
            ]}
        if "api.search.brave.com" in url:
            return 200, {"web": {"results": [
                {"url": "https://www.linkedin.com/posts/saudi-xps_3003", "title": "Riyadh Insulation Bid", "description": "Looking for supplier of 5000 sqm XPS insulation board in Saudi Arabia RFQ"},
            ]}}
        return 200, {}

    def fake_http_text(url, headers=None, timeout=15):
        return "<rss><channel></channel></rss>"

    hs.http_json = fake_http_json
    hs.http_text = fake_http_text
    rows = hs.harvest_linkedin_public_rfq(max_items=20, max_age_days=14)
    urls = [r["postUrl"] for r in rows]
    assert len(rows) == 3, f"Expected 3 deduplicated non-peer LinkedIn RFQs across Tavily+Serper+Brave, got {len(rows)}: {urls}"
    assert "https://www.linkedin.com/posts/buyer-kz_1001" in urls
    assert "https://www.linkedin.com/posts/uae-mep_2002" in urls
    assert "https://www.linkedin.com/posts/saudi-xps_3003" in urls
    print("PY_V63_OK")
finally:
    hs.http_json = orig_http_json
    hs.http_text = orig_http_text
      `,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.ok(pyV63.includes("PY_V63_OK"));
  const shYml = fs.readFileSync(path.join(ROOT, ".github/workflows/social-auto-harvest.yml"), "utf8");
  assert.ok(shYml.includes("TAVILY_API_KEY") && shYml.includes("SERPER_API_KEY") && shYml.includes("BRAVE_API_KEY"), "Workflow must wire Tavily, Serper & Brave secrets");
  console.log("  PASS V6.3-1: Unified LinkedIn multi-source harvest (Tavily+Serper+Brave+Apify), cross-source dedup & China peer filter verified");

  // V6.4-1: Precision Noise Filters (HR recruiting, Chinese English-brand peers like COVNA/Muyuan/Xinhai, Supplier self-promo & /in/ URL guard) + CRM noise_% sync block
  const pyV64 = execFileSync(
    "python3",
    [
      "-c",
      `
import os, scripts.harvest_social as hs

# 1. HR recruiting posts must be vetoed and graded C
assert hs.is_hr_recruiting_post("VERY URGENT REQUIREMENT Open Positions: 1. Steel Structure Foreman - USD 1,800 2. HDPE Piping Foreman", "Harish Chander Gera · Sr. HR Manager")
assert hs.is_hr_recruiting_post("URGENT HIRING - OMAN GALFAR We are hiring experienced candidates #omanjobs", "Nandana Kp · HR Executive - Seagull International LLP")
assert hs.is_hr_recruiting_post("URGENT HIRING - QATAR Position: IRRIGATION PLUMBER Salary: QAR 1,200 Free Accommodation", "Amalu Suresh · Human Resources Executive")
hr_scored = hs.rule_score_comment({
    "platform": "linkedin",
    "sourceMode": "linkedin_public_rfq",
    "authorName": "Harish Chander Gera",
    "commentText": "URGENT REQUIREMENT Open Positions: HDPE Piping Foreman - USD 1,800",
    "postTitle": "Sr. HR Manager",
})
assert hr_scored and hr_scored["intentGrade"] == "C", f"HR post must grade C, got {hr_scored}"

# 2. Chinese English-brand peers (COVNA / Muyuan / Xinhai) blocked unconditionally when handle/brand matches, while real "alternative to COVNA" RFQ stays allowed
assert hs.is_chinese_factory_peer("Worm Gear Flanged Eccentric Half Ball Valve from COVNA. Self-cleaning design. #industrialvalve", "COVNA Jonny")
assert hs.is_chinese_factory_peer("Muyuan is qualified supplier for Codelco tender invitation for pumps RFQ", "Amanda Chen Slurry Pump")
assert hs.is_chinese_factory_peer("2026 Ball Valve RFQ Checklist for Industrial Buyers", "xinhaivalveco.ltd")
assert not hs.is_chinese_factory_peer("Looking for supplier as alternative to COVNA electric butterfly valve DN150 PN16 RFQ in Riyadh", "Riyadh MEP Engineer")
covna_scored = hs.rule_score_comment({
    "platform": "instagram",
    "sourceMode": "ig_contractor_profile",
    "authorName": "COVNA Jonny",
    "commentText": "[IG工地工程商/发帖主体 #industrialvalve] Worm Gear Flanged Eccentric Half Ball Valve from COVNA",
    "postTitle": "[IG工地实拍 #industrialvalve] COVNA",
})
assert covna_scored and covna_scored["intentGrade"] == "C", f"COVNA peer must grade C, got {covna_scored}"

# 3. Supplier self-promo & educational breakdowns blocked
assert hs.is_supplier_self_promo("PROJECT SPOTLIGHT | For Cecilia Junction we supplied 100mm XPS insulation boards", "Summit XPS", "linkedin")
assert hs.is_supplier_self_promo("Senior Sales Manager specializing in Dealer Network Development", "Capital Polyplast", "linkedin")
assert hs.is_supplier_self_promo("CRAC vs CRAH valve. No compressor in the room. A breakdown", "Basheer Nazmy", "linkedin")

# 4. harvest_linkedin_public_rfq drops /in/, /company/, HR & educational URLs while keeping valid /posts/ RFQ
orig_http_json = hs.http_json
orig_http_text = hs.http_text
try:
    os.environ["TAVILY_API_KEY"] = "tv_v64"
    os.environ["SERPER_API_KEY"] = "sp_v64"
    os.environ.pop("BRAVE_API_KEY", None)

    def fake_http_json(url, method="GET", headers=None, payload=None, timeout=25):
        if "api.tavily.com" in url:
            return 200, {"results": [
                {"url": "https://www.linkedin.com/in/slurrypump-profile", "title": "Amanda Chen Slurry Pump", "content": "Muyuan tender invitation for slurry pump RFQ"},
                {"url": "https://www.linkedin.com/company/slurry-pump-services-limited", "title": "Slurry Pump Services Limited", "content": "40 years experience supplier slurry pump"},
                {"url": "https://www.linkedin.com/posts/hr-recruiter_hiring-1", "title": "Urgent Hiring Qatar", "content": "HR Manager urgently hiring HDPE piping foreman salary USD 1800"},
                {"url": "https://www.linkedin.com/posts/edu-post_2", "title": "District Cooling System Components: A Breakdown", "content": "Full chiller system and valve components how they work"},
                {"url": "https://www.linkedin.com/posts/real-epc-buyer_9001", "title": "Almaty District Heating", "content": "Request for quotation: looking for supplier of DN200 PN16 balancing valve for Astana project"},
            ]}
        return 200, {"organic": []}

    hs.http_json = fake_http_json
    hs.http_text = lambda url, headers=None, timeout=15: "<rss><channel></channel></rss>"
    li_rows = hs.harvest_linkedin_public_rfq(max_items=20, max_age_days=14)
    assert len(li_rows) == 1 and li_rows[0]["postUrl"] == "https://www.linkedin.com/posts/real-epc-buyer_9001", f"Unexpected rows: {li_rows}"
    print("PY_V64_OK")
finally:
    hs.http_json = orig_http_json
    hs.http_text = orig_http_text
      `,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.ok(pyV64.includes("PY_V64_OK"));

  // V6.4-2: Verify CRM sync skips feedback_status LIKE 'noise%' (e.g., noise_peer / noise_irrelevant)
  await callApi(worker, env, "POST", "/api/internal/social-harvest/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": env.ENVIRONMENT },
    body: {
      leads: [
        {
          leadUid: "sh_v64_noise_peer",
          platform: "instagram",
          sourceMode: "ig_contractor_profile",
          countryEn: "Saudi Arabia",
          countryCn: "沙特阿拉伯",
          lang: "en",
          tier: "T1",
          productCategory: "valve_pipe",
          intentGrade: "B",
          intentScore: 60,
          authorName: "Noisy Peer Test",
          authorHandle: "noisy_peer_test",
          commentText: "Should never sync after flagged noise_peer",
          postTitle: "Peer",
          postUrl: "https://www.instagram.com/p/test_noise/",
        },
      ],
      run: { triggerSource: "test", tierScope: "T1", platforms: ["instagram"], scannedComments: 1, estApifyUsd: 0.0, status: "ok" },
    },
  });
  raw.prepare("UPDATE social_harvest_leads SET feedback_status = 'noise_peer' WHERE lead_uid = 'sh_v64_noise_peer'").run();
  await callApi(worker, env, "POST", "/api/companies/sync-sources", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: { include_intel: false, include_social: true },
  });
  const blockedCompany = raw.prepare("SELECT id FROM companies WHERE canonical_name LIKE 'Noisy Peer Test%'").get();
  assert.equal(blockedCompany, undefined, "Leads flagged noise_peer must NOT sync into companies");
  console.log("  PASS V6.4-1..2: HR/COVNA/self-promo/URL precision filters & CRM noise_% sync guard verified");

  // V6.5-1: Chinese company meta mapping & non-industrial intel skip on sync-sources
  const kzComp = raw.prepare("SELECT id, industry_type, buyer_type, product_summary FROM companies WHERE id = ?").get(kzRow.id);
  assert.notEqual(kzComp.industry_type, "中亚", "sync-sources must map real Chinese industry instead of region");
  assert.ok(/[\u4e00-\u9fff]/.test(kzComp.buyer_type) && /[\u4e00-\u9fff]/.test(kzComp.product_summary), "sync-sources must populate Chinese buyer_type and product_summary");

  raw.prepare(
    `INSERT INTO intel_buyers (buyer_key, buyer_name, buyer_role, country_en, country_cn, region, has_contact, product_tags, project_count, award_count, design_count, latest_project_uid, latest_project_date, latest_project_title, latest_amount, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, 0, 0, ?, ?, ?, '', ?, ?)`
  ).run("bk_media_v65", "BeIN Media", "epc_news", "Turkey (Türkiye)", "土耳其", "欧亚", "infra", "it_m1", "2026-12-03", "土耳其超级联赛转播权招标项目", now, now);
  raw.prepare(
    `INSERT INTO intel_buyers (buyer_key, buyer_name, buyer_role, country_en, country_cn, region, has_contact, product_tags, project_count, award_count, design_count, latest_project_uid, latest_project_date, latest_project_title, latest_amount, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, 0, 0, ?, ?, ?, '', ?, ?)`
  ).run("bk_bank_v65", "Banobras", "epc_news", "Mexico", "墨西哥", "拉美", "infra", "it_b1", "2026-12-03", "Mexico Development Bank Corridor Schedule", now, now);

  const syncV65 = await callApi(worker, env, "POST", "/api/companies/sync-sources", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: { include_intel: true, include_social: false },
  });
  assert.equal(syncV65.data.synced.intel_inserted, 0, "Non-industrial BeIN Media / Banobras must be skipped during sync-sources");

  // V6.5-2: Profile queue -> safe dd_json merge -> buyer_type filter -> request-profile -> soft_delete_non_target
  const nonTargetCreate = await callApi(worker, env, "POST", "/api/companies", {
    token: adminTok,
    body: { canonical_name: "Dummy Football TV Ltd", country_en: "Turkey (Türkiye)", pool_stage: "raw_pending", source_channel: "manual" },
  });
  assert.equal(nonTargetCreate.status, 201);
  const nonTargetId = nonTargetCreate.data.company.id;

  const qRes = await callApi(worker, env, "GET", "/api/internal/companies/profile-queue?limit=20", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
  });
  assert.equal(qRes.status, 200);
  assert.ok(qRes.data.items.some((x) => x.id === kzRow.id) && qRes.data.items.some((x) => x.id === nonTargetId));

  raw.prepare("UPDATE companies SET dd_json = ? WHERE id = ?").run(JSON.stringify({ verdict: "approved", manualFlag: true }), kzRow.id);

  const apRes = await callApi(worker, env, "POST", "/api/internal/companies/profile-apply", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
    body: {
      soft_delete_non_target: true,
      updates: [
        {
          id: kzRow.id,
          industry_type: "暖通与区域供冷",
          buyer_type: "EPC总包商",
          product_summary: "工业阀门 · 平衡阀 · BTP换热站",
          city: "Astana",
          website: "https://kazteplo.kz",
          is_target_buyer: true,
          contacts: [{ email: "sales@kazteplo.kz", email_verify_level: "mx_ok", role: "官网公开联系", whatsapp_ok: false }],
          profile: {
            profile_v: 1,
            summary_zh: "TOO KazTeploSkid 位于哈萨克斯坦阿斯塔纳，专注区域供热与BTP换热站EPC总包。",
            buyer_type_code: "epc_contractor",
            buyer_type_zh: "EPC总包商",
            industry_zh: "暖通与区域供冷",
            products_zh: "工业阀门 · 平衡阀 · BTP换热站",
            fit_reason_zh: "近期中标420万美元供热改造项目，急需DN150/PN16平衡阀与闸阀。",
            pitch_angle_zh: "围绕阿斯塔纳BTP项目切入，提供DN50-DN300现货规格书与FOB报价。",
            scale_hint_zh: "哈国大型供热总包",
            source_urls: ["https://kazteplo.kz/about"],
          },
        },
        {
          id: nonTargetId,
          industry_type: "体育媒体转播",
          buyer_type: "非目标主体",
          product_summary: "非工业主体",
          is_target_buyer: false,
          profile: {
            profile_v: 1,
            summary_zh: "纯体育赛事转播媒体公司，无工业阀门/管道采购需求。",
            buyer_type_code: "non_target",
            buyer_type_zh: "非目标主体",
            industry_zh: "体育媒体转播",
            is_target_buyer: false,
            reject_reason_zh: "纯媒体转播公司",
          },
        },
      ],
    },
  });
  assert.equal(apRes.status, 200);
  assert.equal(apRes.data.updated, 2);
  assert.equal(apRes.data.contacts_added, 1);
  assert.equal(apRes.data.soft_deleted, 1);

  const filteredList = await callApi(worker, env, "GET", "/api/companies?buyer_type=epc_contractor", { token: adminTok });
  assert.equal(filteredList.status, 200);
  const kzListed = filteredList.data.items.find((x) => x.id === kzRow.id);
  assert.ok(kzListed && kzListed.dd_profile && kzListed.dd_profile.verdict === "approved", "profile-apply must preserve existing DD verdict");
  assert.equal(kzListed.dd_profile.summary_zh.includes("阿斯塔纳"), true);
  assert.equal(kzListed.website_domain, "kazteplo.kz");

  const reqProf = await callApi(worker, env, "POST", `/api/companies/${kzRow.id}/request-profile`, { token: adminTok, body: {} });
  assert.equal(reqProf.status, 200);
  assert.equal(reqProf.data.queued, true);
  const qAfterReq = await callApi(worker, env, "GET", "/api/internal/companies/profile-queue?limit=5", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN },
  });
  assert.equal(qAfterReq.data.items[0].id, kzRow.id, "Requested refresh company must jump to head of queue");

  // Regression check: GET /api/companies/:id must succeed cleanly (no ReferenceError) and expose aliases + dd_profile
  const detailRes = await callApi(worker, env, "GET", `/api/companies/${kzRow.id}`, { token: adminTok });
  assert.equal(detailRes.status, 200);
  assert.ok(Array.isArray(detailRes.data.company.aliases));
  assert.ok(detailRes.data.company.dd_profile.summary_zh.includes("阿斯塔纳"));

  // V6.5-3: Python scripts/enrich_company_profiles.py unit test (mocked Serper + Gemini + API apply)
  const pyV65 = execFileSync(
    "python3",
    [
      "-c",
      `
import os, json, sys
import scripts.enrich_company_profiles as ep

os.environ["OPS_SERVICE_TOKEN"] = "ops_test"
os.environ["SERPER_API_KEY"] = "sp_test"
os.environ["GEMINI_API_KEY"] = "gm_test"

posted_payloads = []
def fake_http(url, method="GET", headers=None, payload=None, timeout=25):
    if "/profile-queue" in url:
        return 200, {"total_pending": 1, "items": [{
            "id": "cmp_py_1",
            "canonical_name": "TAAMIR SARL",
            "country_en": "Mauritania",
            "city": "",
            "website": "",
            "website_domain": "",
            "industry_type": "农业灌溉与水利",
            "buyer_type": "EPC总包商",
            "product_summary": "工业阀门 · 工业泵",
            "note": "[商机总库自动汇入] 最新项目：毛里塔尼亚11处滴灌系统建设",
            "existing_contacts": [],
        }]}
    if "google.serper.dev" in url:
        return 200, {"organic": [{"title": "TAAMIR SARL Official", "link": "https://taamir-sarl.mr/about", "snippet": "Hydraulic & drip irrigation EPC contractor in Nouakchott"}]}
    if "generativelanguage.googleapis.com" in url:
        return 200, {"candidates": [{"content": {"parts": [{"text": json.dumps([{
            "idx": 0,
            "summary_zh": "TAAMIR SARL 总部位于毛里塔尼亚努瓦克肖特，是当地水利与农业滴灌工程EPC总包商。",
            "buyer_type_code": "epc_contractor",
            "buyer_type_zh": "EPC总包商",
            "industry_zh": "农业灌溉与水利",
            "products_zh": "HDPE管道 · 工业阀门 · 灌溉水泵",
            "fit_reason_zh": "承建11处滴灌系统，急需PE100管材与阀门。",
            "pitch_angle_zh": "围绕滴灌管网工程切入，推荐PE100管与蝶阀套件。",
            "scale_hint_zh": "世行中标工程商",
            "city": "Nouakchott",
            "official_website": "https://taamir-sarl.mr/",
            "is_target_buyer": True,
            "reject_reason_zh": ""
        }])}]}}]}
    if "/profile-apply" in url:
        posted_payloads.append(payload)
        return 200, {"ok": True, "updated": 1, "contacts_added": 0, "soft_deleted": 0}
    return 200, {}

ep.http_json = fake_http
ep.crawl_domain_contacts = lambda url, timeout=6: {"ok": False}
sys.argv = ["enrich_company_profiles.py", "--limit", "5", "--soft-delete-non-target"]
assert ep.main() == 0
assert len(posted_payloads) == 1
up = posted_payloads[0]["updates"][0]
assert up["website"] == "https://taamir-sarl.mr/"
assert up["profile"]["buyer_type_code"] == "epc_contractor"
assert "努瓦克肖特" in up["profile"]["summary_zh"]
print("PY_V65_OK")
      `,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.ok(pyV65.includes("PY_V65_OK"));
  console.log("  PASS V6.5-1..3: Chinese company profiling, Serper+Gemini enricher, non-target cleanup & buyer_type filter verified");

  console.log("\n✅ ALL V6.0 + V6.1 + V6.2 + V6.3 + V6.4 + V6.5 UNIFIED ENGINEERING UPGRADE GATES PASSED!");
})().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
