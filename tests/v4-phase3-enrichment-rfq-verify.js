#!/usr/bin/env node
"use strict";
// FriesGo Global V4.0 Phase 3 Verification Suite:
// - Additive 0009_v4_enrichment_and_rfq_visits.sql migration & dynamic schemaVersion=9 / version=v4.0
// - Live MX email verifier (syntax, disposable guard, DoH MX lookup, D1 caching)
// - SSRF-hardened domain contact crawler (blocks private/loopback/metadata IPs, extracts prioritized emails & WhatsApp)
// - Bot-filtered /api/public/rfq-visit beacon (ignores Proofpoint/SafeLinks/bots & <10s dwell; records real >=10s dwell & WA click)
// - Formal RFQ submission marks submitted_rfq=1 and fires non-blocking PushPlus personal WeChat S-tier alert
// - scripts/enrich_contacts.py compilation, SSRF guard & HTML extraction unit check
// - Real Headless Chrome verification of rfq.html?lang=ar (Arabic RTL, WhatsApp CTA, 360px 0px overflow, 0 pageErrors)

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");
const { spawnChromeEphemeralCdp } = require("./_chrome.cjs");

const ROOT = path.resolve(__dirname, "..");

async function launchChromeCdp({ width = 360, height = 800 } = {}) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-v43-chrome-"));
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
    async navigate(url) {
      await send("Page.navigate", { url });
      await new Promise((r) => setTimeout(r, 600));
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
  console.log("=== FriesGo Global V4.0 Phase 3 Verification Suite ===");

  // 1. Apply migrations 0001..0009
  const sqlite = new DatabaseSync(":memory:");
  const migDir = path.join(ROOT, "workers/friesgo-api/migrations");
  for (const f of [
    "0001_init.sql",
    "0004_v3_slice1_orgs_acq_dispatch.sql",
    "0005_v3_1_social_assist.sql",
    "0006_v3_1_collab_and_targets.sql",
    "0007_v3_2_intel_warehouse.sql",
    "0008_v4_autosocial_harvest.sql",
    "0009_v4_enrichment_and_rfq_visits.sql",
  ]) {
    sqlite.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  const db = createD1Adapter(sqlite);
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
  const worker = workerMod.default;

  const pushCalls = [];
  const enrichFetchCalls = [];
  const env = {
    DB: db,
    ENVIRONMENT: "staging",
    AUTH_PEPPER: "test_pepper_v43_0001",
    TOTP_ENC_KEY: Buffer.alloc(32, 5).toString("base64"),
    BOOTSTRAP_ENABLED: "1",
    BOOTSTRAP_SECRET: "boot_secret_v43_test_001",
    OPS_SERVICE_TOKEN: "ops_tok_v43_secret_token",
    V3_SLICE1_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
    PUSHPLUS_TOKEN: "pp_test_token_v43",
    PUSHPLUS_TOPIC: "friesgo_team",
    _mockPushFetch: async (url, init) => {
      pushCalls.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ code: 200, msg: "ok" }), { status: 200 });
    },
    _mockEnrichFetch: async (url) => {
      enrichFetchCalls.push(url);
      if (url.includes("cloudflare-dns.com")) {
        if (url.includes("nomx.example")) {
          return new Response(JSON.stringify({ Status: 3, Answer: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 15, data: "10 mail.arabvalve.sa." }] }), { status: 200 });
      }
      if (url.startsWith("https://redirect-ssrf.example/")) {
        return new Response("", { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } });
      }
      if (url.startsWith("https://arabvalve.sa/")) {
        const html = url.endsWith("/contact")
          ? `<html><body>Contact us: <a href="mailto:sales@arabvalve.sa">sales@arabvalve.sa</a>, noreply@arabvalve.sa, logo@2x.png, <a href="https://wa.me/966551234567">WhatsApp</a></body></html>`
          : `<html><body>Welcome <a href="tel:+966 13 888 9999">Call</a> info@arabvalve.sa</body></html>`;
        return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
      }
      return new Response("Not Found", { status: 404 });
    },
  };

  // 2. Verify schemaVersion=9 & version=v4.0
  const health = await callApi(worker, env, "GET", "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.schemaVersion, 9);
  assert.equal(health.data.expectedSchemaVersion, 9);
  assert.equal(health.data.schemaReady, true);
  assert.equal(health.data.version, "v4.0");
  console.log("  PASS V4.3-1: 0009 migration & dynamic schemaVersion=9 / version=v4.0 verified");

  // Bootstrap admin
  await callApi(worker, env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss_v43", password: "BossPassword123!", display_name: "老板V43" },
  });
  const loginRes = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "boss_v43", password: "BossPassword123!" },
  });
  const adminToken = loginRes.data.token;
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const totpSetup = await callApi(worker, env, "POST", "/api/auth/totp/setup", { token: adminToken });
  await callApi(worker, env, "POST", "/api/auth/totp/confirm", {
    token: adminToken,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });

  // 3. Email MX verification + disposable + syntax + D1 caching
  const badSyn = await callApi(worker, env, "POST", "/api/enrichment/verify-email", { token: adminToken, body: { email: "not-an-email" } });
  assert.equal(badSyn.data.status, "invalid_syntax");
  const disp = await callApi(worker, env, "POST", "/api/enrichment/verify-email", { token: adminToken, body: { email: "test@mailinator.com" } });
  assert.equal(disp.data.status, "invalid_disposable");
  const noMx = await callApi(worker, env, "POST", "/api/enrichment/verify-email", { token: adminToken, body: { email: "buyer@nomx.example" } });
  assert.equal(noMx.data.status, "invalid_no_mx");
  assert.equal(noMx.data.deliverable, false);

  const okMx1 = await callApi(worker, env, "POST", "/api/enrichment/verify-email", { token: adminToken, body: { email: "sales@arabvalve.sa" } });
  assert.equal(okMx1.data.status, "valid");
  assert.equal(okMx1.data.deliverable, true);
  assert.equal(okMx1.data.cached, false);

  const okMx2 = await callApi(worker, env, "POST", "/api/enrichment/verify-email", { token: adminToken, body: { email: "sales@arabvalve.sa" } });
  assert.equal(okMx2.data.cached, true, "Second MX check on same domain must hit D1 cache");
  console.log("  PASS V4.3-2: Email MX verifier (syntax, disposable, no-MX, valid DoH & D1 cache) verified");

  // 4. SSRF protection & domain contact crawler
  for (const evil of ["http://127.0.0.1/admin", "http://169.254.169.254/latest", "http://10.0.0.5/", "http://192.168.1.1/", "http://localhost:8787/"]) {
    const ssrfRes = await callApi(worker, env, "POST", "/api/enrichment/crawl-domain", { token: adminToken, body: { url: evil } });
    assert.equal(ssrfRes.status, 400, `SSRF must block ${evil}`);
    assert.equal(ssrfRes.data.code, "SSRF_BLOCKED");
  }
  const ssrfRedir = await callApi(worker, env, "POST", "/api/enrichment/crawl-domain", { token: adminToken, body: { url: "https://redirect-ssrf.example/" } });
  assert.equal(ssrfRedir.status, 200);
  assert.equal(ssrfRedir.data.pagesFetched, 0, "302 redirect to 169.254.169.254 must never be followed");
  assert.ok(!enrichFetchCalls.some((u) => u.includes("169.254.169.254")), "Metadata IP must NEVER be fetched via redirect");

  const crawl = await callApi(worker, env, "POST", "/api/enrichment/crawl-domain", { token: adminToken, body: { url: "arabvalve.sa" } });
  assert.equal(crawl.status, 200);
  assert.equal(crawl.data.status, "enriched");
  assert.ok(crawl.data.emails.includes("sales@arabvalve.sa"));
  assert.ok(!crawl.data.emails.includes("noreply@arabvalve.sa"), "Must ignore noreply@");
  assert.ok(crawl.data.whatsapps.includes("+966551234567"));
  assert.equal(crawl.data.topEmailMx.deliverable, true);
  console.log("  PASS V4.3-3: SSRF blocks private/metadata IPs & 302 redirects; crawler extracts sales email + WhatsApp + MX");

  // 5. Bot-filtered /api/public/rfq-visit beacon
  const botRes = await callApi(worker, env, "POST", "/api/public/rfq-visit", {
    headers: { "User-Agent": "Mozilla/5.0 Proofpoint URL Defense SafeLinks" },
    body: { leadRef: "SA_VALVE_01", eventType: "dwell_10s", dwellMs: 15000, interacted: true },
  });
  assert.equal(botRes.status, 202);
  assert.equal(botRes.data.ignored, true);
  assert.equal(botRes.data.reason, "bot_or_mail_scanner");

  const shortRes = await callApi(worker, env, "POST", "/api/public/rfq-visit", {
    headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1" },
    body: { leadRef: "SA_VALVE_01", eventType: "dwell_10s", dwellMs: 3200, interacted: true },
  });
  assert.equal(shortRes.status, 202);
  assert.equal(shortRes.data.reason, "dwell_below_10s_threshold");

  const realVisit = await callApi(worker, env, "POST", "/api/public/rfq-visit", {
    headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1" },
    body: { leadRef: "SA_VALVE_01", lang: "ar", countryHint: "Saudi Arabia", eventType: "dwell_10s", dwellMs: 14500, interacted: true },
  });
  assert.equal(realVisit.status, 201);
  assert.equal(realVisit.data.recorded, true);

  const waClick = await callApi(worker, env, "POST", "/api/public/rfq-visit", {
    headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1" },
    body: { leadRef: "SA_VALVE_01", lang: "ar", eventType: "click_whatsapp", dwellMs: 16000, interacted: true },
  });
  assert.equal(waClick.status, 200);
  assert.equal(waClick.data.clickedWhatsapp, true);

  // Formal RFQ submission with lead_ref marks submitted_rfq=1 and triggers S-tier PushPlus (with HTML escaping)
  const rfqSub = await callApi(worker, env, "POST", "/api/public/rfq", {
    body: {
      demandSummary: "Need 500pcs API 600 gate valves <script>alert(1)</script> DN150 for Dammam project",
      country_en: "Saudi Arabia",
      productLine: "valves",
      contactChannel: "whatsapp",
      contactValue: "+966551234567",
      lead_ref: "SA_VALVE_01",
      privacyConsent: true,
      idem_key: "rfq_v43_test_001",
    },
  });
  assert.equal(rfqSub.status, 201);
  assert.equal(pushCalls.length, 1, "Formal RFQ must fire 1 S-tier personal WeChat PushPlus alert");
  assert.ok(pushCalls[0].body.title.includes("Saudi Arabia"));
  assert.ok(!pushCalls[0].body.content.includes("<script>"), "PushPlus HTML content must escape raw <script> tags");
  assert.ok(pushCalls[0].body.content.includes("&lt;script&gt;"));

  const visitsList = await callApi(worker, env, "GET", "/api/enrichment/rfq-visits", { token: adminToken });
  assert.equal(visitsList.status, 200);
  assert.equal(visitsList.data.visits.length, 1);
  assert.equal(visitsList.data.visits[0].lead_ref, "SA_VALVE_01");
  assert.equal(visitsList.data.visits[0].clicked_whatsapp, 1);
  assert.equal(visitsList.data.visits[0].submitted_rfq, 1);
  console.log("  PASS V4.3-4: Bot scanner filter, >=10s dwell gate, WA click, RFQ submit link & escaped PushPlus S-tier alert verified");

  // 6. Python scripts/enrich_contacts.py check
  const pyOut = execFileSync(
    "python3",
    [
      "-c",
      `
import py_compile, importlib.util
py_compile.compile("scripts/enrich_contacts.py", doraise=True)
spec = importlib.util.spec_from_file_location("enrich_contacts", "scripts/enrich_contacts.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
assert not mod.is_safe_public_host("127.0.0.1")
assert not mod.is_safe_public_host("169.254.169.254")
assert not mod.is_safe_public_host("192.168.1.10")
assert mod.is_safe_public_host("arabvalve.sa")
ext = mod.extract_contacts_from_html('<a href="mailto:sales@demo.sa">sales@demo.sa</a> noreply@demo.sa <a href="https://wa.me/966559998877">WA</a>')
assert "sales@demo.sa" in ext["emails"] and "noreply@demo.sa" not in ext["emails"]
assert "+966559998877" in ext["whatsapps"]
print("PY_ENRICH_OK")
`,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.ok(pyOut.includes("PY_ENRICH_OK"));
  console.log("  PASS V4.3-5: scripts/enrich_contacts.py SSRF guard & HTML contact extraction verified");

  // 7. Real Headless Chrome test on rfq.html?lang=ar AND index.html (360px mobile, 0px overflow, 0 pageErrors)
  const server = http.createServer((req, res) => {
    const cleanPath = (req.url || "/").split("?")[0];
    const filePath = path.join(ROOT, cleanPath === "/" ? "rfq.html" : cleanPath);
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
  const chrome = await launchChromeCdp({ width: 360, height: 800 });
  try {
    const urlAr = `http://127.0.0.1:${port}/rfq.html?lang=ar&country=Saudi%20Arabia&prod=valves&wa=8613800138000`;
    await chrome.navigate(urlAr);
    await new Promise((r) => setTimeout(r, 400));
    const checkAr = await chrome.evaluate(`(() => {
      const dbg = window.__FG_RFQ_DEBUG__();
      const sel = document.getElementById("rfqLangSelect");
      const waBtn = document.getElementById("rfqWaDirectBtn");
      const h1 = document.querySelector("h1").textContent;
      const countryVal = document.getElementById("rfqCountry").value;
      const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return {
        lang: dbg.lang,
        dir: dbg.dir,
        optionCount: sel ? sel.options.length : 0,
        waHidden: waBtn ? waBtn.hidden : true,
        waHref: waBtn ? waBtn.href : "",
        h1,
        countryVal,
        overflow
      };
    })()`);
    assert.equal(checkAr.lang, "ar");
    assert.equal(checkAr.dir, "rtl", "Arabic RFQ page must enable dir=rtl");
    assert.equal(checkAr.optionCount, 12, "rfq.html must support 12 buyer languages");
    assert.equal(checkAr.waHidden, false, "WhatsApp CTA button must be visible when ?wa= is supplied");
    assert.ok(checkAr.waHref.startsWith("https://wa.me/8613800138000?text="));
    assert.ok(/عرض سعر/.test(checkAr.h1), "Title must render in Arabic");
    assert.equal(checkAr.countryVal, "Saudi Arabia");
    assert.equal(checkAr.overflow, 0, `360px Arabic RTL rfq.html overflow must be 0px, got ${checkAr.overflow}px`);
    assert.equal(chrome.pageErrors.length, 0, "Zero pageErrors expected on rfq.html?lang=ar");
    console.log("  PASS V4.3-6: Real Headless Chrome 360px Arabic RTL rfq.html (12 langs, WA CTA, 0px overflow, 0 pageErrors) verified");

    // Also verify index.html Phase 3 Enrichment UI mounts cleanly at 360px mobile
    await chrome.navigate(`http://127.0.0.1:${port}/index.html`);
    await new Promise((r) => setTimeout(r, 700));
    const checkIdx = await chrome.evaluate(`(() => {
      const hasBanner = !!document.getElementById("fgRfqVisitsBanner");
      const hasMxBtn = !!document.getElementById("btnEnrichVerifyEmail");
      const hasRfqBtn = !!document.getElementById("btnEnrichRfqLink");
      const hasCrawlBtn = !!document.getElementById("btnEnrichCrawlDom");
      const emLang = document.getElementById("emLang");
      const emCountry = document.getElementById("emCountry");
      const emCompany = document.getElementById("emCompany");
      if (emLang) emLang.value = "ar";
      if (emCountry) emCountry.value = "Saudi Arabia";
      if (emCompany) emCompany.value = "ArabValveCo";
      if (hasRfqBtn) document.getElementById("btnEnrichRfqLink").click();
      const statusTxt = (document.getElementById("fgEnrichEmailStatus") || {}).textContent || "";
      const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return { hasBanner, hasMxBtn, hasRfqBtn, hasCrawlBtn, statusTxt, overflow };
    })()`);
    assert.equal(checkIdx.hasBanner, true, "#fgRfqVisitsBanner must mount on Home Workspace");
    assert.equal(checkIdx.hasMxBtn, true, "#btnEnrichVerifyEmail must mount in Email Generator");
    assert.equal(checkIdx.hasRfqBtn, true, "#btnEnrichRfqLink must mount in Email Generator");
    assert.equal(checkIdx.hasCrawlBtn, true, "#btnEnrichCrawlDom must mount in Customer Due Diligence");
    assert.ok(
      checkIdx.statusTxt.includes("lang=ar") && checkIdx.statusTxt.includes("country=Saudi") && checkIdx.statusTxt.includes("lead=ArabValveCo"),
      "Tracked RFQ URL must carry lang=ar, country=Saudi and lead=ArabValveCo"
    );
    assert.equal(checkIdx.overflow, 0, `360px index.html with Phase 3 UI must have 0px overflow, got ${checkIdx.overflow}px`);
    assert.equal(chrome.pageErrors.length, 0, "Zero pageErrors expected on index.html");
    console.log("  PASS V4.3-7: Real Headless Chrome 360px index.html Phase 3 mounts (Return Radar, MX Verify, Tracked RFQ Link, Domain Crawl, 0px overflow) verified");
  } finally {
    await chrome.close();
    server.close();
  }

  console.log("\n✅ ALL V4.0 PHASE 3 ENRICHMENT, MX VERIFY, 12-LANG RTL RFQ & BOT-FILTERED RETURN RADAR GATES PASSED!");
})().catch((err) => {
  console.error("\n❌ V4.0 Phase 3 verification FAILED:", err);
  process.exit(1);
});
