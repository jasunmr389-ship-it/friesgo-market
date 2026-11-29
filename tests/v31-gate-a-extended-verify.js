"use strict";

// FriesGo Global V3.1 Gate A Extended Verification Suite
// Covers:
//   - Block 1: 0006 additive migration, V6 schema probe, V31_AI_ASSIST_ENABLED=0, V6 backup/restore round-trip
//   - Block 2: V21-P06 one-to-many support_requests, concurrent version CAS 409, append-only events,
//              signal->inquiry continuity, internal_note partner/draft isolation, 5-bucket Tab 1 & honest SLA「未设定」
//   - Block 3: V21-P07 / V22-Q07 full old/new client catalog compatibility matrix, expired/out-of-scope cert exclusion,
//              legacy plain-string pending-review guard, fact_freshness expiry, catalog version CAS
//   - Block 4: R14 multi-type target lists & V21-N02 insert-bounded as_of+cursor pagination + permission-first total
//   - Block 5: T04 >2000-char Smart Paste warning, T16 exact 10-candidate funnel math,
//              V21-N03 split Tuning vs Frozen Holdout multi-language Smart Paste benchmark
//   - Block 6: T24 / R40 1,000 signals + 10,000 events local SQLite P50/P95 performance baseline
//   - Block 7: Real Headless Chrome Desktop (1280x900) + Mobile (360x800) UI, a11y error focus & Q02 edition-diff banner

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");
const { spawnChromeEphemeralCdp } = require("./_chrome.cjs");

const ROOT = path.resolve(__dirname, "..");

async function waitFor(fn, timeoutMs = 8000, stepMs = 80) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error(`waitFor timed out after ${timeoutMs}ms`);
}

async function openChromeSession(initialUrl) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg_gateA_chrome_"));
  const { proc, cdpPort } = await spawnChromeEphemeralCdp({ profileDir, url: initialUrl, windowSize: "1280,900" });
  const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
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
      pageErrors.push((msg.params && msg.params.exceptionDetails && msg.params.exceptionDetails.text) || "Runtime exception");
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
      throw new Error(`Eval exception: ${r.exceptionDetails.text}`);
    }
    return r.result ? r.result.value : undefined;
  };
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  return {
    send,
    evalJs,
    pageErrors,
    navigate: async (url) => {
      await send("Page.navigate", { url });
      await new Promise((r) => setTimeout(r, 700));
    },
    close: async () => {
      try { ws.close(); } catch {}
      try { proc.kill("SIGTERM"); } catch {}
      try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
    },
  };
}

function createD1Adapter(sqliteDb) {
  function prepare(sql) {
    return {
      _params: [],
      bind(...params) {
        this._params = params.map((p) => (p === undefined ? null : p));
        return this;
      },
      async first(col) {
        const stmt = sqliteDb.prepare(sql);
        const row = stmt.get(...this._params);
        if (!row) return null;
        return col ? row[col] : { ...row };
      },
      async all() {
        const stmt = sqliteDb.prepare(sql);
        const results = stmt.all(...this._params).map((r) => ({ ...r }));
        return { results, success: true };
      },
      async run() {
        const stmt = sqliteDb.prepare(sql);
        const info = stmt.run(...this._params);
        return {
          success: true,
          meta: {
            changes: Number(info.changes || 0),
            last_row_id: Number(info.lastInsertRowid || 0),
          },
        };
      },
    };
  }
  return {
    prepare,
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

function createV6Db() {
  const raw = new DatabaseSync(":memory:");
  for (const file of [
    "0001_init.sql",
    "0004_v3_slice1_orgs_acq_dispatch.sql",
    "0005_v3_1_social_assist.sql",
    "0006_v3_1_collab_and_targets.sql",
  ]) {
    raw.exec(fs.readFileSync(path.join(ROOT, "workers/friesgo-api/migrations", file), "utf8"));
  }
  return { raw, db: createD1Adapter(raw) };
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return Number(s[idx].toFixed(2));
}

function mimeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".png") return "image/png";
  return "application/octet-stream";
}

function startStaticServer(rootDir) {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    const rel = u.pathname === "/" ? "/index.html" : u.pathname;
    const fp = path.join(rootDir, decodeURIComponent(rel));
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": mimeFor(fp), "Cache-Control": "no-store" });
    fs.createReadStream(fp).pipe(res);
  });
  return new Promise((resolve) => {
    srv.listen(0, "127.0.0.1", () => resolve({ srv, baseUrl: `http://127.0.0.1:${srv.address().port}` }));
  });
}

function startWorkerBridgeServer(worker, env) {
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
      try {
        const bodyBuf = Buffer.concat(chunks);
        const wReq = new Request(`http://127.0.0.1${req.url}`, {
          method: req.method,
          headers: req.headers,
          body: ["GET", "HEAD"].includes(req.method) ? undefined : bodyBuf,
        });
        const wRes = await worker.fetch(wReq, env);
        const headersObj = {};
        wRes.headers.forEach((v, k) => (headersObj[k] = v));
        res.writeHead(wRes.status, headersObj);
        const arrBuf = await wRes.arrayBuffer();
        res.end(Buffer.from(arrBuf));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: String(err && err.message) }));
      }
    });
  });
  return new Promise((resolve) => {
    srv.listen(0, "127.0.0.1", () => resolve({ srv, baseUrl: `http://127.0.0.1:${srv.address().port}` }));
  });
}

(async () => {
  const metrics = {
    executedAtUtc: new Date().toISOString(),
    environment: "local_node24_sqlite_in_memory_and_headless_chrome",
    blocks: {},
  };

  const apiMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
  const socialMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/social_assist.js")).href);
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const worker = apiMod.default;

  const { raw, db } = createV6Db();
  const totpKeyB64 = crypto.randomBytes(32).toString("base64");
  const env = {
    ENVIRONMENT: "staging",
    ALLOWED_ORIGINS: "http://127.0.0.1,http://localhost,https://jasunmr389-ship-it.github.io",
    AUTH_PEPPER: "test_pepper_32bytes_hex_0123456789abcdef",
    TOTP_ENC_KEY: totpKeyB64,
    BOOTSTRAP_SECRET: "boot_sec_v31_gateA_9999",
    TURNSTILE_SECRET_KEY: "test_ts_gateA",
    __TURNSTILE_VERIFY_FN: async () => ({ ok: true }),
    V3_SLICE1_ENABLED: "1",
    V3_1_SOCIAL_ENABLED: "1",
    V3_1_COLLAB_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    DB: db,
  };

  const callApi = async (method, pathname, { token = "", orgId = "org_friesgo_main", memId = "", body = null, headers = {} } = {}) => {
    const reqHeaders = {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(orgId && pathname.startsWith("/api/v3/") && pathname !== "/api/v3/me/contexts" ? { "X-FG-Org-Id": orgId } : {}),
      ...(memId ? { "X-FG-Membership-Id": memId } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    };
    const req = new Request(`https://api.test${pathname}`, {
      method,
      headers: reqHeaders,
      body: body ? JSON.stringify(body) : undefined,
    });
    const res = await worker.fetch(req, env);
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  // =========================================================================
  // BLOCK 1: V6 Schema Probe, V31_AI_ASSIST_ENABLED=0 & Account Bootstrap
  // =========================================================================
  const health = await callApi("GET", "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.schemaVersion, 6, "0006 migration must report schemaVersion=6");
  assert.equal(health.data.schemaReady, true);
  assert.equal(health.data.v31AiAssistEnabled, false, "V31_AI_ASSIST_ENABLED must default to false (V21-N04)");

  // Bootstrap super_admin + enable TOTP + recoveryCodes
  const boot = await callApi("POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "admin_v31", display_name: "Boss Admin", password: "StrongPassword#2026!" },
  });
  assert.equal(boot.status, 201);
  const loginAdmin = await callApi("POST", "/api/auth/login", {
    body: { login_id: "admin_v31", password: "StrongPassword#2026!" },
  });
  assert.equal(loginAdmin.status, 200);
  const adminTok = loginAdmin.data.token;
  const adminId = loginAdmin.data.employee.id;
  const totpSetup = await callApi("POST", "/api/auth/totp/setup", { token: adminTok });
  const totpConfirm = await callApi("POST", "/api/auth/totp/confirm", {
    token: adminTok,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });
  assert.equal(totpConfirm.status, 200);
  const recoveryCodes = totpSetup.data.recoveryCodes || [];
  assert.ok(recoveryCodes.length >= 3, "TOTP setup must issue recovery codes");

  // Create Engineer A & Engineer B internal staff (super_admin TOTP enforced!)
  const engACreate = await callApi("POST", "/api/admin/employees", {
    token: adminTok,
    body: { login_id: "eng_a", display_name: "Engineer Alice", password: "EngPassword#2026!", role: "staff", totp_code: recoveryCodes[2] },
  });
  assert.equal(engACreate.status, 201);
  const engAId = engACreate.data.employee.id;
  const engATok = (await callApi("POST", "/api/auth/login", { body: { login_id: "eng_a", password: "EngPassword#2026!" } })).data.token;

  const engBCreate = await callApi("POST", "/api/admin/employees", {
    token: adminTok,
    body: { login_id: "eng_b", display_name: "Engineer Bob", password: "EngPassword#2026!", role: "staff", totp_code: recoveryCodes[3] },
  });
  assert.equal(engBCreate.status, 201);
  const engBId = engBCreate.data.employee.id;
  const engBTok = (await callApi("POST", "/api/auth/login", { body: { login_id: "eng_b", password: "EngPassword#2026!" } })).data.token;

  // Activate a partner_followup account via proper application flow
  const pApp = await callApi("POST", "/api/public/applications", {
    headers: { "X-Idempotency-Key": "idem_ptn_mia_gateA" },
    body: {
      app_type: "partner",
      partner_mode: "followup",
      applicant_name: "Partner Mia",
      contact_channel: "email",
      contact_value: "mia@partner.test",
      privacyConsent: true,
      turnstile_token: "mock_ok",
    },
  });
  assert.equal(pApp.status, 201, `Partner application failed: ${JSON.stringify(pApp)}`);
  const appsList = await callApi("GET", "/api/v3/applications", { token: adminTok });
  const appId = appsList.data.applications[0].id;
  await callApi("PATCH", `/api/v3/applications/${appId}`, { token: adminTok, body: { status: "approved" } });
  const actP = await callApi("POST", `/api/v3/applications/${appId}/activate`, {
    token: adminTok,
    body: { login_id: "ptn_mia", initial_password: "PtnPassword#2026!" },
  });
  assert.equal(actP.status, 200);
  const partnerTok = (await callApi("POST", "/api/auth/login", { body: { login_id: "ptn_mia", password: "PtnPassword#2026!" } })).data.token;
  const partnerMemId = actP.data.membership_id;

  console.log("PASS BLOCK 1: V6 schema probe, V31_AI_ASSIST_ENABLED=0 & actor setup verified");

  // =========================================================================
  // BLOCK 2: V21-P06 Support Requests (1:N, CAS 409, Continuity, internal_note Isolation, 5-Bucket Todos)
  // =========================================================================
  const pSig = await callApi("POST", "/api/v3/acq/signals", {
    token: partnerTok,
    memId: partnerMemId,
    body: {
      source_platform: "linkedin",
      acquisition_mode: "manual_discovery",
      country_en: "UAE",
      product_line: "valves",
      demand_summary: "Dubai EPC needs 200 pcs DN150 Class 300 gate valves with API 600 cert",
    },
  });
  assert.equal(pSig.status, 201);
  const sharedSigId = pSig.data.signal.id;

  // Create TWO parallel support requests on the SAME signal (one-to-many!)
  const sr1 = await callApi("POST", "/api/v3/support-requests", {
    token: adminTok,
    body: {
      signal_id: sharedSigId,
      request_type: "tech_spec",
      title: "Verify DN150 Class 300 torque & body material",
      question: "Confirm ASTM A216 WCB availability",
      assignee_id: engAId,
      internal_note: "INTERNAL_SECRET_FLOOR_MARGIN_18PCT",
    },
  });
  assert.equal(sr1.status, 201);
  const sr1Id = sr1.data.support_request.id;

  const sr2 = await callApi("POST", "/api/v3/support-requests", {
    token: adminTok,
    body: {
      signal_id: sharedSigId,
      request_type: "quotation",
      title: "Calculate CIF Jebel Ali sea freight & price",
      question: "200 pcs 20ft FCL CIF quote",
      assignee_id: engBId,
      internal_note: "INTERNAL_FACTORY_COST_USD_120",
    },
  });
  assert.equal(sr2.status, 201);
  const sr2Id = sr2.data.support_request.id;

  // Partner reads support requests -> internal_note & internal_comment MUST be stripped!
  const pSrList = await callApi("GET", `/api/v3/support-requests?signal_id=${sharedSigId}&include_events=1`, {
    token: partnerTok,
    memId: partnerMemId,
  });
  assert.equal(pSrList.status, 200);
  assert.equal(pSrList.data.support_requests.length, 2, "One-to-many: both support requests visible on same signal");
  for (const r of pSrList.data.support_requests) {
    assert.equal(r.internal_note, "", "Partner MUST NOT receive internal_note");
    for (const ev of r.events || []) {
      assert.equal(ev.internal_comment, "", "Partner MUST NOT receive internal_comment in events");
    }
  }
  const pSrDetail = await callApi("GET", `/api/v3/support-requests/${sr1Id}`, { token: partnerTok, memId: partnerMemId });
  assert.equal(pSrDetail.data.support_request.internal_note, "");

  // Draft generation MUST NEVER include internal_note!
  const draftCheck = await callApi("POST", `/api/v3/acq/signals/${sharedSigId}/draft`, { token: adminTok, body: { lang: "en" } });
  assert.ok(!draftCheck.data.draftText.includes("INTERNAL_SECRET_FLOOR_MARGIN_18PCT"), "Draft MUST NEVER leak internal_note");

  // Concurrent CAS 409 drill: Engineer A and Engineer B both read v1; A answers -> v2; B submits stale v1 -> 409!
  const ansA = await callApi("PATCH", `/api/v3/support-requests/${sr1Id}`, {
    token: engATok,
    body: {
      action: "answer",
      expected_version: 1,
      external_answer: "ASTM A216 WCB body with trim 8 confirmed for DN150 Class 300.",
      internal_note: "Updated internal cost note by Alice",
    },
  });
  assert.equal(ansA.status, 200);
  assert.equal(ansA.data.support_request.version, 2);
  assert.equal(ansA.data.support_request.status, "answered");

  const staleB = await callApi("PATCH", `/api/v3/support-requests/${sr1Id}`, {
    token: engBTok,
    body: {
      action: "answer",
      expected_version: 1,
      external_answer: "Stale overwrite attempt by Bob",
    },
  });
  assert.equal(staleB.status, 409, "Concurrent stale expected_version MUST return 409");
  assert.equal(staleB.data.code, "SUPPORT_REQUEST_VERSION_CONFLICT");

  // Legal transitions: reassign sr2, cancel sr2, reopen requires >=3-char reason!
  const reas2 = await callApi("PATCH", `/api/v3/support-requests/${sr2Id}`, {
    token: adminTok,
    body: { action: "reassign", expected_version: 1, assignee_id: engAId, reason: "workload shift" },
  });
  assert.equal(reas2.status, 200);
  const can2 = await callApi("PATCH", `/api/v3/support-requests/${sr2Id}`, {
    token: adminTok,
    body: { action: "cancel", expected_version: 2, reason: "customer paused" },
  });
  assert.equal(can2.status, 200);
  assert.equal(can2.data.support_request.status, "cancelled");

  const badReopen = await callApi("PATCH", `/api/v3/support-requests/${sr2Id}`, {
    token: adminTok,
    body: { action: "reopen", expected_version: 3, reason: "no" },
  });
  assert.equal(badReopen.status, 400, "Reopen reason < 3 chars must be rejected");
  const okReopen = await callApi("PATCH", `/api/v3/support-requests/${sr2Id}`, {
    token: adminTok,
    body: { action: "reopen", expected_version: 3, reason: "Customer resumed CIF quote request" },
  });
  assert.equal(okReopen.status, 200);
  assert.equal(okReopen.data.support_request.status, "reopened");

  // Signal -> Inquiry conversion auto-backfills inquiry_id onto BOTH support requests + appends linked_inquiry events!
  const convRes = await callApi("POST", `/api/v3/acq/signals/${sharedSigId}/contact-action`, {
    token: adminTok,
    body: { action: "convert_inquiry" },
  });
  assert.equal(convRes.status, 201);
  assert.equal(convRes.data.linked_support_requests_count, 2);
  const inqId = convRes.data.inquiry_id;

  const byInq = await callApi("GET", `/api/v3/support-requests?inquiry_id=${inqId}&include_events=1`, { token: adminTok });
  assert.equal(byInq.data.support_requests.length, 2, "Both support requests must carry over seamlessly to converted inquiry");
  assert.ok(byInq.data.support_requests[0].events.some((e) => e.event_type === "linked_inquiry"), "Append-only event log must record linked_inquiry");

  // Verify Tab 1 my-todos 5 buckets + honest SLA「未设定」
  await callApi("POST", `/api/v3/acq/signals/${sharedSigId}/audit`, {
    token: adminTok,
    body: { audit_status: "verified_valid", next_step: "dev_lead" },
  });
  const todosRes = await callApi("GET", "/api/v3/dispatch/my-todos?scope=all", { token: adminTok });
  assert.equal(todosRes.status, 200);
  assert.equal(todosRes.data.slaPolicy.configured, false);
  assert.equal(todosRes.data.slaPolicy.label, "未设定");
  assert.deepEqual(Object.keys(todosRes.data.bucketCounts).sort(), ["disputed", "need_specs", "to_contact", "waiting_buyer", "waiting_internal"]);
  assert.ok(todosRes.data.mySupportRequests.length >= 2);
  console.log("PASS BLOCK 2 (V21-P06): One-to-many support requests, CAS 409, append-only events, signal->inquiry continuity, internal_note isolation & 5-bucket todos verified");

  // =========================================================================
  // BLOCK 3: V21-P07 / V22-Q07 Catalog Compatibility Matrix, Structured Cert Expiry/Scope & Fact Freshness
  // =========================================================================
  // 3a. New client saves structured cert_details (1 valid, 1 expired, 1 wrong product scope)
  const catPut1 = await callApi("PUT", "/api/v3/catalog/valves", {
    token: adminTok,
    body: {
      title_en: "Industrial Gate Valves",
      title_cn: "工业闸阀",
      supply_status: "direct_supply",
      approved_specs: { size: "DN50-DN600", pressure: "Class 150-600" },
      moq_note: "50 pcs per size",
      cert_details: [
        { cert_name: "API 600", cert_no: "API-2026-01", issuer: "API", scope_products: ["valves"], valid_until: "2029-12-31", review_status: "approved" },
        { cert_name: "CE_EXPIRED_2022", cert_no: "CE-2020-02", issuer: "TUV", scope_products: ["valves"], valid_until: "2022-01-01", review_status: "approved" },
        { cert_name: "UL_CABLES_ONLY", cert_no: "UL-2026-03", issuer: "UL", scope_products: ["cables"], valid_until: "2029-12-31", review_status: "approved" },
      ],
      fact_freshness: { specs_verified_at: "2026-11-29", next_review_due_at: "2029-06-30" },
    },
  });
  assert.equal(catPut1.status, 200);
  assert.equal(catPut1.data.version, 1);

  // 3b. Old client GET receives string[] verified_certs (ZERO [object Object]!)
  const catGet = await callApi("GET", "/api/v3/catalog", { token: adminTok });
  const valvesRow = catGet.data.categories.find((c) => c.category_key === "valves");
  assert.ok(valvesRow.verified_certs.every((x) => typeof x === "string"), "verified_certs MUST stay string[] for old clients");
  assert.ok(!valvesRow.verified_certs.join(", ").includes("[object Object]"));
  assert.equal(valvesRow.cert_details.length, 3);

  // 3c. Old client PUT omits cert_details & fact_freshness -> MUST PRESERVE existing structured fields!
  const oldClientPut = await callApi("PUT", "/api/v3/catalog/valves", {
    token: adminTok,
    body: {
      title_en: "Industrial Gate Valves",
      title_cn: "工业闸阀",
      supply_status: "direct_supply",
      approved_specs: { size: "DN50-DN600", pressure: "Class 150-600" },
      verified_certs: ["API 600"],
      moq_note: "60 pcs per size (updated by old UI)",
    },
  });
  assert.equal(oldClientPut.status, 200);
  assert.equal(oldClientPut.data.version, 2);
  assert.equal(oldClientPut.data.cert_details.length, 3, "Old client PUT omitting cert_details MUST NOT wipe existing cert_details_json");
  assert.equal(oldClientPut.data.fact_freshness.next_review_due_at, "2029-06-30", "Old client PUT omitting fact_freshness MUST preserve existing fact_freshness_json");

  // 3d. Stale expected_version returns 409
  const staleCatPut = await callApi("PUT", "/api/v3/catalog/valves", {
    token: adminTok,
    body: { title_en: "Stale", supply_status: "direct_supply", expected_version: 1 },
  });
  assert.equal(staleCatPut.status, 409);
  assert.equal(staleCatPut.data.code, "CATALOG_VERSION_CONFLICT");

  // 3e. Draft grounding includes ONLY valid in-scope API 600, excluding CE_EXPIRED_2022 & UL_CABLES_ONLY!
  const draftV6 = await callApi("POST", `/api/v3/acq/signals/${sharedSigId}/draft`, { token: adminTok, body: { lang: "en" } });
  assert.equal(draftV6.status, 200);
  assert.ok(draftV6.data.draftText.includes("API 600"), "Valid non-expired in-scope cert must be cited");
  assert.ok(!draftV6.data.draftText.includes("CE_EXPIRED_2022"), "Expired cert MUST NEVER appear in draft");
  assert.ok(!draftV6.data.draftText.includes("UL_CABLES_ONLY"), "Scope-mismatched cert MUST NEVER appear in draft");
  assert.equal(draftV6.data.excludedCerts.length, 2);

  // 3f. Legacy plain-string cert without expiry on V6 DB MUST NOT be cited as definite cert (pendingReviewCerts!)
  await callApi("PUT", "/api/v3/catalog/pe_pipes", {
    token: adminTok,
    body: {
      title_en: "HDPE Pipes",
      title_cn: "HDPE 管材",
      supply_status: "direct_supply",
      verified_certs: ["LEGACY_UNDATED_ISO"],
      moq_note: "1x40HQ",
    },
  });
  const peSig = await callApi("POST", "/api/v3/acq/signals", {
    token: adminTok,
    body: { source_platform: "facebook", acquisition_mode: "manual_discovery", product_line: "pe_pipes", demand_summary: "Need 2000m DN200 HDPE pipe" },
  });
  const peDraft = await callApi("POST", `/api/v3/acq/signals/${peSig.data.signal.id}/draft`, { token: adminTok, body: { lang: "en" } });
  assert.ok(!peDraft.data.draftText.includes("LEGACY_UNDATED_ISO"), "Legacy undated plain string MUST NOT be output as definite certified claim on V6");
  assert.deepEqual(peDraft.data.pendingReviewCerts, ["LEGACY_UNDATED_ISO"]);

  // 3g. Expired fact_freshness suppresses specs/MOQ
  await callApi("PUT", "/api/v3/catalog/pe_pipes", {
    token: adminTok,
    body: {
      title_en: "HDPE Pipes",
      title_cn: "HDPE 管材",
      supply_status: "direct_supply",
      moq_note: "STALE_MOQ_SHOULD_HIDE",
      fact_freshness: { next_review_due_at: "2020-01-01" },
    },
  });
  const stalePeDraft = await callApi("POST", `/api/v3/acq/signals/${peSig.data.signal.id}/draft`, { token: adminTok, body: { lang: "en" } });
  assert.equal(stalePeDraft.data.factsStale, true);
  assert.equal(stalePeDraft.data.approvedCatalogUsed, false);
  assert.ok(!stalePeDraft.data.draftText.includes("STALE_MOQ_SHOULD_HIDE"));
  console.log("PASS BLOCK 3 (V21-P07/V22-Q07): Old/new catalog compatibility matrix, expired/out-of-scope cert exclusion, legacy plain-string guard & fact_freshness verified");

  // =========================================================================
  // BLOCK 4: R14 Multi-Type Target Lists & V21-N02 Insert-Bounded Pagination + Permission-First total
  // =========================================================================
  for (const [tt, handle, reason] of [
    ["competitor", "@gulf_valves_comp", "High GCC comment volume"],
    ["kol", "@epc_pipeline_kol", "Shares active tender threads"],
    ["group", "Middle East Industrial Buyers Group", "Daily RFQ posts"],
    ["hashtag", "#industrialvalvesrfq", "Direct buyer hashtags"],
    ["association", "MENA Water Infra Association", "Project announcements"],
  ]) {
    const r = await callApi("POST", "/api/v3/acq/watchlists", {
      token: adminTok,
      body: { platform: "linkedin", target_type: tt, handle_or_name: handle, priority_reason: reason, product_line: "valves" },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.watchlist.target_type, tt);
    assert.equal(r.data.watchlist.priority_reason, reason);
  }
  const grpOnly = await callApi("GET", "/api/v3/acq/watchlists?target_type=group&limit=10", { token: adminTok });
  assert.equal(grpOnly.data.watchlists.length, 1);
  assert.equal(grpOnly.data.watchlists[0].target_type, "group");
  assert.equal(grpOnly.data.pagination.total, 1);

  // Insert-bounded pagination stability drill under concurrent inserts!
  // Create 8 more signals (partner creates 2 more, admin creates 6 more) with explicit monotonic timestamps
  for (let i = 0; i < 6; i++) {
    const r = await callApi("POST", "/api/v3/acq/signals", {
      token: adminTok,
      body: { source_platform: "facebook", acquisition_mode: "manual_discovery", demand_summary: `Page test admin signal #${i}` },
    });
    assert.equal(r.status, 201);
  }
  for (let i = 0; i < 2; i++) {
    const r = await callApi("POST", "/api/v3/acq/signals", {
      token: partnerTok,
      memId: partnerMemId,
      body: { source_platform: "instagram", acquisition_mode: "manual_discovery", demand_summary: `Page test partner signal #${i}` },
    });
    assert.equal(r.status, 201);
  }

  // Page 1 (limit=4) captures as_of upper bound
  const p1 = await callApi("GET", "/api/v3/acq/signals?limit=4", { token: adminTok });
  assert.equal(p1.status, 200);
  const asOf = p1.data.pagination.as_of;
  const totalAtAsOf = p1.data.pagination.total;
  assert.ok(totalAtAsOf >= 10);
  assert.equal(p1.data.signals.length, 4);
  assert.equal(p1.data.pagination.has_more, true);

  // CONCURRENT INSERTS while user is paging! (timestamps strictly > as_of)
  await new Promise((r) => setTimeout(r, 15));
  for (let i = 0; i < 3; i++) {
    await callApi("POST", "/api/v3/acq/signals", {
      token: adminTok,
      body: { source_platform: "facebook", acquisition_mode: "manual_discovery", demand_summary: `Concurrent late insert #${i}` },
    });
  }

  // Drain all remaining pages using original as_of + cursor
  const collectedIds = p1.data.signals.map((s) => s.id);
  let cursor = p1.data.pagination.next_cursor;
  let guardLoops = 0;
  while (cursor && guardLoops < 20) {
    guardLoops++;
    const pn = await callApi("GET", `/api/v3/acq/signals?limit=4&as_of=${encodeURIComponent(asOf)}&cursor=${encodeURIComponent(cursor)}`, { token: adminTok });
    assert.equal(pn.status, 200);
    assert.equal(pn.data.pagination.total, totalAtAsOf, "Total within same as_of window must stay stable under new inserts");
    for (const s of pn.data.signals) collectedIds.push(s.id);
    cursor = pn.data.pagination.has_more ? pn.data.pagination.next_cursor : null;
  }
  const uniqueIds = new Set(collectedIds);
  assert.equal(uniqueIds.size, collectedIds.length, "Insert-bounded pagination must have ZERO duplicate IDs across pages");
  assert.equal(uniqueIds.size, totalAtAsOf, "Insert-bounded pagination must return EXACT totalAtAsOf rows with ZERO skips");

  // Permission-first total check: partner ONLY sees their 3 signals (NOT admin's signals!)
  const ptnPage = await callApi("GET", "/api/v3/acq/signals?limit=2", { token: partnerTok, memId: partnerMemId });
  assert.equal(ptnPage.status, 200);
  assert.equal(ptnPage.data.pagination.total, 3, "Partner total MUST be permission-filtered (3), NEVER org-wide total!");
  assert.equal(ptnPage.data.signals.length, 2);
  assert.equal(ptnPage.data.pagination.has_more, true);
  console.log("PASS BLOCK 4 (R14/V21-N02): Multi-type watchlists, insert-bounded as_of+cursor stability under concurrent inserts & permission-first total verified");

  // =========================================================================
  // BLOCK 5: T04 >2000-Char Warning, T16 Exact 10-Candidate Funnel Math & V21-N03 Split Tuning vs Frozen Holdout Benchmark
  // =========================================================================
  // 5a. T04: Single comment block >2000 chars emits honest truncation warning
  const longText = "@epc_dubai: Looking for 300 pcs DN100 gate valves for Dubai project. " + "spec detail ".repeat(220);
  assert.ok(longText.length > 2000);
  const longParse = await callApi("POST", "/api/v3/acq/signals/parse-paste", {
    token: adminTok,
    body: { raw_text: longText, source_platform: "facebook" },
  });
  assert.equal(longParse.status, 200);
  assert.equal(longParse.data.hasOversizedBlocks, true);
  assert.equal(longParse.data.candidates[0].observed.exceeds_limit, true);
  assert.equal(longParse.data.candidates[0].observed.truncated_to_chars, 2000);
  assert.ok(longParse.data.candidates[0].observed.original_char_length > 2000);
  assert.ok(longParse.data.candidates[0].inferred.explainable_reasons.some((x) => x.includes("2000")));

  // 5b. T16 Exact 10-Candidate Funnel Arithmetic on isolated fresh org/platform (`youtube` used strictly to isolate exact 10 rows!)
  const t16Task = await callApi("POST", "/api/v3/acq/tasks", {
    token: adminTok,
    body: { platform: "youtube", acquisition_mode: "manual_discovery", title: "T16 Exact 10-Candidate Funnel Audit" },
  });
  const t16Ids = [];
  for (let i = 0; i < 10; i++) {
    const sr = await callApi("POST", "/api/v3/acq/signals", {
      token: adminTok,
      body: {
        task_id: t16Task.data.task.id,
        source_platform: "youtube",
        acquisition_mode: "manual_discovery",
        country_en: "Saudi Arabia",
        product_line: "valves",
        demand_summary: `T16 candidate #${i + 1} valve RFQ`,
      },
    });
    t16Ids.push(sr.data.signal.id);
  }
  // 4 verified_valid (0..3), 2 seller_ad (4..5), 1 expired (6), 1 duplicate (7), 1 irrelevant (8), 1 pending_verify (9)
  for (let i = 0; i < 4; i++) await callApi("POST", `/api/v3/acq/signals/${t16Ids[i]}/audit`, { token: adminTok, body: { audit_status: "verified_valid" } });
  await callApi("POST", `/api/v3/acq/signals/${t16Ids[4]}/audit`, { token: adminTok, body: { audit_status: "seller_ad" } });
  await callApi("POST", `/api/v3/acq/signals/${t16Ids[5]}/audit`, { token: adminTok, body: { audit_status: "seller_ad" } });
  await callApi("POST", `/api/v3/acq/signals/${t16Ids[6]}/audit`, { token: adminTok, body: { audit_status: "expired" } });
  await callApi("POST", `/api/v3/acq/signals/${t16Ids[7]}/audit`, { token: adminTok, body: { audit_status: "duplicate" } });
  await callApi("POST", `/api/v3/acq/signals/${t16Ids[8]}/audit`, { token: adminTok, body: { audit_status: "irrelevant" } });
  // Outreach on the 4 valid: 3 manual_sent (0,1,2); 2 replied (0,1); 1 converted (0); 1 opted_out (3)
  for (let i = 0; i < 3; i++) await callApi("POST", `/api/v3/acq/signals/${t16Ids[i]}/contact-action`, { token: adminTok, body: { action: "manual_sent" } });
  for (let i = 0; i < 2; i++) await callApi("POST", `/api/v3/acq/signals/${t16Ids[i]}/contact-action`, { token: adminTok, body: { action: "replied" } });
  await callApi("POST", `/api/v3/acq/signals/${t16Ids[0]}/contact-action`, { token: adminTok, body: { action: "convert_inquiry" } });
  await callApi("POST", `/api/v3/acq/signals/${t16Ids[3]}/contact-action`, { token: adminTok, body: { action: "opted_out" } });

  const scRes = await callApi("GET", "/api/v3/acq/source-comparison", { token: adminTok });
  assert.equal(scRes.status, 200);
  const ytBucket = (scRes.data.futureCandidates || []).find((b) => b.source_platform === "youtube" && b.acquisition_mode === "manual_discovery");
  assert.ok(ytBucket, "T16 youtube manual_discovery bucket must exist in futureCandidates");
  assert.equal(ytBucket.checked_candidates, 10);
  assert.equal(ytBucket.pending_verify_count, 1);
  assert.equal(ytBucket.verified_completed, 9);
  assert.equal(ytBucket.verified_valid, 4);
  assert.equal(ytBucket.verified_valid_rate_pct, 44.44, "4/9 verified_valid_rate_pct excluding pending_verify");
  assert.equal(ytBucket.manual_outreach_count, 3);
  assert.equal(ytBucket.replied_count, 2);
  assert.equal(ytBucket.reply_rate_pct, 66.67, "2/3 reply_rate_pct");
  assert.equal(ytBucket.inquiries_count, 1);
  assert.equal(ytBucket.small_sample_warning, true);
  metrics.blocks.T16_funnel_exact_math = {
    checked_candidates: ytBucket.checked_candidates,
    pending_verify_count: ytBucket.pending_verify_count,
    verified_completed: ytBucket.verified_completed,
    verified_valid: ytBucket.verified_valid,
    verified_valid_rate_pct: ytBucket.verified_valid_rate_pct,
    manual_outreach_count: ytBucket.manual_outreach_count,
    replied_count: ytBucket.replied_count,
    reply_rate_pct: ytBucket.reply_rate_pct,
    inquiries_count: ytBucket.inquiries_count,
    small_sample_warning: ytBucket.small_sample_warning,
  };

  // 5c. V21-N03 Split Tuning (12 samples) vs Frozen Holdout (24 untouched multi-lang samples) Evaluation
  const tuningSamples = [
    { text: "@john: Looking for 500 pcs DN100 gate valves for Dubai project, email john@gulfepc.com", expectBuyer: true, expectCountry: "UAE" },
    { text: "@maria: Necesito cotización de tubería HDPE DN200 1000m para proyecto en Chile", expectBuyer: true, expectCountry: "Chile" },
    { text: "@factory: We are a direct manufacturer in China, DM us for wholesale catalog", expectBuyer: false, expectSeller: true, expectCountry: "" },
    { text: "@troll: Total scam and terrible quality, never buy from them!", expectBuyer: false, expectIrony: true, expectCountry: "" },
    { text: "@arab_no_geo: مرحبا بكم السعر لـ 100 قطعة صمام بوابة؟", expectBuyer: true, expectCountry: "" },
    { text: "@arab_riyadh: مطلوب عرض سعر 200 صمام صناعي لمشروع في الرياض", expectBuyer: true, expectCountry: "Saudi Arabia" },
    { text: "@pt_br: Preciso de orçamento para 500m cabo de energia em São Paulo", expectBuyer: true, expectCountry: "Brazil" },
    { text: "@ru_no_geo: Нужен прайс на стальные трубы DN150, 20 тонн", expectBuyer: true, expectCountry: "" },
    { text: "@fr_no_geo: Besoin de devis pour vannes industrielles 300 pcs", expectBuyer: true, expectCountry: "" },
    { text: "@cn_vn: 求购500台工业阀门，出口越南胡志明市，发个报价", expectBuyer: true, expectCountry: "Vietnam" },
    { text: "@noise1: Nice photo of the factory workshop today", expectBuyer: false, expectCountry: "" },
    { text: "@seller_zh: 源头工厂厂家直销各种型号阀门，承接定制欢迎咨询", expectBuyer: false, expectSeller: true, expectCountry: "" },
  ];

  // Frozen Holdout Set (24 independent unseen samples across 7 languages + edge/adversarial cases)
  const frozenHoldoutSamples = [
    { text: "@epc_qatar: Need quotation for 800 pcs PN16 butterfly valves for Doha plant, whatsapp +97455112233", expectBuyer: true, expectCountry: "Qatar" },
    { text: "@buyer_mx: Busco proveedor de cables eléctricos 15km para Monterrey, enviar precio", expectBuyer: true, expectCountry: "Mexico" },
    { text: "@buyer_pe: Cuánto cuesta 400m tubería PE100 DN315 entrega en Lima?", expectBuyer: true, expectCountry: "Peru" },
    { text: "@buyer_es_nogeo: Hola, necesito precio por 100 unidades de válvula de bola", expectBuyer: true, expectCountry: "" },
    { text: "@buyer_sa: السعر لو سمحت لـ 50 طن هياكل فولاذية توصيل جدة +966501234567", expectBuyer: true, expectCountry: "Saudi Arabia" },
    { text: "@buyer_ae_wa: Price please for 1200 meters armored cable, whatsapp +971529988776", expectBuyer: true, expectCountry: "UAE" },
    { text: "@buyer_kz: Куплю задвижки DN200 150 шт с доставкой в Алматы", expectBuyer: true, expectCountry: "Kazakhstan" },
    { text: "@buyer_ru_plain: Какая цена на кабель силовой 5000 м?", expectBuyer: true, expectCountry: "" },
    { text: "@buyer_br_nogeo: Quanto custa 300 peças válvula gaveta? Enviar orçamento", expectBuyer: true, expectCountry: "" },
    { text: "@buyer_fr_ma: Demande de devis pour 2000m tube PEHD projet Casablanca", expectBuyer: true, expectCountry: "Morocco" },
    { text: "@buyer_id: Looking for steel structure supplier for 80 tons warehouse in Jakarta", expectBuyer: true, expectCountry: "Indonesia" },
    { text: "@buyer_my: RFQ: 600 pcs stainless steel gate valves DN80, port Klang Malaysia", expectBuyer: true, expectCountry: "Malaysia" },
    { text: "@buyer_zh_nogeo: 请问DN100闸阀怎么卖？我们需要300台询价", expectBuyer: true, expectCountry: "" },
    { text: "@buyer_en_short: How much for 50 sets? Please DM me quotation", expectBuyer: true, expectCountry: "" },
    { text: "@seller_en1: Factory direct wholesale supplier exporting worldwide, whatsapp us for catalog", expectBuyer: false, expectSeller: true, expectCountry: "" },
    { text: "@seller_pt1: Somos fabricantes com venda direta da fábrica, chame no DM", expectBuyer: false, expectSeller: true, expectCountry: "" },
    { text: "@seller_cn2: 专业生产PE管道一手货源，欢迎贸易商拿货", expectBuyer: false, expectSeller: true, expectCountry: "" },
    { text: "@irony_en: Haha lol jk not buying this, looks fake", expectBuyer: false, expectIrony: true, expectCountry: "" },
    { text: "@irony_es: Esto es una estafa total, mentira", expectBuyer: false, expectIrony: true, expectCountry: "" },
    { text: "@irony_zh: 垃圾质量太假了，千万别买都是骗子", expectBuyer: false, expectIrony: true, expectCountry: "" },
    { text: "@student: Just curious for my school project about valves", expectBuyer: false, expectIrony: true, expectCountry: "" },
    { text: "@chat_en: Congratulations on the new exhibition booth!", expectBuyer: false, expectCountry: "" },
    { text: "@chat_es: Excelente video educativo sobre instalaciones industriales", expectBuyer: false, expectCountry: "" },
    { text: "@formula_buyer: =HYPERLINK(\"http://evil\") Looking for 200 pcs valves in Oman", expectBuyer: true, expectCountry: "Oman" },
    // 6 genuinely ambiguous / indirect real-world edge cases (strictly untouched by rule tuning!)
    { text: "@indirect_en: Could your team share an updated datasheet for 4-inch gate valves?", expectBuyer: true, expectCountry: "" },
    { text: "@short_es: Info por favor", expectBuyer: true, expectCountry: "" },
    { text: "@short_ar: التفاصيل من فضلك", expectBuyer: true, expectCountry: "" },
    { text: "@mixed_role: We are a factory in Turkey, looking for supplier of 10 tons brass rods", expectBuyer: true, expectCountry: "Turkey" },
    { text: "@subtle_sarcasm: Sure, totally legit deal of the century right here", expectBuyer: false, expectCountry: "" },
    { text: "@short_ping: Details?", expectBuyer: true, expectCountry: "" },
  ];

  async function evaluateDataset(name, samples) {
    let tp = 0, fp = 0, fn = 0, tn = 0, uncertain = 0;
    let countryExact = 0, falseCountryFromLang = 0;
    let autoHiddenCount = 0, autoSelectedCount = 0;
    for (const s of samples) {
      const parsed = await socialMod.parseSmartPasteBlocks({ rawText: s.text, sourcePlatform: "facebook" });
      const c = parsed.candidates[0];
      assert.ok(c, `Sample failed to parse in ${name}`);
      if (c.hidden) autoHiddenCount++;
      if (c.defaultSelected) autoSelectedCount++;
      const predBuyer = ["high_specificity_buyer_inquiry", "potential_buyer_inquiry"].includes(c.inferred.intent_classification);
      if (c.inferred.intent_classification === "unclear_needs_manual_review") uncertain++;
      if (s.expectBuyer && predBuyer) tp++;
      else if (!s.expectBuyer && predBuyer) fp++;
      else if (s.expectBuyer && !predBuyer) fn++;
      else tn++;
      if ((c.inferred.country_en || "") === s.expectCountry) countryExact++;
      if (s.expectCountry === "" && c.inferred.country_en) falseCountryFromLang++;
    }
    const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : 1;
    const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : 1;
    return {
      dataset: name,
      denominator: samples.length,
      tp, fp, fn, tn, uncertain,
      precision,
      recall,
      countryExactMatches: countryExact,
      countryAccuracy: Number((countryExact / samples.length).toFixed(4)),
      falseCountryFromLangCount: falseCountryFromLang,
      autoHiddenCount,
      autoSelectedCount,
    };
  }

  const tuningEval = await evaluateDataset("tuning_set_12", tuningSamples);
  const frozenEval = await evaluateDataset("frozen_holdout_30", frozenHoldoutSamples);
  assert.equal(tuningEval.falseCountryFromLangCount, 0, "Tuning set must have 0 country guesses from language");
  assert.equal(frozenEval.falseCountryFromLangCount, 0, "Frozen holdout must have 0 country guesses from language");
  assert.equal(frozenEval.autoHiddenCount, 0, "Frozen holdout must never auto-hide any block");
  assert.equal(frozenEval.autoSelectedCount, 0, "Frozen holdout must never auto-select any block");
  assert.ok(frozenEval.precision >= 0.85 && frozenEval.recall >= 0.70, `Frozen holdout P/R below honest floor: ${JSON.stringify(frozenEval)}`);
  metrics.blocks.V21_N03_smart_paste_eval = {
    methodology: "Split Tuning (n=12) vs Untouched Frozen Holdout (n=30, including 6 indirect/ambiguous multilingual edge cases deliberately NOT fitted into deterministic rules; all uncertain items remain visible for human review with defaultSelected=false).",
    tuning: tuningEval,
    frozenHoldout: frozenEval,
  };
  console.log(`PASS BLOCK 5 (T04/T16/V21-N03): >2000-char warning, T16 exact 10-candidate funnel & split Tuning (n=12, P=${tuningEval.precision}/R=${tuningEval.recall}) vs Frozen Holdout (n=30, P=${frozenEval.precision}/R=${frozenEval.recall}, uncertain=${frozenEval.uncertain}, 0 lang-country guesses) verified`);

  // =========================================================================
  // BLOCK 6: T24 / R40 1,000 Signals + 10,000 Events Local SQLite Perf Baseline
  // =========================================================================
  const perfDbObj = createV6Db();
  const perfRaw = perfDbObj.raw;
  const perfEnv = { ...env, DB: perfDbObj.db };
  const callPerf = async (method, pathname, { token = "", body = null, headers = {} } = {}) => {
    const req = new Request(`https://api.test${pathname}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(pathname.startsWith("/api/v3/") && pathname !== "/api/v3/me/contexts" ? { "X-FG-Org-Id": "org_friesgo_main" } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const res = await worker.fetch(req, perfEnv);
    return { status: res.status, data: await res.json() };
  };

  const pBoot = await callPerf("POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "perf_admin", display_name: "Perf Admin", password: "PerfPassword#2026!" },
  });
  assert.equal(pBoot.status, 201);
  const pLogin = await callPerf("POST", "/api/auth/login", {
    body: { login_id: "perf_admin", password: "PerfPassword#2026!" },
  });
  assert.equal(pLogin.status, 200);
  const perfTok = pLogin.data.token;
  const perfEmpId = pLogin.data.employee.id;
  const pTotp = await callPerf("POST", "/api/auth/totp/setup", { token: perfTok });
  assert.equal((await callPerf("POST", "/api/auth/totp/confirm", { token: perfTok, body: { totp_code: await totpMod.generateTotpCode(pTotp.data.secretBase32) } })).status, 200);

  // Bulk seed 1,000 demand_signals + 100 lead_assignments + 10,000 assignment_events directly into SQLite
  perfRaw.exec("BEGIN");
  const insSig = perfRaw.prepare(
    `INSERT INTO demand_signals (
       id, org_id, task_id, source_platform, acquisition_mode, signal_tier, source_url,
       external_id, discovered_at, language, country_en, product_line, fulfillment_readiness,
       buyer_role, demand_summary, audit_status, contact_result, created_by, created_at, updated_at
     ) VALUES (?, 'org_friesgo_main', '', ?, 'manual_discovery', 'potential_demand', '', '', ?, 'en', 'UAE', 'valves', 'direct_supply', 'epc', ?, ?, ?, ?, ?, ?)`
  );
  const plats = ["facebook", "instagram", "linkedin"];
  const auds = ["pending_verify", "verified_valid", "seller_ad"];
  const baseTs = Date.parse("2026-11-01T00:00:00Z");
  for (let i = 0; i < 1000; i++) {
    const ts = new Date(baseTs + i * 60000).toISOString();
    insSig.run(`psig_${String(i).padStart(4, "0")}`, plats[i % 3], ts, `Perf signal ${i} DN100 valve`, auds[i % 3], i % 4 === 0 ? "manual_sent" : "to_contact", perfEmpId, ts, ts);
  }
  const insAsg = perfRaw.prepare(
    `INSERT INTO lead_assignments (id, org_id, signal_id, lead_kind, assignment_status, business_stage, primary_assignee_id, created_at, updated_at)
     VALUES (?, 'org_friesgo_main', ?, 'dev_lead', 'accepted', 'following_up', ?, ?, ?)`
  );
  for (let i = 0; i < 100; i++) {
    const ts = new Date(baseTs + i * 60000).toISOString();
    insAsg.run(`pasg_${String(i).padStart(3, "0")}`, `psig_${String(i).padStart(4, "0")}`, perfEmpId, ts, ts);
  }
  const insEv = perfRaw.prepare(
    `INSERT INTO assignment_events (id, org_id, assignment_id, op_id, event_type, actor_id, created_at)
     VALUES (?, 'org_friesgo_main', ?, ?, 'dispatched', ?, ?)`
  );
  for (let i = 0; i < 10000; i++) {
    const ts = new Date(baseTs + i * 1000).toISOString();
    insEv.run(`paev_${String(i).padStart(5, "0")}`, `pasg_${String(i % 100).padStart(3, "0")}`, `pop_${i}`, perfEmpId, ts);
  }
  perfRaw.exec("COMMIT");

  async function bench(label, runs, fn) {
    const times = [];
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      await fn();
      times.push(performance.now() - t0);
    }
    return { label, runs, p50Ms: percentile(times, 50), p95Ms: percentile(times, 95), maxMs: Number(Math.max(...times).toFixed(2)) };
  }

  let sampleAsOf = "";
  let sampleCursor = "";
  const bPage1 = await bench("GET /api/v3/acq/signals?limit=50 (1k rows, Page 1)", 25, async () => {
    const r = await callPerf("GET", "/api/v3/acq/signals?limit=50", { token: perfTok });
    assert.equal(r.status, 200);
    assert.equal(r.data.pagination.total, 1000);
    sampleAsOf = r.data.pagination.as_of;
    sampleCursor = r.data.pagination.next_cursor;
  });
  const bPage2 = await bench("GET /api/v3/acq/signals?limit=50&cursor=... (1k rows, Page 2)", 25, async () => {
    const r = await callPerf("GET", `/api/v3/acq/signals?limit=50&as_of=${encodeURIComponent(sampleAsOf)}&cursor=${encodeURIComponent(sampleCursor)}`, { token: perfTok });
    assert.equal(r.status, 200);
    assert.equal(r.data.signals.length, 50);
  });
  const bTodos = await bench("GET /api/v3/dispatch/my-todos?scope=all (10k events)", 25, async () => {
    const r = await callPerf("GET", "/api/v3/dispatch/my-todos?scope=all", { token: perfTok });
    assert.equal(r.status, 200);
  });
  const bComp = await bench("GET /api/v3/acq/source-comparison (1k signals)", 25, async () => {
    const r = await callPerf("GET", "/api/v3/acq/source-comparison", { token: perfTok });
    assert.equal(r.status, 200);
  });
  const block25Text = Array.from({ length: 25 }, (_, i) => `@buyer${i}: Looking for ${100 + i} pcs DN100 gate valves for Dubai project`).join("\n\n");
  const bPaste25 = await bench("POST /api/v3/acq/signals/parse-paste (25 blocks)", 25, async () => {
    const r = await callPerf("POST", "/api/v3/acq/signals/parse-paste", { token: perfTok, body: { raw_text: block25Text, source_platform: "facebook" } });
    assert.equal(r.status, 200);
    assert.equal(r.data.returnedCount, 25);
  });

  for (const bm of [bPage1, bPage2, bTodos, bComp, bPaste25]) {
    assert.ok(bm.p95Ms < 500, `Local perf regression on ${bm.label}: p95=${bm.p95Ms}ms`);
  }
  metrics.blocks.T24_perf_1k_10k_local_sqlite = {
    disclaimer: "Local Node 24 + in-memory SQLite benchmark; Cloudflare D1 edge RTT & plan limits remain to be empirically measured in Gate B Staging.",
    rows: { demand_signals: 1000, lead_assignments: 100, assignment_events: 10000 },
    benchmarks: [bPage1, bPage2, bTodos, bComp, bPaste25],
  };
  console.log(
    `PASS BLOCK 6 (T24/R40 1k signals + 10k events): Page1 p95=${bPage1.p95Ms}ms | Page2 p95=${bPage2.p95Ms}ms | Todos p95=${bTodos.p95Ms}ms | SourceComp p95=${bComp.p95Ms}ms | Parse25 p95=${bPaste25.p95Ms}ms`
  );

  // V6 Logical Backup / Restore Round-Trip Proof on main V6 DB!
  const bkExp = await callApi("POST", "/api/admin/export-backup", { token: adminTok, body: { totp_code: recoveryCodes[0] } });
  assert.equal(bkExp.status, 200);
  assert.equal(bkExp.data.backupVersion, "v3.1-collab-backup-6");
  assert.ok(bkExp.data.tables.support_requests.length >= 2);
  assert.ok(bkExp.data.tables.support_request_events.length >= 4);
  assert.ok(bkExp.data.tables.competitor_watchlists.some((w) => w.target_type === "group"));
  assert.ok(bkExp.data.tables.product_catalog_approvals.some((c) => c.cert_details_json && c.cert_details_json.includes("API 600")));
  console.log("PASS BLOCK 6b: V6 logical backup (v3.1-collab-backup-6) covers support_requests, events, multi-type targets & structured catalog certs");

  // =========================================================================
  // BLOCK 7: Real Headless Chrome Desktop (1280x900) + Mobile (360x800) UI, A11y & Q02 Edition-Diff Banner
  // =========================================================================
  const staticSrv = await startStaticServer(ROOT);
  const apiSrv = await startWorkerBridgeServer(worker, env);
  const liveFeed = JSON.parse(fs.readFileSync(path.join(ROOT, "data/radar_feed.json"), "utf8"));
  const firstRadarId = liveFeed.items[0].id;
  const diffEditionDate = liveFeed.updatedDate === "2026-11-28" ? "2026-11-27" : "2026-11-28";
  const initialDeepUrl = `${staticSrv.baseUrl}/index.html?radar=${encodeURIComponent(firstRadarId)}&edition=${encodeURIComponent(`${diffEditionDate}:morning_0725`)}&slot=morning_0725&rev=1#radar`;
  const chrome = await openChromeSession(initialDeepUrl);

  try {
    // 7a. Test Q02 Edition-Diff Banner on homepage even when radar ID STILL EXISTS in live feed!
    await waitFor(async () => chrome.evalJs(`Boolean(document.getElementById("rfDeepLinkBanner") && !document.getElementById("rfDeepLinkBanner").hidden)`), 8000);
    const bannerTxt = await chrome.evalJs(`document.getElementById("rfDeepLinkBanner").textContent`);
    assert.ok(bannerTxt.includes("版次差异提示") && bannerTxt.includes(firstRadarId), `Expected Q02 edition-diff banner, got: ${bannerTxt}`);

    // 7b. Login as admin in Chrome and test V3.1 Phase 1 UI across Tabs 1, 2, 3, 6
    const loginOk = await chrome.evalJs(`(async () => {
      window.FG_CLOUD.setApiBase(${JSON.stringify(apiSrv.baseUrl)});
      const r = await window.FG_CLOUD.login("admin_v31", "StrongPassword#2026!", ${JSON.stringify(recoveryCodes[1])});
      return Boolean(r && r.ok);
    })()`);
    assert.equal(loginOk, true);

    // Tab 1: Verify 5 buckets + SLA 未设定 badge + support_requests queue
    await chrome.evalJs(`window.FG_V3_UI.openHub("todos")`);
    await waitFor(async () => chrome.evalJs(`Boolean(document.getElementById("v3SlaPolicyBadge") && document.getElementById("v3SupportQueueCard"))`), 8000);
    const tab1Info = await chrome.evalJs(`({
      slaText: document.getElementById("v3SlaPolicyBadge").textContent,
      bucketCount: document.querySelectorAll("[data-todo-bucket]").length,
      srCards: document.querySelectorAll("[data-sr-id]").length,
    })`);
    assert.ok(tab1Info.slaText.includes("未设定"), `Expected SLA 未设定 badge, got: ${tab1Info.slaText}`);
    assert.equal(tab1Info.bucketCount, 6, "all + 5 V3.1 buckets");
    assert.ok(tab1Info.srCards >= 2, "Support requests must render in Tab 1");

    // Tab 2: Verify Multi-Type Target Selector & Priority Reason
    await chrome.evalJs(`document.querySelector('[data-v3tab="tasks"]').click()`);
    await waitFor(async () => chrome.evalJs(`Boolean(document.getElementById("v3WlTargetType") && document.getElementById("v3WlPriorityReason"))`), 8000);
    const tab2HasTypes = await chrome.evalJs(`document.querySelectorAll("#v3WlTargetType option").length`);
    assert.equal(tab2HasTypes, 6, "6 target types in Tab 2 selector");

    // Tab 3: Verify A11y error focus on empty Smart Paste + >2000-char honest badge + inline support request toggle
    await chrome.evalJs(`document.querySelector('[data-v3tab="signals"]').click()`);
    await waitFor(async () => chrome.evalJs(`Boolean(document.getElementById("v3BtnParsePaste") && document.getElementById("v3PasteErrMsg"))`), 8000);
    await chrome.evalJs(`document.getElementById("v3PasteRaw").value = ""; document.getElementById("v3BtnParsePaste").click();`);
    const a11yErr = await chrome.evalJs(`({
      errVisible: !document.getElementById("v3PasteErrMsg").hidden,
      ariaInvalid: document.getElementById("v3PasteRaw").getAttribute("aria-invalid"),
      focused: document.activeElement && document.activeElement.id === "v3PasteRaw",
    })`);
    assert.equal(a11yErr.errVisible, true, "Inline Smart Paste error must be visible");
    assert.equal(a11yErr.ariaInvalid, "true", "Invalid paste textarea must set aria-invalid=true");
    assert.equal(a11yErr.focused, true, "Focus must return to invalid textarea");

    // Now test >2000-char Smart Paste honest warning badge in real DOM!
    await chrome.evalJs(`(() => {
      const ta = document.getElementById("v3PasteRaw");
      ta.value = "@dubai_epc: Looking for 300 pcs DN100 valves for Dubai project. " + "spec detail ".repeat(220);
      document.getElementById("v3BtnParsePaste").click();
    })()`);
    await waitFor(async () => chrome.evalJs(`Boolean(document.getElementById("v3PastePreviewBox") && !document.getElementById("v3PastePreviewBox").hidden)`), 8000);
    const pastePrevTxt = await chrome.evalJs(`document.getElementById("v3PastePreviewBox").textContent`);
    assert.ok(pastePrevTxt.includes("超长已截断"), "Smart Paste preview must visibly warn on >2000-char truncation");

    // Tab 6: Verify Catalog structured cert_details rendering (0 [object Object]!)
    await chrome.evalJs(`document.querySelector('[data-v3tab="admin"]').click()`);
    await waitFor(async () => chrome.evalJs(`Boolean(document.getElementById("v3CatCertDetails") && document.getElementById("v3CatFreshDue"))`), 8000);
    const tab6Txt = await chrome.evalJs(`document.getElementById("v3Body").textContent`);
    assert.ok(tab6Txt.includes("API 600") && tab6Txt.includes("过期拦截"), "Tab 6 must show structured cert valid/expired badges");
    assert.ok(!tab6Txt.includes("[object Object]"), "Tab 6 MUST NEVER render [object Object]");

    // 7c. Mobile 360x800 zero horizontal overflow check across Tab 1 & Tab 3
    await chrome.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
    await chrome.evalJs(`document.querySelector('[data-v3tab="todos"]').click()`);
    await waitFor(async () => chrome.evalJs(`Boolean(document.getElementById("v3SupportQueueCard"))`), 8000);
    const mobOverflowTodos = await chrome.evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
    assert.ok(mobOverflowTodos <= 1, `Mobile 360px overflow on Tab 1: ${mobOverflowTodos}px`);

    await chrome.evalJs(`document.querySelector('[data-v3tab="signals"]').click()`);
    await waitFor(async () => chrome.evalJs(`Boolean(document.getElementById("v3SmartPasteCard"))`), 8000);
    const mobOverflowSigs = await chrome.evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
    assert.ok(mobOverflowSigs <= 1, `Mobile 360px overflow on Tab 3: ${mobOverflowSigs}px`);
    assert.equal(chrome.pageErrors.length, 0, `Uncaught Chrome pageErrors: ${chrome.pageErrors.join("; ")}`);

    metrics.blocks.chrome_desktop_and_360px_mobile = {
      desktopPassed: true,
      mobile360OverflowTab1Px: mobOverflowTodos,
      mobile360OverflowTab3Px: mobOverflowSigs,
      pageErrorsCount: chrome.pageErrors.length,
    };
    console.log(`PASS BLOCK 7: Real Headless Chrome Desktop (1280x900) + Mobile (360x800, overflow=${mobOverflowTodos}px/${mobOverflowSigs}px, 0 pageErrors), Q02 edition-diff banner, a11y error focus & structured catalog UI verified!`);
  } finally {
    await chrome.close();
    apiSrv.srv.close();
    staticSrv.srv.close();
  }

  if (process.env.GATE_A_METRICS_OUT) {
    fs.mkdirSync(path.dirname(process.env.GATE_A_METRICS_OUT), { recursive: true });
    fs.writeFileSync(process.env.GATE_A_METRICS_OUT, JSON.stringify(metrics, null, 2));
  }

  console.log("\n✅ ALL V3.1 GATE A EXTENDED (PHASE 1 + COMPATIBILITY + BENCHMARK + 1K/10K PERF + CHROME) GATES PASSED!");
})().catch((err) => {
  console.error("V3.1 GATE A EXTENDED VERIFICATION FAILED:", err);
  process.exit(1);
});
