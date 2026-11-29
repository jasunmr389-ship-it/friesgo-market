"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");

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
    fs.writeFileSync(jsPath, "window.RADAR_FEED_INLINE = {\"corrupt\": true};\n");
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
  // Python json.dumps(sort_keys=True, separators=(",", ":"))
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
    // 1. V31-07: Per-source freshness honesty & JSON/JS companion parity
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
        gdacs: { ok: true, count: 5, lastOk: `${today} 07:25`, staleFallback: false, error: "" },
        worldbank: { ok: false, count: 10, lastOk: "2026-11-26 12:00", staleFallback: true, error: "timeout" },
        gnews: { ok: true, count: 8, lastOk: `${today} 07:25`, staleFallback: false, error: "" },
      },
      stats: { total: 23, award: 0, loan: 10, news: 8, weather: 5 },
      items: [{ id: "wb_1", cat: "loan", countryCn: "马来西亚", titleCn: "测试项目" }],
    };

    // 1a. Mismatched/corrupt .js MUST fail (exit 1)
    const badPair = writeFeedPair(tmpDir, "bad_pair", degradedFeed, true);
    const badRes = runPy("scripts/check_radar_fresh.py", [badPair.jPath, "36", "--json"]);
    assert.equal(badRes.status, 1, "Corrupt/mismatched companion .js must exit 1");

    // 1b. Degraded single source with fresh top-level updatedDate MUST be reported as degraded (and exit 1 in --strict-sources)
    const degPair = writeFeedPair(tmpDir, "deg_pair", degradedFeed, false);
    const degRes = runPy("scripts/check_radar_fresh.py", [degPair.jPath, "36", "--json"]);
    assert.equal(degRes.status, 0);
    const degReport = JSON.parse(degRes.stdout);
    assert.equal(degReport.status, "degraded", "Partial staleFallback must NOT be reported healthy");
    assert.deepEqual(degReport.degradedSources, ["worldbank"]);

    const degStrict = runPy("scripts/check_radar_fresh.py", [degPair.jPath, "36", "--strict-sources", "--json"]);
    assert.equal(degStrict.status, 1, "--strict-sources must reject staleFallback source");

    // 1c. All sources failed MUST exit 1 even if updatedIso is fresh
    const allBadFeed = {
      ...degradedFeed,
      sourcesStatus: {
        gdacs: { ok: false, count: 1, lastOk: "old", staleFallback: true, error: "err" },
        worldbank: { ok: false, count: 1, lastOk: "old", staleFallback: true, error: "err" },
        gnews: { ok: false, count: 1, lastOk: "old", staleFallback: true, error: "err" },
      },
    };
    const allBadPair = writeFeedPair(tmpDir, "all_bad", allBadFeed, false);
    assert.equal(runPy("scripts/check_radar_fresh.py", [allBadPair.jPath, "36"]).status, 1);
    console.log("PASS V31-07: Per-source freshness degradation & JSON/JS companion SHA-256 parity verified");

    // =========================================================================
    // 2. V31-02: Single trusted quality gate & workflow contract verification
    // =========================================================================
    const ciYml = fs.readFileSync(path.join(ROOT, ".github/workflows/ci-quality-gate.yml"), "utf8");
    const dailyYml = fs.readFileSync(path.join(ROOT, ".github/workflows/daily-radar.yml"), "utf8");
    const monthlyYml = fs.readFileSync(path.join(ROOT, ".github/workflows/monthly-trade-data.yml"), "utf8");

    assert.ok(ciYml.includes("workflow_call:"), "ci-quality-gate must support workflow_call");
    assert.ok(ciYml.includes("checkout_ref:") && ciYml.includes("deploy_pages:"), "ci-quality-gate must accept checkout_ref and deploy_pages");
    assert.ok(ciYml.includes(".build-manifest.json"), "ci-quality-gate must emit .build-manifest.json");
    assert.ok(ciYml.includes("v31-data-notify-verify.js") && ciYml.includes("v31-social-1a-verify.js"), "ci-quality-gate must run V3.1 gates");
    assert.ok(dailyYml.includes("--mode fetch-only"), "daily-radar must fetch-only before publish");
    assert.ok(dailyYml.includes("uses: ./.github/workflows/ci-quality-gate.yml"), "daily-radar must publish through single trusted ci-quality-gate");
    assert.ok(dailyYml.includes("dispatch_radar_notify.py"), "daily-radar must dispatch notifications ONLY post-publish");
    assert.ok(dailyYml.indexOf("ci-quality-gate.yml") < dailyYml.indexOf("dispatch_radar_notify.py"), "publish must precede notification");
    assert.ok(monthlyYml.includes("uses: ./.github/workflows/ci-quality-gate.yml"), "monthly-trade-data must publish through single trusted ci-quality-gate");
    console.log("PASS V31-02: Single trusted quality gate & exact-SHA manifest workflow contract verified");

    // =========================================================================
    // 3. V31-03: Decoupled post-publish verification + per-recipient delivery ledger failure drills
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
    const { jPath: goodFeedPath } = writeFeedPair(tmpDir, "good_feed", goodFeed, false);
    const goodFileSha = crypto.createHash("sha256").update(fs.readFileSync(goodFeedPath)).digest("hex");
    const commitSha = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    let servedManifest = { commitSha: "0000000000000000000000000000000000000000", radarContentSha256: "stale_hash", radarFeedSha256: "stale_file" };
    const wxSendCounts = {};
    let failUser4Once = true;
    let hangUserTimeout = false;
    let fallbackAlerts = [];

    const mockServer = await startMockServer((req, res) => {
      const u = new URL(req.url, "http://127.0.0.1");
      if (u.pathname === "/.build-manifest.json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(servedManifest));
        return;
      }
      if (u.pathname === "/data/radar_feed.json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(goodFeed));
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
            // Hang past client timeout to simulate ambiguous post-POST network timeout!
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
        FEISHU_WEBHOOK: `${mockServer.baseUrl}/feishu-alert`,
      };
      const baseArgs = [
        "--feed-path", goodFeedPath,
        "--public-url", mockServer.baseUrl,
        "--expected-commit", commitSha,
        "--ledger-file", ledgerPath,
        "--wx-api-base", mockServer.baseUrl,
        "--verify-retries", "2",
        "--verify-delay", "0.1",
        "--http-timeout", "1.0",
      ];

      // Drill 1: Public manifest mismatch -> MUST refuse to send 0 WeChat messages & fire fallback alert
      const d1 = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, baseEnv);
      assert.equal(d1.status, 1, "Stale public manifest must block notification");
      assert.equal(Object.keys(wxSendCounts).length, 0, "0 WeChat messages may be sent when publish verification fails");
      assert.equal(fallbackAlerts.length, 1, "Independent Feishu alert must fire on publish verification failure");

      // Now publish matches exact commitSha & contentSha256
      servedManifest = { commitSha, radarContentSha256: goodFeed.contentSha256, radarFeedSha256: goodFileSha };

      // Drill 2: Empty WX_OPENIDS without explicit opt-in -> MUST refuse blind broadcast
      const d2 = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, { ...baseEnv, WX_OPENIDS: "", WX_ALLOW_ALL_FOLLOWERS: "0" });
      assert.equal(d2.status, 1, "Empty WX_OPENIDS without explicit opt-in must refuse broadcast");
      assert.equal(Object.keys(wxSendCounts).length, 0);

      // Drill 3: Partial failure (6/7 accepted, oid_u4 fails) -> exit 1 + fallback alert; retry sends ONLY to oid_u4!
      const d3a = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, baseEnv);
      assert.equal(d3a.status, 1, "6/7 partial failure MUST exit non-zero (no false green)");
      const d3aJson = JSON.parse(d3a.stdout);
      assert.equal(d3aJson.counts.accepted, 6);
      assert.equal(d3aJson.counts.failed, 1);
      assert.equal(fallbackAlerts.length, 2, "Fallback alert must fire on 6/7 partial failure");

      const d3b = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, baseEnv);
      assert.equal(d3b.status, 0, "Retry must recover failed recipient and exit 0");
      const d3bJson = JSON.parse(d3b.stdout);
      assert.equal(d3bJson.counts.accepted, 1);
      assert.equal(d3bJson.counts.skipped_duplicate, 6);
      assert.equal(d3bJson.counts.failed, 0);
      for (const id of ["oid_u1", "oid_u2", "oid_u3", "oid_u5", "oid_u6", "oid_u7"]) {
        assert.equal(wxSendCounts[id], 1, `Already-accepted recipient ${id} must NEVER receive duplicate on retry`);
      }
      assert.equal(wxSendCounts.oid_u4, 2, "Failed recipient oid_u4 retried once");

      // Drill 4: Timeout after POST -> unknown (NOT accepted, NOT silently re-sent without --retry-unknown)
      hangUserTimeout = true;
      const d4a = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, { ...baseEnv, WX_OPENIDS: "oid_timeout_u" });
      assert.equal(d4a.status, 1);
      assert.equal(JSON.parse(d4a.stdout).counts.unknown, 1);
      assert.equal(wxSendCounts.oid_timeout_u, 1);

      hangUserTimeout = false;
      const d4b = await runPyAsync("scripts/dispatch_radar_notify.py", baseArgs, { ...baseEnv, WX_OPENIDS: "oid_timeout_u" });
      assert.equal(d4b.status, 1, "Unresolved unknown entry must stay non-zero without --retry-unknown");
      assert.equal(JSON.parse(d4b.stdout).counts.skipped_unknown, 1);
      assert.equal(wxSendCounts.oid_timeout_u, 1, "Unknown entry must NOT auto-retry without explicit --retry-unknown");

      const d4c = await runPyAsync("scripts/dispatch_radar_notify.py", [...baseArgs, "--retry-unknown"], { ...baseEnv, WX_OPENIDS: "oid_timeout_u" });
      assert.equal(d4c.status, 0);
      assert.equal(wxSendCounts.oid_timeout_u, 2);

      // Drill 5: --refresh-only sends 0; --force-resend requires reason & audits
      const d5a = await runPyAsync("scripts/dispatch_radar_notify.py", [...baseArgs, "--refresh-only"], baseEnv);
      assert.equal(d5a.status, 0);
      assert.equal(wxSendCounts.oid_u1, 1);

      const d5b = await runPyAsync("scripts/dispatch_radar_notify.py", [...baseArgs, "--force-resend"], baseEnv);
      assert.equal(d5b.status, 2, "--force-resend without --resend-reason must fail with exit 2");

      const d5c = await runPyAsync("scripts/dispatch_radar_notify.py", [...baseArgs, "--force-resend", "--resend-reason", "urgent update test"], { ...baseEnv, WX_OPENIDS: "oid_u1" });
      assert.equal(d5c.status, 0);
      assert.equal(wxSendCounts.oid_u1, 2);
      console.log("PASS V31-03: Decoupled post-publish hash gate, explicit allowlist, 6/7 retry without duplicates, unknown timeout safety & refresh-only verified");
    } finally {
      mockServer.srv.close();
    }

    // =========================================================================
    // 4. V31-01: Isolated Cloudflare Cron Dispatcher & 08:00 Full-Chain Watchdog
    // =========================================================================
    const cronMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-cron-dispatcher/src/index.js")).href);

    // 4a. Missing dispatch token fails cleanly
    const noTok = await cronMod.dispatchDailyRadarWorkflow({});
    assert.equal(noTok.ok, false);
    assert.equal(noTok.code, "DISPATCH_TOKEN_MISSING");

    // 4b. Dispatch success records UTC timestamp
    const okDisp = await cronMod.dispatchDailyRadarWorkflow(
      { GITHUB_ACTIONS_DISPATCH_TOKEN: "ghp_mock_scoped_token" },
      { fetchImpl: async () => new Response(null, { status: 204 }) }
    );
    assert.equal(okDisp.ok, true);
    assert.ok(okDisp.triggeredAtUtc);

    // 4c. Watchdog distinguishes healthy vs degraded_sources (date=today, source stale!) vs stale date (triggers catchup + alert)
    const fixedNow = new Date("2026-11-29T00:00:00Z"); // 08:00 BJT on 2026-11-29
    const makeMockFetch = (manifestObj, feedObj, counters) => async (url, opts) => {
      const s = String(url);
      if (s.includes(".build-manifest.json")) return new Response(JSON.stringify(manifestObj), { status: 200 });
      if (s.includes("radar_feed.json")) return new Response(JSON.stringify(feedObj), { status: 200 });
      if (s.includes("/dispatches")) {
        counters.dispatches += 1;
        return new Response(null, { status: 204 });
      }
      if (s.includes("/alert")) {
        counters.alerts += 1;
        return new Response("{}", { status: 200 });
      }
      return new Response("", { status: 404 });
    };

    const c1 = { dispatches: 0, alerts: 0 };
    const wdHealthy = await cronMod.runFullChainWatchdog(
      { PUBLIC_SITE_URL: "https://site.test", GITHUB_ACTIONS_DISPATCH_TOKEN: "tok", FEISHU_WEBHOOK: "https://hook.test/alert" },
      {
        now: fixedNow,
        fetchImpl: makeMockFetch(
          { commitSha: "abc123", radarContentSha256: "h1" },
          { updatedDate: "2026-11-29", contentSha256: "h1", sourcesStatus: { gdacs: { ok: true, staleFallback: false } } },
          c1
        ),
      }
    );
    assert.equal(wdHealthy.status, "healthy");
    assert.equal(c1.dispatches, 0);
    assert.equal(c1.alerts, 0);

    const c2 = { dispatches: 0, alerts: 0 };
    const wdDeg = await cronMod.runFullChainWatchdog(
      { PUBLIC_SITE_URL: "https://site.test", GITHUB_ACTIONS_DISPATCH_TOKEN: "tok", FEISHU_WEBHOOK: "https://hook.test/alert" },
      {
        now: fixedNow,
        fetchImpl: makeMockFetch(
          { commitSha: "abc123", radarContentSha256: "h1" },
          { updatedDate: "2026-11-29", contentSha256: "h1", sourcesStatus: { gdacs: { ok: true, staleFallback: false }, worldbank: { ok: false, staleFallback: true } } },
          c2
        ),
      }
    );
    assert.equal(wdDeg.status, "degraded_sources", "Watchdog must NOT treat degraded source with today's date as healthy");
    assert.deepEqual(wdDeg.degradedSources, ["worldbank"]);
    assert.equal(c2.alerts, 1);

    const c3 = { dispatches: 0, alerts: 0 };
    const wdStale = await cronMod.runFullChainWatchdog(
      { PUBLIC_SITE_URL: "https://site.test", GITHUB_ACTIONS_DISPATCH_TOKEN: "tok", FEISHU_WEBHOOK: "https://hook.test/alert" },
      {
        now: fixedNow,
        fetchImpl: makeMockFetch(
          { commitSha: "old", radarContentSha256: "h_old" },
          { updatedDate: "2026-11-28", contentSha256: "h_old", sourcesStatus: { gdacs: { ok: true, staleFallback: false } } },
          c3
        ),
      }
    );
    assert.equal(wdStale.status, "stale_or_unverified");
    assert.equal(wdStale.catchupDispatched, true);
    assert.equal(c3.dispatches, 1);
    assert.equal(c3.alerts, 1);

    console.log("PASS V31-01: Cloudflare Cron Dispatcher & 08:00 full-chain watchdog drills verified");
    console.log("\n✅ ALL V3.1 PART 0B DATA PUBLISH, FRESHNESS & NOTIFICATION RELIABILITY GATES PASSED!");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error("V3.1 0B VERIFICATION FAILED:", err);
  process.exit(1);
});
