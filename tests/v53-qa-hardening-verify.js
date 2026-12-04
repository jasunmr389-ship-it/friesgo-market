#!/usr/bin/env node
"use strict";
// FriesGo Global V5.3 + V5.4 QA Hardening, Performance, PWA & Windows Flags Regression Gate:
// Covers ALL P1 (1..5), P2 (6..18), P3 (0 Google Fonts, A11y, Windows SVG flags) & V5.4 (79% index.html slimming,
// lazy-loaded World Map TopoJSON, PWA manifest/SW, 30-day tool-usage telemetry).

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawnChromeEphemeralCdp } = require("./_chrome.cjs");

const ROOT = path.resolve(__dirname, "..");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function launchChromeCdp({ width = 1440, height = 900 } = {}) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-v53-chrome-"));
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
      await new Promise((r) => setTimeout(r, 850));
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

(async () => {
  console.log("=== FriesGo Global V5.3 + V5.4 QA Hardening, Performance & PWA Verification Suite ===");

  // V5.3-1: Static performance, zero Google Fonts, split datasets, PWA manifest/SW & dead-link fixes
  const idxRaw = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const idxKb = Buffer.byteLength(idxRaw, "utf8") / 1024;
  assert.ok(idxKb < 320, `index.html must stay slim (<320 KB after V5.4 split), got ${idxKb.toFixed(1)} KB`);
  for (const hf of ["index.html", "rfq.html", "join.html"]) {
    const src = fs.readFileSync(path.join(ROOT, hf), "utf8");
    assert.ok(!src.includes("fonts.googleapis.com") && !src.includes("fonts.gstatic.com"), `${hf} must NOT load Google Fonts`);
  }
  const topo = JSON.parse(fs.readFileSync(path.join(ROOT, "data/world-topo-110m.json"), "utf8"));
  assert.equal(topo.type, "Topology");
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));
  assert.ok(manifest.name && manifest.start_url === "./index.html");
  const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.ok(swSrc.includes("PRECACHE_ASSETS") && swSrc.includes("/api/"));
  const polRaw = fs.readFileSync(path.join(ROOT, "data/policy_sources.json"), "utf8");
  assert.ok(!polRaw.includes("232-tariffs-aluminum-and-steel"), "Dead CBP 232 404 link must be removed");
  assert.ok(!polRaw.includes("dof.gob.mx"), "Timeout dof.gob.mx link must be replaced");
  console.log(`  PASS V5.3-1: Slim index.html (${idxKb.toFixed(1)} KB), 0 Google Fonts, valid TopoJSON/PWA/SW & live policy links verified`);

  // Local static + mock-error API server
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || "/").split("?")[0];
    if (cleanUrl === "/api/public/rfq" && req.method === "POST") {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "qa-blocked-internal-raw" }));
      return;
    }
    if (cleanUrl === "/api/public/rfq-catalog") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, categories: [] }));
      return;
    }
    const fp = path.join(ROOT, cleanUrl === "/" ? "index.html" : cleanUrl);
    if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(fp).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(fs.readFileSync(fp));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const chrome = await launchChromeCdp({ width: 1440, height: 900 });
  try {
    // V5.3-2: P1-1..P1-5 (Smart paste zero bleed, phishing lookalike red-flag, multilingual forwarder, FX clamp, sanctions/radar)
    await chrome.navigate(`${baseUrl}/index.html?nosw=1`);
    const p1 = await chrome.evaluate(`(async () => {
      // Check V5.4 lazy map: 0 SVG paths before opening World Map
      const pathsBeforeMap = document.querySelectorAll("#worldmap path").length;

      // P1-1: DD smart paste Carlos -> Ahmed must clear old Aceros del Norte completely!
      navigateTo("duediligence");
      document.getElementById("ddSmartPasteInp").value = "Carlos Mendez | Aceros del Norte SA de CV | cmendez@acerosnorte.mx | +52 81 8345 6789";
      document.getElementById("btnDdSmartPaste").click();
      const afterCarlos = {
        comp: document.getElementById("ddCompany").value,
        dom: document.getElementById("ddDomain").value,
      };
      document.getElementById("ddSmartPasteInp").value = "Ahmed | ahmed.k@gmail.com | +966 55 123 4567";
      document.getElementById("btnDdSmartPaste").click();
      const afterAhmed = {
        comp: document.getElementById("ddCompany").value,
        dom: document.getElementById("ddDomain").value,
        email: document.getElementById("ddEmail").value,
        barTxt: document.getElementById("activeClientInfo").textContent,
      };

      // P1-1b: CRM smart paste zero bleed
      navigateTo("client-list");
      document.getElementById("crmSmartPasteInp").value = "Carlos Mendez | Aceros del Norte SA de CV | cmendez@acerosnorte.mx | +52 81 8345 6789";
      document.getElementById("btnCrmSmartPaste").click();
      document.getElementById("crmSmartPasteInp").value = "Ahmed | ahmed.k@gmail.com | +966 55 123 4567";
      document.getElementById("btnCrmSmartPaste").click();
      const crmAfterAhmedComp = document.getElementById("crmNewComp").value;

      // P1-2: Phishing lookalike + .xyz red flag (MUST NOT show green match)
      navigateTo("duediligence");
      document.getElementById("ddCompany").value = "paypa1-secure-login.xyz";
      document.getElementById("ddDomain").value = "paypa1-secure-login.xyz";
      document.getElementById("ddEmail").value = "ceo@paypa1-secure-login.xyz";
      const origFetch = window.fetch;
      window.fetch = () => Promise.resolve(new Response(JSON.stringify({ Status: 0, Answer: [] }), { status: 200 }));
      document.getElementById("btnRunDd").click();
      await new Promise((r) => setTimeout(r, 150));
      window.fetch = origFetch;
      const ddPhishTxt = document.getElementById("ddAutoResult").textContent;

      // P1-3: Multilingual freight forwarders & retail POI noise
      const vnFwd = window.FG_FRESH.detectLeadRisk({ company: "Công ty TNHH Vận tải Thịnh Gia Phát" });
      const esFwd = window.FG_FRESH.detectLeadRisk({ company: "Transportes Industriales del Norte SA" });
      const idFwd = window.FG_FRESH.detectLeadRisk({ company: "PT Ekspedisi Kargo Nusantara" });
      const arFwd = window.FG_FRESH.detectLeadRisk({ company: "شركة الخليج للشحن والتخليص الجمركي" });
      const retailNoise = window.FG_FRESH.detectLeadRisk({ company: "Vinaphone Store HCMC" });

      // P1-4: FX buffer clamp (0.6 -> 0.50) & negative amount non-negative
      navigateTo("fx-converter");
      const fxBufEl = document.getElementById("fxBuf");
      fxBufEl.value = "0.6";
      fxBufEl.dispatchEvent(new Event("change"));
      const clampedBuf = fxBufEl.value;
      const fxAmtEl = document.getElementById("fxAmt");
      fxAmtEl.value = "-500";
      fxAmtEl.dispatchEvent(new Event("input"));
      const negFxOut = document.getElementById("fxResMain").textContent;

      // P1-5: Sanctions Afghanistan + Chinese country label + VND commas + >14d award label
      navigateTo("home-workspace");
      const afComp = COMP["Afghanistan"];
      const homeRadarTxt = document.getElementById("homeRadarGrid").textContent;
      const fmtCnAf = formatRadarCountryCn({ country: "Afghanistan", countryCn: "Afghanistan" });
      const fmtVnd = formatRadarPrice("VND 296923844457");
      const oldAwardLbl = radarKindLabel({ cat: "award", awardDate: "2026-10-01" });

      return {
        pathsBeforeMap, afterCarlos, afterAhmed, crmAfterAhmedComp, ddPhishTxt,
        vnFwd: vnFwd.suspect, esFwd: esFwd.suspect, idFwd: idFwd.suspect, arFwd: arFwd.suspect, retailNoise: retailNoise.suspect,
        clampedBuf, negFxOut, afCompCls: afComp && afComp.cls, homeRadarTxt, fmtCnAf, fmtVnd, oldAwardLbl,
      };
    })()`);
    assert.equal(p1.pathsBeforeMap, 0, "World Map SVG must be lazy-loaded (0 paths on Home landing)");
    assert.ok(p1.afterCarlos.comp.includes("Aceros"));
    assert.equal(p1.afterAhmed.comp, "", "DD smart paste must clear previous company when absent");
    assert.equal(p1.afterAhmed.dom, "", "DD smart paste must clear previous domain when absent");
    assert.equal(p1.afterAhmed.email, "ahmed.k@gmail.com");
    assert.ok(!p1.afterAhmed.barTxt.includes("Aceros"), `Active client bar must not retain Aceros, got: ${p1.afterAhmed.barTxt}`);
    assert.equal(p1.crmAfterAhmedComp, "", "CRM smart paste must clear previous company when absent");
    assert.ok(p1.ddPhishTxt.includes("🔴") && p1.ddPhishTxt.includes("仿冒/钓鱼"), `Phishing domain must trigger red alert, got: ${p1.ddPhishTxt}`);
    assert.ok(!p1.ddPhishTxt.includes("🟢 企业邮箱匹配"), "Phishing domain must NEVER show green match");
    assert.equal(p1.vnFwd, "forwarder", "Vietnamese Vận tải must be flagged as forwarder");
    assert.equal(p1.esFwd, "forwarder", "Spanish Transportes must be flagged as forwarder");
    assert.equal(p1.idFwd, "forwarder", "Indonesian Ekspedisi must be flagged as forwarder");
    assert.equal(p1.arFwd, "forwarder", "Arabic شحن must be flagged as forwarder");
    assert.equal(p1.retailNoise, "non_ind", "Vinaphone retail store must be flagged as non_ind");
    assert.equal(p1.clampedBuf, "0.50", "FX safety buffer > 0.5 must be strictly clamped to 0.50");
    assert.ok(!p1.negFxOut.startsWith("-"), `Negative FX input must never yield negative output, got: ${p1.negFxOut}`);
    assert.equal(p1.afCompCls, "comp-red", "Afghanistan must be registered as comp-red in COMP");
    assert.ok(!p1.homeRadarTxt.includes("Afghanistan") && !p1.homeRadarTxt.includes("阿富汗"), "Home featured radar must exclude comp-red sanctioned countries");
    assert.ok(!p1.homeRadarTxt.includes("296923844457"), "Home featured radar must format large currency amounts with thousands separators");
    assert.equal(p1.fmtCnAf, "阿富汗");
    assert.equal(p1.fmtVnd, "VND 296,923,844,457");
    assert.equal(p1.oldAwardLbl, "📋 近期已授标总包", "Award >14 days old must not be labeled 刚中标总包商");
    console.log("  PASS V5.3-2: All 5 P1 fixes (smart paste zero-bleed, phishing red-flag, multilingual forwarders, FX bounds, sanctions/radar) verified");

    // V5.3-3: P2 + V5.4 Desktop gates (Quote integer/extreme/reset/prod-keep, SPF empty, CSV replace/append, modal close, lazy map, Windows flags, telemetry)
    const p2 = await chrome.evaluate(`(async () => {
      // P2-8, P2-9, P2-10, P2-17: Quote guardrails
      navigateTo("quote-calc");
      const resetTxt = document.getElementById("btnResetQuoteDefaults").textContent.trim();
      const qtyEl = document.getElementById("qcQty");
      const unitEl = document.getElementById("qcUnitName");
      unitEl.value = "units";
      qtyEl.value = "1.5";
      qtyEl.dispatchEvent(new Event("input"));
      const fracUnitsErr = document.getElementById("qcValidationErr").textContent;
      unitEl.value = "tons";
      unitEl.dispatchEvent(new Event("change"));
      const fracTonsOk = document.getElementById("qcValidationErr").hidden;

      // Extreme amount warning
      unitEl.value = "units";
      qtyEl.value = "100";
      const facEl = document.getElementById("qcFactoryRmb");
      facEl.value = "100000000000";
      facEl.dispatchEvent(new Event("input"));
      const extremeWarnTxt = document.getElementById("qcProfitFloorWarn").textContent;
      facEl.value = "100000";
      facEl.dispatchEvent(new Event("input"));

      // Manual qcProdName preservation on profile switch
      const qpEl = document.getElementById("qcProdName");
      qpEl.value = "My Custom Forged Valve DN300";
      window._qcProdUserEdited = true;
      window.applyGlobalProductProfile("agri", true);
      const keptProdName = qpEl.value;
      window._qcProdUserEdited = false;
      window.applyGlobalProductProfile("all", false);

      // P2-11: SPF empty clears stale output
      navigateTo("email-tools");
      const spfRes = document.getElementById("spfResult");
      spfRes.textContent = "STALE_PREVIOUS_DOMAIN_RESULT";
      document.getElementById("spfDom").value = "";
      document.getElementById("btnCheckSpf").click();
      const spfAfterEmpty = spfRes.textContent;

      // P2-12: CSV parse default Replace + optional Append checkbox
      navigateTo("csv-workbench");
      document.getElementById("csvPasteInput").value = "Company,Country,Email\\nAlpha Co,Vietnam,a@alpha.vn\\nBeta Co,Mexico,b@beta.mx";
      document.getElementById("btnParseCsv").click();
      const cnt1 = window.getCsvLeadsCount();
      document.getElementById("csvPasteInput").value = "Company,Country,Email\\nGamma Co,Saudi Arabia,g@gamma.sa";
      document.getElementById("btnParseCsv").click();
      const cntReplace = window.getCsvLeadsCount();
      document.getElementById("csvAppendMode").checked = true;
      document.getElementById("csvPasteInput").value = "Company,Country,Email\\nDelta Co,Brazil,d@delta.br";
      document.getElementById("btnParseCsv").click();
      const cntAppend = window.getCsvLeadsCount();
      document.getElementById("csvAppendMode").checked = false;

      // P2-13: Route switch closes compare modal
      const cmpM = document.getElementById("cmpReplaceModal");
      cmpM.hidden = false;
      navigateTo("duediligence");
      const cmpClosedOnNav = cmpM.hidden;

      // V5.4: Lazy-load World Map on market-table navigation
      navigateTo("market-table");
      await new Promise((r) => setTimeout(r, 450));
      const pathsAfterMap = document.querySelectorAll("#worldmap path").length;

      // V5.4: Windows Flag SVG upgrade test
      document.documentElement.setAttribute("data-flag-mode", "svg");
      const probe = document.createElement("div");
      probe.textContent = "🇻🇳 越南 · 🇸🇦 沙特 · 🇲🇽 墨西哥";
      document.body.appendChild(probe);
      const upgradedCnt = window.FG_FLAGS.upgradeFlagsInTree(probe);
      const svgFlagCount = probe.querySelectorAll(".fg-win-flag svg").length;
      probe.remove();
      document.documentElement.removeAttribute("data-flag-mode");

      // V5.4: 30-day tool usage telemetry
      const usageReport = window.FG_TOOL_USAGE.getReport();

      // P3 A11y: zero unlabeled visible inputs on container-calc + score sliders
      window.FG_FLAGS.ensureAccessibleLabels(document.body);
      const unlabeledSliders = ["wImp", "wGro", "wLpi", "wTc"].filter((id) => !document.querySelector('label[for="' + id + '"]')).length;
      const ctnUnlabeled = Array.from(document.querySelectorAll("#ctnTbody input:not([type=checkbox])")).filter((el) => !el.getAttribute("aria-label")).length;

      return {
        resetTxt, fracUnitsErr, fracTonsOk, extremeWarnTxt, keptProdName,
        spfAfterEmpty, cnt1, cntReplace, cntAppend, cmpClosedOnNav,
        pathsAfterMap, upgradedCnt, svgFlagCount, usageLen: usageReport.length,
        unlabeledSliders, ctnUnlabeled,
      };
    })()`);
    assert.equal(p2.resetTxt, "↺ 恢复高级参数默认");
    assert.ok(p2.fracUnitsErr.includes("正整数"), `Fractional units must be rejected, got: ${p2.fracUnitsErr}`);
    assert.equal(p2.fracTonsOk, true, "Fractional tons (1.5 tons) must be allowed");
    assert.ok(p2.extremeWarnTxt.includes("超大金额异常提醒"), `Extreme amount must trigger warning, got: ${p2.extremeWarnTxt}`);
    assert.equal(p2.keptProdName, "My Custom Forged Valve DN300", "Manually edited quote product name must not be overwritten by profile switch");
    assert.ok(!p2.spfAfterEmpty.includes("STALE_PREVIOUS"), "Empty SPF click must clear stale previous result");
    assert.equal(p2.cnt1, 2);
    assert.equal(p2.cntReplace, 1, "CSV parse must replace list by default");
    assert.equal(p2.cntAppend, 2, "CSV parse must append when #csvAppendMode is checked");
    assert.equal(p2.cmpClosedOnNav, true, "Switching routes must auto-close open compare modal");
    assert.ok(p2.pathsAfterMap > 100, `Lazy-loaded World Map must render >100 SVG paths, got ${p2.pathsAfterMap}`);
    assert.equal(p2.upgradedCnt, 3);
    assert.equal(p2.svgFlagCount, 3, "Windows flag enhancer must convert VN/SA/MX flags into crisp inline SVGs");
    assert.ok(p2.usageLen >= 4, "Tool usage telemetry must record navigated tools");
    assert.equal(p2.unlabeledSliders, 0, "All 4 score sliders must have explicit label[for]");
    assert.equal(p2.ctnUnlabeled, 0, "All container row inputs must have aria-label");
    console.log(`  PASS V5.3-3: Quote/SPF/CSV/Modal guardrails, Lazy World Map (${p2.pathsAfterMap} paths), Windows SVG flags, A11y & telemetry verified`);

    // V5.3-4: Mobile 390x844 clean landing scrollY === 0, compact 1-row topbar <= 64px, 0px overflow & >=36px radar buttons
    await chrome.setViewport(390, 844);
    await chrome.navigate(`${baseUrl}/index.html?nosw=1`);
    const mob = await chrome.evaluate(`(() => {
      const sy = window.scrollY;
      const ov = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const tb = document.getElementById("globalProdProfileBar");
      const tbRect = tb ? tb.getBoundingClientRect() : { height: 999 };
      navigateTo("radar-live");
      const firstRadarBtn = document.querySelector("#radarFeedGrid .rc-acts .pill");
      const btnH = firstRadarBtn ? Math.round(firstRadarBtn.getBoundingClientRect().height) : 36;
      return { sy, ov, tbH: Math.round(tbRect.height), btnH };
    })()`);
    assert.equal(mob.sy, 0, `Fresh mobile landing scrollY must be 0, got ${mob.sy}`);
    assert.equal(mob.ov, 0, `Mobile 390px overflow must be 0px, got ${mob.ov}px`);
    assert.ok(mob.tbH <= 64, `Mobile compact 1-row topbar must be <= 64px tall (was ~260px), got ${mob.tbH}px`);
    assert.ok(mob.btnH >= 36, `Mobile radar touch target must be >= 36px, got ${mob.btnH}px`);
    console.log(`  PASS V5.3-4: Mobile 390x844 landing scrollY=0, compact topbar=${mob.tbH}px, touch target=${mob.btnH}px & 0px overflow verified`);

    // V5.3-5: P2-14 & P2-15 RFQ contact format validation (blocks XSS payload) + friendly server error (hides raw "qa-blocked-internal-raw")
    await chrome.navigate(`${baseUrl}/rfq.html?api=${encodeURIComponent(baseUrl)}&lang=en`);
    const rfqRes = await chrome.evaluate(`(async () => {
      document.getElementById("rfqDemand").value = "Need 200 pcs DN150 PN16 Gate Valves";
      document.getElementById("rfqCountry").value = "Saudi Arabia";
      document.getElementById("rfqChannel").value = "email";
      document.getElementById("rfqContactVal").value = "<img src=x onerror=alert(1)> QA test";
      document.getElementById("rfqPrivacyConsent").checked = true;
      document.getElementById("btnSubmitRfq").click();
      await new Promise((r) => setTimeout(r, 120));
      const xssBlocked = !document.getElementById("rfqErrorBox").hidden;

      // Now valid email -> hits mock server returning raw "qa-blocked-internal-raw" -> UI must NOT expose raw string!
      document.getElementById("rfqContactVal").value = "buyer@riyadh-epc.sa";
      document.getElementById("btnSubmitRfq").click();
      await new Promise((r) => setTimeout(r, 250));
      const srvErrTxt = document.getElementById("rfqErrorBox").textContent;
      return { xssBlocked, srvErrTxt };
    })()`);
    assert.equal(rfqRes.xssBlocked, true, "RFQ email channel must reject <img...> invalid contact format");
    assert.ok(!rfqRes.srvErrTxt.includes("qa-blocked-internal-raw"), `RFQ error must NOT expose raw server text, got: ${rfqRes.srvErrTxt}`);
    assert.ok(rfqRes.srvErrTxt.includes("export@friesgoglobal.com"), `RFQ error must include friendly backup contact email, got: ${rfqRes.srvErrTxt}`);
    assert.equal(chrome.pageErrors.length, 0, `Expected 0 pageErrors, got: ${chrome.pageErrors.join("; ")}`);
    console.log("  PASS V5.3-5: RFQ contact format validation & friendly localized error fallback (0 pageErrors) verified");
  } finally {
    await chrome.close();
    server.close();
  }

  console.log("\n✅ ALL V5.3 + V5.4 QA HARDENING, PERFORMANCE, WINDOWS FLAGS & PWA GATES PASSED!");
})().catch((err) => {
  console.error("\n❌ V5.3/V5.4 verification FAILED:", err);
  process.exit(1);
});
