#!/usr/bin/env node
"use strict";
// FriesGo Global V5.1 Modern SaaS UI/UX Redesign Verification Suite:
// - Style A (Clean Modern SaaS Light #F8FAFC) + Style D (Dark Command Center #0B1120) theme verification
// - Home Workspace declutter (#homeBtnSocial, live #homeSocialPreview top-3 leads, #socialHotBadge, collapsed drawers)
// - First-class Full-Page Apollo/OKKI 2-Pane Master-Detail Social Lead Inbox (#social-inbox-page):
//   left 3-line scannable queue, right sticky inspector, J/K keyboard nav, 1-click claim, quiet triage auto-advance
// - First-class Full-Page 3-Tab AI Ops & ROI Console (#ai-ops-page):
//   Tab 1: AI Self-Evolution Engine (Bandit + Noise Shield + A/B + Watchlists)
//   Tab 2: Multi-Channel / Language ROI Review
//   Tab 3: Auto-Harvest Schedule & Competitor Watchlist Settings
// - Deep-link ?open=autosocial opens full-page #social-inbox-page (zero modal prison)
// - Sidebar quiet bottom 146-country market reference still 100% routable
// - Desktop (1280x900) & Mobile (360x800) 0px horizontal overflow & 0 pageErrors

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");
const { spawnChromeEphemeralCdp } = require("./_chrome.cjs");

const ROOT = path.resolve(__dirname, "..");

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : "";
}
const SHOTS_DIR = parseArg("--shots-dir");

async function launchChromeCdp({ width = 1280, height = 900 } = {}) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-v51-chrome-"));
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
      await new Promise((r) => setTimeout(r, 700));
    },
    async evaluate(expr) {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.text + " " + (r.exceptionDetails.exception?.description || ""));
      }
      return r.result.value;
    },
    async screenshot(filePath) {
      const res = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(filePath, Buffer.from(res.data, "base64"));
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
      const results = [];
      for (const s of stmts) results.push(await s.run());
      return results;
    },
  };
}

function runMigrations(sqliteDb) {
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
    sqliteDb.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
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
  console.log("=== FriesGo Global V5.1 Modern SaaS UI/UX Redesign Verification Suite ===");

  const sqlite = new DatabaseSync(":memory:");
  runMigrations(sqlite);
  const db = createD1Adapter(sqlite);
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
  const worker = workerMod.default;

  const env = {
    DB: db,
    ENVIRONMENT: "staging",
    AUTH_PEPPER: "test_pepper_v51_0001",
    TOTP_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
    BOOTSTRAP_ENABLED: "1",
    BOOTSTRAP_SECRET: "boot_secret_v51_test_001",
    OPS_SERVICE_TOKEN: "ops_tok_v51_secret_token",
    V3_SLICE1_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
  };

  // Bootstrap admin user + confirm TOTP
  const boot = await callApi(worker, env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss_v51", display_name: "V51 Admin", password: "StrongPassword123!" },
  });
  assert.ok([200, 201].includes(boot.status));
  const login = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "boss_v51", password: "StrongPassword123!" },
  });
  assert.equal(login.status, 200);
  const adminToken = login.data.token;
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const totpSetup = await callApi(worker, env, "POST", "/api/auth/totp/setup", { token: adminToken });
  await callApi(worker, env, "POST", "/api/auth/totp/confirm", {
    token: adminToken,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });

  // Bootstrap evolution dashboard so arms/noise rules exist
  const evoInit = await callApi(worker, env, "GET", "/api/social-evolution/dashboard", { token: adminToken });
  assert.equal(evoInit.status, 200);

  // Seed realistic 7-day Valve & PE Pipe leads (A & B grades)
  const nowIso = new Date().toISOString();
  const ing = await callApi(worker, env, "POST", "/api/internal/social-harvest/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
    body: {
      leads: [
        {
          platform: "youtube",
          externalCommentId: "yt_v51_1",
          countryEn: "Saudi Arabia",
          countryCn: "沙特阿拉伯",
          lang: "ar",
          productCategory: "valve_pipe",
          intentGrade: "A",
          intentScore: 96,
          authorName: "Eng. Khalid Al-Harbi",
          commentText: "كم سعر صمام بوابة 6 بوصة PN16؟ تواصل واتساب +966551234567",
          commentZh: "求购 6寸 PN16 工业闸阀报价，已留沙特 WhatsApp 急需工厂直报价",
          postTitle: "DN150 Gate Valve Pressure Test Factory",
          postUrl: "https://www.youtube.com/watch?v=v51test001",
          contactPhone: "+966551234567",
          contactWhatsapp: "+966551234567",
          contactEmail: "khalid@riyadhpiping.sa",
          contactWebsite: "https://riyadhpiping.sa",
          suggestedReply: "مرحباً Eng. Khalid، نحن مصنع FriesGo Global لصمامات البوابة DN150 PN16...",
          publishedAt: nowIso,
          postTitleZh: "DN150 闸阀工厂打压测试实拍",
          replyCount: 0,
          bioEnriched: true,
          websiteEnriched: true,
          emailMxValid: true,
          replyVariant: "spec_expert",
        },
        {
          platform: "tiktok",
          externalCommentId: "tt_v51_2",
          countryEn: "Malaysia",
          countryCn: "马来西亚",
          lang: "ms",
          productCategory: "valve_pipe",
          intentGrade: "A",
          intentScore: 91,
          authorName: "Maju Piping Sdn Bhd",
          commentText: "Berapa harga paip HDPE PE100 SDR11 DN200 untuk projek air?",
          commentZh: "询问水务项目用 PE100 SDR11 DN200 HDPE 给水管批发价格",
          postTitle: "HDPE PE100 Pipe Butt Fusion Site",
          postUrl: "https://www.tiktok.com/@pepipe/video/51002",
          contactPhone: "+60123456789",
          contactWhatsapp: "+60123456789",
          suggestedReply: "Hi Maju Piping, kami pembekal terus kilang untuk paip HDPE PE100 SDR11 DN200...",
          publishedAt: nowIso,
          postTitleZh: "HDPE PE100 管道工地热熔对接现场",
          replyCount: 0,
          signalKind: "pain_point",
          replyVariant: "factory_direct",
        },
        {
          platform: "facebook",
          externalCommentId: "fb_v51_3",
          countryEn: "Mexico",
          countryCn: "墨西哥",
          lang: "es",
          productCategory: "valve_pipe",
          intentGrade: "B",
          intentScore: 74,
          authorName: "Valvulas del Norte SA",
          commentText: "¿Envían catálogo de válvulas mariposa y bridas ANSI a Monterrey?",
          commentZh: "咨询蝶阀及 ANSI 法兰目录，确认是否支持发往墨西哥蒙特雷",
          postTitle: "ANSI Butterfly Valve & Flange Stock",
          postUrl: "https://www.facebook.com/ads/library/?id=51003",
          contactEmail: "compras@valvulasnorte.mx",
          suggestedReply: "Hola equipo de Valvulas del Norte, con gusto compartimos el catálogo ANSI...",
          publishedAt: nowIso,
          postTitleZh: "ANSI 蝶阀与工业法兰现货仓库",
          replyVariant: "pain_switcher",
        },
      ],
      run: { triggerSource: "cron", platforms: ["youtube", "tiktok", "facebook"], scannedComments: 180, estApifyUsd: 0.42 },
    },
  });
  assert.equal(ing.status, 200);

  // Start local HTTP server proxying /api/* to Worker and serving static site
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
      ext === ".png" ? "image/png" :
      "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime });
    res.end(fs.readFileSync(filePath));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  if (SHOTS_DIR) fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const chrome = await launchChromeCdp({ width: 1280, height: 900 });

  try {
    await chrome.navigate(`http://127.0.0.1:${port}/index.html`);

    // 1. Seed authenticated session & force Light Mode (Style A) + check Home Workspace declutter
    const homeCheck = await chrome.evaluate(`(async () => {
      document.documentElement.setAttribute("data-theme", "light");
      localStorage.setItem("friesgo_theme", "light");
      window.FG_CLOUD.setApiBase("http://127.0.0.1:${port}");
      localStorage.setItem("friesgo_cloud_session_v1", JSON.stringify({ token: ${JSON.stringify(adminToken)}, user: { login_id: "boss_v51", role: "super_admin" } }));
      if (window.FG_AUTO_SOCIAL) {
        await window.FG_AUTO_SOCIAL.renderHomePreview(document.getElementById("homeSocialPreview"));
      }
      await new Promise((r) => setTimeout(r, 300));
      const bg = getComputedStyle(document.body).backgroundColor;
      const badge = document.getElementById("socialHotBadge");
      const previewTxt = (document.getElementById("homeSocialPreview") || {}).textContent || "";
      const funnelOpen = !!document.getElementById("homeWeeklyFunnelCard").open;
      const shortOpen = !!document.getElementById("homeShortcutsDrawer").open;
      const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return {
        bg,
        badgeVisible: badge && !badge.hidden,
        badgeText: badge ? badge.textContent : "",
        hasPreviewLeads: previewTxt.includes("PN16") && previewTxt.includes("PE100"),
        funnelOpen,
        shortOpen,
        overflow,
      };
    })()`);
    assert.equal(homeCheck.bg, "rgb(248, 250, 252)", `Expected Style A #F8FAFC light canvas, got ${homeCheck.bg}`);
    assert.equal(homeCheck.badgeVisible, true, "Live sidebar #socialHotBadge should be visible");
    assert.equal(homeCheck.badgeText, "2", "Badge should show 2 A-tier hot leads");
    assert.equal(homeCheck.hasPreviewLeads, true, "Home Social Preview should show live Valve & PE pipe hot leads");
    assert.equal(homeCheck.funnelOpen, false, "#homeWeeklyFunnelCard should be collapsed by default");
    assert.equal(homeCheck.shortOpen, false, "#homeShortcutsDrawer should be collapsed by default");
    assert.equal(homeCheck.overflow, 0);
    if (SHOTS_DIR) await chrome.screenshot(path.join(SHOTS_DIR, "01_home_light_style_a.png"));
    console.log("  PASS V5.1-1: Style A Light Theme (#F8FAFC), Home declutter, live Top-3 Social Preview & Sidebar Hot Badge verified");

    // 2. Navigate to full-page Social Hot Leads Master-Detail Inbox via sidebar
    const inboxCheck = await chrome.evaluate(`(async () => {
      document.querySelector('.ws-btn[data-ws="social"]').click();
      await new Promise((r) => setTimeout(r, 450));
      const secActive = document.getElementById("social-inbox-page").classList.contains("fg-active");
      const splitEl = document.getElementById("fgShSplitWrap");
      const splitCols = getComputedStyle(splitEl).gridTemplateColumns.split(" ").length;
      const rowCount = document.querySelectorAll("#fgShLeadsList .fg-inbox-row").length;
      const detail1 = document.getElementById("fgShDetailPane").textContent;
      // Press 'j' keyboard shortcut to select 2nd lead
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "j" }));
      await new Promise((r) => setTimeout(r, 100));
      const detail2 = document.getElementById("fgShDetailPane").textContent;
      const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return {
        secActive,
        splitCols,
        rowCount,
        detail1HasSaudi: detail1.includes("Eng. Khalid Al-Harbi") && detail1.includes("MX验活"),
        detail2HasMalaysia: detail2.includes("Maju Piping Sdn Bhd") && detail2.includes("PE100"),
        overflow,
      };
    })()`);
    assert.equal(inboxCheck.secActive, true, "#social-inbox-page must activate as full-page section");
    assert.equal(inboxCheck.splitCols, 2, "Desktop Social Inbox must render 2-pane Master-Detail split layout");
    assert.equal(inboxCheck.rowCount, 3, "Should display 3 seeded A/B leads in left queue");
    assert.equal(inboxCheck.detail1HasSaudi, true, "Right inspector should display 1st Saudi Valve lead & MX status");
    assert.equal(inboxCheck.detail2HasMalaysia, true, "Keyboard 'j' should advance right inspector to 2nd Malaysia PE Pipe lead");
    assert.equal(inboxCheck.overflow, 0);
    if (SHOTS_DIR) await chrome.screenshot(path.join(SHOTS_DIR, "02_social_inbox_light.png"));
    console.log("  PASS V5.1-2: Full-Page Apollo/OKKI 2-Pane Master-Detail Social Inbox & J/K Keyboard Navigation verified");

    // 3. Switch to Style D Dark Command Center (#0B1120) via #themeBtn & verify contrast/bg
    const darkCheck = await chrome.evaluate(`(async () => {
      document.getElementById("themeBtn").click();
      await new Promise((r) => setTimeout(r, 150));
      const theme = document.documentElement.getAttribute("data-theme");
      const bg = getComputedStyle(document.body).backgroundColor;
      const overflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return { theme, bg, overflow };
    })()`);
    assert.equal(darkCheck.theme, "dark");
    assert.equal(darkCheck.bg, "rgb(11, 17, 32)", `Expected Style D #0B1120 dark canvas, got ${darkCheck.bg}`);
    assert.equal(darkCheck.overflow, 0);
    if (SHOTS_DIR) await chrome.screenshot(path.join(SHOTS_DIR, "03_social_inbox_dark_style_d.png"));
    console.log("  PASS V5.1-3: Style D Dark Command Center (#0B1120) toggle verified");

    // 4. Switch back to Light Mode and verify Full-Page 3-Tab AI Ops & ROI Console (#ai-ops-page)
    const aiOpsCheck = await chrome.evaluate(`(async () => {
      document.getElementById("themeBtn").click();
      document.querySelector('.ws-btn[data-ws="aiops"]').click();
      await new Promise((r) => setTimeout(r, 450));
      const secActive = document.getElementById("ai-ops-page").classList.contains("fg-active");
      const evoText = document.getElementById("fgAiOpsBody").textContent;
      const evoOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);

      document.querySelector('#fgAiOpsHost button[data-aiops-tab="roi"]').click();
      await new Promise((r) => setTimeout(r, 400));
      const roiText = document.getElementById("fgAiOpsBody").textContent;
      const roiOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);

      document.querySelector('#fgAiOpsHost button[data-aiops-tab="settings"]').click();
      await new Promise((r) => setTimeout(r, 400));
      const cfgText = document.getElementById("fgAiOpsBody").textContent;
      const cfgOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);

      // Return to evolution tab for screenshot
      document.querySelector('#fgAiOpsHost button[data-aiops-tab="evolution"]').click();
      await new Promise((r) => setTimeout(r, 350));

      return {
        secActive,
        hasEvo: evoText.includes("Bandit 词库") && evoText.includes("动态去噪黑名单"),
        hasRoi: roiText.includes("社媒平台 ROI 对比") || roiText.includes("多渠道"),
        hasCfg: cfgText.includes("月度 Apify 硬熔断") && cfgText.includes("竞品 / 同行自动监控主页清单"),
        maxOverflow: Math.max(evoOverflow, roiOverflow, cfgOverflow),
      };
    })()`);
    assert.equal(aiOpsCheck.secActive, true);
    assert.equal(aiOpsCheck.hasEvo, true, "AI Ops Tab 1 must render Bandit + Noise Shield");
    assert.equal(aiOpsCheck.hasRoi, true, "AI Ops Tab 2 must mount full-page ROI review");
    assert.equal(aiOpsCheck.hasCfg, true, "AI Ops Tab 3 must render schedule, budget & watchlists");
    assert.equal(aiOpsCheck.maxOverflow, 0);
    if (SHOTS_DIR) await chrome.screenshot(path.join(SHOTS_DIR, "04_aiops_console_light.png"));
    console.log("  PASS V5.1-4: Full-Page 3-Tab AI Operations Console (Evolution / ROI / Settings) verified");

    // 5. Verify ?open=autosocial deep-link opens full-page #social-inbox-page (ZERO modal prison!)
    await chrome.navigate(`http://127.0.0.1:${port}/index.html?open=autosocial`);
    await new Promise((r) => setTimeout(r, 450));
    const deepCheck = await chrome.evaluate(`(() => {
      const socialActive = document.getElementById("social-inbox-page").classList.contains("fg-active");
      const modal = document.getElementById("fgIntelWarehouseModal");
      const modalHidden = !modal || modal.hidden;
      // Also verify quiet bottom 146-country market nav still works!
      document.querySelector('.ws-btn[data-ws="market"]').click();
      const marketActive = document.getElementById("panel-market").classList.contains("fg-active");
      return { socialActive, modalHidden, marketActive };
    })()`);
    assert.equal(deepCheck.socialActive, true, "?open=autosocial must open full-page #social-inbox-page");
    assert.equal(deepCheck.modalHidden, true, "?open=autosocial must NOT trap user inside #fgIntelWarehouseModal");
    assert.equal(deepCheck.marketActive, true, "Quiet bottom 146-country market reference button must route cleanly");
    console.log("  PASS V5.1-5: ?open=autosocial Full-Page Deep-Link & Quiet 146-Country Market Nav verified");

    // 6. Verify 360px Mobile Viewport across Home, Social Inbox & AI Ops (0px horizontal overflow & 0 pageErrors)
    await chrome.setViewport(360, 800);
    await new Promise((r) => setTimeout(r, 250));
    const mobCheck = await chrome.evaluate(`(async () => {
      const checkPage = async (target) => {
        navigateTo(target);
        await new Promise((r) => setTimeout(r, 350));
        return Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      };
      const ovHome = await checkPage("home-workspace");
      const ovSocial = await checkPage("social-inbox-page");
      const splitColsMob = getComputedStyle(document.getElementById("fgShSplitWrap")).gridTemplateColumns.split(" ").length;
      const ovAiOps = await checkPage("ai-ops-page");
      document.querySelector('#fgAiOpsHost button[data-aiops-tab="settings"]').click();
      await new Promise((r) => setTimeout(r, 300));
      const ovAiCfg = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      return { ovHome, ovSocial, splitColsMob, ovAiOps, ovAiCfg };
    })()`);
    assert.equal(mobCheck.ovHome, 0, `360px Home overflow must be 0px, got ${mobCheck.ovHome}px`);
    assert.equal(mobCheck.ovSocial, 0, `360px Social Inbox overflow must be 0px, got ${mobCheck.ovSocial}px`);
    assert.equal(mobCheck.splitColsMob, 1, "360px Social Inbox must stack cleanly into 1 column");
    assert.equal(mobCheck.ovAiOps, 0, `360px AI Ops Evolution overflow must be 0px, got ${mobCheck.ovAiOps}px`);
    assert.equal(mobCheck.ovAiCfg, 0, `360px AI Ops Settings overflow must be 0px, got ${mobCheck.ovAiCfg}px`);
    assert.equal(chrome.pageErrors.length, 0, `Expected 0 pageErrors, got: ${chrome.pageErrors.join("; ")}`);
    console.log("  PASS V5.1-6: Mobile 360px Home / Social Inbox / AI Ops (0px overflow, 1-col stack, 0 pageErrors) verified");
  } finally {
    await chrome.close();
    server.close();
  }

  console.log("\n✅ ALL V5.1 MODERN SAAS UI/UX REDESIGN GATES PASSED!");
})().catch((err) => {
  console.error("\n❌ V5.1 UI/UX verification FAILED:", err);
  process.exit(1);
});
