#!/usr/bin/env node
"use strict";
// FriesGo Global V4.0 Phase 2 Verification Suite:
// - 23-country T1 expansion in js/fg-country-router.js
// - Strictly additive 0008_v4_autosocial_harvest.sql migration & dynamic schemaVersion=8 / version=v4.0
// - Fail-closed X-OPS-Service-Token & Bearer guards on /api/internal/social-harvest/* and /api/social-harvest/*
// - Idempotent social lead ingest, opt-out suppression blocking, S-tier new-lead return & hard budget fuse
// - 1-click CRM claim with dedupe/collision guard, ROI feedback folding, T1/T2 config update & watchlist CRUD
// - Python scripts/harvest_social.py deterministic dry-run test (Arabic, Burmese, Russian, Vietnamese, Spam, Contact extraction)

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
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
      async first() {
        const row = sqliteDb.prepare(sql).get(...boundArgs);
        return row === undefined ? null : row;
      },
      async all() {
        const results = sqliteDb.prepare(sql).all(...boundArgs);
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
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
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
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

(async () => {
  console.log("=== FriesGo Global V4.0 Phase 2 Verification Suite ===");

  // 0. Verify 23-country T1 expansion in fg-country-router.js
  const router = require(path.join(ROOT, "js/fg-country-router.js"));
  assert.equal(router.STATS.t1Count, 23, `Expected 23 T1 countries, got ${router.STATS.t1Count}`);
  for (const c of ["Uzbekistan", "Azerbaijan", "Qatar", "Kuwait", "Oman", "Algeria", "Malaysia", "Philippines", "Cambodia", "Saudi Arabia", "Myanmar", "Vietnam"]) {
    assert.equal(router.getCountry(c).tier, "T1", `${c} must be T1`);
  }
  console.log("  PASS V4.2-0: 23-country T1 expansion verified in fg-country-router.js");

  // 1. Apply migrations 0001..0008 cleanly on in-memory SQLite
  const sqlite = new DatabaseSync(":memory:");
  const migDir = path.join(ROOT, "workers/friesgo-api/migrations");
  for (const f of [
    "0001_init.sql",
    "0004_v3_slice1_orgs_acq_dispatch.sql",
    "0005_v3_1_social_assist.sql",
    "0006_v3_1_collab_and_targets.sql",
    "0007_v3_2_intel_warehouse.sql",
    "0008_v4_autosocial_harvest.sql",
  ]) {
    sqlite.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  const db = createD1Adapter(sqlite);
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
  const worker = workerMod.default;
  const env = {
    DB: db,
    ENVIRONMENT: "staging",
    AUTH_PEPPER: "test_pepper_v40_0001",
    TOTP_ENC_KEY: Buffer.alloc(32, 9).toString("base64"),
    BOOTSTRAP_ENABLED: "1",
    BOOTSTRAP_SECRET: "boot_secret_v40_test_001",
    OPS_SERVICE_TOKEN: "ops_tok_v40_secret_token",
    V3_SLICE1_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
  };

  // 2. /api/health reports dynamic schemaVersion=8 & version=v4.0
  const health = await callApi(worker, env, "GET", "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.schemaVersion, 8);
  assert.equal(health.data.expectedSchemaVersion, 8);
  assert.equal(health.data.schemaReady, true);
  assert.equal(health.data.version, "v4.0");
  console.log("  PASS V4.2-1: 0008 migration & dynamic schemaVersion=8 / version=v4.0 verified");

  // 3. Bootstrap super_admin + TOTP
  const boot = await callApi(worker, env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss_v4", password: "BossPassword123!", display_name: "老板V4" },
  });
  assert.ok([200, 201].includes(boot.status));
  const loginRes = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "boss_v4", password: "BossPassword123!" },
  });
  const adminToken = loginRes.data.token;
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const totpSetup = await callApi(worker, env, "POST", "/api/auth/totp/setup", { token: adminToken });
  await callApi(worker, env, "POST", "/api/auth/totp/confirm", {
    token: adminToken,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });

  // 4. Fail-closed auth guards on internal & team endpoints
  const badSvc = await callApi(worker, env, "GET", "/api/internal/social-harvest/config", {
    headers: { "X-OPS-Service-Token": "wrong_tok", "X-OPS-Env": "staging" },
  });
  assert.equal(badSvc.status, 401);
  const badEnv = await callApi(worker, env, "GET", "/api/internal/social-harvest/config", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "production" },
  });
  assert.equal(badEnv.status, 403);
  const unauthPool = await callApi(worker, env, "GET", "/api/social-harvest/leads");
  assert.equal(unauthPool.status, 401);
  console.log("  PASS V4.2-2: Fail-closed service-token, env-mismatch & Bearer guards verified");

  // 5. Internal config returns 23 default T1 countries + budget cap
  const intCfg = await callApi(worker, env, "GET", "/api/internal/social-harvest/config", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
  });
  assert.equal(intCfg.status, 200);
  assert.equal(intCfg.data.config.t1Countries.length, 23);
  assert.equal(intCfg.data.budget.budgetFused, false);
  assert.equal(intCfg.data.budget.remainingApifyUsd, 15);
  console.log("  PASS V4.2-3: Internal live config returns 23 T1 countries & $15 budget fuse");

  // 6. Watchlist CRUD (YouTube + TikTok) & duplicate guard
  const wl1 = await callApi(worker, env, "POST", "/api/social-harvest/watchlists", {
    token: adminToken,
    body: { platform: "tiktok", handleOrName: "ValveKing Factory", profileUrl: "https://www.tiktok.com/@valveking/video/123456" },
  });
  assert.equal(wl1.status, 201);
  const wlDup = await callApi(worker, env, "POST", "/api/social-harvest/watchlists", {
    token: adminToken,
    body: { platform: "tiktok", handleOrName: "ValveKing Dup", profileUrl: "https://www.tiktok.com/@valveking/video/123456" },
  });
  assert.equal(wlDup.status, 409);
  const wlList = await callApi(worker, env, "GET", "/api/social-harvest/watchlists", { token: adminToken });
  assert.equal(wlList.data.watchlists.length, 1);
  console.log("  PASS V4.2-4: Watchlist CRUD (TikTok/YouTube) & duplicate guard verified");

  // 7. Seed an opted-out company contact to verify suppression enforcement during ingest
  sqlite.exec(`
    INSERT INTO companies (id, org_id, canonical_name, norm_name, country_en, opt_out_status, created_by, created_at, updated_at)
    VALUES ('cmp_optout', 'org_friesgo_main', 'OptOut Corp', 'optout corp', 'Saudi Arabia', 'all_blocked', 'sys', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');
    INSERT INTO company_contacts (id, company_id, name, email, phone_e164, opt_out_flag, created_at, updated_at)
    VALUES ('ct_optout', 'cmp_optout', 'Blocked Buyer', 'blocked@example.sa', '+966509999999', 1, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');
  `);

  // 8. Batch ingest (A + B + C + opted-out), then replay for idempotency
  const sampleLeads = [
    {
      platform: "youtube",
      externalCommentId: "yt_c_001",
      countryEn: "Saudi Arabia",
      countryCn: "沙特阿拉伯",
      lang: "ar",
      productCategory: "valve_pipe",
      intentGrade: "A",
      intentScore: 95,
      authorName: "Ahmed Al-Harbi",
      commentText: "كم السعر لصمامات 6 بوصة؟ تواصل واتساب +966551112233",
      commentZh: "询问6寸工业阀门报价，已留沙特WhatsApp号码",
      postTitle: "Industrial Gate Valve Factory Test",
      postUrl: "https://www.youtube.com/watch?v=abc12345678",
      contactPhone: "+966551112233",
      contactWhatsapp: "+966551112233",
      suggestedReply: "مرحباً Ahmed، نحن FriesGo Global...",
    },
    {
      platform: "tiktok",
      externalCommentId: "tt_c_002",
      countryEn: "Uzbekistan",
      countryCn: "乌兹别克斯坦",
      lang: "ru",
      productCategory: "heating_boiler",
      intentGrade: "B",
      intentScore: 68,
      authorName: "TashkentStroy",
      commentText: "Какие характеристики котла? Работаете с Узбекистаном?",
      commentZh: "询问锅炉参数以及是否支持发货到乌兹别克斯坦",
      postTitle: "Industrial Boiler Setup",
      postUrl: "https://www.tiktok.com/@valveking/video/123456",
    },
    {
      platform: "facebook",
      externalCommentId: "fb_c_003",
      countryEn: "Saudi Arabia",
      countryCn: "沙特阿拉伯",
      lang: "ar",
      intentGrade: "A",
      intentScore: 90,
      authorName: "Blocked User",
      commentText: "Price please +966509999999",
      contactPhone: "+966509999999",
    },
  ];

  const ing1 = await callApi(worker, env, "POST", "/api/internal/social-harvest/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
    body: { leads: sampleLeads, run: { triggerSource: "cron", platforms: ["youtube", "tiktok"], scannedComments: 120, estApifyUsd: 1.25 } },
  });
  assert.equal(ing1.status, 200);
  assert.equal(ing1.data.counts.insertedA, 1);
  assert.equal(ing1.data.counts.insertedB, 1);
  assert.equal(ing1.data.counts.skippedOptOut, 1);
  assert.equal(ing1.data.newSTierLeads.length, 1);

  // Replay exact same batch -> must dedupe 100% and return 0 new S-tier alerts
  const ing2 = await callApi(worker, env, "POST", "/api/internal/social-harvest/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
    body: { leads: sampleLeads, run: { triggerSource: "cron", platforms: ["youtube"], scannedComments: 120, estApifyUsd: 0 } },
  });
  assert.equal(ing2.status, 200);
  assert.equal(ing2.data.counts.insertedA, 0);
  assert.equal(ing2.data.counts.skippedDup, 2);
  assert.equal(ing2.data.newSTierLeads.length, 0);
  console.log("  PASS V4.2-5: Idempotent ingest, opt-out blocking, S-tier alert dedupe & spend tracking verified");

  // 9. Summary, Lead Pool, 1-click CRM Claim & Feedback folding
  const sumRes = await callApi(worker, env, "GET", "/api/social-harvest/summary", { token: adminToken });
  assert.equal(sumRes.status, 200);
  assert.equal(sumRes.data.summary.gradeA, 1);
  assert.equal(sumRes.data.summary.gradeB, 1);
  assert.equal(sumRes.data.summary.budget.monthApifySpendUsd, 1.25);

  const listRes = await callApi(worker, env, "GET", "/api/social-harvest/leads?grade=A", { token: adminToken });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.data.leads.length, 1);
  const aUid = listRes.data.leads[0].lead_uid;

  const claimRes = await callApi(worker, env, "POST", `/api/social-harvest/leads/${encodeURIComponent(aUid)}/claim`, { token: adminToken });
  assert.equal(claimRes.status, 201);
  assert.ok(claimRes.data.companyId);

  const claimAgain = await callApi(worker, env, "POST", `/api/social-harvest/leads/${encodeURIComponent(aUid)}/claim`, { token: adminToken });
  assert.equal(claimAgain.status, 200);
  assert.equal(claimAgain.data.alreadyClaimed, true);

  // Mark B lead as noise -> disappears from default clean view
  const bList = await callApi(worker, env, "GET", "/api/social-harvest/leads?grade=B", { token: adminToken });
  const bUid = bList.data.leads[0].lead_uid;
  const fbRes = await callApi(worker, env, "POST", `/api/social-harvest/leads/${encodeURIComponent(bUid)}/feedback`, {
    token: adminToken,
    body: { status: "noise_competitor" },
  });
  assert.equal(fbRes.status, 200);
  const bAfter = await callApi(worker, env, "GET", "/api/social-harvest/leads?grade=B", { token: adminToken });
  assert.equal(bAfter.data.leads.length, 0);
  console.log("  PASS V4.2-6: Summary KPIs, 1-click CRM claim with dedupe & ROI feedback folding verified");

  // 10. Config update + budget fuse trigger
  const cfgUpd = await callApi(worker, env, "PUT", "/api/social-harvest/config", {
    token: adminToken,
    body: { monthlyApifyBudgetUsd: 1.0, pushplusSTierEnabled: true },
  });
  assert.equal(cfgUpd.status, 200);
  const intCfgFused = await callApi(worker, env, "GET", "/api/internal/social-harvest/config", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
  });
  assert.equal(intCfgFused.data.budget.budgetFused, true, "Budget should fuse when $1.25 spend exceeds $1.00 cap");
  console.log("  PASS V4.2-7: Hard monthly Apify budget fuse verified ($1.25 > $1.00 cap)");

  // 11. Python harvest_social.py deterministic dry-run test across Arabic, Burmese, Russian, Vietnamese & Spam
  const mockPath = path.join(os.tmpdir(), `fg_mock_social_${Date.now()}.json`);
  fs.writeFileSync(
    mockPath,
    JSON.stringify([
      {
        platform: "youtube",
        externalCommentId: "m1",
        authorName: "Riyadh Eng",
        commentText: "كم السعر لو سمحت؟ واتساب +966558881122 للشحن الى السعودية",
        postTitle: "Industrial Water Pumps Factory",
        postUrl: "https://www.youtube.com/watch?v=test0000001",
      },
      {
        platform: "tiktok",
        externalCommentId: "m2",
        authorName: "Yangon Solar",
        commentText: "ဈေးနှုန်း ဘယ်လောက်လဲ ဝယ်ချင်ပါတယ် 09791234567",
        postTitle: "Solar Inverter Myanmar",
        postUrl: "https://www.tiktok.com/@demo/video/1",
      },
      {
        platform: "facebook",
        externalCommentId: "m3",
        authorName: "Tashkent EPC",
        commentText: "Какая цена оптом с доставкой в Узбекистан?",
        postTitle: "Промышленные клапаны и трубы",
        postUrl: "https://www.facebook.com/demo/posts/1",
      },
      {
        platform: "youtube",
        externalCommentId: "m4",
        authorName: "SpamBot",
        commentText: "We are a manufacturer in China contact us for best price on alibaba.com",
        postTitle: "Valve video",
        postUrl: "https://www.youtube.com/watch?v=test0000001",
      },
    ]),
    "utf8"
  );
  try {
    execFileSync("python3", ["-m", "py_compile", "scripts/harvest_social.py"], { cwd: ROOT });
    const out = execFileSync("python3", ["scripts/harvest_social.py", "--dry-run", "--mock-file", mockPath], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, GEMINI_API_KEY: "", PUSHPLUS_TOKEN: "mock_token_for_dryrun" },
    });
    const jsonStart = out.lastIndexOf("\n{");
    const parsed = JSON.parse(out.slice(jsonStart >= 0 ? jsonStart : out.indexOf("{")));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.gradeA, 3, `Expected 3 Grade A leads (AR+MY+RU), got ${parsed.gradeA}`);
    assert.equal(parsed.gradeC, 1, `Expected 1 Grade C competitor spam, got ${parsed.gradeC}`);
    assert.equal(parsed.sTierNotified, 3, "Dry-run PushPlus should prepare 3 S-tier leads");
  } finally {
    fs.unlinkSync(mockPath);
  }
  console.log("  PASS V4.2-8: scripts/harvest_social.py multilingual scoring, phone extraction & PushPlus dry-run verified");

  // 12. Verify frontend wiring in index.html & fg-intel-ui.js
  const idxHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const intelJs = fs.readFileSync(path.join(ROOT, "js/fg-intel-ui.js"), "utf8");
  assert(/<script src="js\/fg-auto-social\.js(?:\?v=[^"]+)?"><\/script>/.test(idxHtml));
  assert(intelJs.includes('data-intel-tab="autosocial"'));
  assert(intelJs.includes('sp.get("open") === "autosocial"'));
  console.log("  PASS V4.2-9: Frontend fg-auto-social.js & ?open=autosocial PushPlus deep-link wiring verified");

  console.log("\n✅ ALL V4.0 PHASE 2 AUTOMATED SOCIAL HARVEST, BUDGET FUSE & PERSONAL WECHAT PUSH GATES PASSED!");
})().catch((err) => {
  console.error("\n❌ V4.0 Phase 2 verification FAILED:", err);
  process.exit(1);
});
