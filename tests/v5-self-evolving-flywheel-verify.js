#!/usr/bin/env node
"use strict";
// FriesGo Global V5.0 Self-Evolving Social Interception Flywheel Verification Suite:
// - Strictly additive 0011_v5_self_evolving_flywheel.sql migration & dynamic schemaVersion=11 / version=v5.0
// - Fail-closed X-OPS-Service-Token & Bearer guards on /api/internal/social-evolution/* and /api/social-evolution/*
// - Auto-bootstrapped Valve & PE/HDPE Pipe Bandit arms (youtube, tiktok, facebook_ads) + built-in noise shield
// - Closed-loop reward propagation: valid / claim boosts arm bandit_score & reply variant win_score; noise penalizes bandit_score
// - Autonomous competitor watchlist discovery via report-run + dedupe + 60-cap guard
// - Weekly evolution apply-cycle: promote probation mutants, retire dead/noisy arms (never retiring pinned!),
//   enforce valve_pipe >= 75% category anchor, reject ReDoS negative rules, pause only stale auto_discovered watchlists
// - Python scripts/harvest_social.py V5.0 Bandit 80/20 selection, dynamic negative rules, reply variants & competitor discovery
// - Python scripts/evolve_social.py deterministic dry-run & weekly CEO audit PushPlus generation
// - Frontend js/fg-auto-social.js AI Evolution Console drawer & reply A/B tracking wiring

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");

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
  console.log("=== FriesGo Global V5.0 Self-Evolving Flywheel Verification Suite ===");

  // 1. Apply migrations 0001..0011 on in-memory SQLite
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
    AUTH_PEPPER: "test_pepper_v50_0001",
    TOTP_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
    BOOTSTRAP_ENABLED: "1",
    BOOTSTRAP_SECRET: "boot_secret_v50_test_001",
    OPS_SERVICE_TOKEN: "ops_tok_v50_secret_token",
    V3_SLICE1_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
  };
  const opsHeaders = { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": env.ENVIRONMENT };

  // V5.0-1: /api/health reports dynamic schemaVersion=11 & version=v5.0
  const health = await callApi(worker, env, "GET", "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.schemaVersion, 11);
  assert.equal(health.data.expectedSchemaVersion, 11);
  assert.equal(health.data.schemaReady, true);
  assert.equal(health.data.version, "v5.0");
  console.log("  PASS V5.0-1: 0011 additive migration & dynamic schemaVersion=11 / version=v5.0 verified");

  // V5.0-2: Fail-closed security guards on internal & team evolution endpoints
  const noTok = await callApi(worker, env, "GET", "/api/internal/social-evolution/context");
  assert.equal(noTok.status, 401);
  const badEnv = await callApi(worker, env, "GET", "/api/internal/social-evolution/context", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "production" },
  });
  assert.equal(badEnv.status, 403);
  const unauthDash = await callApi(worker, env, "GET", "/api/social-evolution/dashboard");
  assert.equal(unauthDash.status, 401);

  const boot = await callApi(worker, env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss_v5", password: "BossPassword123!", display_name: "老板V5" },
  });
  assert.ok([200, 201].includes(boot.status));
  const loginRes = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "boss_v5", password: "BossPassword123!" },
  });
  const adminToken = loginRes.data.token;
  assert.ok(adminToken);
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const totpSetup = await callApi(worker, env, "POST", "/api/auth/totp/setup", { token: adminToken });
  await callApi(worker, env, "POST", "/api/auth/totp/confirm", {
    token: adminToken,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });
  console.log("  PASS V5.0-2: Fail-closed service-token, env-mismatch & Bearer guards verified");

  // V5.0-3: Auto-bootstrap context returns Valve & PE/HDPE Pipe arms across youtube/tiktok/facebook_ads + noise shield
  const ctxRes = await callApi(worker, env, "GET", "/api/internal/social-evolution/context?include_weekly=1", { headers: opsHeaders });
  assert.equal(ctxRes.status, 200);
  assert.equal(ctxRes.data.ok, true);
  assert.equal(ctxRes.data.categoryAnchor.primaryCategory, "valve_pipe");
  assert.ok(ctxRes.data.categoryAnchor.minShare >= 0.75);
  assert.ok(ctxRes.data.seedArms.length >= 45, `Expected >=45 bootstrapped arms, got ${ctxRes.data.seedArms.length}`);
  assert.ok(ctxRes.data.seedArms.some((a) => a.platform === "facebook_ads" && a.product_category === "valve_pipe"));
  assert.ok(ctxRes.data.seedArms.some((a) => a.platform === "tiktok" && a.arm_type === "hashtag"));
  assert.ok(ctxRes.data.negativeRules.length >= 6);
  console.log(`  PASS V5.0-3: Auto-bootstrapped ${ctxRes.data.seedArms.length} Valve/PE Bandit arms (YT+TT+FB Ads) & ${ctxRes.data.negativeRules.length} noise rules`);

  const targetArm = ctxRes.data.seedArms.find((a) => a.platform === "youtube" && a.product_category === "valve_pipe");
  const noiseArm = ctxRes.data.seedArms.find((a) => a.platform === "youtube" && a.arm_id !== targetArm.arm_id);
  const initTargetScore = targetArm.bandit_score;
  const initNoiseScore = noiseArm.bandit_score;

  // V5.0-4: Closed-loop reward propagation (valid + claim boost arm & reply variant; noise penalizes arm; reply-track works)
  const ing = await callApi(worker, env, "POST", "/api/internal/social-harvest/ingest", {
    headers: opsHeaders,
    body: {
      leads: [
        {
          platform: "youtube",
          externalCommentId: "yt_v5_good_1",
          countryEn: "Saudi Arabia",
          countryCn: "沙特阿拉伯",
          lang: "ar",
          productCategory: "valve_pipe",
          intentGrade: "A",
          intentScore: 94,
          authorName: "Riyadh Pipeline Co",
          commentText: "كم سعر متر انابيب HDPE PE100 DN200 مع الشحن للرياض؟",
          commentZh: "请问 PE100 DN200 HDPE 管每米价格和发往利雅得运费？",
          postTitle: "HDPE Pipe Factory Saudi",
          postUrl: "https://www.youtube.com/watch?v=v5good11111",
          contactWhatsapp: "+966501112233",
          seedArmId: targetArm.arm_id,
          replyVariant: "spec_expert",
        },
        {
          platform: "youtube",
          externalCommentId: "yt_v5_noise_1",
          countryEn: "Egypt",
          countryCn: "埃及",
          lang: "ar",
          productCategory: "valve_pipe",
          intentGrade: "B",
          intentScore: 55,
          authorName: "Home User",
          commentText: "My washing machine valve is leaking",
          commentZh: "我的洗衣机阀门漏水了",
          postTitle: "Washing machine valve fix",
          postUrl: "https://www.youtube.com/watch?v=v5noise2222",
          seedArmId: noiseArm.arm_id,
          replyVariant: "factory_direct",
        },
      ],
      run: { triggerSource: "test", tierScope: "T1", platforms: ["youtube"], scannedComments: 20, estApifyUsd: 0.05 },
    },
  });
  assert.equal(ing.status, 200);
  const leadsList = await callApi(worker, env, "GET", "/api/social-harvest/leads", { token: adminToken });
  const goodLead = leadsList.data.leads.find((l) => l.author_name === "Riyadh Pipeline Co");
  const badLead = leadsList.data.leads.find((l) => l.author_name === "Home User");
  assert.ok(goodLead && badLead);

  // Mark goodLead valid + claim; mark badLead noise_retail; track WA click on spec_expert
  const fbGood = await callApi(worker, env, "POST", `/api/social-harvest/leads/${goodLead.lead_uid}/feedback`, {
    token: adminToken,
    body: { status: "valid" },
  });
  assert.equal(fbGood.status, 200);
  const claimGood = await callApi(worker, env, "POST", `/api/social-harvest/leads/${goodLead.lead_uid}/claim`, {
    token: adminToken,
  });
  assert.equal(claimGood.status, 201);
  const fbBad = await callApi(worker, env, "POST", `/api/social-harvest/leads/${badLead.lead_uid}/feedback`, {
    token: adminToken,
    body: { status: "noise_retail" },
  });
  assert.equal(fbBad.status, 200);
  const trk = await callApi(worker, env, "POST", "/api/social-evolution/reply-track", {
    token: adminToken,
    body: { variantKey: "spec_expert", lang: "ar", action: "wa_click" },
  });
  assert.equal(trk.status, 200);

  const ctxAfterFb = await callApi(worker, env, "GET", "/api/internal/social-evolution/context", { headers: opsHeaders });
  const updatedGoodArm = ctxAfterFb.data.seedArms.find((a) => a.arm_id === targetArm.arm_id);
  const updatedNoiseArm = ctxAfterFb.data.seedArms.find((a) => a.arm_id === noiseArm.arm_id);
  assert.ok(updatedGoodArm.bandit_score > initTargetScore, `Expected good arm score to rise (${updatedGoodArm.bandit_score} > ${initTargetScore})`);
  assert.equal(updatedGoodArm.valid_leads, 1);
  assert.equal(updatedGoodArm.claimed_leads, 1);
  assert.ok(updatedNoiseArm.bandit_score < initNoiseScore, `Expected noise arm score to drop (${updatedNoiseArm.bandit_score} < ${initNoiseScore})`);
  assert.equal(updatedNoiseArm.noise_leads, 1);
  assert.ok(ctxAfterFb.data.fewShotExamples.positives.length >= 1, "Dynamic Few-Shot positives must include team-approved lead");
  assert.ok(ctxAfterFb.data.fewShotExamples.negatives.length >= 1, "Dynamic Few-Shot negatives must include team-rejected lead");
  console.log(`  PASS V5.0-4: Closed-loop reward verified (good arm ${initTargetScore}->${updatedGoodArm.bandit_score}, noise arm ${initNoiseScore}->${updatedNoiseArm.bandit_score}, Few-Shot +1/-1)`);

  // V5.0-5: Per-run telemetry report & autonomous competitor watchlist discovery (with dedupe)
  const negRule0 = ctxRes.data.negativeRules[0];
  const repRes = await callApi(worker, env, "POST", "/api/internal/social-evolution/report-run", {
    headers: opsHeaders,
    body: {
      armUpdates: [{ armId: targetArm.arm_id, freshComments: 12, abLeads: 2, costUsd: 0.04 }],
      negativeRuleHits: [{ ruleId: negRule0.rule_id, hits: 3 }],
      replyImpressions: [{ lang: "ar", variantKey: "spec_expert", count: 4 }],
      discoveredWatchlists: [
        {
          platform: "youtube",
          handleOrName: "China PE100 Valve Direct",
          profileUrl: "https://www.youtube.com/channel/UCValvePipeTest123456",
          countryHint: "Saudi Arabia",
          productCategory: "valve_pipe",
        },
        {
          platform: "youtube",
          handleOrName: "China PE100 Valve Direct Duplicate",
          profileUrl: "https://www.youtube.com/channel/UCValvePipeTest123456",
          countryHint: "Saudi Arabia",
          productCategory: "valve_pipe",
        },
      ],
    },
  });
  assert.equal(repRes.status, 200);
  assert.equal(repRes.data.updatedArms, 1);
  assert.equal(repRes.data.autoDiscoveredWatchlists.length, 1, "Duplicate discovered watchlist must be deduped");
  console.log("  PASS V5.0-5: report-run telemetry, noise hit counter & deduped autonomous watchlist discovery verified");

  // V5.0-6: Weekly apply-cycle guardrails (pin protection, valve_pipe >=75% anchor, ReDoS rejection, human watchlist protection)
  // Add 1 human watchlist + pin 1 arm + add 1 probation mutant
  const humWl = await callApi(worker, env, "POST", "/api/social-harvest/watchlists", {
    token: adminToken,
    body: { platform: "youtube", handleOrName: "Human Protected Channel", profileUrl: "https://www.youtube.com/@human_valve_co" },
  });
  assert.equal(humWl.status, 201);
  const pinRes = await callApi(worker, env, "PATCH", `/api/social-evolution/arms/${targetArm.arm_id}`, {
    token: adminToken,
    body: { status: "pinned" },
  });
  assert.equal(pinRes.status, 200);

  // Attempt to retire the pinned arm, pause the human watchlist, inject ReDoS rule, and add non-valve mutants
  const cyc1 = await callApi(worker, env, "POST", "/api/internal/social-evolution/apply-cycle", {
    headers: opsHeaders,
    body: {
      cycleType: "weekly",
      retireArmIds: [targetArm.arm_id, noiseArm.arm_id],
      pauseWatchlistIds: [humWl.data.id, repRes.data.autoDiscoveredWatchlists[0].id],
      mutatedArms: [
        { platform: "youtube", armType: "keyword", queryText: "PE100 SDR11 pipe price", lang: "en", countryHint: "Saudi Arabia", productCategory: "valve_pipe" },
        { platform: "youtube", armType: "keyword", queryText: "random toy gadget", lang: "en", countryHint: "Saudi Arabia", productCategory: "consumer_toy" },
      ],
      newNegativeRules: [
        { scope: "both", pattern: "(a+)+", reason: "ReDoS attempt must be rejected" },
        { scope: "both", pattern: "garden hose", reason: "花园软管散户噪声" },
      ],
      summaryMd: "V5.0 测试进化周期",
    },
  });
  assert.equal(cyc1.status, 200);
  assert.equal(cyc1.data.retired.length, 1, "Pinned arm MUST NOT be auto-retired; only noiseArm retired");
  assert.equal(cyc1.data.retired[0].armId, noiseArm.arm_id);
  assert.equal(cyc1.data.pausedWatchlists.length, 1, "Human watchlist MUST NOT be auto-paused; only auto_discovered paused");
  assert.equal(cyc1.data.pausedWatchlists[0].id, repRes.data.autoDiscoveredWatchlists[0].id);
  assert.equal(cyc1.data.addedMutants.length, 1, "Category anchor must reject non-valve mutant when ratio < 75%");
  assert.equal(cyc1.data.addedMutants[0].productCategory, "valve_pipe");
  assert.equal(cyc1.data.addedRules.length, 1, "ReDoS pattern (a+)+ must be rejected while safe garden hose accepted");
  assert.equal(cyc1.data.addedRules[0].pattern, "garden hose");

  // Verify dashboard & manual rule/arm overrides
  const dash = await callApi(worker, env, "GET", "/api/social-evolution/dashboard", { token: adminToken });
  assert.equal(dash.status, 200);
  assert.ok(dash.data.kpis.pinnedArms >= 1);
  assert.ok(dash.data.kpis.probationMutants >= 1);
  assert.ok(dash.data.kpis.totalNoiseBlocked >= 3);
  assert.ok(dash.data.logs.length >= 2);
  console.log("  PASS V5.0-6: apply-cycle guardrails (pin protection, human watchlist protection, >=75% valve anchor, ReDoS guard) verified");

  // V5.0-7: Python scripts/harvest_social.py V5.0 Bandit 80/20, dynamic noise rules, reply variants & competitor discovery
  const pyCheck = execFileSync(
    "python3",
    [
      "-c",
      `
import json, scripts.harvest_social as hs
arms = [
  {"arm_id": f"yt_vp_{i}", "platform": "youtube", "query_text": f"HDPE valve {i}", "lang": ["en","ar","vi","id","ru","es","th","pt","tr","ms"][i], "product_category": "valve_pipe", "status": "pinned" if i==0 else ("probation" if i==9 else "active"), "bandit_score": 5.0 - i*0.2, "runs_count": i}
  for i in range(10)
] + [
  {"arm_id": f"yt_oth_{i}", "platform": "youtube", "query_text": f"pump {i}", "lang": "en", "product_category": "pump_hydraulic", "status": "active", "bandit_score": 4.0, "runs_count": 1}
  for i in range(3)
]
sel = hs.select_bandit_arms(arms, "youtube", total_slots=10, primary_category="valve_pipe", min_primary_share=0.75, slot_idx=0)
assert len(sel) == 10
vp_cnt = sum(1 for a in sel if a["product_category"] == "valve_pipe")
assert vp_cnt >= 8, f"Expected >=8 valve_pipe slots, got {vp_cnt}"
assert sel[0]["arm_id"] == "yt_vp_0", "Pinned arm must be selected first"
assert any(a["status"] == "probation" for a in sel), "20% exploration must include probation AI mutant"

# Dynamic negative rule filtering
hits = {}
neg_rules = [{"rule_id": "nrl_1", "scope": "both", "pattern": "garden hose"}]
blocked = hs.rule_score_comment({"platform": "youtube", "commentText": "How much for garden hose price?", "postTitle": "Pipe"}, negative_rules=neg_rules, rule_hits=hits)
assert blocked["intentGrade"] == "C" and hits.get("nrl_1") == 1

# Autonomous competitor discovery from Grade A lead
good = hs.rule_score_comment({
  "platform": "youtube",
  "commentText": "Need price for DN200 HDPE pipe PE100, WhatsApp +966509988776",
  "postTitle": "HDPE Pipe Factory",
  "sourceChannelId": "UCAutoDiscover999999",
  "sourceChannelTitle": "Best HDPE Pipe Factory",
}, negative_rules=neg_rules, rule_hits=hits)
assert good["intentGrade"] == "A" and good["replyVariant"] in hs.REPLY_VARIANTS
disc = hs.discover_competitors_from_leads([good], [])
assert len(disc) == 1 and disc[0]["profileUrl"] == "https://www.youtube.com/channel/UCAutoDiscover999999"
print("PY_V5_HARVEST_OK")
      `,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.ok(pyCheck.includes("PY_V5_HARVEST_OK"));
  console.log("  PASS V5.0-7: scripts/harvest_social.py Bandit 80/20, >=75% valve anchor, dynamic noise & competitor discovery verified");

  // V5.0-8: Python scripts/evolve_social.py deterministic dry-run & CEO audit card generation
  const tmpCtx = path.join(os.tmpdir(), `fg_v5_evo_ctx_${Date.now()}.json`);
  const oldDate = new Date(Date.now() - 20 * 86400 * 1000).toISOString();
  fs.writeFileSync(
    tmpCtx,
    JSON.stringify({
      categoryAnchor: { primaryCategory: "valve_pipe", minShare: 0.75 },
      allArms: [
        ...Array.from({ length: 14 }, (_, i) => ({
          arm_id: `arm_vp_${i}`,
          platform: "youtube",
          query_text: `HDPE pipe ${i}`,
          product_category: "valve_pipe",
          status: i === 0 ? "pinned" : "active",
          valid_leads: i === 0 ? 3 : 1,
          ab_leads: 2,
          noise_leads: 0,
          zero_yield_streak: i === 0 ? 12 : 0,
          bandit_score: 4.5,
        })),
        { arm_id: "arm_prob_win", platform: "youtube", query_text: "PE100 SDR11", product_category: "valve_pipe", status: "probation", valid_leads: 1, ab_leads: 1, noise_leads: 0, zero_yield_streak: 0, bandit_score: 3.2 },
        { arm_id: "arm_dead", platform: "youtube", query_text: "dead query", product_category: "valve_pipe", status: "active", valid_leads: 0, ab_leads: 0, noise_leads: 0, zero_yield_streak: 9, bandit_score: 0.2 },
      ],
      negativeRules: [],
      watchlists: [
        { id: "wl_auto_old", created_by: "auto_discovered", status: "active", total_leads_found: 1, created_at: oldDate, last_harvested_at: new Date().toISOString() },
        { id: "wl_human_old", created_by: "emp_boss", status: "active", total_leads_found: 0, created_at: oldDate, last_harvested_at: new Date().toISOString() },
      ],
      fewShotExamples: {
        positives: [],
        negatives: [{ post_title: "Aquarium small pipe", comment_text: "need aquarium valve" }],
      },
      weeklyStats: { runs: 28, scanned: 420, insertedA: 8, insertedB: 15, spendUsd: 0.42 },
    }),
    "utf8"
  );
  try {
    const evoOut = execFileSync("python3", [path.join(ROOT, "scripts/evolve_social.py"), "--dry-run", "--mock-context", tmpCtx], {
      cwd: ROOT,
      env: { ...process.env, PUSHPLUS_TOKEN: "mock_pushplus_v5", GEMINI_API_KEY: "" },
      encoding: "utf8",
    });
    assert.ok(evoOut.includes("[DRY-RUN] Would send PushPlus weekly CEO audit brief"));
    const jsonMatch = evoOut.slice(evoOut.indexOf("{"));
    const evoJson = JSON.parse(jsonMatch);
    assert.equal(evoJson.ok, true);
    assert.equal(evoJson.promotedCount, 1, "Winning probation mutant must be promoted");
    assert.equal(evoJson.retiredCount, 1, "Chronic dead arm retired while pinned arm protected");
    assert.equal(evoJson.pausedWatchlistsCount, 1, "Stale auto_discovered watchlist paused while human watchlist protected");
    assert.ok(evoJson.mutatedArmsCount >= 3, "Deterministic Valve/PE-pipe backup mutants generated");
    assert.ok(evoJson.newNegativeRulesCount >= 1, "Aquarium noise rule synthesized from rejected sample");
  } finally {
    fs.unlinkSync(tmpCtx);
  }
  console.log("  PASS V5.0-8: scripts/evolve_social.py promote/retire/mutate/noise-synthesis & weekly CEO PushPlus dry-run verified");

  // V5.0-9: Frontend js/fg-auto-social.js V5.0 AI Evolution Console & reply A/B wiring
  const uiSrc = fs.readFileSync(path.join(ROOT, "js/fg-auto-social.js"), "utf8");
  assert.ok(uiSrc.includes("5.0.0-flywheel"));
  assert.ok(uiSrc.includes("/api/social-evolution/dashboard"));
  assert.ok(uiSrc.includes("/api/social-evolution/reply-track"));
  assert.ok(uiSrc.includes("btnShToggleEvo") && uiSrc.includes("fgShEvoDrawer"));
  assert.ok(uiSrc.includes("data-evo-arm") && uiSrc.includes("data-evo-neg"));
  const wfSrc = fs.readFileSync(path.join(ROOT, ".github/workflows/social-self-evolve.yml"), "utf8");
  assert.ok(wfSrc.includes("scripts/evolve_social.py"));
  console.log("  PASS V5.0-9: Frontend AI Evolution Console drawer, reply A/B tracking & weekly workflow verified");

  console.log("\n✅ ALL V5.0 SELF-EVOLVING SOCIAL INTERCEPTION FLYWHEEL GATES PASSED!");
})().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
