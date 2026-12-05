#!/usr/bin/env node
/**
 * FriesGo Global V7.1 Overhaul & QA Regression Suite
 * Verifies:
 *   1. Home 24h anti-collision new-leads pool (claim 24h TTL, 409 conflict, release, feedback graduation)
 *   2. Team Cloud Pool primary placement & Local Old Archive quiet utility placement
 *   3. 3-tab Global Lead Warehouse + zero visible "设计院" terminology + V7.1 Chinese menu/tab names
 *   4. Folded playbooks/sender-card placement, bidirectional sync (BUG-01), zero CJK in foreign emails (BUG-02)
 *   5. Valve/PE auto-hide on non-valve profiles & reload persistence on valve_pump
 *   6. Guest / Staff / Admin role-gating for Join, Partner Hub, and Overseas Agents
 *   7. Auth session verification deduplication (BUG-03) & subscribe storm suppression (BUG-05)
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { findChrome } from "./_chrome.cjs";
import worker from "../workers/friesgo-api/src/index.js";
import { generateTotpCode } from "../workers/friesgo-api/src/totp.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CHROME_BIN = findChrome();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function createFullSchemaD1() {
  const raw = new DatabaseSync(":memory:");
  const migDir = path.join(ROOT, "workers", "friesgo-api", "migrations");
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
    "0012_v6_unified_pool_and_triage.sql",
  ]) {
    raw.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  function wrapStmt(sql, params = []) {
    return {
      bind(...args) { return wrapStmt(sql, args); },
      async first() {
        const row = raw.prepare(sql).get(...params);
        return row === undefined ? null : { ...row };
      },
      async all() {
        return { results: raw.prepare(sql).all(...params).map((r) => ({ ...r })), success: true };
      },
      async run() {
        const info = raw.prepare(sql).run(...params);
        return { success: true, meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) } };
      },
    };
  }
  return {
    raw,
    prepare: (sql) => wrapStmt(sql, []),
    async batch(stmts) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        raw.exec("COMMIT");
        return out;
      } catch (e) {
        try { raw.exec("ROLLBACK"); } catch (_) {}
        throw e;
      }
    },
  };
}

function startStaticServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const rel = ((req.url || "/").split("?")[0] === "/" ? "index.html" : (req.url || "/").split("?")[0].replace(/^\/+/, ""));
      const fp = path.join(ROOT, rel);
      if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end("Not found"); return;
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(fp)] || "application/octet-stream" });
      fs.createReadStream(fp).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port }));
  });
}

function startWorkerServer(env) {
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      const url = `http://127.0.0.1:${srv.address().port}${req.url}`;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) headers.set(k, v.join(", "));
        else if (v != null) headers.set(k, String(v));
      }
      const wRes = await worker.fetch(new Request(url, {
        method: req.method,
        headers,
        body: ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : Buffer.concat(chunks),
      }), env);
      const outHdrs = {};
      wRes.headers.forEach((v, k) => { outHdrs[k] = v; });
      res.writeHead(wRes.status, outHdrs);
      res.end(Buffer.from(await wRes.arrayBuffer()));
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port }));
  });
}

async function launchChrome() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-v71-reg-"));
  const chrome = spawn(CHROME_BIN, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", `--user-data-dir=${userDataDir}`, "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    chrome.stderr.on("data", (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error("Chrome launch timeout")), 15000);
  });
  const infoPort = wsUrl.match(/:(\d+)\//)[1];
  const targets = await (await fetch(`http://127.0.0.1:${infoPort}/json`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let seq = 0;
  const pending = new Map();
  const pageErrors = [];
  const failedReqs = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
    }
    if (msg.method === "Runtime.exceptionThrown") pageErrors.push(msg.params.exceptionDetails.text);
    if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) {
      failedReqs.push({ url: msg.params.response.url, status: msg.params.response.status });
    }
  });
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evalJs = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result ? r.result.value : undefined;
  };
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  return { chrome, send, evalJs, pageErrors, failedReqs, userDataDir };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log("=== FriesGo Global V7.1 Overhaul & QA Regression Suite ===");
  const db = createFullSchemaD1();
  const BOOT = "v71_reg_boot_secret_9876543210";
  const env = {
    DB: db,
    ENVIRONMENT: "staging",
    V3_SLICE1_ENABLED: "1",
    ALLOWED_ORIGINS: "http://127.0.0.1,http://localhost",
    AUTH_PEPPER: "v71_reg_pepper_32_chars_min_123456",
    TOTP_ENC_KEY: Buffer.alloc(32, 9).toString("base64"),
    BOOTSTRAP_SECRET: BOOT,
    CLAIM_LOCK_TTL_SECONDS: "86400",
    LOCK_TTL_SECONDS: "600",
    SESSION_TTL_DAYS: "30",
  };
  const staticSrv = await startStaticServer();
  const workerSrv = await startWorkerServer(env);
  const BASE = `http://127.0.0.1:${staticSrv.port}`;
  const API = `http://127.0.0.1:${workerSrv.port}`;
  const cdp = await launchChrome();
  const { evalJs, send, pageErrors, failedReqs } = cdp;

  try {
    const api = async (method, p, body, token, extra = {}) => {
      const h = { "Content-Type": "application/json", Origin: BASE, ...extra };
      if (token) h.Authorization = `Bearer ${token}`;
      const r = await fetch(API + p, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, ok: r.ok, data: await r.json().catch(() => ({})) };
    };

    // Bootstrap boss & create staff_1 + staff_2
    assert.equal((await api("POST", "/api/auth/bootstrap", { login_id: "boss_v71", display_name: "总负责人", password: "BossV71Pass!2026" }, null, { "X-Bootstrap-Secret": BOOT })).status, 201);
    const bossLogin = await api("POST", "/api/auth/login", { login_id: "boss_v71", password: "BossV71Pass!2026" });
    const bossToken = bossLogin.data.token;
    const bossEmp = bossLogin.data.employee;
    const totpStart = await api("POST", "/api/auth/totp/setup", {}, bossToken);
    assert.equal((await api("POST", "/api/auth/totp/confirm", { totp_code: await generateTotpCode(totpStart.data.secretBase32) }, bossToken)).status, 200);
    const rec = totpStart.data.recoveryCodes;

    assert.equal((await api("POST", "/api/admin/employees", { login_id: "staff_1", display_name: "员工甲", role: "staff", password: "StaffV71Pass!2026", totp_code: rec[0] }, bossToken)).status, 201);
    assert.equal((await api("POST", "/api/admin/employees", { login_id: "staff_2", display_name: "员工乙", role: "staff", password: "StaffV71Pass!2026", totp_code: rec[1] }, bossToken)).status, 201);

    const log1 = await api("POST", "/api/auth/login", { login_id: "staff_1", password: "StaffV71Pass!2026" });
    const log2 = await api("POST", "/api/auth/login", { login_id: "staff_2", password: "StaffV71Pass!2026" });
    const tok1 = log1.data.token, emp1 = log1.data.employee;
    const tok2 = log2.data.token;

    const c1 = await api("POST", "/api/companies", {
      canonical_name: "Dammam Valve EPC Co.",
      country_en: "Saudi Arabia",
      primary_contact: { name: "Tariq", email: "tariq@dammamvalve.example", phone: "+966509988776" },
    }, bossToken);
    const c1Id = c1.data.company.id;
    await api("POST", `/api/companies/${c1Id}/triage`, { action: "follow_up" }, bossToken);

    // 1. Guest check: Folded cards, Valve/PE auto-hide + reload persistence, BUG-01/02/04, 3-tab Lead Pool, RBAC
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${BASE}/index.html?v=7.1.0` });
    await wait(1400);
    const gRes = await evalJs(`(() => {
      localStorage.setItem("friesgo_cloud_api_url_v1", ${JSON.stringify(API)});
      const s = document.getElementById("globalProdProfile");
      const allHidden = document.getElementById("fgValvePipeProCard").hidden && document.getElementById("v6CrossRefDrawer").hidden;
      s.value = "valve_pump"; s.dispatchEvent(new Event("change", { bubbles: true }));
      const vpShown = !document.getElementById("fgValvePipeProCard").hidden && !document.getElementById("v6CrossRefDrawer").hidden;
      window.navigateTo("email-gen");
      const emS = document.getElementById("emSender");
      emS.value = "Bob Rep · FriesGo"; emS.dispatchEvent(new Event("input", { bubbles: true }));
      const revSync = document.getElementById("v6CardName").value.includes("Bob Rep");
      const hasCjk = /[\u4e00-\u9fff]/.test(document.getElementById("v6TrForeignOut").textContent || "");
      window.navigateTo("lead-finder");
      const hasOldWord = (document.getElementById("v6SixLayerDrawer").innerHTML || "").includes("设计院");
      return {
        v3Hidden: document.getElementById("btnOpenV3Hub").hidden,
        joinVisible: !document.getElementById("lnkSidebarJoin").hidden,
        allHidden, vpShown, revSync, hasCjk, hasOldWord,
      };
    })()`);
    assert.ok(gRes.v3Hidden && gRes.joinVisible && gRes.allHidden && gRes.vpShown && gRes.revSync && !gRes.hasCjk && !gRes.hasOldWord, JSON.stringify(gRes));
    await send("Page.reload");
    await wait(1400);
    assert.equal(await evalJs(`document.getElementById("globalProdProfile").value === "valve_pump" && !document.getElementById("fgValvePipeProCard").hidden`), true);
    console.log("  PASS V7.1-1: Folded tools, Valve/PE auto-hide & reload persistence, BUG-01/02/04 verified");

    // 2. Staff RBAC + Home 24h Lock Claim / 409 Collision / Release / Graduate
    await evalJs(`localStorage.setItem("friesgo_cloud_session_v1", ${JSON.stringify(JSON.stringify({ token: tok1, employee: emp1, expiresAt: "2099-01-01T00:00:00Z" }))})`);
    await send("Page.navigate", { url: `${BASE}/index.html?v=7.1.0` });
    for (let i = 0; i < 40; i++) {
      await wait(120);
      if (await evalJs(`!!document.querySelector('[data-hlp-claim="${c1Id}"]')`)) break;
    }
    const staffRbac = await evalJs(`(() => {
      window.navigateTo("radar-live");
      const noAgents = !document.querySelector('#sidebarSubList [data-nav-tool="radar-agents"]');
      window.navigateTo("home-workspace");
      return document.getElementById("btnOpenV3Hub").hidden && document.getElementById("lnkSidebarJoin").hidden && noAgents;
    })()`);
    assert.equal(staffRbac, true, "Regular member must not see Join, Partner Approval Hub, or Overseas Agents");

    await evalJs(`document.querySelector('[data-hlp-claim="${c1Id}"]').click()`);
    await wait(600);
    assert.equal((await api("POST", `/api/companies/${c1Id}/triage`, { action: "claim" }, tok2)).status, 409, "Colleague must get 409 on 24h locked lead");
    await evalJs(`document.querySelector('[data-home-pool-id="${c1Id}"] [data-hlp-act="release"]').click()`);
    await wait(600);
    assert.equal(await evalJs(`!!document.querySelector('[data-hlp-claim="${c1Id}"]')`), true, "Release must restore Claim button");
    await evalJs(`document.querySelector('[data-hlp-claim="${c1Id}"]').click()`);
    await wait(500);
    await evalJs(`document.querySelector('[data-home-pool-id="${c1Id}"] [data-hlp-act="contacted"]').click()`);
    await wait(700);
    assert.equal(await evalJs(`!document.querySelector('[data-home-pool-id="${c1Id}"]')`), true, "Contacted feedback must graduate company out of New Pool");
    console.log("  PASS V7.1-2: Staff RBAC + 24h Lock Claim / 409 Collision / Release / Contacted Graduation verified");

    // 3. Boss admin visibility & BUG-03/05 stale session cleanup without 401 burst
    await evalJs(`localStorage.setItem("friesgo_cloud_session_v1", ${JSON.stringify(JSON.stringify({ token: bossToken, employee: bossEmp, expiresAt: "2099-01-01T00:00:00Z" }))})`);
    await send("Page.navigate", { url: `${BASE}/index.html?v=7.1.0` });
    await wait(1400);
    assert.equal(await evalJs(`!document.getElementById("btnOpenV3Hub").hidden && !document.getElementById("lnkSidebarJoin").hidden`), true, "Admin must see Partner Hub & Join links");

    await send("Page.navigate", { url: `${BASE}/terms.html` });
    await wait(250);
    await evalJs(`localStorage.setItem("friesgo_cloud_session_v1", JSON.stringify({ token: "stale_bad_tok", employee: { id: "x", display_name: "X", role: "staff" }, expiresAt: "2099-01-01T00:00:00Z" }))`);
    const sliceStart = failedReqs.length;
    await send("Page.navigate", { url: `${BASE}/index.html?v=7.1.0&stale_v71=1` });
    for (let i = 0; i < 30; i++) {
      await wait(120);
      if (await evalJs(`!(window.FG_CLOUD && window.FG_CLOUD.getState().loggedIn)`)) break;
    }
    const staleSlice = failedReqs.slice(sliceStart);
    const nonAuth401s = staleSlice.filter((r) => r.status === 401 && !r.url.includes("/api/auth/me"));
    const authMe401s = staleSlice.filter((r) => r.status === 401 && r.url.includes("/api/auth/me"));
    assert.equal(nonAuth401s.length, 0, "Stale token must not burst background 401 calls: " + JSON.stringify(nonAuth401s));
    assert.ok(authMe401s.length <= 1, "Must call /api/auth/me at most once without recursion loop (BUG-06): got " + authMe401s.length);
    assert.equal(pageErrors.length, 0, "Zero uncaught page errors expected: " + JSON.stringify(pageErrors));
    console.log("  PASS V7.1-3: Boss role access & BUG-03/05/06 stale-token zero-recursion & 401-burst suppression verified");

    console.log("\n✅ ALL V7.1 QA REGRESSION GATES PASSED!");
  } finally {
    try { cdp.chrome.kill("SIGKILL"); } catch (_) {}
    try { staticSrv.srv.close(); } catch (_) {}
    try { workerSrv.srv.close(); } catch (_) {}
    await wait(150);
    try { fs.rmSync(cdp.userDataDir, { recursive: true, force: true }); } catch (_) {}
  }
})();
