#!/usr/bin/env node
"use strict";
// FriesGo Global V4.0 Phase 4 Verification Suite:
// - Additive 0010_v4_outreach_and_roi.sql migration & dynamic schemaVersion=10 / version=v4.0
// - Graceful unconfigured outreach status + 503 guard
// - Primary-Domain Isolation hard block (OUTREACH_BLOCKED_PRIMARY_DOMAINS -> 403)
// - Opt-Out suppression block (403) & pre-send MX validation guard (422)
// - Resend & Brevo secondary-domain HTTP send + HTML escaping + strict daily cap (429)
// - Webhook fail-closed secret verification (503/401), Resend/Brevo event updates, monotonic status rank & prior-bounce/complaint auto-block (403)
// - Multi-channel x language x country x competitor watchlist ROI dashboard (/api/analytics/roi) with honest denominators & recommendations
// - Real Headless Chrome Desktop (1280x900) & Mobile (360x800) verification of index.html ROI tab & outreach button (0px overflow, 0 pageErrors)

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");
const { spawnChromeEphemeralCdp } = require("./_chrome.cjs");

const ROOT = path.resolve(__dirname, "..");

async function launchChromeCdp({ width = 360, height = 800 } = {}) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-v44-chrome-"));
  const { proc, cdpPort } = await spawnChromeEphemeralCdp({
    profileDir,
    url: "about:blank",
    windowSize: `${width},${height}`,
  });
  const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json();
  const pageWs = targets.find((t) => t.type === "page").webSocketDebuggerUrl;
  const ws = new WebSocket(pageWs);
  await new Promise((r) => ws.addEventListener("open", r));
  let seq = 0;
  const pending = new Map();
  const pageErrors = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
    }
    if (msg.method === "Runtime.exceptionThrown") {
      pageErrors.push(msg.params.exceptionDetails.text + " " + (msg.params.exceptionDetails.exception?.description || ""));
    }
  });
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, { resolve: res, reject: rej });
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width <= 480,
  });
  return {
    pageErrors,
    async setViewport(w, h) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: w <= 480,
      });
    },
    async navigate(url) {
      await send("Page.navigate", { url });
      await new Promise((r) => setTimeout(r, 650));
    },
    async evaluate(expr) {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.text + " " + (r.exceptionDetails.exception?.description || ""));
      }
      return r.result.value;
    },
    async close() {
      try { ws.close(); } catch {}
      try { proc.kill("SIGTERM"); } catch {}
      try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
    },
  };
}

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
        const rows = sqliteDb.prepare(sql).all(...boundArgs);
        return { success: true, results: rows };
      },
      async run() {
        const info = sqliteDb.prepare(sql).run(...boundArgs);
        return { success: true, meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) } };
      },
    };
  }
  return {
    prepare(sql) {
      return makeStmt(sql, []);
    },
    async batch(stmts) {
      sqliteDb.exec("BEGIN IMMEDIATE");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        sqliteDb.exec("COMMIT");
        return out;
      } catch (e) {
        try { sqliteDb.exec("ROLLBACK"); } catch {}
        throw e;
      }
    },
  };
}

async function callApi(worker, env, method, urlPath, { headers = {}, body = null, token = "" } = {}) {
  const reqHeaders = new Headers({
    Origin: "https://jasunmr389-ship-it.github.io",
    ...headers,
  });
  if (token) reqHeaders.set("Authorization", `Bearer ${token}`);
  if (body !== null && !reqHeaders.has("Content-Type")) {
    reqHeaders.set("Content-Type", "application/json");
  }
  const req = new Request(`https://api.friesgo.test${urlPath}`, {
    method,
    headers: reqHeaders,
    body: body !== null ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  const res = await worker.fetch(req, env);
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

(async () => {
  console.log("=== FriesGo Global V4.0 Phase 4 Verification Suite ===");

  // 1. Setup SQLite DB with migrations 0001 + 0004..0010
  const db = new DatabaseSync(":memory:");
  const migDir = path.join(ROOT, "workers/friesgo-api/migrations");
  const migs = [
    "0001_init.sql",
    "0004_v3_slice1_orgs_acq_dispatch.sql",
    "0005_v3_1_social_assist.sql",
    "0006_v3_1_collab_and_targets.sql",
    "0007_v3_2_intel_warehouse.sql",
    "0008_v4_autosocial_harvest.sql",
    "0009_v4_enrichment_and_rfq_visits.sql",
    "0010_v4_outreach_and_roi.sql",
  ];
  for (const m of migs) {
    db.exec(fs.readFileSync(path.join(migDir, m), "utf8"));
  }

  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
  const worker = workerMod.default;
  const d1 = createD1Adapter(db);

  const outreachCalls = [];
  const baseEnv = {
    DB: d1,
    ENVIRONMENT: "test",
    AUTH_PEPPER: "test_pepper_v44_0001",
    TOTP_ENC_KEY: Buffer.alloc(32, 6).toString("base64"),
    BOOTSTRAP_ENABLED: "1",
    BOOTSTRAP_SECRET: "boot_secret_v44_test_001",
    OPS_SERVICE_TOKEN: "ops_tok_v44_secret_token",
    V3_SLICE1_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
    _mockEnrichFetch: async (url) => {
      if (url.includes("nomx.example")) {
        return new Response(JSON.stringify({ Status: 3, Answer: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 15, data: "10 mx.buyer.sa." }] }), { status: 200 });
    },
    _mockOutreachFetch: async (url, init) => {
      const payload = JSON.parse(init.body);
      outreachCalls.push({ url, payload });
      if (url.includes("resend.com")) {
        return new Response(JSON.stringify({ id: "re_msg_001" }), { status: 200 });
      }
      if (url.includes("brevo.com")) {
        return new Response(JSON.stringify({ messageId: "<br_msg_002@brevo.test>" }), { status: 201 });
      }
      return new Response("Unknown", { status: 400 });
    },
  };

  // V4.4-1: schemaVersion=10 & unconfigured outreach graceful status
  const health = await callApi(worker, baseEnv, "GET", "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.schemaVersion, 10);
  assert.equal(health.data.expectedSchemaVersion, 10);
  assert.equal(health.data.schemaReady, true);
  assert.equal(health.data.version, "v4.0");

  await callApi(worker, baseEnv, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": baseEnv.BOOTSTRAP_SECRET },
    body: { login_id: "boss_v44", password: "BossPassword123!", display_name: "老板V44" },
  });
  const loginRes = await callApi(worker, baseEnv, "POST", "/api/auth/login", {
    body: { login_id: "boss_v44", password: "BossPassword123!" },
  });
  const adminToken = loginRes.data.token;
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const totpSetup = await callApi(worker, baseEnv, "POST", "/api/auth/totp/setup", { token: adminToken });
  await callApi(worker, baseEnv, "POST", "/api/auth/totp/confirm", {
    token: adminToken,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });

  const stUnconf = await callApi(worker, baseEnv, "GET", "/api/outreach/status", { token: adminToken });
  assert.equal(stUnconf.status, 200);
  assert.equal(stUnconf.data.configured, false);
  const sendUnconf = await callApi(worker, baseEnv, "POST", "/api/outreach/send", {
    token: adminToken,
    body: { toEmail: "buyer@arabvalve.sa", subject: "Test", bodyText: "Hello industrial buyer from FriesGo Global" },
  });
  assert.equal(sendUnconf.status, 503);
  assert.equal(sendUnconf.data.code, "OUTREACH_PROVIDER_NOT_CONFIGURED");
  console.log("  PASS V4.4-1: 0010 migration, schemaVersion=10 & unconfigured outreach graceful fallback verified");

  // V4.4-2: Primary-domain isolation hard block
  const envMainDomain = {
    ...baseEnv,
    RESEND_API_KEY: "re_test_key",
    OUTREACH_FROM_EMAIL: "Sales <sales@friesgo.com>",
    OUTREACH_BLOCKED_PRIMARY_DOMAINS: "friesgo.com, company-main.cn",
  };
  const stMain = await callApi(worker, envMainDomain, "GET", "/api/outreach/status", { token: adminToken });
  assert.equal(stMain.data.configured, false);
  assert.equal(stMain.data.primaryDomainViolation, true);
  const sendMain = await callApi(worker, envMainDomain, "POST", "/api/outreach/send", {
    token: adminToken,
    body: { toEmail: "buyer@arabvalve.sa", subject: "Test", bodyText: "Hello industrial buyer from FriesGo Global" },
  });
  assert.equal(sendMain.status, 403);
  assert.equal(sendMain.data.code, "PRIMARY_DOMAIN_ISOLATION_BLOCKED");
  console.log("  PASS V4.4-2: Primary-domain isolation red line strictly blocks main corporate domain (403)");

  // V4.4-3: Opt-out suppression & pre-send MX validation guard
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO companies (id, org_id, canonical_name, norm_name, country_en, opt_out_status, created_by, created_at, updated_at)
     VALUES ('cmp_optout_1', 'org_friesgo_main', 'NoContact Corp', 'nocontact corp', 'Saudi Arabia', 'all_blocked', 'sys', ?, ?)`
  ).run(now, now);
  db.prepare(
    `INSERT INTO company_contacts (id, company_id, name, email, phone_e164, opt_out_flag, created_at, updated_at)
     VALUES ('cc_optout_1', 'cmp_optout_1', 'Ali', 'blocked@arabvalve.sa', '+966509999999', 1, ?, ?)`
  ).run(now, now);

  const envResend = {
    ...baseEnv,
    RESEND_API_KEY: "re_test_key_valid",
    OUTREACH_FROM_EMAIL: "FriesGo Export <export@mail.friesgo-industrial.com>",
    OUTREACH_BLOCKED_PRIMARY_DOMAINS: "friesgo.com",
    OUTREACH_DAILY_LIMIT: "2",
    OUTREACH_WEBHOOK_SECRET: "wh_secret_v44_99999",
  };

  const optRes = await callApi(worker, envResend, "POST", "/api/outreach/send", {
    token: adminToken,
    body: { toEmail: "blocked@arabvalve.sa", subject: "Valves Catalog", bodyText: "Hello Ali, checking valve requirements." },
  });
  assert.equal(optRes.status, 403);
  assert.equal(optRes.data.code, "OPT_OUT_BLOCKED");

  const badMxRes = await callApi(worker, envResend, "POST", "/api/outreach/send", {
    token: adminToken,
    body: { toEmail: "nobody@nomx.example", subject: "Valves Catalog", bodyText: "Hello buyer, checking valve requirements." },
  });
  assert.equal(badMxRes.status, 422);
  assert.equal(badMxRes.data.code, "INVALID_RECIPIENT_MX");
  assert.equal(outreachCalls.length, 0, "Blocked sends must never call Resend/Brevo API");
  console.log("  PASS V4.4-3: Opt-out suppression (403) & pre-send MX rejection (422) verified with 0 provider calls");

  // V4.4-4: Secondary-domain Resend send + Brevo send + daily send cap (429)
  const send1 = await callApi(worker, envResend, "POST", "/api/outreach/send", {
    token: adminToken,
    body: {
      toEmail: "procurement@arabvalve.sa",
      subject: "API 600 Gate Valves Quote",
      bodyText: "Hello Ahmed,\n\nWe supply <API 600> gate valves & pumps for Saudi projects.",
      country_en: "Saudi Arabia",
      lang: "ar",
      productCategory: "valves",
      companyName: "ArabValve Co",
    },
  });
  assert.equal(send1.status, 201);
  assert.equal(send1.data.provider, "resend");
  assert.equal(send1.data.providerMsgId, "re_msg_001");
  assert.equal(send1.data.dailyUsed, 1);
  assert.ok(outreachCalls[0].payload.html.includes("&lt;API 600&gt;"), "HTML body must escape angle brackets");

  const envBrevo = {
    ...baseEnv,
    BREVO_API_KEY: "xkeysib_test_brevo_key",
    OUTREACH_FROM_EMAIL: "export@mail.friesgo-industrial.com",
    OUTREACH_BLOCKED_PRIMARY_DOMAINS: "friesgo.com",
    OUTREACH_DAILY_LIMIT: "2",
    OUTREACH_WEBHOOK_SECRET: "wh_secret_v44_99999",
  };
  const send2 = await callApi(worker, envBrevo, "POST", "/api/outreach/send", {
    token: adminToken,
    body: {
      toEmail: "buy@vietpipe.vn",
      subject: "HDPE Pipes & Valves",
      bodyText: "Xin chao, chung toi cung cap van cong nghiep va ong HDPE.",
      country_en: "Vietnam",
      lang: "vi",
      productCategory: "pipes_fittings",
      companyName: "VietPipe JSC",
    },
  });
  assert.equal(send2.status, 201);
  assert.equal(send2.data.provider, "brevo");
  assert.equal(send2.data.providerMsgId, "<br_msg_002@brevo.test>");
  assert.equal(send2.data.dailyUsed, 2);

  // 3rd send same day hits OUTREACH_DAILY_LIMIT=2
  const send3 = await callApi(worker, envResend, "POST", "/api/outreach/send", {
    token: adminToken,
    body: { toEmail: "third@arabvalve.sa", subject: "Follow-up", bodyText: "Third email should hit daily cap." },
  });
  assert.equal(send3.status, 429);
  assert.equal(send3.data.code, "DAILY_SEND_CAP_REACHED");
  console.log("  PASS V4.4-4: Secondary-domain Resend & Brevo sends, HTML escaping & daily warm-up cap (429) verified");

  // V4.4-5: Webhook fail-closed auth, monotonic status updates & prior-bounce block
  const whNoSec = await callApi(worker, baseEnv, "POST", "/api/webhooks/outreach", { body: { type: "email.opened" } });
  assert.equal(whNoSec.status, 503);
  const whBadSec = await callApi(worker, envResend, "POST", "/api/webhooks/outreach", {
    headers: { "X-Outreach-Webhook-Secret": "wrong_secret" },
    body: { type: "email.opened" },
  });
  assert.equal(whBadSec.status, 401);

  const whOpen = await callApi(worker, envResend, "POST", "/api/webhooks/outreach", {
    headers: { "X-Outreach-Webhook-Secret": "wh_secret_v44_99999" },
    body: { type: "email.opened", data: { email_id: "re_msg_001", to: ["procurement@arabvalve.sa"] } },
  });
  assert.equal(whOpen.status, 200);
  assert.equal(whOpen.data.status, "opened");
  assert.equal(whOpen.data.openCount, 1);

  // Delayed delivered webhook must NOT downgrade 'opened'
  const whDelivLate = await callApi(worker, envResend, "POST", "/api/webhooks/outreach", {
    headers: { "X-Outreach-Webhook-Secret": "wh_secret_v44_99999" },
    body: { type: "email.delivered", data: { email_id: "re_msg_001" } },
  });
  assert.equal(whDelivLate.status, 200);
  assert.equal(whDelivLate.data.status, "opened", "Monotonic rank must not downgrade opened -> delivered");

  // Brevo hard_bounce marks buy@vietpipe.vn as bounced and auto-blocks future sends
  const whBounce = await callApi(worker, envBrevo, "POST", "/api/webhooks/outreach", {
    headers: { "X-Outreach-Webhook-Secret": "wh_secret_v44_99999" },
    body: { event: "hard_bounce", "message-id": "<br_msg_002@brevo.test>", email: "buy@vietpipe.vn", reason: "550 User unknown" },
  });
  assert.equal(whBounce.status, 200);
  assert.equal(whBounce.data.status, "bounced");

  const envHigherCap = { ...envResend, OUTREACH_DAILY_LIMIT: "20" };
  const resendBounced = await callApi(worker, envHigherCap, "POST", "/api/outreach/send", {
    token: adminToken,
    body: { toEmail: "buy@vietpipe.vn", subject: "Retry", bodyText: "Trying to email a previously bounced address." },
  });
  assert.equal(resendBounced.status, 403);
  assert.equal(resendBounced.data.code, "PRIOR_BOUNCE_OR_COMPLAINT");
  console.log("  PASS V4.4-5: Webhook fail-closed auth, monotonic status tracking & prior-bounce auto-block verified");

  // V4.4-6: Multi-Channel x Language x Country x Watchlist ROI Analytics (/api/analytics/roi)
  const insertLead = db.prepare(
    `INSERT INTO social_harvest_leads (
      lead_uid, org_id, platform, source_mode, watchlist_handle, country_en, country_cn, lang, tier,
      product_category, intent_grade, intent_score, author_name, comment_text, has_contact,
      feedback_status, claimed_company_id, first_seen_at, last_seen_at
    ) VALUES (?, 'org_friesgo_main', ?, 'watchlist', ?, ?, ?, ?, 'T1', 'valves', ?, ?, 'Buyer', 'Need price', ?, ?, ?, ?, ?)`
  );
  // High-value YouTube Saudi channel
  insertLead.run("sh_1", "youtube", "@GulfIndustrialPro", "Saudi Arabia", "沙特阿拉伯", "ar", "A", 92, 1, "useful", "cmp_1", now, now);
  insertLead.run("sh_2", "youtube", "@GulfIndustrialPro", "Saudi Arabia", "沙特阿拉伯", "ar", "A", 88, 1, "useful", null, now, now);
  // Noisy TikTok account (3 noise out of 3 feedback -> 100% noise -> triggers auto-recommendation!)
  insertLead.run("sh_3", "tiktok", "@NoisyRetailClip", "Vietnam", "越南", "vi", "B", 60, 0, "noise", null, now, now);
  insertLead.run("sh_4", "tiktok", "@NoisyRetailClip", "Vietnam", "越南", "vi", "B", 55, 0, "noise", null, now, now);
  insertLead.run("sh_5", "tiktok", "@NoisyRetailClip", "Vietnam", "越南", "vi", "C", 40, 0, "noise", null, now, now);

  db.prepare(
    `INSERT INTO social_harvest_runs (
      run_id, org_id, ym, est_apify_usd, started_at, finished_at
    ) VALUES ('run_roi_1', 'org_friesgo_main', '2026-12', 2.40, ?, ?)`
  ).run(now, now);

  db.prepare(
    `INSERT INTO rfq_visit_events (
      id, org_id, lead_ref, lang, country_hint, event_type, max_dwell_ms, visit_count, clicked_whatsapp, submitted_rfq, first_seen_at, last_seen_at
    ) VALUES ('rfqv_roi_1', 'org_friesgo_main', 'SA_VALVE_01', 'ar', 'Saudi Arabia', 'dwell_10s', 18000, 2, 1, 1, ?, ?)`
  ).run(now, now);

  const roi = await callApi(worker, envResend, "GET", "/api/analytics/roi?days=30", { token: adminToken });
  assert.equal(roi.status, 200);
  assert.equal(roi.data.ok, true);
  assert.equal(roi.data.totals.socialLeads, 5);
  assert.equal(roi.data.totals.gradeALeads, 2);
  assert.equal(roi.data.totals.usefulCount, 2);
  assert.equal(roi.data.totals.noiseCount, 3);
  assert.equal(roi.data.totals.usefulRate, 40);
  assert.equal(roi.data.totals.apifySpendUsd, 2.4);
  assert.equal(roi.data.totals.costPerGradeAUsd, 1.2);
  assert.equal(roi.data.totals.rfqVisits, 1);
  assert.equal(roi.data.totals.rfqSubmitted, 1);
  assert.equal(roi.data.totals.outreachSent, 2);
  assert.equal(roi.data.totals.outreachOpened, 1);
  assert.equal(roi.data.totals.outreachBounced, 1);
  assert.equal(roi.data.totals.outreachOpenRate, 100); // 1 opened / 1 delivered (honest denominator excludes hard bounce)
  assert.equal(roi.data.byPlatform[0].platform, "youtube");
  assert.equal(roi.data.byPlatform[0].usefulRate, 100);
  assert.equal(roi.data.byLanguage[0].lang, "ar");
  assert.ok(
    roi.data.recommendations.some((r) => r.includes("@NoisyRetailClip") && r.includes("100%")),
    "ROI engine must flag high-noise competitor watchlist account"
  );
  console.log("  PASS V4.4-6: Multi-channel/language/country/watchlist ROI aggregation, honest denominators & auto-hints verified");

  // V4.4-7: Real Headless Chrome Desktop (1280x900) & Mobile (360x800) verification on index.html
  // Serve static files + live Worker API on same local origin so authenticated ROI tables & outreach UI render end-to-end!
  const server = http.createServer(async (req, res) => {
    const cleanPath = (req.url || "/").split("?")[0];
    if (cleanPath.startsWith("/api/")) {
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      const rawBody = chunks.length ? Buffer.concat(chunks).toString("utf8") : undefined;
      const hdrs = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (k.toLowerCase() !== "host" && k.toLowerCase() !== "origin" && v) hdrs.set(k, Array.isArray(v) ? v.join(",") : v);
      }
      hdrs.set("Origin", "https://jasunmr389-ship-it.github.io");
      const wReq = new Request(`https://api.friesgo.test${req.url}`, { method: req.method, headers: hdrs, body: rawBody });
      const wRes = await worker.fetch(wReq, envResend);
      res.writeHead(wRes.status, { "Content-Type": wRes.headers.get("content-type") || "application/json" });
      res.end(await wRes.text());
      return;
    }
    const filePath = path.join(ROOT, cleanPath === "/" ? "index.html" : cleanPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === ".html" ? "text/html; charset=utf-8" :
      ext === ".js" ? "application/javascript; charset=utf-8" :
      ext === ".json" ? "application/json; charset=utf-8" :
      "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime });
    res.end(fs.readFileSync(filePath));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const chrome = await launchChromeCdp({ width: 1280, height: 900 });
  try {
    await chrome.navigate(`http://127.0.0.1:${port}/index.html`);
    // Seed local cloud session & API base pointing to our local Worker proxy to test FULL authenticated ROI + Outreach UI
    const desktopCheck = await chrome.evaluate(`(async () => {
      window.FG_CLOUD.setApiBase("http://127.0.0.1:${port}");
      localStorage.setItem("friesgo_cloud_session_v1", JSON.stringify({ token: ${JSON.stringify(adminToken)}, user: { login_id: "boss_v44", role: "super_admin" } }));
      const hasRoiApi = !!(window.FG_ROI_UI && typeof window.FG_ROI_UI.renderRoiTab === "function");
      const hasDirectSendBtn = !!document.getElementById("btnOutreachDirectSend");
      window.FG_INTEL_UI.open("roi");
      await new Promise((r) => setTimeout(r, 450));
      const modalVisible = !document.getElementById("fgIntelWarehouseModal").hidden;
      const roiTabBtn = document.querySelector('#fgIntelTabs button[data-intel-tab="roi"]');
      const bodyText = (document.getElementById("fgIntelBody") || {}).textContent || "";
      const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return {
        hasRoiApi,
        hasDirectSendBtn,
        modalVisible,
        hasRoiTabBtn: !!roiTabBtn,
        hasKpiAndRecs: bodyText.includes("各社媒平台 ROI（投入产出比）对比") && bodyText.includes("@NoisyRetailClip") && bodyText.includes("procurement@arabvalve.sa"),
        overflow
      };
    })()`);
    assert.equal(desktopCheck.hasRoiApi, true);
    assert.equal(desktopCheck.hasDirectSendBtn, true, "#btnOutreachDirectSend must mount in Email Generator");
    assert.equal(desktopCheck.modalVisible, true);
    assert.equal(desktopCheck.hasRoiTabBtn, true, "5th tab [data-intel-tab=roi] must exist in Intel modal");
    assert.equal(desktopCheck.hasKpiAndRecs, true, "Authenticated ROI tab must render platform table, noisy watchlist hint & recent outreach sends");
    assert.equal(desktopCheck.overflow, 0);

    // Switch to 360px mobile viewport and verify 0px overflow with full populated ROI modal AND Email Generator direct-send panel!
    await chrome.setViewport(360, 800);
    await new Promise((r) => setTimeout(r, 250));
    const mobileCheck = await chrome.evaluate(`(async () => {
      const openOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      document.getElementById("btnCloseIntelModal").click();
      document.getElementById("btnOutreachDirectSend").click();
      await new Promise((r) => setTimeout(r, 300));
      const panelEl = document.getElementById("fgOutreachSendPanel");
      const panelVisible = !!(panelEl && !panelEl.hidden);
      const closedOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return { openOverflow, panelVisible, closedOverflow };
    })()`);
    assert.equal(mobileCheck.openOverflow, 0, `360px mobile populated ROI modal overflow must be 0px, got ${mobileCheck.openOverflow}px`);
    assert.equal(mobileCheck.panelVisible, true, "Clicking #btnOutreachDirectSend must open #fgOutreachSendPanel");
    assert.equal(mobileCheck.closedOverflow, 0, `360px mobile page overflow must be 0px, got ${mobileCheck.closedOverflow}px`);
    assert.equal(chrome.pageErrors.length, 0, "Zero pageErrors expected across desktop & mobile");
    console.log("  PASS V4.4-7: Real Headless Chrome Desktop (1280px) & Mobile (360px) populated ROI tables + direct-send UI (0px overflow, 0 pageErrors) verified");
  } finally {
    await chrome.close();
    server.close();
  }

  console.log("\n✅ ALL V4.0 PHASE 4 ROI DASHBOARD, SECONDARY-DOMAIN OUTREACH & CHROME GATES PASSED!");
})().catch((err) => {
  console.error("\n❌ V4.0 Phase 4 verification FAILED:", err);
  process.exit(1);
});
