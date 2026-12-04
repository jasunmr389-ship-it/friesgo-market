"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");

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

function createOpsDb() {
  const raw = new DatabaseSync(":memory:");
  const sql = fs.readFileSync(path.join(ROOT, "workers/friesgo-ops-migrations/0001_ops_ledger_init.sql"), "utf8");
  raw.exec(sql);
  return { raw, db: createD1Adapter(raw) };
}

function runPy(scriptRel, args, extraEnv = {}) {
  return spawnSync("python3", [path.join(ROOT, scriptRel), ...args], {
    cwd: ROOT,
    env: { ...process.env, ...extraEnv },
    encoding: "utf8",
  });
}

function runPyAsync(scriptRel, args, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("python3", [path.join(ROOT, scriptRel), ...args], {
      cwd: ROOT,
      env: { ...process.env, ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stderr += c));
    child.on("error", reject);
    child.on("close", (code) => resolve({ status: code, stdout, stderr }));
  });
}

function writeFeedPair(dir, name, feedObj, corruptJs = false) {
  const jPath = path.join(dir, `${name}.json`);
  const jsPath = path.join(dir, `${name}.js`);
  fs.writeFileSync(jPath, JSON.stringify(feedObj, null, 2));
  if (corruptJs) {
    fs.writeFileSync(jsPath, 'window.RADAR_FEED_INLINE = {"corrupt": true};\n');
  } else {
    fs.writeFileSync(jsPath, `window.RADAR_FEED_INLINE = ${JSON.stringify(feedObj)};\n`);
  }
  return { jPath, jsPath };
}

function computeFeedContentSha(feed) {
  const core = {
    items: feed.items || [],
    sourcesStatus: feed.sourcesStatus || {},
    stats: feed.stats || {},
    updatedDate: feed.updatedDate || "",
  };
  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === "object") {
      const out = {};
      for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
      return out;
    }
    return v;
  }
  return crypto.createHash("sha256").update(JSON.stringify(sortKeys(core))).digest("hex");
}

function sha256Str(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

async function startMockServer(handler) {
  const srv = http.createServer(handler);
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;
  return { srv, baseUrl: `http://127.0.0.1:${port}` };
}

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg_v31_0b_"));
  try {
    // =========================================================================
    // 1. V31-07 / R27: Per-source freshness honesty, empty_valid vs source_error, & JSON/JS parity
    // =========================================================================
    const repoCheck = runPy("scripts/check_radar_fresh.py", [
      "data/radar_feed.json",
      "720",
      "--check-trade",
      "data/trade_data.json",
      "--json",
    ]);
    assert.equal(repoCheck.status, 0, `Repo data check failed: ${repoCheck.stdout}\n${repoCheck.stderr}`);
    const repoJson = JSON.parse(repoCheck.stdout);
    assert.ok(repoJson.radarSha256 && repoJson.trade && repoJson.trade.countries >= 100);

    const nowIso = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    const today = nowIso.slice(0, 10);
    const degradedFeed = {
      updatedIso: nowIso,
      updatedCn: `${today} 07:25 北京时间`,
      updatedDate: today,
      aiEnriched: true,
      sourcesStatus: {
        gdacs: { ok: true, count: 0, lastOk: `${today} 07:25`, staleFallback: false, error: "" },
        worldbank: { ok: false, count: 10, lastOk: "2026-11-26 12:00", staleFallback: true, error: "timeout" },
        gnews: { ok: true, count: 8, lastOk: `${today} 07:25`, staleFallback: false, error: "" },
      },
      stats: { total: 18, award: 0, loan: 10, news: 8, weather: 0 },
      items: [{ id: "wb_1", cat: "loan", countryCn: "马来西亚", titleCn: "测试项目" }],
    };

    const badPair = writeFeedPair(tmpDir, "bad_pair", degradedFeed, true);
    assert.equal(runPy("scripts/check_radar_fresh.py", [badPair.jPath, "36", "--json"]).status, 1, "Corrupt companion .js must exit 1");

    const degPair = writeFeedPair(tmpDir, "deg_pair", degradedFeed, false);
    const degRes = runPy("scripts/check_radar_fresh.py", [degPair.jPath, "36", "--json"]);
    assert.equal(degRes.status, 0);
    const degReport = JSON.parse(degRes.stdout);
    assert.equal(degReport.status, "degraded");
    assert.deepEqual(degReport.degradedSources, ["worldbank"]);
    assert.deepEqual(degReport.emptyValidSources, ["gdacs"], "ok=true & count=0 must classify as empty_valid, NOT error");
    assert.equal(degReport.sourcesStatus.gdacs.sourceState, "empty_valid");
    assert.equal(degReport.sourcesStatus.worldbank.sourceState, "stale_fallback");

    assert.equal(runPy("scripts/check_radar_fresh.py", [degPair.jPath, "36", "--strict-sources", "--json"]).status, 1);

    const allBadFeed = {
      ...degradedFeed,
      sourcesStatus: {
        gdacs: { ok: false, count: 0, lastOk: "old", staleFallback: false, error: "err" },
        worldbank: { ok: false, count: 1, lastOk: "old", staleFallback: true, error: "err" },
        gnews: { ok: false, count: 1, lastOk: "old", staleFallback: true, error: "err" },
      },
    };
    const allBadPair = writeFeedPair(tmpDir, "all_bad", allBadFeed, false);
    const allBadRes = runPy("scripts/check_radar_fresh.py", [allBadPair.jPath, "36", "--json"]);
    assert.equal(allBadRes.status, 1);
    assert.equal(JSON.parse(allBadRes.stdout).sourcesStatus.gdacs.sourceState, "source_error");
    console.log("PASS V31-07/R27: empty_valid vs source_error vs stale_fallback & JSON/JS companion parity verified");

    // =========================================================================
    // 2. V21-P01 / V22-Q04: Workflow & Single-Sender Contract Verification
    // =========================================================================
    const ciYml = fs.readFileSync(path.join(ROOT, ".github/workflows/ci-quality-gate.yml"), "utf8");
    const dailyYml = fs.readFileSync(path.join(ROOT, ".github/workflows/daily-radar.yml"), "utf8");
    const monthlyYml = fs.readFileSync(path.join(ROOT, ".github/workflows/monthly-trade-data.yml"), "utf8");
    const fetchPy = fs.readFileSync(path.join(ROOT, "scripts/fetch_radar.py"), "utf8");

    assert.ok(!ciYml.includes("github.event_name == 'workflow_call'"), "V21-P01 BUG MUST BE FIXED: no github.event_name == 'workflow_call'");
    assert.ok(ciYml.includes("inputs.deploy_pages == true && github.ref == 'refs/heads/main'"), "Called workflows must deploy Pages when deploy_pages=true");
    assert.ok(ciYml.includes("radarFeedJsSha256") && ciYml.includes("indexHtmlSha256"), "Manifest must include dual-source JS & index hashes");
    assert.ok(ciYml.includes("/api/internal/ops/releases/deploy-guard"), "ci-quality-gate must enforce monotonic deploy guard");
    const cronToml = fs.readFileSync(path.join(ROOT, "workers/friesgo-cron-dispatcher/wrangler.example.toml"), "utf8");
    assert.ok(!/^\s*schedule:\s*$/m.test(dailyYml) && cronToml.includes("0,30 22 * * *"), "daily-radar must rely solely on Cloudflare Cron 06:00/06:30 BJT (zero dual trigger)");
    assert.ok(/^concurrency:\s*$/m.test(dailyYml), "daily-radar must declare top-level concurrency guard");
    assert.ok(!dailyYml.includes("actions/cache@v4"), "daily-radar must NOT use ephemeral actions/cache as notify ledger");
    assert.ok(dailyYml.includes("--mode prepare-ops-edition"), "daily-radar must prepare edition in OPS_DB instead of direct WeChat send");
    assert.ok(dailyYml.includes("inputs.emergency_legacy_notify == true"), "Legacy notify must require explicit manual emergency opt-in");
    assert.ok(monthlyYml.includes("uses: ./.github/workflows/ci-quality-gate.yml"));
    assert.ok(fetchPy.includes('mode = "fetch-only"'), "fetch_radar.py must default to fetch-only (V22-Q04)");
    console.log("PASS V21-P01/V22-Q04: Workflow bug fix, 06:00 BJT prepare-ops-edition, monotonic guard & single-sender contract verified");

    // =========================================================================
    // 3. V21-P02 / V21-P05 / V21-N04 / V22-Q01 / V22-Q02: Internal OPS API & Isolated OPS_DB
    // =========================================================================
    const apiMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
    const apiWorker = apiMod.default;
    const { raw: opsRaw, db: opsDb } = createOpsDb();

    const opsEnv = {
      ENVIRONMENT: "production",
      OPS_GENERATION: "gen1",
      OPS_DB: opsDb,
      OPS_SERVICE_TOKEN: "svc_tok_primary_999999999999",
      OPS_SERVICE_TOKEN_PREV: "svc_tok_prev_888888888888",
      ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
      PUBLIC_SITE_URL: "https://site.test",
      // Deliberately OMIT business `DB` to prove OPS_DB works even if business DB is offline/frozen (V21-P05)!
    };

    const callOps = async (method, pathname, { body = null, headers = {}, env = opsEnv } = {}) => {
      const req = new Request(`https://api.test${pathname}`, {
        method,
        headers: {
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const res = await apiWorker.fetch(req, env);
      return { status: res.status, data: await res.json() };
    };

    // 3a. /api/health exposes v31AiAssistEnabled=false by default (V21-N04) & opsDbBound=true
    const hRes = await callOps("GET", "/api/health");
    assert.equal(hRes.data.v31AiAssistEnabled, false, "V31_AI_ASSIST_ENABLED must default to false");
    assert.equal(hRes.data.opsDbBound, true);

    // 3b. Security negative tests on /api/internal/ops/* (V21-P02)
    const bearerRes = await callOps("GET", "/api/internal/ops/editions/status", {
      headers: { Authorization: "Bearer user_session_token", "X-OPS-Service-Token": opsEnv.OPS_SERVICE_TOKEN, "X-OPS-Env": "production", "X-Request-Id": "req_000001" },
    });
    assert.equal(bearerRes.status, 403);
    assert.equal(bearerRes.data.code, "USER_BEARER_FORBIDDEN_ON_INTERNAL_OPS");

    const badTokRes = await callOps("GET", "/api/internal/ops/editions/status", {
      headers: { "X-OPS-Service-Token": "wrong_tok", "X-OPS-Env": "production", "X-Request-Id": "req_000002" },
    });
    assert.equal(badTokRes.status, 401);

    const wrongEnvRes = await callOps("GET", "/api/internal/ops/editions/status", {
      headers: { "X-OPS-Service-Token": opsEnv.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging", "X-Request-Id": "req_000003" },
    });
    assert.equal(wrongEnvRes.status, 403);
    assert.equal(wrongEnvRes.data.code, "OPS_ENV_MISMATCH");

    const noReqIdRes = await callOps("GET", "/api/internal/ops/editions/status", {
      headers: { "X-OPS-Service-Token": opsEnv.OPS_SERVICE_TOKEN, "X-OPS-Env": "production" },
    });
    assert.equal(noReqIdRes.status, 400);

    // Rotation token works seamlessly
    const rotHeaders = { "X-OPS-Service-Token": opsEnv.OPS_SERVICE_TOKEN_PREV, "X-OPS-Env": "production", "X-Request-Id": "req_rot_001" };
    const goodHeaders = { "X-OPS-Service-Token": opsEnv.OPS_SERVICE_TOKEN, "X-OPS-Env": "production", "X-Request-Id": "req_main_001" };
    assert.equal((await callOps("GET", "/api/internal/ops/editions/status", { headers: rotHeaders })).status, 200);

    // 3c. V22-Q01 Monotonic Release Adjudication Drills
    const shaB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const shaA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"; // OLDER commit arriving LATE!
    const shaD = "dddddddddddddddddddddddddddddddddddddddd"; // NEWER commit that NEVER passed gate (registered/failed)
    const shaC = "cccccccccccccccccccccccccccccccccccccccc"; // VALID candidate newer than B, older than unverified D

    const regB = await callOps("POST", "/api/internal/ops/releases/register", {
      headers: goodHeaders,
      body: { commit_sha: shaB, target_rank: 102, source_committed_at: "2026-11-29T06:10:00Z", workflow_name: "daily-radar" },
    });
    assert.equal(regB.status, 200);
    assert.equal(regB.data.isExisting, false);

    // Idempotent re-register of same commit_sha returns exact same release_seq
    const regB2 = await callOps("POST", "/api/internal/ops/releases/register", {
      headers: goodHeaders,
      body: { commit_sha: shaB, target_rank: 102, source_committed_at: "2026-11-29T06:10:00Z" },
    });
    assert.equal(regB2.data.isExisting, true);
    assert.equal(regB2.data.record.release_seq, regB.data.record.release_seq);

    // Guard allows B and marks deployed_verified
    assert.equal((await callOps("POST", "/api/internal/ops/releases/deploy-guard", { headers: goodHeaders, body: { commit_sha: shaB } })).status, 200);
    assert.equal((await callOps("POST", "/api/internal/ops/releases/mark", { headers: goodHeaders, body: { commit_sha: shaB, outcome: "deployed_verified" } })).status, 200);

    // Late-arriving OLDER commit A gets LARGER release_seq, yet deploy-guard MUST BLOCK IT!
    const regA = await callOps("POST", "/api/internal/ops/releases/register", {
      headers: goodHeaders,
      body: { commit_sha: shaA, target_rank: 101, source_committed_at: "2026-11-29T06:00:00Z", workflow_name: "monthly-trade" },
    });
    assert.ok(regA.data.record.release_seq > regB.data.record.release_seq, "Late A receives larger release_seq");
    const guardA = await callOps("POST", "/api/internal/ops/releases/deploy-guard", { headers: goodHeaders, body: { commit_sha: shaA } });
    assert.equal(guardA.status, 409, "Late-arriving older commit A MUST NOT supersede deployed B even with larger release_seq");
    assert.equal(guardA.data.code, "STALE_COMMIT_SUPERSEDED");

    // Unverified / failed newer commit D (rank 105) MUST NOT block valid candidate C (rank 104)!
    await callOps("POST", "/api/internal/ops/releases/register", {
      headers: goodHeaders,
      body: { commit_sha: shaD, target_rank: 105, source_committed_at: "2026-11-29T06:25:00Z" },
    });
    await callOps("POST", "/api/internal/ops/releases/register", {
      headers: goodHeaders,
      body: { commit_sha: shaC, target_rank: 104, source_committed_at: "2026-11-29T06:20:00Z" },
    });
    const guardC = await callOps("POST", "/api/internal/ops/releases/deploy-guard", { headers: goodHeaders, body: { commit_sha: shaC } });
    assert.equal(guardC.status, 200, "Unverified registered commit D MUST NOT block verified candidate C");
    assert.equal(guardC.data.allowed, true);

    const auditCnt = opsRaw.prepare("SELECT COUNT(*) AS cnt FROM ops_audit_logs").get().cnt;
    assert.ok(auditCnt >= 5, "OPS_DB audit logs must record internal ops actions");
    console.log("PASS V21-P02/P05/V22-Q01: Internal OPS auth, isolated OPS_DB availability, and monotonic release authority verified");

    // =========================================================================
    // 4. V21-P01 Dual-Source Spoofing & Python prepare-ops-edition + Legacy Fallback Drills
    // =========================================================================
    const goodFeed = {
      updatedIso: nowIso,
      updatedCn: `${today} 07:25 北京时间`,
      updatedDate: today,
      aiEnriched: true,
      sourcesStatus: {
        gdacs: { ok: true, count: 2, lastOk: `${today} 07:25`, staleFallback: false, error: "" },
        worldbank: { ok: true, count: 3, lastOk: `${today} 07:25`, staleFallback: false, error: "" },
        gnews: { ok: true, count: 4, lastOk: `${today} 07:25`, staleFallback: false, error: "" },
      },
      stats: { total: 9, award: 1, loan: 2, news: 4, weather: 2 },
      items: [{ id: "wb_award_1", cat: "award", countryCn: "越南", contractor: "TEST EPC Co", titleCn: "测试中标" }],
    };
    goodFeed.contentSha256 = computeFeedContentSha(goodFeed);
    const { jPath: goodFeedPath, jsPath: goodJsPath } = writeFeedPair(tmpDir, "good_feed", goodFeed, false);
    const goodFeedRaw = fs.readFileSync(goodFeedPath, "utf8");
    const goodJsRaw = fs.readFileSync(goodJsPath, "utf8");
    const goodIndexRaw = '<!doctype html><html><body><script src="data/radar_feed.js"></script></body></html>';
    const goodFileSha = sha256Str(goodFeedRaw);
    const goodJsSha = sha256Str(goodJsRaw);
    const goodIndexSha = sha256Str(goodIndexRaw);
    const commitSha = shaC;

    let servedManifest = {
      commitSha,
      radarContentSha256: goodFeed.contentSha256,
      radarFeedSha256: goodFileSha,
      radarFeedJsSha256: goodJsSha,
      indexHtmlSha256: goodIndexSha,
    };
    let servedFeedRaw = goodFeedRaw;
    let servedJsRaw = 'window.RADAR_FEED_INLINE = {"stale": true};\n'; // Spoofed JS mismatch drill!
    let servedIndexRaw = goodIndexRaw;
    const wxSendCounts = {};
    let failUser4Once = true;
    let hangUserTimeout = false;
    const fallbackAlerts = [];

    const mockServer = await startMockServer(async (req, res) => {
      const u = new URL(req.url, "http://127.0.0.1");
      if (u.pathname.startsWith("/api/internal/ops/")) {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", async () => {
          const wReq = new Request(`https://api.test${u.pathname}${u.search}`, {
            method: req.method,
            headers: req.headers,
            body: ["GET", "HEAD"].includes(req.method) ? undefined : body,
          });
          const wRes = await apiWorker.fetch(wReq, opsEnv);
          res.writeHead(wRes.status, { "Content-Type": "application/json" });
          res.end(await wRes.text());
        });
        return;
      }
      if (u.pathname === "/.build-manifest.json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(servedManifest));
        return;
      }
      if (u.pathname === "/data/radar_feed.json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(servedFeedRaw);
        return;
      }
      if (u.pathname === "/data/radar_feed.js") {
        res.writeHead(200, { "Content-Type": "application/javascript" });
        res.end(servedJsRaw);
        return;
      }
      if (u.pathname === "/index.html") {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(servedIndexRaw);
        return;
      }
      if (u.pathname === "/cgi-bin/token") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ access_token: "mock_wx_tok_123", expires_in: 7200 }));
        return;
      }
      if (u.pathname === "/cgi-bin/message/template/send") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          const parsed = JSON.parse(body);
          const to = parsed.touser;
          wxSendCounts[to] = (wxSendCounts[to] || 0) + 1;
          if (to === "oid_timeout_u" && hangUserTimeout) {
            setTimeout(() => {
              try {
                res.writeHead(200, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ errcode: 0, errmsg: "ok" }));
              } catch (_) {}
            }, 2500);
            return;
          }
          if (to === "oid_u4" && failUser4Once) {
            failUser4Once = false;
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ errcode: 45015, errmsg: "mock_delivery_rejected" }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ errcode: 0, errmsg: "ok", msgid: 1000 + wxSendCounts[to] }));
        });
        return;
      }
      if (u.pathname === "/feishu-alert") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          fallbackAlerts.push(JSON.parse(body));
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ code: 0 }));
        });
        return;
      }
      res.writeHead(404);
      res.end("not found");
    });

    try {
      const ledgerPath = path.join(tmpDir, "notify-ledger.json");
      const baseEnv = {
        WX_APP_ID: "mock_app",
        WX_APP_SECRET: "mock_sec",
        WX_TEMPLATE_ID: "mock_tpl",
        WX_OPENIDS: "oid_u1,oid_u2,oid_u3,oid_u4,oid_u5,oid_u6,oid_u7",
        OPS_SERVICE_TOKEN: opsEnv.OPS_SERVICE_TOKEN,
        FEISHU_WEBHOOK: `${mockServer.baseUrl}/feishu-alert`,
      };
      const baseArgs = [
        "--feed-path", goodFeedPath,
        "--public-url", mockServer.baseUrl,
        "--expected-commit", commitSha,
        "--ledger-file", ledgerPath,
        "--wx-api-base", mockServer.baseUrl,
        "--verify-retries", "1",
        "--verify-delay", "0.05",
        "--http-timeout", "1.0",
      ];

      // Drill 1: Spoofed dual-source mismatch (manifest looks valid, radar_feed.js is stale!) -> MUST BLOCK!
      const dSpoof = await runPyAsync("scripts/dispatch_radar_notify.py", [...baseArgs, "--mode", "prepare-ops-edition", "--ops-api-url", mockServer.baseUrl], baseEnv);
      assert.equal(dSpoof.status, 1, "Dual-source mismatch (stale radar_feed.js) MUST block edition preparation");
      assert.ok(dSpoof.stdout.includes("DUAL_SOURCE_MISMATCH"), "Error must explicitly report DUAL_SOURCE_MISMATCH");
      assert.equal(Object.keys(wxSendCounts).length, 0);

      // Fix live radar_feed.js so all 4 dual-source files match
      servedJsRaw = goodJsRaw;

      // Drill 2: `--mode prepare-ops-edition` verifies dual-source live Pages, writes published_verified rev=1 into OPS_DB, sends 0 WeChat messages!
      const dPrep = await runPyAsync("scripts/dispatch_radar_notify.py", [...baseArgs, "--mode", "prepare-ops-edition", "--ops-api-url", mockServer.baseUrl], baseEnv);
      assert.equal(dPrep.status, 0, `prepare-ops-edition failed: ${dPrep.stdout}\n${dPrep.stderr}`);
      const prepJson = JSON.parse(dPrep.stdout);
      assert.equal(prepJson.publicVerify.source, "dual-source-verified");
      assert.equal(prepJson.opsEdition.edition.edition_revision, 1);
      assert.equal(prepJson.opsEdition.edition.status, "published_verified");
      assert.equal(Object.keys(wxSendCounts).length, 0, "prepare-ops-edition must send 0 direct WeChat messages");

      // Drill 3: Emergency legacy-send fallback (6/7 partial failure + unknown timeout safety)
      const d3a = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, baseEnv);
      assert.equal(d3a.status, 1);
      assert.equal(JSON.parse(d3a.stdout).counts.accepted, 6);
      const d3b = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, baseEnv);
      assert.equal(d3b.status, 0);
      assert.equal(JSON.parse(d3b.stdout).counts.skipped_duplicate, 6);
      assert.equal(wxSendCounts.oid_u4, 2);

      hangUserTimeout = true;
      const d4a = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, { ...baseEnv, WX_OPENIDS: "oid_timeout_u" });
      assert.equal(d4a.status, 1);
      assert.equal(JSON.parse(d4a.stdout).counts.unknown, 1);
      hangUserTimeout = false;
      const d4b = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, { ...baseEnv, WX_OPENIDS: "oid_timeout_u" });
      assert.equal(d4b.status, 1);
      assert.equal(wxSendCounts.oid_timeout_u, 1, "Unknown timeout entry must NEVER auto-retry without --retry-unknown");
      console.log("PASS V21-P01/V31-03: Dual-source anti-spoofing, prepare-ops-edition & fallback ledger drills verified");
    } finally {
      mockServer.srv.close();
    }

    // =========================================================================
    // 5. Architecture A1 + A2: Cloudflare Worker Direct Send, Q02..Q06 & 11-State Watchdog Drills
    // =========================================================================
    const cronMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-cron-dispatcher/src/index.js")).href);
    const ledgerMod = await import(pathToFileURL(path.join(ROOT, "workers/shared/ops_ledger.js")).href);

    const makePagesAndWxFetch = (state) => async (url, opts = {}) => {
      const s = String(url);
      if (s.includes(".build-manifest.json")) return new Response(JSON.stringify(state.manifest), { status: 200 });
      if (s.includes("radar_feed.json")) return new Response(state.feedRaw, { status: 200 });
      if (s.includes("radar_feed.js")) return new Response(state.jsRaw, { status: 200 });
      if (s.includes("index.html")) return new Response(state.indexRaw, { status: 200 });
      if (s.includes("/cgi-bin/token")) {
        state.tokenCalls += 1;
        return new Response(JSON.stringify({ access_token: `tok_${state.tokenCalls}`, expires_in: 7200 }), { status: 200 });
      }
      if (s.includes("/cgi-bin/message/template/send")) {
        const body = JSON.parse(opts.body);
        state.sent.push(body);
        if (state.onSend) return state.onSend(body, opts);
        return new Response(JSON.stringify({ errcode: 0, errmsg: "ok", msgid: 5000 + state.sent.length }), { status: 200 });
      }
      if (s.includes("/dispatches")) {
        state.dispatches += 1;
        return new Response(null, { status: 204 });
      }
      if (s.includes("/alert")) {
        state.alerts.push(JSON.parse(opts.body));
        return new Response("{}", { status: 200 });
      }
      return new Response("", { status: 404 });
    };

    const mockState = {
      manifest: servedManifest,
      feedRaw: goodFeedRaw,
      jsRaw: goodJsRaw,
      indexRaw: goodIndexRaw,
      tokenCalls: 0,
      sent: [],
      dispatches: 0,
      alerts: [],
      onSend: null,
    };

    const baseWorkerEnv = {
      ENVIRONMENT: "production",
      OPS_GENERATION: "gen1",
      OPS_DB: opsDb,
      OPS_SEND_ENABLED: "0", // Kill-switch CLOSED by default (V22-Q06)!
      MAX_BATCH_PER_RUN: "2", // Bounded batch test (V22-Q05)
      SEND_CUTOFF_BJT: "09:00",
      PUBLIC_SITE_URL: "https://site.test",
      WX_APP_ID: "wx_app_1",
      WX_APP_SECRET: "wx_sec_1",
      WX_TEMPLATE_ID: "wx_tpl_1",
      WX_OPENIDS: "w_u1,w_u2,w_u3,w_u4,w_u5",
      WX_API_BASE: "https://wx.test",
      GITHUB_ACTIONS_DISPATCH_TOKEN: "ghp_mock",
      FEISHU_WEBHOOK: "https://hook.test/alert",
    };

    const t0725 = new Date(`${today}T23:25:00Z`);
    // Adjust to exact today 07:25 BJT (UTC = today - 1 day 23:25, wait: toBeijingParts(d) = d + 8h!)
    const bjt0725 = new Date(Date.parse(`${today}T07:25:00+08:00`));
    const bjt0735 = new Date(Date.parse(`${today}T07:35:00+08:00`));
    const bjt0800 = new Date(Date.parse(`${today}T08:00:00+08:00`));
    const bjt0905 = new Date(Date.parse(`${today}T09:05:00+08:00`));

    // 5a. V22-Q06: External kill-switch blocks send (0 POSTs) even when valid edition exists!
    const ksRes = await cronMod.runScheduledMorningSend(baseWorkerEnv, { now: bjt0725, fetchImpl: makePagesAndWxFetch(mockState) });
    assert.equal(ksRes.stateCode, "kill_switch_active");
    assert.equal(mockState.sent.length, 0);

    // 5b. V22-Q05 + V22-Q02 + V22-Q04: Enable kill-switch -> Batch cap=2 freezes 5 recipients, caches token in OPS_DB!
    const liveWorkerEnv = { ...baseWorkerEnv, OPS_SEND_ENABLED: "1" };
    const tick1 = await cronMod.runScheduledMorningSend(liveWorkerEnv, { now: bjt0725, fetchImpl: makePagesAndWxFetch(mockState) });
    assert.equal(tick1.stateCode, "send_in_progress", "Batch cap=2 leaves 3 recipients for subsequent ticks");
    assert.equal(tick1.batchAttempted, 2);
    assert.equal(tick1.editionCounts.accepted, 2);
    assert.equal(tick1.editionCounts.pending, 3);
    assert.equal(mockState.tokenCalls, 1, "WeChat token fetched once & cached in ops_wx_token_cache");
    // Verify deep link carries edition+slot+rev (V22-Q02)
    assert.ok(mockState.sent[0].url.includes(`edition=${encodeURIComponent(`${today}:morning_0725`)}`), "Deep link must carry edition");
    assert.ok(mockState.sent[0].url.includes("rev=1"), "Deep link must carry rev=1");

    // 5c. V22-Q02 Mid-send allowlist mutation: revoke an unsent recipient & add latecomer w_late AFTER freeze!
    const allFive = ["w_u1", "w_u2", "w_u3", "w_u4", "w_u5"];
    const sentInTick1 = new Set(mockState.sent.map((x) => x.touser));
    const toRevoke = allFive.find((u) => !sentInTick1.has(u));
    assert.ok(toRevoke, "At least 3 recipients must remain pending after batch=2 tick1");
    const mutatedEnv = {
      ...liveWorkerEnv,
      WX_OPENIDS: [...allFive.filter((u) => u !== toRevoke), "w_late"].join(","),
      WX_REVOKED_OPENIDS: toRevoke,
    };
    // Run tick 2 & tick 3 to drain remaining 3 frozen rows
    const tick2 = await cronMod.runScheduledMorningSend(mutatedEnv, { now: bjt0735, fetchImpl: makePagesAndWxFetch(mockState) });
    const tick3 = await cronMod.runScheduledMorningSend(mutatedEnv, { now: bjt0735, fetchImpl: makePagesAndWxFetch(mockState) });
    assert.equal(tick3.stateCode, "healthy");
    assert.equal(mockState.tokenCalls, 1, "Managed WeChat token reused from OPS_DB cache across ticks!");
    const sentUsers = mockState.sent.map((x) => x.touser);
    assert.equal(sentUsers.filter((u) => u === toRevoke).length, 0, `Revoked recipient ${toRevoke} must receive 0 POSTs`);
    assert.equal(sentUsers.filter((u) => u === "w_late").length, 0, "Late-added w_late must NOT be injected into already-frozen rev=1");
    assert.equal(tick3.editionCounts.accepted, 4);
    assert.equal(tick3.editionCounts.suppressed_revoked, 1);

    // 5d. V22-Q02 Immutable Revision 1 vs Revision 2
    const keepImm = await callOps("POST", "/api/internal/ops/editions/prepare", {
      headers: goodHeaders,
      body: { business_date: today, commit_sha: commitSha, payload_sha256: "new_payload_hash_should_not_overwrite", feed: goodFeed },
    });
    assert.equal(keepImm.data.action, "kept_immutable_frozen");
    assert.equal(keepImm.data.edition.edition_revision, 1);
    assert.equal(keepImm.data.edition.payload_sha256, goodFeed.contentSha256, "Frozen rev=1 payload_sha256 MUST stay immutable!");

    // Explicitly create rev=2 with resend_reason -> rev=1 stays intact, rev=2 created!
    const mkRev2 = await callOps("POST", "/api/internal/ops/editions/prepare", {
      headers: goodHeaders,
      body: {
        business_date: today,
        commit_sha: commitSha,
        payload_sha256: goodFeed.contentSha256,
        radar_feed_sha256: goodFileSha,
        radar_feed_js_sha256: goodJsSha,
        index_html_sha256: goodIndexSha,
        feed: goodFeed,
        create_new_revision: true,
        resend_reason: "urgent correction test",
      },
    });
    assert.equal(mkRev2.status, 200);
    assert.equal(mkRev2.data.action, "created_new_revision");
    assert.equal(mkRev2.data.edition.edition_revision, 2);

    // 5e. V22-Q03 Strict `claimed -> dispatching` CAS counterexample + Timeout/Config/Permanent errors + Manual Reconcile
    const rev2SentBefore = mockState.sent.length;
    const rev2Env = { ...liveWorkerEnv, MAX_BATCH_PER_RUN: "10", WX_OPENIDS: "cas_u,perm_u,timeout_u" };
    // Hook: expire the lease of `cas_u` right BEFORE `claimed -> dispatching` CAS -> MUST abort with 0 POSTs!
    mockState.onSend = async (body) => {
      if (body.touser === "perm_u") {
        return new Response(JSON.stringify({ errcode: 43004, errmsg: "user unsubscribed" }), { status: 200 });
      }
      if (body.touser === "timeout_u") {
        throw new Error("socket timed out after POST");
      }
      return new Response(JSON.stringify({ errcode: 0, errmsg: "ok", msgid: 999 }), { status: 200 });
    };
    const casHash = await ledgerMod.sha256Hex("cas_u");
    const rev2Tick = await cronMod.runScheduledMorningSend(rev2Env, {
      now: bjt0725,
      fetchImpl: makePagesAndWxFetch(mockState),
      hooks: {
        beforeDispatchCas: async (row) => {
          if (row.recipient_hash === casHash) {
            // Simulate concurrent lease steal/expiry BEFORE dispatching CAS!
            opsRaw.prepare("UPDATE ops_notify_deliveries SET lease_expires_at = '2000-01-01T00:00:00Z' WHERE id = ?").run(row.id);
          }
        },
      },
    });
    assert.equal(rev2Tick.batchCounts.cas_aborted, 1, "Expired lease before dispatching CAS MUST abort");
    assert.equal(
      mockState.sent.slice(rev2SentBefore).filter((x) => x.touser === "cas_u").length,
      0,
      "CAS abort MUST issue 0 external WeChat POSTs for cas_u!"
    );
    assert.equal(rev2Tick.batchCounts.permanent_failed, 1);
    assert.equal(rev2Tick.batchCounts.unknown, 1);
    assert.equal(rev2Tick.stateCode, "unknown_hold");

    // Re-running while unknown_hold sends 0 duplicate POSTs to timeout_u!
    const sentBeforeHold = mockState.sent.length;
    const holdTick = await cronMod.runScheduledMorningSend(rev2Env, { now: bjt0735, fetchImpl: makePagesAndWxFetch(mockState) });
    assert.equal(holdTick.stateCode, "unknown_hold");
    assert.equal(mockState.sent.length, sentBeforeHold, "unknown_hold must NOT auto-retry timeout_u");

    // Simulate expired `dispatching` lease reclaim -> MUST escalate to `unknown`, NEVER revert to `pending`!
    const casRow = opsRaw
      .prepare("SELECT id FROM ops_notify_deliveries WHERE edition_id = ? AND edition_revision = 2 AND recipient_hash = ?")
      .get(`${today}:morning_0725`, casHash);
    opsRaw
      .prepare("UPDATE ops_notify_deliveries SET status = 'dispatching', lease_expires_at = '2000-01-01T00:00:00Z' WHERE id = ?")
      .run(casRow.id);
    const recRes = await ledgerMod.reclaimExpiredLeases(opsDb, { editionId: `${today}:morning_0725`, editionRevision: 2 });
    assert.equal(recRes.escalatedToUnknown, 1, "Expired dispatching lease MUST escalate to unknown");
    assert.equal(opsRaw.prepare("SELECT status FROM ops_notify_deliveries WHERE id = ?").get(casRow.id).status, "unknown");

    // Manual operator reconcile via /api/internal/ops/editions/reconcile-unknown
    const reconRes = await callOps("POST", "/api/internal/ops/editions/reconcile-unknown", {
      headers: goodHeaders,
      body: { delivery_id: casRow.id, resolution: "accepted", reason: "verified delivered in WeChat console" },
    });
    assert.equal(reconRes.status, 200);
    assert.equal(opsRaw.prepare("SELECT status FROM ops_notify_deliveries WHERE id = ?").get(casRow.id).status, "accepted");

    // 5f. V22-Q05: Missing today's edition NEVER sends yesterday's edition + Cutoff aborts late send!
    const tomorrowBjt0725 = new Date(bjt0725.getTime() + 86400 * 1000);
    const sentBeforeMissing = mockState.sent.length;
    const missingRes = await cronMod.runScheduledMorningSend(liveWorkerEnv, { now: tomorrowBjt0725, fetchImpl: makePagesAndWxFetch(mockState) });
    assert.equal(missingRes.stateCode, "edition_missing_today");
    assert.equal(mockState.sent.length, sentBeforeMissing, "Missing today edition MUST NEVER send yesterday's brief!");

    // Cutoff check on a fresh rev=3 after 09:00 BJT
    await callOps("POST", "/api/internal/ops/editions/prepare", {
      headers: goodHeaders,
      body: {
        business_date: today,
        commit_sha: commitSha,
        payload_sha256: goodFeed.contentSha256,
        feed: goodFeed,
        create_new_revision: true,
        resend_reason: "cutoff test rev3",
      },
    });
    const cutoffRes = await cronMod.runScheduledMorningSend(liveWorkerEnv, { now: bjt0905, fetchImpl: makePagesAndWxFetch(mockState) });
    assert.equal(cutoffRes.stateCode, "aborted_cutoff");

    // 5g. R36 11-State Dual-Source Watchdog + Alert Deduplication
    const alertsBeforeWd = mockState.alerts.length;
    const wd1 = await cronMod.runFullChainWatchdog(liveWorkerEnv, { now: bjt0800, fetchImpl: makePagesAndWxFetch(mockState) });
    assert.equal(wd1.status, "aborted_cutoff");
    assert.equal(wd1.alertSent, true);
    const wd2 = await cronMod.runFullChainWatchdog(liveWorkerEnv, { now: bjt0800, fetchImpl: makePagesAndWxFetch(mockState) });
    assert.equal(wd2.status, "aborted_cutoff");
    assert.equal(wd2.alertDeduped, true, "Duplicate alert within 30m window MUST be deduped via ops_alert_dedupe");
    assert.equal(mockState.alerts.length, alertsBeforeWd + 1);

    // Watchdog detects dual-source stale JS even when manifest looks fresh!
    const wdSpoofState = { ...mockState, jsRaw: 'window.RADAR_FEED_INLINE = {"tampered": true};\n', dispatches: 0, alerts: [] };
    const wdSpoof = await cronMod.runFullChainWatchdog(liveWorkerEnv, { now: bjt0800, fetchImpl: makePagesAndWxFetch(wdSpoofState) });
    assert.equal(wdSpoof.status, "stale_or_unverified");
    assert.equal(wdSpoof.dualSourceOk, false);
    assert.equal(wdSpoof.catchupDispatched, true);

    // 5h. V22-Q03/Q04 Config error (40164 IP whitelist) halts batch immediately & 40001 invalidates cached token!
    await callOps("POST", "/api/internal/ops/editions/prepare", {
      headers: goodHeaders,
      body: {
        business_date: today,
        commit_sha: commitSha,
        payload_sha256: goodFeed.contentSha256,
        radar_feed_sha256: goodFileSha,
        radar_feed_js_sha256: goodJsSha,
        index_html_sha256: goodIndexSha,
        feed: goodFeed,
        create_new_revision: true,
        resend_reason: "config_error_and_token_invalidation_drill",
      },
    });
    const sentBeforeCfg = mockState.sent.length;
    mockState.onSend = async () => new Response(JSON.stringify({ errcode: 40164, errmsg: "invalid ip not in whitelist" }), { status: 200 });
    const cfgRes = await cronMod.runScheduledMorningSend(
      { ...liveWorkerEnv, MAX_BATCH_PER_RUN: "10", WX_OPENIDS: "cfg_u1,cfg_u2,cfg_u3" },
      { now: bjt0725, fetchImpl: makePagesAndWxFetch(mockState) }
    );
    assert.equal(cfgRes.stateCode, "config_error");
    assert.equal(mockState.sent.length - sentBeforeCfg, 1, "40164 config_error MUST halt remaining batch after 1st failure");

    // 40001 invalidates ops_wx_token_cache so next tick refreshes token
    const tokBefore40001 = mockState.tokenCalls;
    await callOps("POST", "/api/internal/ops/editions/prepare", {
      headers: goodHeaders,
      body: {
        business_date: today,
        commit_sha: commitSha,
        payload_sha256: goodFeed.contentSha256,
        radar_feed_sha256: goodFileSha,
        radar_feed_js_sha256: goodJsSha,
        index_html_sha256: goodIndexSha,
        feed: goodFeed,
        create_new_revision: true,
        resend_reason: "token_40001_invalidation_drill",
      },
    });
    mockState.onSend = async () => new Response(JSON.stringify({ errcode: 40001, errmsg: "invalid credential" }), { status: 200 });
    await cronMod.runScheduledMorningSend(
      { ...liveWorkerEnv, MAX_BATCH_PER_RUN: "1", WX_OPENIDS: "tok_u1" },
      { now: bjt0725, fetchImpl: makePagesAndWxFetch(mockState) }
    );
    assert.equal(opsRaw.prepare("SELECT COUNT(*) AS cnt FROM ops_wx_token_cache").get().cnt, 0, "40001 MUST invalidate cached token");
    mockState.onSend = null;
    const tokRetry = await cronMod.runScheduledMorningSend(
      { ...liveWorkerEnv, MAX_BATCH_PER_RUN: "1", WX_OPENIDS: "tok_u1" },
      { now: new Date(bjt0725.getTime() + 120 * 1000), fetchImpl: makePagesAndWxFetch(mockState) }
    );
    assert.equal(tokRetry.stateCode, "healthy");
    assert.equal(mockState.tokenCalls, tokBefore40001 + 1, "Next tick after 40001 must refresh token once");

    // 5i. Dispatcher HTTP /internal/ops/* fail-closed auth & zero-message WeChat egress probe (Gate B operational hardening)
    const dispFetch = cronMod.default.fetch;
    const dispEnvNoTok = { ENVIRONMENT: "staging", OPS_DB: opsDb, OPS_SEND_ENABLED: "0" };
    const r503 = await dispFetch(new Request("https://disp.test/internal/ops/run-morning-send", { method: "POST" }), dispEnvNoTok);
    assert.equal(r503.status, 503, "Unconfigured OPS_SERVICE_TOKEN must fail closed 503");

    const dispEnv = { ...dispEnvNoTok, OPS_SERVICE_TOKEN: "disp-secret-token-xyz-999" };
    const r403Bearer = await dispFetch(
      new Request("https://disp.test/internal/ops/run-morning-send", {
        method: "POST",
        headers: { Authorization: "Bearer user_session_tok", "X-OPS-Service-Token": dispEnv.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging", "X-Request-Id": "req-disp-01" },
      }),
      dispEnv
    );
    assert.equal(r403Bearer.status, 403, "Dispatcher internal ops MUST reject Authorization Bearer with 403");

    const r401BadTok = await dispFetch(
      new Request("https://disp.test/internal/ops/run-morning-send", {
        method: "POST",
        headers: { "X-OPS-Service-Token": "wrong-token", "X-OPS-Env": "staging", "X-Request-Id": "req-disp-02" },
      }),
      dispEnv
    );
    assert.equal(r401BadTok.status, 401);

    const r403Env = await dispFetch(
      new Request("https://disp.test/internal/ops/run-morning-send", {
        method: "POST",
        headers: { "X-OPS-Service-Token": dispEnv.OPS_SERVICE_TOKEN, "X-OPS-Env": "production", "X-Request-Id": "req-disp-03" },
      }),
      dispEnv
    );
    assert.equal(r403Env.status, 403, "Cross-env X-OPS-Env must be rejected with 403");

    const r400ReqId = await dispFetch(
      new Request("https://disp.test/internal/ops/run-morning-send", {
        method: "POST",
        headers: { "X-OPS-Service-Token": dispEnv.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
      }),
      dispEnv
    );
    assert.equal(r400ReqId.status, 400);

    const rSendKs = await dispFetch(
      new Request("https://disp.test/internal/ops/run-morning-send", {
        method: "POST",
        headers: { "X-OPS-Service-Token": dispEnv.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging", "X-Request-Id": "req-disp-04" },
      }),
      dispEnv
    );
    assert.equal(rSendKs.status, 200);
    const sendKsJson = await rSendKs.json();
    assert.equal(sendKsJson.send.stateCode, "kill_switch_active", "On-demand run-morning-send MUST still honor OPS_SEND_ENABLED=0");

    // probeWeChatEgress: verify 40164 IP extraction & strict access_token non-leakage
    const probe40164 = await cronMod.probeWeChatEgress(
      { WX_APP_ID: "wx_test_1", WX_APP_SECRET: "wx_sec_1" },
      {
        fetchImpl: async () =>
          new Response(JSON.stringify({ errcode: 40164, errmsg: "invalid ip 104.28.19.42 ipv6 ::ffff:104.28.19.42, not in whitelist" }), { status: 200 }),
      }
    );
    assert.equal(probe40164.ipWhitelistBlocked40164, true);
    assert.equal(probe40164.extractedEgressIp, "104.28.19.42");
    assert.equal(probe40164.zeroMessagesSent, true);

    const probeOk = await cronMod.probeWeChatEgress(
      { WX_APP_ID: "wx_test_1", WX_APP_SECRET: "wx_sec_1" },
      {
        fetchImpl: async () =>
          new Response(JSON.stringify({ access_token: "SUPER_SECRET_ACCESS_TOKEN_MUST_NOT_LEAK", expires_in: 7200 }), { status: 200 }),
      }
    );
    assert.equal(probeOk.tokenAcquired, true);
    assert.equal(probeOk.wxErrcode, 0);
    assert.equal(JSON.stringify(probeOk).includes("SUPER_SECRET_ACCESS_TOKEN"), false, "probeWeChatEgress MUST NEVER leak access_token");

    // 5j. Gate B bug-fix regression: JS ops_ledger === Python dispatch_radar_notify === CI manifest canonical radarContentSha256 even when radar_feed.json lacks embedded contentSha256
    const ciWorkflowSrc = fs.readFileSync(path.join(ROOT, ".github/workflows/ci-quality-gate.yml"), "utf8");
    assert.equal(
      ciWorkflowSrc.includes("radar.contentSha256 || radarFileSha"),
      false,
      "ci-quality-gate.yml MUST NOT fall back to raw radarFileSha for radarContentSha256"
    );
    const liveFeedNoSha = JSON.parse(fs.readFileSync(path.join(ROOT, "data/radar_feed.json"), "utf8"));
    delete liveFeedNoSha.contentSha256;
    const jsCanonSha = await ledgerMod.computeFeedContentSha256(liveFeedNoSha);
    const pyCanonProc = spawnSync(
      "python3",
      ["-c", "import json,sys; from scripts.dispatch_radar_notify import compute_feed_sha256; print(compute_feed_sha256(json.loads(sys.stdin.read())))"],
      { cwd: ROOT, input: JSON.stringify(liveFeedNoSha), encoding: "utf8" }
    );
    assert.equal(pyCanonProc.status, 0, `Python canonical SHA check failed: ${pyCanonProc.stderr}`);
    const pyCanonSha = (pyCanonProc.stdout || "").trim();
    assert.equal(jsCanonSha, pyCanonSha, "JS computeFeedContentSha256 MUST exactly match Python compute_feed_sha256 when contentSha256 is absent");

    // 5k. Post-C1 audit regression: primary-lead date-DESC parity (JS == Python), overseas-first domestic China news filter, WB region Chinese mapping, GDACS comma cleanup, and static logo/version/policy badge guards
    const unsortedFeed = {
      updatedDate: today,
      updatedCn: `${today} 07:00 北京时间`,
      stats: { total: 3, award: 2, loan: 1, news: 0, weather: 0 },
      sourcesStatus: {},
      items: [
        { id: "aw_old", cat: "award", date: "2026-11-23", awardDate: "2026-11-23", country: "Ethiopia", countryCn: "埃塞俄比亚", contractor: "OLD AWARD CO", titleCn: "旧中标" },
        { id: "aw_new", cat: "award", date: "2026-11-27", awardDate: "2026-11-27", country: "Madagascar", countryCn: "马达加斯加", contractor: "NEWEST AWARD CO", titleCn: "最新中标" },
        { id: "ln_soon", cat: "loan", date: "2026-11-26", deadline: "2099-12-03", country: "Nigeria", countryCn: "尼日利亚", titleCn: "【尼日利亚】光伏项目" },
      ],
    };
    const jsSortedPayload = ledgerMod.buildFrozenEditionPayload({
      feed: unsortedFeed,
      publicUrl: "https://example.test/friesgo",
      editionId: `${today}:morning_0725`,
      slot: "morning_0725",
      editionRevision: 1,
    });
    assert.equal(jsSortedPayload.primaryItemId, "aw_new", "JS buildFrozenEditionPayload MUST pick newest award by awardDate/date DESC");
    assert.ok(jsSortedPayload.templateData.leads.value.includes("NEWEST AWARD CO"), "JS leads summary must cite newest award contractor");

    const pyAuditProc = spawnSync(
      "python3",
      [
        "-c",
        [
          "import json, sys",
          "from scripts.dispatch_radar_notify import build_wechat_template_data",
          "from scripts.fetch_radar import normalize_country, _is_domestic_china_news, _clean_gdacs_text",
          "feed = json.loads(sys.stdin.read())",
          "deep_url, tpl = build_wechat_template_data(feed, 'https://example.test/friesgo')",
          "assert 'radar=aw_new' in deep_url, f'expected aw_new in {deep_url}'",
          "assert 'NEWEST AWARD CO' in tpl['leads']['value'], f'bad leads: {tpl}'",
          "c1 = normalize_country('联合水务携手天津市政总院护航沙特国家水务公司长期运维项目')",
          "assert c1[0] == 'Saudi Arabia' and c1[1] == '沙特阿拉伯', f'saudi failed: {c1}'",
          "assert _is_domestic_china_news('联合水务携手天津市政总院护航沙特国家水务公司长期运维项目', '中国水网', c1[0], c1[2]) is False",
          "c2 = normalize_country('Congo mining forum announces $965 million in sector financing')",
          "assert c2[0] == 'Democratic Republic of the Congo' and c2[1] == '刚果（金）', f'congo failed: {c2}'",
          "c3 = normalize_country('Eastern and Southern Africa')",
          "assert c3[1] == '东非与南部非洲', f'wb region failed: {c3}'",
          "c4 = normalize_country('Central Asia')",
          "assert c4[1] == '中亚地区', f'wb central asia failed: {c4}'",
          "assert _is_domestic_china_news('[中国新闻]总装机210万千瓦 云南泸西抽水蓄能电站洞挖开工', '央视网', 'Global', '全球') is True",
          "assert _is_domestic_china_news('中广核500MW/2GWh共享储能电站EPC中标结果公示', '上海有色金属网', 'Global', '全球') is True",
          "assert _is_domestic_china_news('bauma CHINA 2026开幕首日，与 Vale 合作再升级！', '创业邦', 'Global', '全球') is True",
          "assert _is_domestic_china_news('中企助力非洲首座地热电站焕发新生', '中国一带一路网', 'Global', '全球') is False",
          "assert _clean_gdacs_text('Drought is on going in Aruba, , Brazil, Colombia, , Guyana') == 'Drought is on going in Aruba, Brazil, Colombia, Guyana'",
          "print('PY_AUDIT_OK')",
        ].join("\n"),
      ],
      { cwd: ROOT, input: JSON.stringify(unsortedFeed), encoding: "utf8" }
    );
    assert.equal(pyAuditProc.status, 0, `Python audit regression failed: ${pyAuditProc.stderr}\n${pyAuditProc.stdout}`);
    assert.ok((pyAuditProc.stdout || "").includes("PY_AUDIT_OK"));

    const indexHtmlSrc = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    const brokenLogoTags = (indexHtmlSrc.match(/<img[^>]*class="[^"]*js-logo[^"]*"[^>]*>/g) || []).filter((t) => !/\bsrc="[^"]+"/.test(t));
    assert.equal(brokenLogoTags.length, 0, `Every img.js-logo MUST have an initial src to prevent cold-load broken icon flash: ${brokenLogoTags.join(" | ")}`);
    assert.ok(indexHtmlSrc.includes('id="policyCheckedBadge"'), "index.html must expose #policyCheckedBadge synced dynamically by markPolicies()");
    assert.ok(indexHtmlSrc.includes("v3.2 · Cloud Schema v7"), "Footer build badge must reflect V3.2 · Cloud Schema v7");

    // 5l. Independent PushPlus personal WeChat alert support + 30m dedupe + /health boolean status (zero secret leak)
    const ppCalls = [];
    const ppEnv = {
      ...liveWorkerEnv,
      FEISHU_WEBHOOK: "",
      DINGTALK_WEBHOOK: "",
      WECOM_WEBHOOK: "",
      PUSHPLUS_TOKEN: "pp_test_token_dummy_only",
      PUSHPLUS_API_URL: "https://pushplus.mock.local/send",
    };
    const ppFetch = async (url, init) => {
      const u = String(url);
      if (u === "https://pushplus.mock.local/send") {
        const body = JSON.parse(String((init && init.body) || "{}"));
        ppCalls.push(body);
        return new Response(JSON.stringify({ code: 200, msg: "ok", data: "mock_id" }), { status: 200 });
      }
      return makePagesAndWxFetch(wdSpoofState)(url, init);
    };
    const ppWd1 = await cronMod.runFullChainWatchdog(ppEnv, { now: new Date(bjt0800.getTime() + 2 * 3600 * 1000), fetchImpl: ppFetch });
    assert.equal(ppWd1.alertSent, true, "PushPlus-only worker env must send independent ops alert");
    assert.equal(ppCalls.length, 1);
    assert.equal(ppCalls[0].token, "pp_test_token_dummy_only");
    const ppWd2 = await cronMod.runFullChainWatchdog(ppEnv, { now: new Date(bjt0800.getTime() + 2 * 3600 * 1000 + 60 * 1000), fetchImpl: ppFetch });
    assert.equal(ppWd2.alertDeduped, true, "PushPlus alert within 30m window must be deduped via ops_alert_dedupe");
    assert.equal(ppCalls.length, 1);
    const ppHealthRes = await dispFetch(new Request("https://disp.test/health", { method: "GET" }), ppEnv);
    const ppHealthJson = await ppHealthRes.json();
    assert.equal(ppHealthJson.opsAlertChannelConfigured, true);
    assert.equal(JSON.stringify(ppHealthJson).includes("pp_test_token_dummy_only"), false, "/health must never leak PUSHPLUS_TOKEN");

    console.log("PASS Architecture A1+A2 (V22-Q02..Q06 & R36): Worker direct send, kill-switch, batch cap, frozen set + live revocation, strict CAS, unknown_hold, cutoff, 40164 halt, 40001 token refresh, no-yesterday-fallback, deduped watchdog, PushPlus independent alert, dispatcher internal ops, JS/Python parity & Post-C1 data/deep-link polish verified");
    console.log("\n✅ ALL V3.1 PHASE 0 RELIABILITY, OPS_DB & DIRECT WORKER SEND GATES PASSED!");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error("V3.1 0B VERIFICATION FAILED:", err);
  process.exit(1);
});
