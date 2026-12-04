"use strict";
// FriesGo Global V3.1 (Part 1A) - Comprehensive API, Counterexample, Concurrency & Real Headless Chrome Verification Suite
// Covers:
//   - V5 additive schema probe + V4 backward compatibility + V5 backup/restore round-trip
//   - V31-04: Compliance boundary check (no Chrome extension 1B, no third-party session injection)
//   - V31-05: Multi-language labeled Smart Paste parser (observed vs inferred, NO country from lang alone,
//             defaultSelected=false, NEVER auto-hiding seller/irony, cancel=0 writes, strict direct_supply draft grounding)
//   - V31-06: Batch-import consistency contract (max 25, >2000 char partial invalid, idem replay & 409 mismatch,
//             missing-external_id fingerprint dedupe, same-contact-different-need collision_hint, S05 opt-out block,
//             formula/HTML sanitization, concurrent race safety, zero auto-dispatch/effort side effects)
//   - V31-07 / V31-08: Homepage Radar degraded-source banner, 4-category filter, from-radar promotion,
//             4-in-1 Search Helper copyable Boolean fallback, inline effort form (0 window.prompt), honest Tab 4 funnel
//   - Real Headless Chrome Desktop (1280x900) + Mobile (360x800): 0px overflow & 0 pageErrors!

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { DatabaseSync } = require("node:sqlite");
const { findChrome } = require("./_chrome.cjs");

const ROOT = path.resolve(__dirname, "..");
const CHROME_BIN = findChrome();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SQL_0001 = fs.readFileSync(path.join(ROOT, "workers/friesgo-api/migrations/0001_init.sql"), "utf8");
const SQL_0004 = fs.readFileSync(path.join(ROOT, "workers/friesgo-api/migrations/0004_v3_slice1_orgs_acq_dispatch.sql"), "utf8");
const SQL_0005 = fs.readFileSync(path.join(ROOT, "workers/friesgo-api/migrations/0005_v3_1_social_assist.sql"), "utf8");

function createSqliteD1(includeV5 = true) {
  const raw = new DatabaseSync(":memory:");
  raw.exec(SQL_0001);
  raw.exec(SQL_0004);
  if (includeV5) raw.exec(SQL_0005);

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
        return { success: true, meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) } };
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
    ENVIRONMENT: "staging-local-v31-test",
    V3_SLICE1_ENABLED: "1",
    V3_1_SOCIAL_ENABLED: "1",
    BUILD_COMMIT: "v31social1alocaltestcommit00000000000000",
    ALLOWED_ORIGINS: "http://127.0.0.1,http://localhost,https://jasunmr389-ship-it.github.io",
    AUTH_PEPPER: "v31_social_1a_test_pepper_32_chars_1234",
    TOTP_ENC_KEY: Buffer.alloc(32, 9).toString("base64"),
    BOOTSTRAP_SECRET: "v31_social_1a_boot_secret_32_chars_1234",
    LOCK_TTL_SECONDS: "600",
    SESSION_TTL_DAYS: "30",
    ...overrides,
  };
}

async function callApi(worker, env, method, urlPath, { token = "", orgId = "", memId = "", idemKey = "", headers = {}, body = undefined } = {}) {
  const hdrs = { Origin: "http://127.0.0.1", ...headers };
  if (token) hdrs.Authorization = `Bearer ${token}`;
  if (orgId) hdrs["X-FG-Org-Id"] = orgId;
  if (memId) hdrs["X-FG-Membership-Id"] = memId;
  if (idemKey) hdrs["X-Idempotency-Key"] = idemKey;
  if (body !== undefined) hdrs["Content-Type"] = "application/json";
  const req = new Request(`https://api.test.local${urlPath}`, {
    method,
    headers: hdrs,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const resp = await worker.fetch(req, env);
  const ct = resp.headers.get("Content-Type") || "";
  const data = ct.includes("application/json") ? await resp.json() : await resp.text();
  return { status: resp.status, headers: resp.headers, data };
}

async function startLocalStaticAndApiServer(worker, env) {
  const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
  };
  const srv = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, "http://127.0.0.1");
      if (u.pathname.startsWith("/api/")) {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const bodyBuf = Buffer.concat(chunks);
        const hdrs = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (v !== undefined) hdrs.set(k, Array.isArray(v) ? v.join(", ") : String(v));
        }
        const wReq = new Request(`http://127.0.0.1${u.pathname}${u.search}`, {
          method: req.method,
          headers: hdrs,
          body: ["GET", "HEAD"].includes(req.method) ? undefined : bodyBuf,
        });
        const wResp = await worker.fetch(wReq, env);
        const outHeaders = {};
        wResp.headers.forEach((v, k) => { outHeaders[k] = v; });
        res.writeHead(wResp.status, outHeaders);
        res.end(Buffer.from(await wResp.arrayBuffer()));
        return;
      }
      let rel = u.pathname === "/" ? "/index.html" : u.pathname;
      rel = rel.replace(/^\/+/, "");
      const filePath = path.resolve(ROOT, rel);
      if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
      res.end(fs.readFileSync(filePath));
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;
  return { srv, baseUrl: `http://127.0.0.1:${port}` };
}

async function launchChromePage(url) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-v31-1a-chrome-"));
  const chrome = spawn(
    CHROME_BIN,
    ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", `--user-data-dir=${userDataDir}`, "about:blank"],
    { stdio: ["ignore", "pipe", "pipe"] }
  );
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    chrome.stderr.on("data", (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    });
    chrome.on("exit", (c) => reject(new Error(`Chrome exited early (${c}): ${buf}`)));
  });
  const baseHttp = wsUrl.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "");
  const targets = await (await fetch(`${baseHttp}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === "page") || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });

  let nextId = 1;
  const pending = new Map();
  const pageErrors = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown") {
      pageErrors.push(msg.params.exceptionDetails.text || JSON.stringify(msg.params));
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evalJs = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(`Eval exception: ${r.exceptionDetails.text} ${JSON.stringify(r.exceptionDetails.exception || {})}`);
    }
    return r.result ? r.result.value : undefined;
  };
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url });
  await sleep(900);
  return {
    send,
    evalJs,
    pageErrors,
    close: async () => {
      try { ws.close(); } catch {}
      try { chrome.kill("SIGTERM"); } catch {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
}

async function main() {
  const worker = (await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href)).default;
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);

  // =========================================================================
  // BLOCK 0 (V31-04): Compliance Boundary Proof — NO Chrome Extension 1B in repo
  // =========================================================================
  {
    const extPaths = [
      path.join(ROOT, "chrome-extension"),
      path.join(ROOT, "extension"),
      path.join(ROOT, "manifest.json"),
    ];
    for (const p of extPaths) {
      assert.equal(fs.existsSync(p), false, `V31-04: 1B Chrome extension artifact must NOT exist yet (${p})`);
    }
    const uiSrc = fs.readFileSync(path.join(ROOT, "js/fg-v3-ui.js"), "utf8");
    const effortStart = uiSrc.indexOf('querySelectorAll("[data-log-effort]")');
    const effortEnd = uiSrc.indexOf('querySelectorAll("[data-toggle-task]")');
    const effortSlice = uiSrc.slice(effortStart, effortEnd);
    assert.equal(effortSlice.includes("prompt("), false, "Tab 2 effort logging must NOT use window.prompt()");
    console.log("PASS BLOCK 0 (V31-04): Compliance boundary verified (no 1B extension, 0 window.prompt in effort logging)");
  }

  // =========================================================================
  // BLOCK 1: V4 Backward Compatibility vs V5 Schema Health Probe
  // =========================================================================
  {
    const dbV4Only = createSqliteD1(false);
    const envV4Only = makeEnv(dbV4Only, { V3_1_SOCIAL_ENABLED: "0" });
    const hV4 = await callApi(worker, envV4Only, "GET", "/api/health");
    assert.equal(hV4.status, 200);
    assert.equal(hV4.data.schemaVersion, 4);
    assert.equal(hV4.data.schemaReady, true);

    const envV5RequiredOnV4 = makeEnv(dbV4Only, { V3_1_SOCIAL_ENABLED: "1" });
    const hFail = await callApi(worker, envV5RequiredOnV4, "GET", "/api/health");
    assert.equal(hFail.data.schemaReady, false, "V3_1_SOCIAL_ENABLED=1 on unmigrated V4 DB must report schemaReady=false");
    assert.ok(hFail.data.missingSchema.includes("competitor_watchlists"));
    console.log("PASS BLOCK 1: V4 backward compatibility & V5 missing-schema detection verified");
  }

  // =========================================================================
  // Setup Real V5 SQLite DB + Bootstrap Super Admin + Independent Trial Org B + Partner
  // =========================================================================
  const db = createSqliteD1(true);
  const env = makeEnv(db, {
    TURNSTILE_SECRET_KEY: "test_ts_v31",
    __TURNSTILE_VERIFY_FN: async () => ({ ok: true }),
  });

  const healthV5 = await callApi(worker, env, "GET", "/api/health");
  assert.equal(healthV5.status, 200);
  assert.equal(healthV5.data.schemaVersion, 5);
  assert.equal(healthV5.data.expectedSchemaVersion, 5);
  assert.equal(healthV5.data.schemaReady, true);

  await callApi(worker, env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "test_admin", display_name: "TEST Admin", password: "TestAdmin2026!" },
  });
  const admLogin = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "test_admin", password: "TestAdmin2026!" },
  });
  const adminToken = admLogin.data.token;
  const totpSetup = await callApi(worker, env, "POST", "/api/auth/totp/setup", { token: adminToken });
  const adminTotpSecret = totpSetup.data.secretBase32;
  const getAdminTotp = () => totpMod.generateTotpCode(adminTotpSecret);
  const totpConfirm = await callApi(worker, env, "POST", "/api/auth/totp/confirm", {
    token: adminToken,
    body: { totp_code: await getAdminTotp() },
  });
  const adminRecoveryCodes = Array.isArray(totpConfirm.data.recoveryCodes) ? totpConfirm.data.recoveryCodes : [];

  // Create Independent Trial Org B + Partner via public application & activation
  async function createAndActivateUser(appType, loginId, refCode) {
    const appRes = await callApi(worker, env, "POST", "/api/public/applications", {
      idemKey: `idem_app_${loginId}`,
      body: {
        app_type: appType,
        partner_mode: appType === "partner" ? "followup" : "",
        applicant_name: `TEST ${loginId}`,
        country_tz: "Asia/Dubai",
        languages: "en,es",
        contact_channel: "email",
        contact_value: `${loginId}@example.test`,
        privacyConsent: true,
        turnstile_token: `ts_${loginId}`,
      },
    });
    assert.equal(appRes.status, 201, `Public app failed: ${JSON.stringify(appRes.data)}`);
    const appsList = await callApi(worker, env, "GET", "/api/v3/applications", {
      token: adminToken,
      orgId: "org_friesgo_main",
    });
    const appRow = appsList.data.applications.find((a) => a.application_no === appRes.data.application_no);
    assert.ok(appRow, "Application row must appear in /api/v3/applications");
    const appId = appRow.id;
    const rev = await callApi(worker, env, "PATCH", `/api/v3/applications/${appId}`, {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { status: "approved", quiz_score: 100, quiz_passed: true, review_note: "test approve" },
    });
    assert.equal(rev.status, 200);
    const act = await callApi(worker, env, "POST", `/api/v3/applications/${appId}/activate`, {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: {
        login_id: loginId,
        initial_password: "TestUser2026!",
        partner_ref_code: refCode || "",
        partner_approved_title: refCode ? "Authorized Partner" : "",
      },
    });
    assert.equal(act.status, 200, `Activation failed: ${JSON.stringify(act.data)}`);
    const login = await callApi(worker, env, "POST", "/api/auth/login", {
      body: { login_id: loginId, password: "TestUser2026!" },
    });
    const ctxs = await callApi(worker, env, "GET", "/api/v3/me/contexts", { token: login.data.token });
    return { token: login.data.token, ctx: ctxs.data.contexts[0], empId: login.data.employee.id };
  }

  const orgBUser = await createAndActivateUser("tool_trial", "test_orgb_v31", "");
  const partnerUser = await createAndActivateUser("partner", "test_ptn_v31", "PTN-V31A");
  assert.notEqual(orgBUser.ctx.org_id, "org_friesgo_main");

  // =========================================================================
  // BLOCK 2: Competitor Watchlists CRUD, URL Sanitization, RBAC & Org Isolation
  // =========================================================================
  let mainWlId = "";
  let orgBWlId = "";
  {
    // Partner denied read & write
    const ptnGet = await callApi(worker, env, "GET", "/api/v3/acq/watchlists", { token: partnerUser.token, orgId: "org_friesgo_main" });
    assert.equal(ptnGet.status, 403);
    const ptnPost = await callApi(worker, env, "POST", "/api/v3/acq/watchlists", {
      token: partnerUser.token,
      orgId: "org_friesgo_main",
      body: { platform: "facebook", handle_or_name: "@partner_attempt" },
    });
    assert.equal(ptnPost.status, 403);

    // Reject javascript: URL
    const badUrl = await callApi(worker, env, "POST", "/api/v3/acq/watchlists", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { platform: "facebook", handle_or_name: "@bad_url_peer", profile_url: "javascript:alert(1)" },
    });
    assert.equal(badUrl.status, 400);
    assert.equal(badUrl.data.code, "INVALID_PROFILE_URL");

    // Create valid watchlist in main org
    const wl1 = await callApi(worker, env, "POST", "/api/v3/acq/watchlists", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: {
        platform: "facebook",
        handle_or_name: "@gulf_valve_peer",
        profile_url: "https://www.facebook.com/gulfvalvepeer",
        product_line: "valves",
        target_regions: ["UAE", "Saudi Arabia"],
        check_cadence_days: 3,
        notes: "Active valve ads in GCC",
      },
    });
    assert.equal(wl1.status, 201);
    mainWlId = wl1.data.watchlist.id;
    assert.equal(wl1.data.watchlist.is_due_for_check, true);

    // Case-insensitive duplicate within same org rejected 409
    const wlDup = await callApi(worker, env, "POST", "/api/v3/acq/watchlists", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { platform: "facebook", handle_or_name: "@GULF_VALVE_PEER" },
    });
    assert.equal(wlDup.status, 409);

    // Org B CAN track the exact same handle (logical tenant isolation!)
    const wlOrgB = await callApi(worker, env, "POST", "/api/v3/acq/watchlists", {
      token: orgBUser.token,
      orgId: orgBUser.ctx.org_id,
      body: { platform: "facebook", handle_or_name: "@gulf_valve_peer", product_line: "valves" },
    });
    assert.equal(wlOrgB.status, 201);
    orgBWlId = wlOrgB.data.watchlist.id;

    // Org B CANNOT patch Main Org's watchlist
    const crossPatch = await callApi(worker, env, "PATCH", `/api/v3/acq/watchlists/${mainWlId}`, {
      token: orgBUser.token,
      orgId: orgBUser.ctx.org_id,
      body: { mark_checked: true },
    });
    assert.equal(crossPatch.status, 404);

    // Main org marks checked -> is_due_for_check becomes false
    const chk = await callApi(worker, env, "PATCH", `/api/v3/acq/watchlists/${mainWlId}`, {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { mark_checked: true },
    });
    assert.equal(chk.status, 200);
    assert.ok(chk.data.watchlist.last_checked_at);

    const listMain = await callApi(worker, env, "GET", "/api/v3/acq/watchlists", { token: adminToken, orgId: "org_friesgo_main" });
    assert.equal(listMain.status, 200);
    assert.equal(listMain.data.watchlists.length, 1);
    assert.equal(listMain.data.watchlists[0].is_due_for_check, false);
    console.log("PASS BLOCK 2: Competitor watchlists CRUD, URL guard, RBAC & multi-tenant isolation verified");
  }

  // =========================================================================
  // BLOCK 3 (V31-05): Smart Paste Labeled Multi-Language Counterexamples & 0-Write Cancel
  // =========================================================================
  {
    const samplePaste = [
      "@ahmed_epc: Looking for 500 pcs DN100 PN16 gate valves for Dubai water project, whatsapp +971501234567",
      "@carlos_buyer: Necesito cotización de tubería HDPE PE100, precio por favor",
      "@saudi_grid: مطلوب عرض سعر كابلات XLPE لمشروع في الرياض",
      "@china_factory_ad: We supply direct from our factory in China, wholesale price, DM us for catalog",
      "@skeptic_user: Haha fake post, total scam, don't buy from them, bad quality!",
      "@vague_commenter: Interested, can you share details?",
      "@attacker: =CMD|' /C calc'!A0 <script>alert(1)</script> Looking for 100 tons steel structure in Vietnam",
      "@ar_no_country: مطلوب عرض سعر صمامات صناعية",
    ].join("\n\n");

    const beforeSigCount = db.raw.prepare("SELECT COUNT(*) AS c FROM demand_signals").get().c;
    const parseRes = await callApi(worker, env, "POST", "/api/v3/acq/signals/parse-paste", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { raw_text: samplePaste, source_platform: "facebook", default_source_url: "https://www.facebook.com/post/12345" },
    });
    assert.equal(parseRes.status, 200);
    const cands = parseRes.data.candidates;
    assert.equal(cands.length, 8, "All 8 pasted blocks must be returned without hiding sellers or irony");

    // V31-05: ZERO DB writes on parse/cancel!
    const afterParseCount = db.raw.prepare("SELECT COUNT(*) AS c FROM demand_signals").get().c;
    assert.equal(afterParseCount, beforeSigCount, "parse-paste MUST perform 0 DB writes");

    // Every single candidate MUST have defaultSelected=false and hidden=false
    for (const c of cands) {
      assert.equal(c.defaultSelected, false, `Candidate #${c.index} MUST have defaultSelected=false`);
      assert.equal(c.hidden, false, `Candidate #${c.index} MUST have hidden=false (never auto-hide)`);
    }

    // #0: High specificity Dubai valves buyer
    assert.equal(cands[0].inferred.intent_classification, "high_specificity_buyer_inquiry");
    assert.equal(cands[0].inferred.country_en, "United Arab Emirates");
    assert.equal(cands[0].inferred.product_line, "valves");
    assert.equal(cands[0].inferred.suggested_contact_channel, "+971501234567");
    assert.ok(cands[0].observed.extracted_specs.some((s) => /DN100/i.test(s)));

    // #1: Spanish WITHOUT country -> language='es' AND country_en MUST STAY EMPTY! (V31-05)
    assert.equal(cands[1].inferred.language, "es");
    assert.equal(cands[1].inferred.country_en, "", "V31-05 CRITICAL: Spanish comment without explicit country MUST NOT guess Mexico/Spain!");
    assert.equal(cands[1].inferred.product_line, "pe_pipes");
    assert.ok(cands[1].inferred.missing_info.includes("country_en"));

    // #2: Arabic with Riyadh -> Saudi Arabia + cables
    assert.equal(cands[2].inferred.language, "ar");
    assert.equal(cands[2].inferred.country_en, "Saudi Arabia");
    assert.equal(cands[2].inferred.product_line, "cables");

    // #3: Peer seller ad -> flagged suspected_seller_ad, NOT hidden!
    assert.equal(cands[3].inferred.intent_classification, "suspected_seller_ad");
    assert.equal(cands[3].hidden, false);

    // #4: Irony / negative skepticism -> flagged suspected_irony_or_noise, NOT hidden!
    assert.equal(cands[4].inferred.intent_classification, "suspected_irony_or_noise");
    assert.equal(cands[4].hidden, false);

    // #5: Missing contact & specs
    assert.ok(cands[5].inferred.missing_info.includes("contact_channel"));
    assert.ok(cands[5].inferred.missing_info.includes("quantity_or_spec_numbers"));

    // #6: Formula & HTML injection neutralized!
    assert.ok(cands[6].observed.observed_text.startsWith("'="), "Leading =CMD| formula must be neutralized with leading quote");
    assert.equal(cands[6].observed.observed_text.includes("<script>"), false, "HTML script tags must be stripped");
    assert.equal(cands[6].inferred.country_en, "Vietnam");
    assert.equal(cands[6].inferred.product_line, "steel_structure");

    // #7: Arabic WITHOUT city/country -> language='ar' AND country_en MUST STAY EMPTY! (V31-05)
    assert.equal(cands[7].inferred.language, "ar");
    assert.equal(cands[7].inferred.country_en, "", "V31-05 CRITICAL: Arabic comment without city/country MUST NOT guess country from script alone!");
    assert.equal(cands[7].inferred.product_line, "valves");

    console.log("PASS BLOCK 3 (V31-05): Smart Paste multi-lang labeled counterexamples, no-country-from-lang, no-auto-hide & formula sanitization verified");
  }

  // =========================================================================
  // BLOCK 4 (V31-06): Batch Import Consistency, Dedupe, Opt-Out, Collision Hint & Concurrency
  // =========================================================================
  let taskMainId = "";
  let sigValvesId = "";
  let sigCablesId = "";
  let sigSteelId = "";
  let sigOptedOutId = "";
  {
    // Seed a discovery task to verify batch-import NEVER mutates effort/spend!
    const tRes = await callApi(worker, env, "POST", "/api/v3/acq/tasks", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { platform: "facebook", acquisition_mode: "manual_discovery", title: "V31 Batch Side-Effect Guard Task", hours_logged_tenths: 10 },
    });
    assert.equal(tRes.status, 201);
    taskMainId = tRes.data.task.id;

    // Seed an opted-out signal (contact: blocked_buyer@example.test)
    const sOpt = await callApi(worker, env, "POST", "/api/v3/acq/signals", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: {
        source_platform: "facebook",
        acquisition_mode: "manual_discovery",
        demand_summary: "Old buyer who explicitly opted out from all outreach",
        contact_channel: "blocked_buyer@example.test",
      },
    });
    assert.equal(sOpt.status, 201);
    sigOptedOutId = sOpt.data.signal.id;
    const doOpt = await callApi(worker, env, "POST", `/api/v3/acq/signals/${sigOptedOutId}/contact-action`, {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { action: "opted_out" },
    });
    assert.equal(doOpt.status, 200);

    // Seed an opted-out company (company-level S05 block!) to prove batch-import blocks company opt-out too
    const blkCmp = await callApi(worker, env, "POST", "/api/v3/companies", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { canonical_name: "TEST Blocked Valves Trading LLC", country_en: "UAE" },
    });
    assert.equal(blkCmp.status, 201);
    const blkCmpOpt = await callApi(worker, env, "POST", `/api/v3/companies/${blkCmp.data.company.id}/opt-out`, {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { opt_out_status: "all_blocked", reason: "Company requested DNC" },
    });
    assert.equal(blkCmpOpt.status, 200);

    // Seed an existing active signal for contact +971501112233 (different product) to test same_contact_different_need!
    const sExistingContact = await callApi(worker, env, "POST", "/api/v3/acq/signals", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: {
        source_platform: "facebook",
        acquisition_mode: "manual_discovery",
        demand_summary: "Previous inquiry for 20km HDPE pipe DN200",
        product_line: "pe_pipes",
        contact_channel: "+971501112233",
      },
    });
    assert.equal(sExistingContact.status, 201);

    // Validation bounds: empty & >25 items rejected
    const emptyBatch = await callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", {
      token: adminToken, orgId: "org_friesgo_main", body: { items: [] },
    });
    assert.equal(emptyBatch.status, 400);
    assert.equal(emptyBatch.data.code, "BATCH_EMPTY");

    const over25 = await callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { items: Array.from({ length: 26 }, (_, i) => ({ demand_summary: `Need item #${i} valves` })) },
    });
    assert.equal(over25.status, 400);
    assert.equal(over25.data.code, "BATCH_LIMIT_EXCEEDED");

    // Cross-org watchlist_id rejected 404!
    const crossWlBatch = await callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { watchlist_id: orgBWlId, items: [{ demand_summary: "Cross org watchlist test item" }] },
    });
    assert.equal(crossWlBatch.status, 404);
    assert.equal(crossWlBatch.data.code, "WATCHLIST_NOT_FOUND");

    // Mixed batch import with idempotency key
    const asgBefore = db.raw.prepare("SELECT COUNT(*) AS c FROM lead_assignments").get().c;
    const inqBefore = db.raw.prepare("SELECT COUNT(*) AS c FROM inquiries").get().c;
    const effBefore = db.raw.prepare("SELECT COUNT(*) AS c FROM discovery_task_efforts").get().c;

    const mixedPayload = {
      source_platform: "facebook",
      watchlist_id: mainWlId,
      task_id: taskMainId,
      items: [
        {
          observed_text: '=HYPERLINK("http://evil","click") Need 500 pcs DN100 gate valves for Dubai',
          demand_summary: '=HYPERLINK("http://evil","click") Need 500 pcs DN100 gate valves for Dubai',
          country_en: "United Arab Emirates",
          product_line: "valves",
          contact_channel: "+971509998877",
        },
        // Exact duplicate of item 0 without external_id -> caught by content_fingerprint!
        {
          observed_text: '=HYPERLINK("http://evil","click") Need 500 pcs DN100 gate valves for Dubai',
          demand_summary: '=HYPERLINK("http://evil","click") Need 500 pcs DN100 gate valves for Dubai',
          country_en: "United Arab Emirates",
          product_line: "valves",
          contact_channel: "+971509998877",
        },
        // Signal-level opted-out contact -> blocked_opt_out!
        {
          observed_text: "Need 200 valves urgent",
          demand_summary: "Need 200 valves urgent",
          contact_channel: "BLOCKED_BUYER@example.test",
        },
        // Company-level opted-out company_name -> blocked_opt_out!
        {
          observed_text: "Need 100 check valves for warehouse",
          demand_summary: "Need 100 check valves for warehouse",
          company_name: "TEST Blocked Valves Trading LLC",
        },
        // Too-long (>2000 chars) -> invalid!
        {
          observed_text: "A".repeat(2005),
          demand_summary: "A".repeat(2005),
        },
        // Same contact (+971501112233) with a DIFFERENT need -> inserted + collision_hint!
        {
          observed_text: "Now also quoting 3000 meters XLPE power cables 11kV for substation",
          demand_summary: "Now also quoting 3000 meters XLPE power cables 11kV for substation",
          product_line: "cables",
          contact_channel: "+971501112233",
        },
      ],
    };

    const batch1 = await callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", {
      token: adminToken,
      orgId: "org_friesgo_main",
      idemKey: "idem_v31_batch_01",
      body: mixedPayload,
    });
    assert.equal(batch1.status, 201);
    assert.equal(batch1.data.replayed, false);
    assert.deepEqual(batch1.data.counts, {
      total: 6,
      inserted: 2,
      duplicate: 1,
      blocked_opt_out: 2,
      invalid: 1,
      collision_hints: 1,
    });
    assert.equal(batch1.data.results[0].status, "inserted");
    assert.equal(batch1.data.results[1].status, "duplicate");
    assert.equal(batch1.data.results[1].duplicate_reason, "same_content_fingerprint");
    assert.equal(batch1.data.results[2].status, "blocked_opt_out");
    assert.equal(batch1.data.results[3].status, "blocked_opt_out");
    assert.equal(batch1.data.results[4].status, "invalid");
    assert.equal(batch1.data.results[4].reason, "ITEM_TEXT_TOO_LONG");
    assert.equal(batch1.data.results[5].status, "inserted");
    assert.equal(batch1.data.results[5].collision_hint.kind, "same_contact_different_need");

    sigValvesId = batch1.data.results[0].signal_id;
    sigCablesId = batch1.data.results[5].signal_id;

    // Verify DB state of inserted rows: formula neutralized, pending_verify, ZERO side effects!
    const dbSig0 = db.raw.prepare("SELECT * FROM demand_signals WHERE id = ?").get(sigValvesId);
    assert.ok(dbSig0.demand_summary.startsWith("'="), "Stored demand_summary must neutralize formula injection");
    assert.equal(dbSig0.audit_status, "pending_verify");
    assert.equal(dbSig0.contact_result, "to_contact");
    assert.equal(dbSig0.manual_sent_count, 0);
    assert.equal(dbSig0.watchlist_id, mainWlId);
    assert.equal(db.raw.prepare("SELECT COUNT(*) AS c FROM lead_assignments").get().c, asgBefore, "Batch import MUST NOT auto-dispatch");
    assert.equal(db.raw.prepare("SELECT COUNT(*) AS c FROM inquiries").get().c, inqBefore, "Batch import MUST NOT auto-create inquiries");
    assert.equal(db.raw.prepare("SELECT COUNT(*) AS c FROM discovery_task_efforts").get().c, effBefore, "Batch import MUST NOT mutate task effort");

    // Exact idempotency replay -> 200 replayed:true, 0 extra DB rows
    const sigCountBeforeReplay = db.raw.prepare("SELECT COUNT(*) AS c FROM demand_signals").get().c;
    const batchReplay = await callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", {
      token: adminToken,
      orgId: "org_friesgo_main",
      idemKey: "idem_v31_batch_01",
      body: mixedPayload,
    });
    assert.equal(batchReplay.status, 200);
    assert.equal(batchReplay.data.replayed, true);
    assert.equal(batchReplay.data.batch_id, batch1.data.batch_id);
    assert.equal(db.raw.prepare("SELECT COUNT(*) AS c FROM demand_signals").get().c, sigCountBeforeReplay);

    // Same idempotency key + DIFFERENT payload -> 409 IDEMPOTENCY_PAYLOAD_MISMATCH!
    const batchMismatch = await callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", {
      token: adminToken,
      orgId: "org_friesgo_main",
      idemKey: "idem_v31_batch_01",
      body: { source_platform: "facebook", items: [{ demand_summary: "Completely different payload" }] },
    });
    assert.equal(batchMismatch.status, 409);
    assert.equal(batchMismatch.data.code, "IDEMPOTENCY_PAYLOAD_MISMATCH");

    // Concurrent race drill 1: simultaneous identical idem_key -> 1 inserted, 1 replayed, total +1 row!
    const concPayload = {
      source_platform: "linkedin",
      items: [{ demand_summary: "Looking for 80 tons steel structure PEB warehouse in Chile", product_line: "steel_structure", country_en: "Chile" }],
    };
    const [cr1, cr2] = await Promise.all([
      callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", { token: adminToken, orgId: "org_friesgo_main", idemKey: "idem_conc_race_1", body: concPayload }),
      callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", { token: adminToken, orgId: "org_friesgo_main", idemKey: "idem_conc_race_1", body: concPayload }),
    ]);
    assert.ok([200, 201].includes(cr1.status) && [200, 201].includes(cr2.status));
    assert.equal(cr1.data.batch_id, cr2.data.batch_id);
    sigSteelId = cr1.data.results[0].signal_id;
    const steelRows = db.raw.prepare("SELECT COUNT(*) AS c FROM demand_signals WHERE product_line = 'steel_structure' AND org_id = 'org_friesgo_main'").get().c;
    assert.equal(steelRows, 1, "Concurrent same-idem batch import must insert exactly 1 signal row");

    // Concurrent race drill 2: simultaneous NO-idem-key identical comment -> only 1 row in DB!
    const noIdemPayload = {
      source_platform: "instagram",
      items: [{ demand_summary: "Concurrent no-idem test comment for DN150 butterfly valve" }],
    };
    const [nr1, nr2] = await Promise.all([
      callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", { token: adminToken, orgId: "org_friesgo_main", body: noIdemPayload }),
      callApi(worker, env, "POST", "/api/v3/acq/signals/batch-import", { token: adminToken, orgId: "org_friesgo_main", body: noIdemPayload }),
    ]);
    assert.equal(nr1.status, 201);
    assert.equal(nr2.status, 201);
    assert.equal(nr1.data.counts.inserted + nr2.data.counts.inserted, 1, "Concurrent no-idem identical comment must insert exactly 1 row total");

    console.log("PASS BLOCK 4 (V31-06): Batch import consistency, fingerprint dedupe, opt-out block, collision_hint, idempotency & concurrency verified");
  }

  // =========================================================================
  // BLOCK 5 (V31-05): Strict Catalog-Grounded Multi-Language Reply Drafts
  // =========================================================================
  {
    // Approve valves as direct_supply with explicit verified cert & MOQ
    await callApi(worker, env, "PUT", "/api/v3/catalog/valves", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: {
        title_en: "Industrial Gate & Ball Valves",
        title_cn: "工业闸阀/球阀",
        supply_status: "direct_supply",
        verified_certs: ["API 600 (TEST)"],
        approved_specs: ["DN50-DN600 PN16"],
        moq_note: "50 pcs reference",
      },
    });
    // Put cables as needs_confirmation (NOT direct_supply!) — its cert MUST NEVER be cited!
    await callApi(worker, env, "PUT", "/api/v3/catalog/cables", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: {
        title_en: "XLPE Power Cables",
        title_cn: "XLPE 电力电缆",
        supply_status: "needs_confirmation",
        verified_certs: ["UNVERIFIED_FAKE_CERT_999"],
        moq_note: "1000m",
      },
    });

    // Verified direct_supply valves across languages & channel styles
    const drEs = await callApi(worker, env, "POST", `/api/v3/acq/signals/${sigValvesId}/draft`, {
      token: adminToken, orgId: "org_friesgo_main", body: { lang: "es", channel_style: "public_comment_hook" },
    });
    assert.equal(drEs.status, 200);
    assert.equal(drEs.data.approvedCatalogUsed, true);
    assert.equal(drEs.data.lang, "es");
    assert.equal(drEs.data.channel_style, "public_comment_hook");
    assert.ok(drEs.data.draftText.includes("API 600 (TEST)"));
    assert.ok(drEs.data.draftText.includes("50 pcs reference"));

    const drAr = await callApi(worker, env, "POST", `/api/v3/acq/signals/${sigValvesId}/draft`, {
      token: adminToken, orgId: "org_friesgo_main", body: { lang: "ar", channel_style: "direct_message_intro" },
    });
    assert.equal(drAr.status, 200);
    assert.ok(/[\u0600-\u06FF]/.test(drAr.data.draftText));

    const drRu = await callApi(worker, env, "POST", `/api/v3/acq/signals/${sigValvesId}/draft`, {
      token: adminToken, orgId: "org_friesgo_main", body: { lang: "ru", channel_style: "followup_72h" },
    });
    assert.equal(drRu.status, 200);
    assert.ok(/[\u0400-\u04FF]/.test(drRu.data.draftText));

    // Unverified (needs_confirmation) cables + uncataloged steel_structure MUST NOT emit fake certs or stock promises!
    const forbiddenRe = /UNVERIFIED_FAKE_CERT_999|\bISO\s*\d|\bCE\b|\bUL\b|\bWRAS\b|in stock|ready to ship|24h delivery/i;
    for (const sid of [sigCablesId, sigSteelId]) {
      for (const lang of ["en", "es", "ar", "pt", "ru", "fr", "zh"]) {
        const dr = await callApi(worker, env, "POST", `/api/v3/acq/signals/${sid}/draft`, {
          token: adminToken, orgId: "org_friesgo_main", body: { lang, channel_style: "direct_message_intro" },
        });
        assert.equal(dr.status, 200);
        assert.equal(dr.data.approvedCatalogUsed, false, `Unverified catalog must NOT set approvedCatalogUsed=true (${sid}/${lang})`);
        assert.equal(dr.data.verifiedFactsIncluded.length, 0);
        assert.equal(forbiddenRe.test(dr.data.draftText), false, `Draft must NEVER fabricate certs or stock claims (${sid}/${lang}): ${dr.data.draftText}`);
      }
    }

    // Opted-out signal draft refuses contact
    const drOpt = await callApi(worker, env, "POST", `/api/v3/acq/signals/${sigOptedOutId}/draft`, {
      token: adminToken, orgId: "org_friesgo_main", body: { lang: "en" },
    });
    assert.equal(drOpt.status, 200);
    assert.equal(drOpt.data.optOutBlocked, true);
    assert.ok(drOpt.data.draftText.includes("DO NOT CONTACT"));

    // Verify manual_sent_count is STILL 0 after generating all drafts!
    const sigRowAfterDrafts = db.raw.prepare("SELECT draft_count, manual_sent_count FROM demand_signals WHERE id = ?").get(sigValvesId);
    assert.equal(sigRowAfterDrafts.draft_count, 3);
    assert.equal(sigRowAfterDrafts.manual_sent_count, 0, "Draft generation must NEVER increment manual_sent_count");

    console.log("PASS BLOCK 5 (V31-05): Strict catalog-grounded multi-language & channel-style drafts verified (0 fabricated certs/stock)");
  }

  // =========================================================================
  // BLOCK 6: Global Radar Promotion (from-radar), Source Comparison Watchlist Rollup & V5 Backup/Restore
  // =========================================================================
  {
    const rad1 = await callApi(worker, env, "POST", "/api/v3/acq/signals/from-radar", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: {
        radar_id: "wb_award_v31_test_01",
        cat: "award",
        country: "Vietnam",
        title: "Vietnam Municipal Water Supply Expansion",
        products: "工业阀门、HDPE管道",
        contractor: "TEST Mekong EPC Corp",
        contract_price: "$12.5M",
        source_url: "https://projects.worldbank.org/en/projects-operations/test",
        published_at: "2026-11-29",
      },
    });
    assert.equal(rad1.status, 201);
    assert.equal(rad1.data.alreadyPromoted, false);
    assert.equal(rad1.data.signal.source_platform, "worldbank");
    assert.equal(rad1.data.signal.acquisition_mode, "radar_signal");
    assert.equal(rad1.data.signal.audit_status, "pending_verify");

    // Duplicate click on same radar_id -> 200 alreadyPromoted:true
    const rad2 = await callApi(worker, env, "POST", "/api/v3/acq/signals/from-radar", {
      token: adminToken,
      orgId: "org_friesgo_main",
      body: { radar_id: "wb_award_v31_test_01", cat: "award", title: "Vietnam Municipal Water Supply Expansion" },
    });
    assert.equal(rad2.status, 200);
    assert.equal(rad2.data.alreadyPromoted, true);
    assert.equal(rad2.data.signal.id, rad1.data.signal.id);

    // Source comparison includes watchlistBreakdown & honest revenueMetricsAvailable=false
    const cmp = await callApi(worker, env, "GET", "/api/v3/acq/source-comparison", {
      token: adminToken,
      orgId: "org_friesgo_main",
    });
    assert.equal(cmp.status, 200);
    assert.equal(cmp.data.revenueMetricsAvailable, false);
    assert.ok(Array.isArray(cmp.data.watchlistBreakdown));
    const wlEntry = cmp.data.watchlistBreakdown.find((w) => w.watchlist_id === mainWlId);
    assert.ok(wlEntry, "source-comparison must include watchlistBreakdown for created watchlist");
    assert.equal(wlEntry.checked_candidates, 2, "Watchlist funnel must match 2 batch-imported signals");

    // V5 Backup & Full Restore Round-Trip covering competitor_watchlists, signal_import_batches & 4 new demand_signals columns
    const bak = await callApi(worker, env, "POST", "/api/admin/export-backup", {
      token: adminToken,
      body: { totp_code: adminRecoveryCodes[0] || (await getAdminTotp()) },
    });
    assert.equal(bak.status, 200, `Export backup failed: ${JSON.stringify(bak.data)}`);
    assert.equal(bak.data.schemaVersion, 5);
    assert.equal(bak.data.backupVersion, "v3.1-social-1a-backup-5");
    assert.ok(
      Array.isArray(bak.data.tables.competitor_watchlists) &&
        bak.data.tables.competitor_watchlists.length >= 1 &&
        bak.data.tables.competitor_watchlists.some((w) => w.id === mainWlId) &&
        !bak.data.tables.competitor_watchlists.some((w) => w.id === orgBWlId),
      "Main-org backup must include main watchlist and exclude other org watchlists"
    );
    assert.ok(Array.isArray(bak.data.tables.signal_import_batches) && bak.data.tables.signal_import_batches.length >= 2);
    const bakSig = bak.data.tables.demand_signals.find((s) => s.id === sigValvesId);
    assert.equal(bakSig.watchlist_id, mainWlId);
    assert.ok(bakSig.content_fingerprint);
    assert.ok(bakSig.import_batch_id);

    // Delete watchlist & signal locally, then restore V5 snapshot and verify full reconciliation!
    db.raw.prepare("DELETE FROM competitor_watchlists WHERE id = ?").run(mainWlId);
    db.raw.prepare("DELETE FROM demand_signals WHERE id = ?").run(sigValvesId);
    const rst = await callApi(worker, env, "POST", "/api/admin/restore-backup", {
      token: adminToken,
      body: {
        totp_code: adminRecoveryCodes[1] || (await getAdminTotp()),
        confirmPhrase: "RESTORE_CONFIRM",
        snapshotSha256: bak.data.snapshotSha256,
        counts: bak.data.counts,
        tables: bak.data.tables,
      },
    });
    assert.equal(rst.status, 200, `Restore failed: ${JSON.stringify(rst.data)}`);
    assert.equal(rst.data.reconciled, true);

    const unfreeze = await callApi(worker, env, "POST", "/api/admin/post-restore-verify", {
      token: adminToken,
      body: { totp_code: adminRecoveryCodes[2] || (await getAdminTotp()), revokeOtherSessions: false },
    });
    assert.equal(unfreeze.status, 200);
    assert.equal(unfreeze.data.report.restoreFreezeCleared, true);

    const wlRestored = db.raw.prepare("SELECT * FROM competitor_watchlists WHERE id = ?").get(mainWlId);
    const sigRestored = db.raw.prepare("SELECT * FROM demand_signals WHERE id = ?").get(sigValvesId);
    assert.ok(wlRestored, "Restored V5 snapshot must bring back competitor_watchlists row");
    assert.equal(sigRestored.watchlist_id, mainWlId, "Restored V5 demand_signals must preserve watchlist_id");
    assert.ok(sigRestored.content_fingerprint, "Restored V5 demand_signals must preserve content_fingerprint");

    console.log("PASS BLOCK 6: from-radar dedupe, source-comparison watchlistBreakdown & V5 backup/restore round-trip verified");
  }

  // =========================================================================
  // BLOCK 7: Real Headless Chrome Desktop (1280x900) + Mobile (360x800) E2E
  // =========================================================================
  {
    const srvInfo = await startLocalStaticAndApiServer(worker, env);
    const page = await launchChromePage(`${srvInfo.baseUrl}/index.html`);
    try {
      // Real Chrome login via FG_CLOUD.setApiBase + FG_CLOUD.login + trap window.prompt!
      const chromeTotpOrRc = adminRecoveryCodes[3] || (await getAdminTotp());
      await page.evalJs(`(async () => {
        window.__promptCalled = 0;
        window.prompt = function() { window.__promptCalled += 1; return null; };
        window.FG_CLOUD.setApiBase(${JSON.stringify(srvInfo.baseUrl)});
        const loginRes = await window.FG_CLOUD.login("test_admin", "TestAdmin2026!", ${JSON.stringify(chromeTotpOrRc)}, "Chrome V3.1 Test");
        if (!loginRes || !loginRes.ok) throw new Error("Chrome login failed: " + JSON.stringify(loginRes));
        await window.FG_V3.loadContexts();
      })()`);
      await sleep(400);

      // 7a. Homepage Global Radar: V31-07 Degraded source banner + 4-category filter + V3 promotion button
      const radarCheck = await page.evalJs(`(async () => {
        const degFeed = {
          updatedIso: new Date().toISOString(),
          updatedCn: "2026-11-29 11:00 北京时间",
          updatedDate: "2026-11-29",
          aiEnriched: true,
          sourcesStatus: {
            gdacs: { ok: true, count: 1, lastOk: "2026-11-29 11:00", staleFallback: false },
            worldbank: { ok: false, count: 1, lastOk: "2026-11-26 07:25", staleFallback: true },
            gnews: { ok: true, count: 1, lastOk: "2026-11-29 11:00", staleFallback: false }
          },
          stats: { total: 2, award: 1, loan: 0, news: 1, weather: 0 },
          items: [
            { id: "rad_chrome_valve_1", cat: "award", country: "UAE", countryCn: "阿联酋", title: "Dubai Valve Station", titleCn: "迪拜阀门泵站中标", productsCn: "工业阀门、闸阀", contractor: "TEST Dubai EPC", date: "2026-11-29", source: "World Bank" },
            { id: "rad_chrome_steel_2", cat: "news", country: "Vietnam", countryCn: "越南", title: "Vietnam Steel Warehouse", titleCn: "越南钢构厂房扩建", productsCn: "工业钢结构", date: "2026-11-29", source: "News" }
          ]
        };
        window._setRadarFeedData(degFeed, "ok");
        const bannerEl = document.querySelector("#rfStaleBannerWrap [data-degraded-sources]");
        const degradedAttr = bannerEl ? bannerEl.getAttribute("data-degraded-sources") : "";
        const bannerText = bannerEl ? bannerEl.textContent : "";

        // Filter to valves only
        document.querySelector('#rfProdPills button[data-rfprod="valves"]').click();
        const valveCards = document.querySelectorAll("#radarFeedGrid .radar-card").length;

        // Click promote to V3
        document.querySelector('#radarFeedGrid button[data-rf-v3="0"]').click();
        await new Promise((r) => setTimeout(r, 400));
        const btnTextAfter = document.querySelector('#radarFeedGrid button[data-rf-v3="0"]').textContent;
        return { degradedAttr, bannerText, valveCards, btnTextAfter };
      })()`);
      assert.equal(radarCheck.degradedAttr, "worldbank", "Homepage radar must render V31-07 degraded banner for staleFallback source");
      assert.ok(radarCheck.bannerText.includes("世行招标沿用上期缓存"));
      assert.equal(radarCheck.valveCards, 1, "Valves product filter chip must narrow cards to 1");
      assert.ok(radarCheck.btnTextAfter.includes("V3 线索池"), "Promote button must update state after real API call");

      // 7b. Open V3 Growth Hub -> Tab 2: 4-in-1 Search Helper, Watchlist, Inline Effort Form (0 window.prompt!)
      await page.evalJs(`(async () => {
        window.FG_V3_UI.openHub("tasks");
        await new Promise((r) => setTimeout(r, 600));
      })()`);

      const tab2Check = await page.evalJs(`(async () => {
        // Test 4-in-1 Search Helper Spanish switch
        const langSel = document.getElementById("v3ShLang");
        langSel.value = "es";
        langSel.dispatchEvent(new Event("change"));
        const qVal = document.getElementById("v3SearchQueryOut").value;
        const metaHref = document.getElementById("v3ShMetaAdLib").href;

        // Open inline effort form & submit +1.5h and USD 25.50
        const effBtn = document.querySelector('[data-log-effort]');
        const tid = effBtn.getAttribute("data-log-effort");
        effBtn.click();
        const panel = document.getElementById("v3EffortPanel_" + tid);
        const panelVisible = panel && !panel.hidden;
        document.querySelector('[data-eff-hrs="' + tid + '"]').value = "1.5";
        document.querySelector('[data-eff-spend="' + tid + '"]').value = "25.50";
        document.querySelector('[data-eff-cur="' + tid + '"]').value = "USD";
        document.querySelector('[data-eff-submit="' + tid + '"]').click();
        await new Promise((r) => setTimeout(r, 500));

        return {
          qVal,
          metaHref,
          panelVisible,
          promptCalled: window.__promptCalled,
          bodyText: document.getElementById("v3Body").textContent,
        };
      })()`);
      assert.ok(tab2Check.qVal.includes("válvulas") || tab2Check.qVal.includes("cotización"), "Search helper must emit Spanish Boolean query");
      assert.ok(tab2Check.metaHref.includes("facebook.com/ads/library/"));
      assert.equal(tab2Check.panelVisible, true, "Inline effort form panel must open");
      assert.equal(tab2Check.promptCalled, 0, "Inline effort form must trigger ZERO window.prompt calls!");
      assert.ok(tab2Check.bodyText.includes("USD 25.50"), "Inline effort submit must reconcile USD 25.50 into task summary");

      // 7c. Tab 3: Smart Paste Cancel (0 DB writes) + Preview (defaultSelected=false, seller visible) + Batch Import + Multi-Lang Draft
      const sigCountBeforePasteCancel = db.raw.prepare("SELECT COUNT(*) AS c FROM demand_signals").get().c;
      const tab3Check = await page.evalJs(`(async () => {
        document.querySelector('[data-v3tab="signals"]').click();
        await new Promise((r) => setTimeout(r, 600));
        // First parse & cancel -> MUST leave 0 DB writes
        document.getElementById("v3PasteRaw").value = "@cancel_user: Looking for 100 valves in Oman";
        document.getElementById("v3BtnParsePaste").click();
        await new Promise((r) => setTimeout(r, 400));
        document.getElementById("v3BtnCancelPaste").click();
        const previewHiddenAfterCancel = document.getElementById("v3PastePreviewBox").hidden;

        // Now parse buyer + seller comments
        document.getElementById("v3PasteRaw").value =
          "@browser_buyer: Need 80 pcs DN80 ball valves for Riyadh project\\n\\n@browser_seller: We supply direct from our factory in China, wholesale price";
        document.getElementById("v3BtnParsePaste").click();
        await new Promise((r) => setTimeout(r, 500));

        const allChks = Array.from(document.querySelectorAll(".v3-paste-chk"));
        const checkedInitially = allChks.filter((c) => c.checked).length;
        const previewText = document.getElementById("v3PastePreviewBox").textContent;

        // Check only buyer #0 and batch import
        allChks[0].checked = true;
        document.getElementById("v3BtnBatchImport").click();
        await new Promise((r) => setTimeout(r, 800));

        // Open multi-lang draft on first signal and switch to Arabic public_comment_hook
        const firstDraftBtn = document.querySelector("[data-gen-draft]");
        const sid = firstDraftBtn.getAttribute("data-gen-draft");
        firstDraftBtn.click();
        await new Promise((r) => setTimeout(r, 450));
        document.querySelector('[data-draft-lang="' + sid + '"]').value = "ar";
        document.querySelector('[data-draft-style="' + sid + '"]').value = "public_comment_hook";
        document.querySelector('[data-regen-draft="' + sid + '"]').click();
        await new Promise((r) => setTimeout(r, 450));
        const draftTxt = document.getElementById("v3DraftTa_" + sid).value;
        return {
          previewHiddenAfterCancel,
          totalChks: allChks.length,
          checkedInitially,
          hasSellerVisible: previewText.includes("suspected_seller_ad"),
          hasObservedLabel: previewText.includes("Observed"),
          draftHasArabic: /[\\u0600-\\u06FF]/.test(draftTxt),
        };
      })()`);
      assert.equal(tab3Check.previewHiddenAfterCancel, true, "Cancel must hide and clear preview box");
      const sigCountAfterChromeImport = db.raw.prepare("SELECT COUNT(*) AS c FROM demand_signals").get().c;
      assert.equal(sigCountAfterChromeImport, sigCountBeforePasteCancel + 1, "Cancel wrote 0 rows and checked-item batch import wrote exactly 1 row");
      assert.equal(tab3Check.totalChks, 2);
      assert.equal(tab3Check.checkedInitially, 0, "V31-05: ALL Smart Paste checkboxes MUST be unchecked by default");
      assert.equal(tab3Check.hasSellerVisible, true, "V31-05: suspected_seller_ad MUST stay visible (not hidden)");
      assert.equal(tab3Check.hasObservedLabel, true);
      assert.equal(tab3Check.draftHasArabic, true, "Multi-lang draft switcher must render Arabic draft");

      // 7d. Tab 4: Honest Scope Wording & Watchlist Funnel Card
      const tab4Check = await page.evalJs(`(async () => {
        document.querySelector('[data-v3tab="compare"]').click();
        await new Promise((r) => setTimeout(r, 500));
        const scopeTxt = document.getElementById("v3CmpHonestScope").textContent;
        const hasWlCard = Boolean(document.getElementById("v3WatchlistFunnelCard"));
        return { scopeTxt, hasWlCard };
      })()`);
      assert.ok(tab4Check.scopeTxt.includes("真实成交额与分佣 ROI 将于 Slice 2 接入"));
      assert.equal(tab4Check.hasWlCard, true);

      // 7e. Mobile 360x800 Viewport Overflow Check across Tabs 2, 3, 4 & Radar!
      await page.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
      await sleep(300);
      const mobileChecks = {};
      for (const tab of ["tasks", "signals", "compare"]) {
        mobileChecks[tab] = await page.evalJs(`(async () => {
          document.querySelector('[data-v3tab="${tab}"]').click();
          await new Promise((r) => setTimeout(r, 500));
          const dlg = document.querySelector("#v3GrowthHubBackdrop .v3-dialog");
          const bodyEl = document.getElementById("v3Body");
          return {
            docOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
            dlgOverflow: dlg ? Math.max(0, dlg.scrollWidth - dlg.clientWidth) : 0,
            bodyOverflow: bodyEl ? Math.max(0, bodyEl.scrollWidth - bodyEl.clientWidth) : 0,
          };
        })()`);
        assert.equal(mobileChecks[tab].docOverflow, 0, `360px mobile document overflow must be 0 on tab=${tab}`);
        assert.equal(mobileChecks[tab].dlgOverflow, 0, `360px mobile dialog overflow must be 0 on tab=${tab}`);
        assert.equal(mobileChecks[tab].bodyOverflow, 0, `360px mobile hub body overflow must be 0 on tab=${tab}`);
      }

      assert.equal(page.pageErrors.length, 0, `Chrome pageErrors must be 0: ${page.pageErrors.join("; ")}`);
      console.log("PASS BLOCK 7: Real Headless Chrome Desktop (1280x900) + Mobile (360x800, 0px overflow, 0 pageErrors) verified!");
    } finally {
      await page.close();
      srvInfo.srv.close();
    }
  }

  console.log("\n✅ ALL V3.1 PART 1A SOCIAL ASSIST, SMART PASTE, BATCH IMPORT, FACT-GROUNDED DRAFT & CHROME GATES PASSED!");
}

main().catch((err) => {
  console.error("V3.1 1A VERIFICATION FAILED:", err);
  process.exit(1);
});
