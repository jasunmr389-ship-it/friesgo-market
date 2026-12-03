#!/usr/bin/env node
"use strict";
// FriesGo Global V5.2 Full-Stack Order-Closing & Lead-Explosion Verification Suite (P0 + P1 + P2):
// - P0: 24 curated global Valve & PE/HDPE Pipe competitor watchlists seed endpoint (idempotent) + Reddit platform support
// - P0: scripts/harvest_social.py Reddit engineering harvester & tracked RFQ reverse-funnel URL attachment
// - P0: rfq.html Factory Trust Certification Strip + Quick Valve/PE Spec Presets (360px Arabic RTL 0px overflow)
// - P1: js/fg-valve-pipe-pro.js Formal Corporate A4 PDF Quotation / PI Generator
// - P1: ISO 4427 PE100 HDPE Pipe Nesting (大管套小管) 40HQ Optimizer & Valve DN/Inch/PN/Class Converter
// - P2: WhatsApp Anti-Ban Daily Safety Guard + Multilingual Spintax Rewriter + No-Contact Buyer Reverse Lookup
// - P2: Home Flywheel Progress Bar + Mobile Quick-Nav More Drawer (360px 0px overflow, 0 pageErrors)

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");
const { spawnChromeEphemeralCdp } = require("./_chrome.cjs");

const ROOT = path.resolve(__dirname, "..");

async function launchChromeCdp({ width = 1280, height = 900 } = {}) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-v52-chrome-"));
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
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 480 });
  return {
    pageErrors,
    async setViewport(w, h) {
      await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 480 });
    },
    async navigate(url) {
      await send("Page.navigate", { url });
      await new Promise((r) => setTimeout(r, 700));
    },
    async evaluate(expr) {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " " + (r.exceptionDetails.exception?.description || ""));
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
      bind(...args) { return makeStmt(sql, args); },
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
    prepare(sql) { return makeStmt(sql, []); },
    async batch(stmts) {
      const results = [];
      for (const s of stmts) results.push(await s.run());
      return results;
    },
  };
}

async function callApi(worker, env, method, apiPath, { token = "", headers = {}, body } = {}) {
  const h = new Headers({ Origin: "https://jasunmr389-ship-it.github.io", ...headers });
  if (token) h.set("Authorization", "Bearer " + token);
  if (body !== undefined) h.set("Content-Type", "application/json");
  const req = new Request(`https://api.friesgo.test${apiPath}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

(async () => {
  console.log("=== FriesGo Global V5.2 Full-Stack Order-Closing & Lead-Explosion Suite ===");

  // 1. SQLite D1 setup & migrations 0001..0011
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
    "0010_v4_outreach_and_roi.sql",
    "0011_v5_self_evolving_flywheel.sql",
  ]) {
    sqlite.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  const db = createD1Adapter(sqlite);
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
  const worker = workerMod.default;
  const env = {
    DB: db,
    ENVIRONMENT: "staging",
    AUTH_PEPPER: "test_pepper_v52_0001",
    TOTP_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
    BOOTSTRAP_ENABLED: "1",
    BOOTSTRAP_SECRET: "boot_secret_v52_test_001",
    OPS_SERVICE_TOKEN: "ops_tok_v52_secret_token",
    V3_SLICE1_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
  };

  // Bootstrap admin + TOTP
  const boot = await callApi(worker, env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss_v52", display_name: "V52 Admin", password: "StrongPassword123!" },
  });
  assert.ok([200, 201].includes(boot.status));
  const login = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "boss_v52", password: "StrongPassword123!" },
  });
  const adminToken = login.data.token;
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const totpSetup = await callApi(worker, env, "POST", "/api/auth/totp/setup", { token: adminToken });
  await callApi(worker, env, "POST", "/api/auth/totp/confirm", {
    token: adminToken,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });

  // V5.2-1: 24-competitor Valve & PE Pipe seed endpoint idempotency + Reddit config
  const seed1 = await callApi(worker, env, "POST", "/api/social-harvest/watchlists/seed-valve-pipe", { token: adminToken });
  assert.equal(seed1.status, 200);
  assert.equal(seed1.data.totalInPack, 24);
  assert.equal(seed1.data.insertedCount, 24);
  const seed2 = await callApi(worker, env, "POST", "/api/social-harvest/watchlists/seed-valve-pipe", { token: adminToken });
  assert.equal(seed2.status, 200);
  assert.equal(seed2.data.insertedCount, 0);
  assert.equal(seed2.data.skippedExisting, 24);
  const cfgPut = await callApi(worker, env, "PUT", "/api/social-harvest/config", {
    token: adminToken,
    body: { enabledPlatforms: ["youtube", "reddit", "tiktok", "facebook", "instagram"] },
  });
  assert.equal(cfgPut.status, 200);
  assert.ok(cfgPut.data.config.enabledPlatforms.includes("reddit"));
  console.log("  PASS V5.2-1: 24 curated global Valve & PE/HDPE Pipe competitor watchlists (idempotent) & Reddit platform config verified");

  // V5.2-2: Python scripts/harvest_social.py Reddit inquiry scoring + tracked RFQ reverse-funnel link
  execFileSync("python3", ["-m", "py_compile", path.join(ROOT, "scripts/harvest_social.py")]);
  const tmpMock = path.join(os.tmpdir(), `fg-v52-reddit-${Date.now()}.json`);
  fs.writeFileSync(
    tmpMock,
    JSON.stringify([
      {
        platform: "reddit",
        sourceMode: "reddit_free_search",
        watchlistHandle: "r/CivilEngineering",
        externalCommentId: "rd_v52_01",
        countryHint: "Saudi Arabia",
        langHint: "en",
        productCategory: "valve_pipe",
        authorName: "u/pipeline_eng_ksa",
        commentText: "Looking for direct factory supplier for DN315 PE100 SDR11 HDPE pipes and PN16 gate valves for municipal project in Riyadh. Please share FOB quotation.",
        postTitle: "[r/CivilEngineering] Reliable PE100 HDPE pipe and gate valve manufacturer?",
        postUrl: "https://www.reddit.com/r/CivilEngineering/comments/v5201",
        publishedAt: new Date().toISOString(),
      },
    ])
  );
  try {
    const pyOut = execFileSync("python3", [path.join(ROOT, "scripts/harvest_social.py"), "--dry-run", "--mock-file", tmpMock], {
      cwd: ROOT,
      env: { ...process.env, GEMINI_API_KEY: "", PUSHPLUS_TOKEN: "mock_pushplus_v52" },
      encoding: "utf8",
    });
    assert.ok(pyOut.includes("[DRY-RUN] Would send PushPlus"), "PushPlus dry-run must trigger for Reddit Grade-A inquiry");
    const jsonStart = pyOut.lastIndexOf("\n{");
    const parsed = JSON.parse(pyOut.slice(jsonStart));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.gradeA, 1, "Reddit industrial PE100/Gate Valve sourcing post must score as Grade A");
    const rfqCheck = execFileSync(
      "python3",
      ["-c", "import sys; sys.path.insert(0, 'scripts'); import harvest_social as hs; print(hs.build_tracked_rfq_link('https://jasunmr389-ship-it.github.io/friesgo-market', {'leadUid':'rd_01','platform':'reddit','lang':'ar','productCategory':'valve_pipe','countryEn':'Saudi Arabia'}))"],
      { cwd: ROOT, encoding: "utf8" }
    ).trim();
    assert.ok(rfqCheck.includes("/rfq.html?") && rfqCheck.includes("lead=soc_rd_01") && rfqCheck.includes("prod=valves"), `Invalid tracked RFQ link: ${rfqCheck}`);
  } finally {
    fs.unlinkSync(tmpMock);
  }
  console.log("  PASS V5.2-2: scripts/harvest_social.py Reddit zero-cost harvester & tracked RFQ reverse-funnel PushPlus link verified");

  // Seed 1 no-contact Reddit lead into D1 so we can test reverse-lookup + WA guard + Spintax + Flywheel bar in Chrome
  await callApi(worker, env, "POST", "/api/internal/social-harvest/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
    body: {
      leads: [
        {
          platform: "reddit",
          externalCommentId: "rd_v52_chrome",
          countryEn: "Saudi Arabia",
          countryCn: "沙特阿拉伯",
          lang: "en",
          productCategory: "valve_pipe",
          intentGrade: "A",
          intentScore: 93,
          authorName: "u/riyadh_water_epc",
          commentText: "Need quote for DN315 PE100 HDPE pipes SDR17 and 12 inch gate valves PN16 for Saudi water line.",
          commentZh: "沙特市政水务项目急寻 DN315 PE100 SDR17 管道及 12 寸 PN16 闸阀厂家报价",
          postTitle: "[r/CivilEngineering] HDPE PE100 pipe & gate valve supplier?",
          postUrl: "https://www.reddit.com/r/CivilEngineering/comments/v52chrome",
          suggestedReply: "Hello, we are FriesGo Global direct factory for ISO 4427 PE100 pipes and API 600 gate valves.",
          publishedAt: new Date().toISOString(),
          replyVariant: "spec_expert",
        },
      ],
      run: { triggerSource: "cron", platforms: ["reddit"], scannedComments: 15, estApifyUsd: 0 },
    },
  });

  // Start local proxy server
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
      const wRes = await worker.fetch(wReq, env);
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
      ext === ".png" ? "image/png" : "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime });
    res.end(fs.readFileSync(filePath));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  const chrome = await launchChromeCdp({ width: 1280, height: 900 });
  try {
    // V5.2-3: Upgraded rfq.html Factory Trust Proof + Quick Valve/PE Presets at 360px Arabic RTL
    await chrome.setViewport(360, 800);
    await chrome.navigate(`http://127.0.0.1:${port}/rfq.html?lang=ar&country=Saudi%20Arabia&prod=valves`);
    const rfqRes = await chrome.evaluate(`(() => {
      const proof = document.getElementById("rfqFactoryProof");
      const firstPreset = document.querySelector("#rfqSpecPresets button[data-preset-txt]");
      if (firstPreset) firstPreset.click();
      const demVal = document.getElementById("rfqDemand").value;
      const stdVal = document.getElementById("rfqStandard").value;
      const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return {
        hasProof: !!(proof && proof.textContent.includes("ISO 9001") && proof.textContent.includes("ISO 4427")),
        presetFilled: demVal.includes("Gate Valves") && stdVal.includes("API 600"),
        dir: document.documentElement.dir,
        overflow,
      };
    })()`);
    assert.equal(rfqRes.hasProof, true, "rfq.html must render Factory Trust & Certification ribbon");
    assert.equal(rfqRes.presetFilled, true, "Clicking Valve/PE preset chip must pre-fill requirement and standard");
    assert.equal(rfqRes.dir, "rtl");
    assert.equal(rfqRes.overflow, 0, `360px Arabic RTL rfq.html overflow must be 0px, got ${rfqRes.overflow}px`);
    console.log("  PASS V5.2-3: rfq.html Factory Trust Proof & Valve/PE Quick Spec Presets (360px Arabic RTL 0px overflow) verified");

    // V5.2-4: Desktop index.html — PDF Quote Generator, PE Nesting Calculator, Valve Converter, Spintax, Reverse Lookup & Flywheel Bar
    await chrome.setViewport(1280, 900);
    await chrome.navigate(`http://127.0.0.1:${port}/index.html`);
    const deskRes = await chrome.evaluate(`(async () => {
      window.FG_CLOUD.setApiBase("http://127.0.0.1:${port}");
      localStorage.setItem("friesgo_cloud_session_v1", JSON.stringify({ token: ${JSON.stringify(adminToken)}, user: { login_id: "boss_v52", role: "super_admin" } }));
      await window.FG_AUTO_SOCIAL.renderHomePreview(document.getElementById("homeSocialPreview"));
      const hasFlywheelBar = !!document.getElementById("fgHomeFlywheelBar");

      // P1: PE100 Nesting Optimizer & Valve Converter math + DOM
      navigateTo("container-calc");
      const nestPlan = window.FG_VALVE_PIPE_PRO.computePeNestingPlan(315, "17", "40HQ", 18);
      const nestCardOk = !!document.getElementById("fgValvePipeProCard") && document.getElementById("peNestResult").textContent.includes("DN315");

      // P1: Corporate A4 PDF Quotation / PI modal, live total bar & Arabic RTL HTML generator
      navigateTo("quote-calc");
      document.getElementById("btnOpenPdfQuote").click();
      const pdfModalOpen = !document.getElementById("fgPdfQuoteModal").hidden;
      const pdfLiveTotText = (document.getElementById("pdfLiveTotalBar") || {}).textContent || "";
      const pdfHtml = window.FG_VALVE_PIPE_PRO.buildCorporateQuoteHtml({
        quoteNo: "FG-QT-20261203-888",
        date: "2026-12-03",
        docType: "pi",
        lang: "en",
        incoterm: "CIF",
        currency: "USD",
        buyerCompany: "Riyadh Water EPC",
        country: "Saudi Arabia",
        freight: 3200,
        items: [{ desc: "DN315 PE100 HDPE Pipe SDR17", spec: "ISO 4427 · 40HQ Nested", qty: 1000, unit: "M", unitPrice: 28.5 }],
      });
      const pdfHtmlAr = window.FG_VALVE_PIPE_PRO.buildCorporateQuoteHtml({
        quoteNo: "FG-QT-20261203-889",
        date: "2026-12-03",
        docType: "qt",
        lang: "ar",
        incoterm: "FOB",
        currency: "USD",
        buyerCompany: "Al-Riyadh Valves Co.",
        country: "Saudi Arabia",
        items: [{ desc: "Gate Valve DN150", spec: "API 600 PN16", qty: 50, unit: "PCS", unitPrice: 120 }],
      });
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      const pdfClosedOnEsc = document.getElementById("fgPdfQuoteModal").hidden;

      // P0+P2: Social Inbox no-contact reverse lookup, Custom Brand RFQ override, Spintax rewriter & WA Guard
      localStorage.setItem("friesgo_custom_rfq_base_v1", "https://quote.testbrand.com/rfq.html");
      navigateTo("social-inbox-page");
      await new Promise((r) => setTimeout(r, 450));
      const detailTxt = document.getElementById("fgShDetailPane").textContent;
      const hasReverseLookup = detailTxt.includes("Google反查公司/邮箱") && detailTxt.includes("LinkedIn找采购");
      const copyRfqEl = document.querySelector("#fgShDetailPane button[data-sh-copy-rfq]");
      const hasCopyRfqBtn = !!copyRfqEl;
      const customDomainApplied = !!(copyRfqEl && (copyRfqEl.getAttribute("data-sh-copy-rfq") || "").startsWith("https://quote.testbrand.com/rfq.html?"));
      localStorage.removeItem("friesgo_custom_rfq_base_v1");
      const beforeReply = document.getElementById("fgShReplyBody").textContent;
      document.querySelector("#fgShDetailPane button[data-sh-spintax]").click();
      const afterReply = document.getElementById("fgShReplyBody").textContent;
      const wa0 = window.FG_WA_GUARD.getDailyStats().count;
      const wa1 = window.FG_WA_GUARD.recordSend().count;

      // AI Ops Settings: Reddit checkbox + 24-competitor seed button
      navigateTo("ai-ops-page", { aiTab: "settings" });
      await new Promise((r) => setTimeout(r, 450));
      const hasSeedBtn = !!document.getElementById("btnShSeedValvePack");
      const hasRedditCb = !!document.querySelector('#fgAiOpsBody input.shCfgPlat[value="reddit"]');
      const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);

      return {
        hasFlywheelBar,
        nestLayers: nestPlan.layers.length,
        nestSavedPct: nestPlan.freightSavedPct,
        nestTons: nestPlan.totalTons,
        nestCardOk,
        pdfModalOpen,
        pdfClosedOnEsc,
        pdfHasLiveTot: pdfLiveTotText.includes("整单总额") && pdfLiveTotText.includes("USD"),
        pdfHasGrandTotal: pdfHtml.includes("PROFORMA INVOICE") && pdfHtml.includes("31,700.00") && pdfHtml.includes("EN 12266"),
        pdfArRtlOk: pdfHtmlAr.includes('lang="ar" dir="rtl"'),
        hasReverseLookup,
        hasCopyRfqBtn,
        customDomainApplied,
        spintaxChanged: afterReply !== beforeReply && afterReply.length > 20,
        waIncremented: wa1 === wa0 + 1,
        hasSeedBtn,
        hasRedditCb,
        overflow,
      };
    })()`);
    assert.equal(deskRes.hasFlywheelBar, true, "Home dashboard must display AI flywheel inbox-zero progress bar");
    assert.ok(deskRes.nestLayers >= 2 && deskRes.nestSavedPct >= 30 && deskRes.nestTons <= 26.5, `Expected valid multi-layer PE100 nesting within 26.5T limit, got ${JSON.stringify(deskRes)}`);
    assert.equal(deskRes.nestCardOk, true);
    assert.equal(deskRes.pdfModalOpen, true, "Formal PDF Quote/PI modal must open from #quote-calc");
    assert.equal(deskRes.pdfClosedOnEsc, true, "Pressing Escape must close PDF Quote/PI modal");
    assert.equal(deskRes.pdfHasLiveTot, true, "PDF Quote/PI modal must render live subtotal/total bar");
    assert.equal(deskRes.pdfHasGrandTotal, true, "Corporate PI HTML must compute subtotal+freight=$31,700.00 and include EN 12266 QC terms");
    assert.equal(deskRes.pdfArRtlOk, true, "Arabic corporate quotation HTML must emit lang=ar dir=rtl");
    assert.equal(deskRes.hasReverseLookup, true, "No-contact social lead must show 1-click Google/LinkedIn/Maps reverse lookup");
    assert.equal(deskRes.hasCopyRfqBtn, true, "Inspector must expose 1-click Copy Reply + Tracked RFQ Link");
    assert.equal(deskRes.customDomainApplied, true, "Custom brand RFQ domain in localStorage must override tracked RFQ URL host");
    assert.equal(deskRes.spintaxChanged, true, "Spintax button must rewrite opening script cleanly");
    assert.equal(deskRes.waIncremented, true, "WhatsApp anti-ban daily guard must increment send count");
    assert.equal(deskRes.hasSeedBtn && deskRes.hasRedditCb, true, "Settings must expose 24-competitor seed pack and Reddit toggle");
    assert.equal(deskRes.overflow, 0);
    console.log(`  PASS V5.2-4: PDF Quotation/PI (RTL+LiveTot+Esc), PE100 Nesting (${deskRes.nestLayers} layers, -${deskRes.nestSavedPct}% freight, ${deskRes.nestTons}T), Custom RFQ, Spintax & WA Guard verified`);

    // V5.2-5: Mobile 360px Quick-Nav More Drawer + Container Nesting Card + PDF Modal Dark/Mobile 0px Internal Overflow
    await chrome.setViewport(360, 800);
    await new Promise((r) => setTimeout(r, 250));
    const mobRes = await chrome.evaluate(`(async () => {
      document.documentElement.setAttribute("data-theme", "dark");
      navigateTo("quote-calc");
      await new Promise((r) => setTimeout(r, 200));
      document.getElementById("btnOpenPdfQuote").click();
      await new Promise((r) => setTimeout(r, 200));
      const dlg = document.querySelector("#fgPdfQuoteModal .fg-modal-dialog");
      const firstInp = document.querySelector("#pdfItemsWrap .pdf-item-row input");
      const pdfDlgIntOvf = dlg ? Math.max(0, dlg.scrollWidth - dlg.clientWidth) : 999;
      const darkInpBg = firstInp ? getComputedStyle(firstInp).backgroundColor : "";
      document.getElementById("btnClosePdfQuoteModal").click();
      await new Promise((r) => setTimeout(r, 150));

      navigateTo("container-calc");
      await new Promise((r) => setTimeout(r, 200));
      const ovCtn = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const moreBtn = document.getElementById("btnMobileMoreNav");
      const moreDisp = getComputedStyle(moreBtn).display;
      moreBtn.click();
      const drawerVisible = !document.getElementById("mobileMoreDrawer").hidden;
      const ovDrawer = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      document.querySelector('#mobileMoreDrawer button[data-home-jump="ai-ops-page"]').click();
      await new Promise((r) => setTimeout(r, 250));
      const drawerClosedAfterTap = document.getElementById("mobileMoreDrawer").hidden;
      const aiOpsActive = document.getElementById("ai-ops-page").classList.contains("fg-active");
      return { pdfDlgIntOvf, darkInpBg, ovCtn, moreDisp, drawerVisible, ovDrawer, drawerClosedAfterTap, aiOpsActive };
    })()`);
    assert.ok(mobRes.pdfDlgIntOvf <= 2, `360px PDF Modal internal horizontal overflow must be <=2px, got ${mobRes.pdfDlgIntOvf}px`);
    assert.notEqual(mobRes.darkInpBg, "rgb(255, 255, 255)", `Dark Mode PDF item inputs must not render stark white, got ${mobRes.darkInpBg}`);
    assert.equal(mobRes.ovCtn, 0, `360px container-calc + PE Nesting overflow must be 0px, got ${mobRes.ovCtn}px`);
    assert.notEqual(mobRes.moreDisp, "none", "Mobile ☰ More Nav button must be visible at 360px");
    assert.equal(mobRes.drawerVisible, true, "Clicking ☰ must open #mobileMoreDrawer");
    assert.equal(mobRes.ovDrawer, 0, "Open mobile drawer must have 0px horizontal overflow");
    assert.equal(mobRes.drawerClosedAfterTap && mobRes.aiOpsActive, true, "Tapping AI Ops inside drawer must navigate and close drawer");
    assert.equal(chrome.pageErrors.length, 0, `Expected 0 pageErrors, got: ${chrome.pageErrors.join("; ")}`);
    console.log("  PASS V5.2-5: Mobile 360px PDF Modal (0px internal overflow + Dark inputs), ☰ Drawer & PE Nesting verified");
  } finally {
    await chrome.close();
    server.close();
  }

  console.log("\n✅ ALL V5.2 ORDER-CLOSING, REDDIT/COMPETITOR SEED, PDF QUOTE, PE NESTING & WA GUARD GATES PASSED!");
})().catch((err) => {
  console.error("\n❌ V5.2 verification FAILED:", err);
  process.exit(1);
});
