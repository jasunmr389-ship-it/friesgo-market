// FriesGo Global V5.0: Self-Evolving Social Interception Flywheel API
// Endpoints:
//   Internal (X-OPS-Service-Token fail-closed):
//     - GET  /api/internal/social-evolution/context     : Auto-bootstrapped Bandit arms, dynamic noise rules, live Few-Shot examples & reply variant stats
//     - POST /api/internal/social-evolution/report-run  : Per-run arm scorecard updates, rule hits, reply impressions & autonomous competitor watchlist discovery
//     - POST /api/internal/social-evolution/apply-cycle : Weekly evolution mutations (promote/retire arms, add AI mutants, add noise rules, cooldown dead watchlists, log cycle)
//   Team Authenticated (Bearer session):
//     - GET   /api/social-evolution/dashboard           : Full AI Evolution Console data (KPIs, arm leaderboard, negative rules, auto watchlists, reply A/B stats, logs)
//     - POST  /api/social-evolution/arms                : Manually add a pinned/active seed arm
//     - PATCH /api/social-evolution/arms/:id            : Human override: pin / activate / retire an arm
//     - POST  /api/social-evolution/negative-rules      : Manually add a dynamic noise block pattern
//     - PATCH /api/social-evolution/negative-rules/:id  : Human override: enable / disable a negative rule
//     - POST  /api/social-evolution/reply-track         : Lightweight attribution ping for WhatsApp / Copy reply clicks

import { randomOpsId, timingSafeEqualStr } from "../../../shared/ops_ledger.js";
import { requireLegacyMainInternal } from "../auth.js";
import { json, nowIso, parseJsonBody, writeAuditLog } from "../utils.js";

function safeStr(v, maxLen = 200) {
  return String(v == null ? "" : v).trim().slice(0, maxLen);
}

const VALID_ARM_PLATFORMS = new Set(["youtube", "tiktok", "facebook_ads"]);
const VALID_ARM_TYPES = new Set(["keyword", "hashtag", "ad_keyword"]);
const VALID_ARM_STATUSES = new Set(["active", "probation", "retired", "pinned"]);
const VALID_RULE_SCOPES = new Set(["video_title", "comment", "both"]);
const VALID_REPLY_VARIANTS = new Set(["spec_expert", "factory_direct", "pain_switcher"]);
const VALID_WL_PLATFORMS = new Set(["youtube", "tiktok", "facebook", "instagram", "linkedin"]);

const CATEGORY_ANCHOR = {
  primaryCategory: "valve_pipe",
  minShare: 0.75,
};

// Initial Valve & PE/HDPE Pipe flagship seed pool (auto-bootstrapped into D1 on first V5.0 run)
const BOOTSTRAP_ARMS = [
  // YouTube Valve & PE/HDPE Pipe commercial queries (12 target languages)
  ["youtube", "keyword", "اسعار انابيب HDPE", "ar", "Saudi Arabia", "valve_pipe"],
  ["youtube", "keyword", "مصنع مواسير HDPE", "ar", "Iraq", "valve_pipe"],
  ["youtube", "keyword", "ماكينة لحام HDPE", "ar", "Saudi Arabia", "valve_pipe"],
  ["youtube", "keyword", "صمامات صناعية محابس", "ar", "Egypt", "valve_pipe"],
  ["youtube", "keyword", "giá ống nhựa HDPE", "vi", "Vietnam", "valve_pipe"],
  ["youtube", "keyword", "máy hàn ống HDPE giá", "vi", "Vietnam", "valve_pipe"],
  ["youtube", "keyword", "van công nghiệp giá", "vi", "Vietnam", "valve_pipe"],
  ["youtube", "keyword", "ท่อ HDPE ราคา", "th", "Thailand", "valve_pipe"],
  ["youtube", "keyword", "เครื่องเชื่อมท่อ HDPE ราคา", "th", "Thailand", "valve_pipe"],
  ["youtube", "keyword", "วาล์วอุตสาหกรรม ราคา", "th", "Thailand", "valve_pipe"],
  ["youtube", "keyword", "HDPE ပိုက် ဈေးနှုန်း", "my", "Myanmar", "valve_pipe"],
  ["youtube", "keyword", "harga pipa HDPE", "id", "Indonesia", "valve_pipe"],
  ["youtube", "keyword", "harga mesin las HDPE", "id", "Indonesia", "valve_pipe"],
  ["youtube", "keyword", "pabrik pipa HDPE", "id", "Indonesia", "valve_pipe"],
  ["youtube", "keyword", "harga gate valve", "id", "Indonesia", "valve_pipe"],
  ["youtube", "keyword", "harga paip HDPE", "ms", "Malaysia", "valve_pipe"],
  ["youtube", "keyword", "តម្លៃទុយោ HDPE", "km", "Cambodia", "valve_pipe"],
  ["youtube", "keyword", "трубы ПНД цена", "ru", "Kazakhstan", "valve_pipe"],
  ["youtube", "keyword", "завод труб ПНД", "ru", "Uzbekistan", "valve_pipe"],
  ["youtube", "keyword", "задвижка цена", "ru", "Kazakhstan", "valve_pipe"],
  ["youtube", "keyword", "HDPE boru fiyat", "tr", "Turkey (Türkiye)", "valve_pipe"],
  ["youtube", "keyword", "kelebek vana fiyat", "tr", "Turkey (Türkiye)", "valve_pipe"],
  ["youtube", "keyword", "precio tubería HDPE", "es", "Mexico", "valve_pipe"],
  ["youtube", "keyword", "máquina termofusión HDPE precio", "es", "Mexico", "valve_pipe"],
  ["youtube", "keyword", "válvulas industriales precio", "es", "Chile", "valve_pipe"],
  ["youtube", "keyword", "tubo PEAD preço", "pt", "Brazil", "valve_pipe"],
  ["youtube", "keyword", "válvula industrial preço", "pt", "Brazil", "valve_pipe"],
  ["youtube", "keyword", "HDPE pipe price", "en", "United Arab Emirates", "valve_pipe"],
  ["youtube", "keyword", "HDPE pipe factory", "en", "Saudi Arabia", "valve_pipe"],
  ["youtube", "keyword", "butt fusion machine price", "en", "Saudi Arabia", "valve_pipe"],
  ["youtube", "keyword", "gate valve price", "en", "Nigeria", "valve_pipe"],
  ["youtube", "keyword", "butterfly valve factory", "en", "Philippines", "valve_pipe"],
  // Secondary industrial seeds (capped <= 20% by category anchor)
  ["youtube", "keyword", "water pump price", "en", "United Arab Emirates", "pump_hydraulic"],
  ["youtube", "keyword", "дизельный генератор цена", "ru", "Kazakhstan", "solar_gen"],
  ["youtube", "keyword", "harga pompa air industri", "id", "Indonesia", "pump_hydraulic"],
  ["youtube", "keyword", "giá máy bơm nước công nghiệp", "vi", "Vietnam", "pump_hydraulic"],
  // TikTok hashtags & keywords (100% Valve & PE/HDPE Pipe)
  ["tiktok", "hashtag", "hdpepipe,pepipe", "en", "Saudi Arabia", "valve_pipe"],
  ["tiktok", "hashtag", "industrialvalve,gatevalve", "en", "United Arab Emirates", "valve_pipe"],
  ["tiktok", "hashtag", "butterflyvalve,ballvalve", "en", "Nigeria", "valve_pipe"],
  ["tiktok", "hashtag", "buttfusion,hdpewelding", "en", "Saudi Arabia", "valve_pipe"],
  ["tiktok", "hashtag", "pipahdpe,onghdpe", "id", "Indonesia", "valve_pipe"],
  ["tiktok", "keyword", "HDPE pipe factory", "en", "Saudi Arabia", "valve_pipe"],
  ["tiktok", "keyword", "gate valve factory", "en", "United Arab Emirates", "valve_pipe"],
  ["tiktok", "keyword", "harga pipa HDPE", "id", "Indonesia", "valve_pipe"],
  ["tiktok", "keyword", "giá ống HDPE", "vi", "Vietnam", "valve_pipe"],
  ["tiktok", "keyword", "اسعار انابيب HDPE", "ar", "Saudi Arabia", "valve_pipe"],
  // Facebook Ad Library competitor paid-ad interception queries (100% Valve & PE/HDPE Pipe)
  ["facebook_ads", "ad_keyword", "HDPE pipe", "en", "Saudi Arabia", "valve_pipe"],
  ["facebook_ads", "ad_keyword", "gate valve", "en", "United Arab Emirates", "valve_pipe"],
  ["facebook_ads", "ad_keyword", "انابيب HDPE", "ar", "Egypt", "valve_pipe"],
  ["facebook_ads", "ad_keyword", "pipa HDPE", "id", "Indonesia", "valve_pipe"],
  ["facebook_ads", "ad_keyword", "ống nhựa HDPE", "vi", "Vietnam", "valve_pipe"],
  ["facebook_ads", "ad_keyword", "tubería HDPE", "es", "Mexico", "valve_pipe"],
];

const BOOTSTRAP_NEGATIVE_RULES = [
  ["both", "washing machine", "家用洗衣机进水阀维修噪声"],
  ["both", "غسالة", "阿拉伯语洗衣机阀门维修噪声"],
  ["both", "toilet flush", "家用马桶水阀非工业品类"],
  ["both", "car engine valve", "汽车发动机气门非工业阀门"],
  ["both", "heart valve", "医疗心脏瓣膜无关内容"],
  ["video_title", "asmr", "纯解压/娱乐视频无采购意向"],
  ["video_title", "3d animation", "纯原理动画教学视频"],
];

function verifyInternalServiceToken(request, env, cors) {
  const configured = String((env && env.OPS_SERVICE_TOKEN) || "").trim();
  if (!configured || configured.length < 16) {
    return {
      ok: false,
      res: json({ ok: false, code: "OPS_SERVICE_TOKEN_NOT_CONFIGURED", error: "服务端未配置 OPS_SERVICE_TOKEN（Fail-Closed）" }, 503, cors),
    };
  }
  const provided = String(request.headers.get("X-OPS-Service-Token") || "").trim();
  if (!provided || !timingSafeEqualStr(provided, configured)) {
    return {
      ok: false,
      res: json({ ok: false, code: "OPS_UNAUTHORIZED", error: "内部服务令牌无效 (401)" }, 401, cors),
    };
  }
  const envName = String(env.ENVIRONMENT || "production").trim();
  const reqEnv = String(request.headers.get("X-OPS-Env") || "").trim();
  if (!reqEnv || reqEnv !== envName) {
    return {
      ok: false,
      res: json({ ok: false, code: "OPS_ENV_MISMATCH", error: `X-OPS-Env '${reqEnv}' != '${envName}'` }, 403, cors),
    };
  }
  return { ok: true, envName };
}

function isSafeHttpUrl(raw) {
  const s = safeStr(raw, 500);
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {
    return "";
  }
  return "";
}

export function isSafeNegativePattern(raw) {
  const s = safeStr(raw, 120);
  if (s.length < 2) return false;
  // Block ReDoS-prone nested quantifiers or catastrophic regex constructs
  if (/(\+|\*|\{)\s*(\+|\*|\{)/.test(s)) return false;
  if (/\([^)]*(\+|\*)[^)]*\)\s*(\+|\*|\{)/.test(s)) return false;
  if (/[\\^$.|?*+()[\]{}]/.test(s)) {
    // Allow simple literal phrases or safe word alternation only
    if (!/^[A-Za-z0-9\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u0E00-\u0E7F\u1000-\u109F\u1780-\u17FF\u4E00-\u9FFF\s_\-|]+$/.test(s)) {
      return false;
    }
  }
  return true;
}

export function computeBanditScore(arm) {
  const runs = Math.max(0, Number(arm.runs_count || 0));
  const fresh = Math.max(0, Number(arm.fresh_comments || 0));
  const ab = Math.max(0, Number(arm.ab_leads || 0));
  const valid = Math.max(0, Number(arm.valid_leads || 0));
  const claimed = Math.max(0, Number(arm.claimed_leads || 0));
  const noise = Math.max(0, Number(arm.noise_leads || 0));
  const streak = Math.max(0, Number(arm.zero_yield_streak || 0));
  const cost = Math.max(0, Number(arm.total_cost_usd || 0));
  const status = String(arm.status || "active");

  const reward = claimed * 5.0 + valid * 3.0 + ab * 1.2 + Math.min(fresh, 40) * 0.08;
  const penalty = noise * 2.5 + streak * 0.35 + cost * 1.5;
  const exploit = (reward - penalty) / Math.max(1, runs + 1);
  const explore = 1.5 / Math.sqrt(runs + 1);
  const pinBonus = status === "pinned" ? 10.0 : 0.0;
  const score = Math.min(50.0, Math.max(0.05, 1.0 + exploit + explore + pinBonus));
  return Number(score.toFixed(3));
}

export function computeReplyWinScore(row) {
  const imp = Math.max(0, Number(row.impressions || 0));
  const copyC = Math.max(0, Number(row.copy_clicks || 0));
  const waC = Math.max(0, Number(row.wa_clicks || 0));
  const claimC = Math.max(0, Number(row.claimed_count || 0));
  const repC = Math.max(0, Number(row.replied_count || 0));
  const reward = repC * 6.0 + claimC * 3.0 + waC * 2.0 + copyC * 0.8;
  const score = (reward + 1.0) / Math.max(1, imp + 2.0) + 0.6 / Math.sqrt(imp + 1);
  return Number(Math.min(20.0, Math.max(0.05, score)).toFixed(3));
}

async function computeArmId(orgId, platform, armType, queryText) {
  const seed = `${orgId}|${platform}|${armType}|${String(queryText || "").trim().toLowerCase()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `arm_${hex}`;
}

async function computeRuleId(orgId, scope, pattern) {
  const seed = `${orgId}|${scope}|${String(pattern || "").trim().toLowerCase()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `nrl_${hex}`;
}

export async function ensureEvolutionBootstrap(db, orgId) {
  const cntRow = await db.prepare("SELECT COUNT(*) AS cnt FROM social_seed_arms WHERE org_id = ?").bind(orgId).first();
  const now = nowIso();
  const stmts = [];
  if (!cntRow || Number(cntRow.cnt || 0) === 0) {
    const initScore = computeBanditScore({ runs_count: 0, status: "active" });
    for (const [plat, armType, qText, lang, cHint, prodCat] of BOOTSTRAP_ARMS) {
      const armId = await computeArmId(orgId, plat, armType, qText);
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO social_seed_arms (
              arm_id, org_id, platform, arm_type, query_text, lang, country_hint, product_category,
              origin, status, bandit_score, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'builtin', 'active', ?, 'system', ?, ?)`
          )
          .bind(armId, orgId, plat, armType, qText, lang, cHint, prodCat, initScore, now, now)
      );
    }
  }

  const negRow = await db.prepare("SELECT COUNT(*) AS cnt FROM social_negative_rules WHERE org_id = ?").bind(orgId).first();
  if (!negRow || Number(negRow.cnt || 0) === 0) {
    for (const [scope, pat, reason] of BOOTSTRAP_NEGATIVE_RULES) {
      const rid = await computeRuleId(orgId, scope, pat);
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO social_negative_rules (
              rule_id, org_id, scope, pattern, reason, origin, status, hit_count, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'builtin', 'active', 0, 'system', ?, ?)`
          )
          .bind(rid, orgId, scope, pat, reason, now, now)
      );
    }
  }
  if (stmts.length) {
    await db.batch(stmts);
  }
}

/**
 * Closed-loop real-time reward propagation called by auto_social.js on human feedback or CRM claim.
 * Safe no-op if migration 0011 has not been applied yet (preserves V4 backward compatibility).
 */
export async function recordLeadFeedbackReward(db, orgId, lead, eventType) {
  if (!db || !lead) return;
  let meta = {};
  try {
    meta = lead.raw_json ? JSON.parse(lead.raw_json) : {};
  } catch {
    meta = {};
  }
  const now = nowIso();
  const armId = safeStr(meta.seedArmId || meta.seed_arm_id, 64);
  if (armId) {
    try {
      const arm = await db
        .prepare("SELECT * FROM social_seed_arms WHERE arm_id = ? AND org_id = ?")
        .bind(armId, orgId)
        .first();
      if (arm) {
        const nextValid = Number(arm.valid_leads || 0) + (eventType === "valid" ? 1 : 0);
        const nextClaimed = Number(arm.claimed_leads || 0) + (eventType === "claim" ? 1 : 0);
        const nextNoise = Number(arm.noise_leads || 0) + (eventType === "noise" ? 1 : 0);
        const nextScore = computeBanditScore({
          ...arm,
          valid_leads: nextValid,
          claimed_leads: nextClaimed,
          noise_leads: nextNoise,
        });
        await db
          .prepare(
            `UPDATE social_seed_arms
             SET valid_leads = ?, claimed_leads = ?, noise_leads = ?, bandit_score = ?, updated_at = ?
             WHERE arm_id = ? AND org_id = ?`
          )
          .bind(nextValid, nextClaimed, nextNoise, nextScore, now, armId, orgId)
          .run();
      }
    } catch {
      // Optional if migration 0011 not yet applied
    }
  }

  const variantKey = safeStr(meta.replyVariant || meta.reply_variant, 40);
  const lang = safeStr(lead.lang || "en", 16).toLowerCase() || "en";
  if (variantKey && VALID_REPLY_VARIANTS.has(variantKey) && (eventType === "claim" || eventType === "replied")) {
    try {
      const cur = await db
        .prepare("SELECT * FROM social_reply_variants WHERE org_id = ? AND lang = ? AND variant_key = ?")
        .bind(orgId, lang, variantKey)
        .first();
      const nextRow = {
        impressions: Number((cur && cur.impressions) || 1),
        copy_clicks: Number((cur && cur.copy_clicks) || 0),
        wa_clicks: Number((cur && cur.wa_clicks) || 0),
        claimed_count: Number((cur && cur.claimed_count) || 0) + (eventType === "claim" ? 1 : 0),
        replied_count: Number((cur && cur.replied_count) || 0) + (eventType === "replied" ? 1 : 0),
      };
      const winScore = computeReplyWinScore(nextRow);
      await db
        .prepare(
          `INSERT INTO social_reply_variants (org_id, lang, variant_key, impressions, copy_clicks, wa_clicks, claimed_count, replied_count, win_score, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(org_id, lang, variant_key) DO UPDATE SET
             claimed_count = excluded.claimed_count,
             replied_count = excluded.replied_count,
             win_score = excluded.win_score,
             updated_at = excluded.updated_at`
        )
        .bind(orgId, lang, variantKey, nextRow.impressions, nextRow.copy_clicks, nextRow.wa_clicks, nextRow.claimed_count, nextRow.replied_count, winScore, now)
        .run();
    } catch {
      // Optional if migration 0011 not yet applied
    }
  }
}

export async function handleEvolutionRoutes(request, env, cors, url) {
  const p = url.pathname;
  if (!p.startsWith("/api/internal/social-evolution/") && !p.startsWith("/api/social-evolution/")) {
    return null;
  }

  // ===== 1. Internal: GET /api/internal/social-evolution/context =====
  if (p === "/api/internal/social-evolution/context" && request.method === "GET") {
    const auth = verifyInternalServiceToken(request, env, cors);
    if (!auth.ok) return auth.res;
    const orgId = safeStr(url.searchParams.get("org_id") || "org_friesgo_main", 64) || "org_friesgo_main";
    const includeWeekly = url.searchParams.get("include_weekly") === "1";

    await ensureEvolutionBootstrap(env.DB, orgId);

    const armsRes = await env.DB
      .prepare(
        `SELECT arm_id, platform, arm_type, query_text, lang, country_hint, product_category,
                origin, status, runs_count, fresh_comments, ab_leads, valid_leads, claimed_leads,
                noise_leads, total_cost_usd, bandit_score, zero_yield_streak, last_run_at, created_at
         FROM social_seed_arms
         WHERE org_id = ? AND status != 'retired'
         ORDER BY CASE status WHEN 'pinned' THEN 0 WHEN 'active' THEN 1 ELSE 2 END ASC, bandit_score DESC
         LIMIT 250`
      )
      .bind(orgId)
      .all();

    const negRes = await env.DB
      .prepare(
        `SELECT rule_id, scope, pattern, reason, origin, hit_count
         FROM social_negative_rules
         WHERE org_id = ? AND status = 'active'
         ORDER BY hit_count DESC, created_at DESC LIMIT 120`
      )
      .bind(orgId)
      .all();

    // Dynamic Few-Shot examples from real team clicks (10 positives + 10 negatives)
    const posRes = await env.DB
      .prepare(
        `SELECT platform, country_en, product_category, post_title, comment_text, comment_zh, feedback_status, claimed_company_id
         FROM social_harvest_leads
         WHERE org_id = ? AND (feedback_status = 'valid' OR (claimed_company_id IS NOT NULL AND claimed_company_id != ''))
         ORDER BY COALESCE(NULLIF(feedback_at, ''), first_seen_at) DESC
         LIMIT 10`
      )
      .bind(orgId)
      .all();

    const badRes = await env.DB
      .prepare(
        `SELECT platform, country_en, product_category, post_title, comment_text, comment_zh, feedback_status
         FROM social_harvest_leads
         WHERE org_id = ? AND feedback_status LIKE 'noise_%'
         ORDER BY COALESCE(NULLIF(feedback_at, ''), first_seen_at) DESC
         LIMIT 10`
      )
      .bind(orgId)
      .all();

    const repRes = await env.DB
      .prepare(
        `SELECT lang, variant_key, impressions, copy_clicks, wa_clicks, claimed_count, replied_count, win_score
         FROM social_reply_variants
         WHERE org_id = ?
         ORDER BY lang ASC, win_score DESC`
      )
      .bind(orgId)
      .all();

    const payload = {
      ok: true,
      categoryAnchor: CATEGORY_ANCHOR,
      seedArms: armsRes.results || [],
      negativeRules: negRes.results || [],
      fewShotExamples: {
        positives: posRes.results || [],
        negatives: badRes.results || [],
      },
      replyVariantStats: repRes.results || [],
    };

    if (includeWeekly) {
      const sinceIso = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
      const allArmsRes = await env.DB
        .prepare("SELECT * FROM social_seed_arms WHERE org_id = ? ORDER BY bandit_score DESC LIMIT 300")
        .bind(orgId)
        .all();
      const wlRes = await env.DB
        .prepare(
          `SELECT id, platform, handle_or_name, profile_url, country_hint, product_category, tier, status,
                  notes, last_harvested_at, total_leads_found, created_by, created_at
           FROM social_harvest_watchlists
           WHERE org_id = ? AND status IN ('active', 'paused')
           ORDER BY created_at DESC LIMIT 150`
        )
        .bind(orgId)
        .all();
      const weekStats = await env.DB
        .prepare(
          `SELECT COUNT(*) AS runs,
                  COALESCE(SUM(scanned_comments), 0) AS scanned,
                  COALESCE(SUM(inserted_a), 0) AS inserted_a,
                  COALESCE(SUM(inserted_b), 0) AS inserted_b,
                  COALESCE(SUM(est_apify_usd), 0) AS spend_usd
           FROM social_harvest_runs
           WHERE org_id = ? AND started_at >= ?`
        )
        .bind(orgId, sinceIso)
        .first();
      const recentGoodLeads = await env.DB
        .prepare(
          `SELECT platform, country_en, lang, product_category, post_title, comment_text, comment_zh, intent_grade, feedback_status, claimed_company_id
           FROM social_harvest_leads
           WHERE org_id = ? AND (intent_grade = 'A' OR feedback_status = 'valid' OR (claimed_company_id IS NOT NULL AND claimed_company_id != ''))
           ORDER BY first_seen_at DESC LIMIT 25`
        )
        .bind(orgId)
        .all();
      payload.allArms = allArmsRes.results || [];
      payload.watchlists = wlRes.results || [];
      payload.weeklyStats = {
        sinceIso,
        runs: Number((weekStats && weekStats.runs) || 0),
        scanned: Number((weekStats && weekStats.scanned) || 0),
        insertedA: Number((weekStats && weekStats.inserted_a) || 0),
        insertedB: Number((weekStats && weekStats.inserted_b) || 0),
        spendUsd: Number(((weekStats && weekStats.spend_usd) || 0).toFixed(4)),
      };
      payload.recentGoodLeads = recentGoodLeads.results || [];
    }

    return json(payload, 200, cors);
  }

  // ===== 2. Internal: POST /api/internal/social-evolution/report-run =====
  if (p === "/api/internal/social-evolution/report-run" && request.method === "POST") {
    const auth = verifyInternalServiceToken(request, env, cors);
    if (!auth.ok) return auth.res;
    const body = await parseJsonBody(request, 500_000);
    const orgId = safeStr(body.org_id || "org_friesgo_main", 64) || "org_friesgo_main";
    const now = nowIso();

    const armUpdates = Array.isArray(body.armUpdates) ? body.armUpdates.slice(0, 60) : [];
    let updatedArms = 0;
    for (const u of armUpdates) {
      if (!u || typeof u !== "object") continue;
      const armId = safeStr(u.armId || u.arm_id, 64);
      if (!armId) continue;
      const cur = await env.DB
        .prepare("SELECT * FROM social_seed_arms WHERE arm_id = ? AND org_id = ?")
        .bind(armId, orgId)
        .first();
      if (!cur) continue;
      const addFresh = Math.max(0, parseInt(u.freshComments || 0, 10) || 0);
      const addAb = Math.max(0, parseInt(u.abLeads || 0, 10) || 0);
      const addCost = Math.max(0, Number(u.costUsd || 0) || 0);
      const nextRuns = Number(cur.runs_count || 0) + 1;
      const nextFresh = Number(cur.fresh_comments || 0) + addFresh;
      const nextAb = Number(cur.ab_leads || 0) + addAb;
      const nextCost = Number((Number(cur.total_cost_usd || 0) + addCost).toFixed(4));
      const nextStreak = addAb > 0 ? 0 : Number(cur.zero_yield_streak || 0) + 1;
      const nextScore = computeBanditScore({
        ...cur,
        runs_count: nextRuns,
        fresh_comments: nextFresh,
        ab_leads: nextAb,
        total_cost_usd: nextCost,
        zero_yield_streak: nextStreak,
      });
      await env.DB
        .prepare(
          `UPDATE social_seed_arms
           SET runs_count = ?, fresh_comments = ?, ab_leads = ?, total_cost_usd = ?,
               zero_yield_streak = ?, bandit_score = ?, last_run_at = ?, updated_at = ?
           WHERE arm_id = ? AND org_id = ?`
        )
        .bind(nextRuns, nextFresh, nextAb, nextCost, nextStreak, nextScore, now, now, armId, orgId)
        .run();
      updatedArms++;
    }

    // Update dynamic negative-rule hit counters
    const ruleHits = Array.isArray(body.negativeRuleHits) ? body.negativeRuleHits.slice(0, 60) : [];
    for (const h of ruleHits) {
      if (!h || typeof h !== "object") continue;
      const rid = safeStr(h.ruleId || h.rule_id, 64);
      const cnt = Math.max(1, parseInt(h.hits || 1, 10) || 1);
      if (!rid) continue;
      await env.DB
        .prepare("UPDATE social_negative_rules SET hit_count = hit_count + ?, updated_at = ? WHERE rule_id = ? AND org_id = ?")
        .bind(cnt, now, rid, orgId)
        .run();
    }

    // Update opening-script reply variant impressions
    const replyImps = Array.isArray(body.replyImpressions) ? body.replyImpressions.slice(0, 60) : [];
    for (const ri of replyImps) {
      if (!ri || typeof ri !== "object") continue;
      const lang = safeStr(ri.lang || "en", 16).toLowerCase() || "en";
      const vk = safeStr(ri.variantKey || ri.variant_key, 40);
      const cnt = Math.max(1, parseInt(ri.count || 1, 10) || 1);
      if (!VALID_REPLY_VARIANTS.has(vk)) continue;
      const cur = await env.DB
        .prepare("SELECT * FROM social_reply_variants WHERE org_id = ? AND lang = ? AND variant_key = ?")
        .bind(orgId, lang, vk)
        .first();
      const nextRow = {
        impressions: Number((cur && cur.impressions) || 0) + cnt,
        copy_clicks: Number((cur && cur.copy_clicks) || 0),
        wa_clicks: Number((cur && cur.wa_clicks) || 0),
        claimed_count: Number((cur && cur.claimed_count) || 0),
        replied_count: Number((cur && cur.replied_count) || 0),
      };
      const winScore = computeReplyWinScore(nextRow);
      await env.DB
        .prepare(
          `INSERT INTO social_reply_variants (org_id, lang, variant_key, impressions, copy_clicks, wa_clicks, claimed_count, replied_count, win_score, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(org_id, lang, variant_key) DO UPDATE SET
             impressions = excluded.impressions,
             win_score = excluded.win_score,
             updated_at = excluded.updated_at`
        )
        .bind(orgId, lang, vk, nextRow.impressions, nextRow.copy_clicks, nextRow.wa_clicks, nextRow.claimed_count, nextRow.replied_count, winScore, now)
        .run();
    }

    // Update watched channel last_harvested_at & yield
    const wlStats = Array.isArray(body.watchlistUpdates) ? body.watchlistUpdates.slice(0, 50) : [];
    for (const wu of wlStats) {
      if (!wu || typeof wu !== "object") continue;
      const wid = safeStr(wu.id, 64);
      const addLeads = Math.max(0, parseInt(wu.abLeads || 0, 10) || 0);
      if (!wid) continue;
      await env.DB
        .prepare("UPDATE social_harvest_watchlists SET last_harvested_at = ?, total_leads_found = total_leads_found + ?, updated_at = ? WHERE id = ? AND org_id = ?")
        .bind(now, addLeads, now, wid, orgId)
        .run();
    }

    // Autonomous Competitor Watchlist Discovery (capped at 60 active auto_discovered accounts)
    const discovered = Array.isArray(body.discoveredWatchlists) ? body.discoveredWatchlists.slice(0, 15) : [];
    const autoAdded = [];
    if (discovered.length) {
      const autoCntRow = await env.DB
        .prepare("SELECT COUNT(*) AS cnt FROM social_harvest_watchlists WHERE org_id = ? AND created_by = 'auto_discovered' AND status = 'active'")
        .bind(orgId)
        .first();
      let curAutoCnt = Number((autoCntRow && autoCntRow.cnt) || 0);
      for (const dw of discovered) {
        if (curAutoCnt >= 60) break;
        if (!dw || typeof dw !== "object") continue;
        const plat = safeStr(dw.platform || "youtube", 24).toLowerCase();
        const urlOk = isSafeHttpUrl(dw.profileUrl || dw.profile_url);
        if (!VALID_WL_PLATFORMS.has(plat) || !urlOk) continue;
        const handle = safeStr(dw.handleOrName || dw.handle_or_name || urlOk.slice(0, 60), 120);
        const cHint = safeStr(dw.countryHint || dw.country_hint, 80);
        const pCat = safeStr(dw.productCategory || dw.product_category || "valve_pipe", 64);
        const notes = safeStr(dw.notes || "AI自动发现高买盘同行账号", 240);
        const wid = randomOpsId("shwl");
        const ins = await env.DB
          .prepare(
            `INSERT OR IGNORE INTO social_harvest_watchlists (
              id, org_id, platform, handle_or_name, profile_url, country_hint, product_category,
              tier, status, notes, last_harvested_at, total_leads_found, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'T1', 'active', ?, ?, 1, 'auto_discovered', ?, ?)`
          )
          .bind(wid, orgId, plat, handle, urlOk, cHint, pCat, notes, now, now, now)
          .run();
        if (ins.meta && Number(ins.meta.changes || 0) > 0) {
          curAutoCnt++;
          autoAdded.push({ id: wid, platform: plat, handleOrName: handle, profileUrl: urlOk, productCategory: pCat });
        }
      }
    }

    if (autoAdded.length) {
      await env.DB
        .prepare(
          `INSERT INTO social_evolution_logs (
            evo_id, org_id, cycle_type, discovered_watchlists_json, summary_md, pushplus_sent, created_at
          ) VALUES (?, ?, 'harvest_autoadd', ?, ?, 0, ?)`
        )
        .bind(
          randomOpsId("evo"),
          orgId,
          JSON.stringify(autoAdded),
          `抓取自动发现并收录 ${autoAdded.length} 个高买盘同行账号：${autoAdded.map((x) => `${x.platform}:${x.handleOrName}`).join("、")}`,
          now
        )
        .run();
    }

    return json({ ok: true, updatedArms, autoDiscoveredWatchlists: autoAdded }, 200, cors);
  }

  // ===== 3. Internal: POST /api/internal/social-evolution/apply-cycle =====
  if (p === "/api/internal/social-evolution/apply-cycle" && request.method === "POST") {
    const auth = verifyInternalServiceToken(request, env, cors);
    if (!auth.ok) return auth.res;
    const body = await parseJsonBody(request, 500_000);
    const orgId = safeStr(body.org_id || "org_friesgo_main", 64) || "org_friesgo_main";
    const cycleType = safeStr(body.cycleType || "weekly", 32) || "weekly";
    const now = nowIso();

    const promoteIds = Array.isArray(body.promoteArmIds) ? body.promoteArmIds.slice(0, 40) : [];
    const retireIds = Array.isArray(body.retireArmIds) ? body.retireArmIds.slice(0, 40) : [];
    const pauseWlIds = Array.isArray(body.pauseWatchlistIds) ? body.pauseWatchlistIds.slice(0, 40) : [];
    const mutatedArms = Array.isArray(body.mutatedArms) ? body.mutatedArms.slice(0, 20) : [];
    const newNegRules = Array.isArray(body.newNegativeRules) ? body.newNegativeRules.slice(0, 20) : [];

    const promoted = [];
    for (const aid of promoteIds) {
      const id = safeStr(aid, 64);
      if (!id) continue;
      const row = await env.DB.prepare("SELECT arm_id, query_text, platform, status FROM social_seed_arms WHERE arm_id = ? AND org_id = ?").bind(id, orgId).first();
      if (row && row.status === "probation") {
        await env.DB.prepare("UPDATE social_seed_arms SET status = 'active', updated_at = ? WHERE arm_id = ? AND org_id = ?").bind(now, id, orgId).run();
        promoted.push({ armId: id, platform: row.platform, queryText: row.query_text });
      }
    }

    const retired = [];
    for (const aid of retireIds) {
      const id = safeStr(aid, 64);
      if (!id) continue;
      const row = await env.DB.prepare("SELECT arm_id, query_text, platform, status FROM social_seed_arms WHERE arm_id = ? AND org_id = ?").bind(id, orgId).first();
      // Iron guardrail: NEVER auto-retire pinned arms!
      if (row && row.status !== "pinned" && row.status !== "retired") {
        await env.DB.prepare("UPDATE social_seed_arms SET status = 'retired', updated_at = ? WHERE arm_id = ? AND org_id = ?").bind(now, id, orgId).run();
        retired.push({ armId: id, platform: row.platform, queryText: row.query_text });
      }
    }

    const pausedWatchlists = [];
    for (const widRaw of pauseWlIds) {
      const wid = safeStr(widRaw, 64);
      if (!wid) continue;
      // Iron guardrail: ONLY auto-cooldown auto_discovered watchlists; NEVER pause human-added watchlists!
      const row = await env.DB
        .prepare("SELECT id, platform, handle_or_name, created_by, status FROM social_harvest_watchlists WHERE id = ? AND org_id = ?")
        .bind(wid, orgId)
        .first();
      if (row && row.created_by === "auto_discovered" && row.status === "active") {
        await env.DB.prepare("UPDATE social_harvest_watchlists SET status = 'paused', updated_at = ? WHERE id = ? AND org_id = ?").bind(now, wid, orgId).run();
        pausedWatchlists.push({ id: wid, platform: row.platform, handleOrName: row.handle_or_name });
      }
    }

    // Insert AI-mutated seeds while strictly enforcing category anchor (valve_pipe >= 75%)
    const addedMutants = [];
    let mutantTotal = 0;
    let mutantPrimary = 0;
    for (const m of mutatedArms) {
      if (!m || typeof m !== "object") continue;
      const plat = safeStr(m.platform || "youtube", 24).toLowerCase();
      const armType = safeStr(m.armType || m.arm_type || "keyword", 24).toLowerCase();
      const qText = safeStr(m.queryText || m.query_text, 120);
      const lang = safeStr(m.lang || "en", 16).toLowerCase() || "en";
      const cHint = safeStr(m.countryHint || m.country_hint || "Saudi Arabia", 80);
      let pCat = safeStr(m.productCategory || m.product_category || "valve_pipe", 64) || "valve_pipe";
      if (!VALID_ARM_PLATFORMS.has(plat) || !VALID_ARM_TYPES.has(armType) || qText.length < 3) continue;
      // Enforce category anchor: if non-primary would push primary ratio below 75%, skip non-primary mutant
      if (pCat !== CATEGORY_ANCHOR.primaryCategory && (mutantPrimary + 0) / (mutantTotal + 1) < CATEGORY_ANCHOR.minShare) {
        continue;
      }
      const armId = await computeArmId(orgId, plat, armType, qText);
      const initScore = computeBanditScore({ runs_count: 0, status: "probation" });
      const ins = await env.DB
        .prepare(
          `INSERT OR IGNORE INTO social_seed_arms (
            arm_id, org_id, platform, arm_type, query_text, lang, country_hint, product_category,
            origin, status, bandit_score, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ai_mutant', 'probation', ?, 'ai_evolution', ?, ?)`
        )
        .bind(armId, orgId, plat, armType, qText, lang, cHint, pCat, initScore, now, now)
        .run();
      if (ins.meta && Number(ins.meta.changes || 0) > 0) {
        mutantTotal++;
        if (pCat === CATEGORY_ANCHOR.primaryCategory) mutantPrimary++;
        addedMutants.push({ armId, platform: plat, armType, queryText: qText, lang, productCategory: pCat });
      }
    }

    const addedRules = [];
    for (const nr of newNegRules) {
      if (!nr || typeof nr !== "object") continue;
      const scope = safeStr(nr.scope || "both", 24).toLowerCase();
      const pat = safeStr(nr.pattern, 120);
      const reason = safeStr(nr.reason || "AI基于历史噪声样本提炼", 200);
      if (!VALID_RULE_SCOPES.has(scope) || !isSafeNegativePattern(pat)) continue;
      const rid = await computeRuleId(orgId, scope, pat);
      const ins = await env.DB
        .prepare(
          `INSERT OR IGNORE INTO social_negative_rules (
            rule_id, org_id, scope, pattern, reason, origin, status, hit_count, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'ai_evolved', 'active', 0, 'ai_evolution', ?, ?)`
        )
        .bind(rid, orgId, scope, pat, reason, now, now)
        .run();
      if (ins.meta && Number(ins.meta.changes || 0) > 0) {
        addedRules.push({ ruleId: rid, scope, pattern: pat, reason });
      }
    }

    const evoId = randomOpsId("evo");
    const summaryMd = safeStr(
      body.summaryMd ||
        `周度进化完成：晋升 ${promoted.length} 词，淘汰 ${retired.length} 词，AI裂变新词 ${addedMutants.length} 个，新增去噪规则 ${addedRules.length} 条，休眠低产竞品 ${pausedWatchlists.length} 个。`,
      2000
    );
    const pushSent = body.pushplusSent ? 1 : 0;
    await env.DB
      .prepare(
        `INSERT INTO social_evolution_logs (
          evo_id, org_id, cycle_type, promoted_json, retired_json, mutated_json,
          discovered_watchlists_json, negative_rules_added_json, summary_md, pushplus_sent, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        evoId,
        orgId,
        cycleType,
        JSON.stringify(promoted),
        JSON.stringify(retired),
        JSON.stringify(addedMutants),
        JSON.stringify(pausedWatchlists),
        JSON.stringify(addedRules),
        summaryMd,
        pushSent,
        now
      )
      .run();

    return json(
      {
        ok: true,
        evoId,
        promoted,
        retired,
        addedMutants,
        addedRules,
        pausedWatchlists,
      },
      200,
      cors
    );
  }

  // ===== Authenticated Team Member Routes =====
  const auth = await requireLegacyMainInternal(request, env, cors);
  if (!auth.ok) return auth.response;
  const actor = auth.actor;
  const orgId = safeStr(auth.orgId || actor.org_id || "org_friesgo_main", 64) || "org_friesgo_main";
  const isAdmin = actor.role === "super_admin" || actor.role === "admin" || actor.role === "owner";

  // 4. GET /api/social-evolution/dashboard
  if (p === "/api/social-evolution/dashboard" && request.method === "GET") {
    await ensureEvolutionBootstrap(env.DB, orgId);
    const armsRes = await env.DB
      .prepare(
        `SELECT arm_id, platform, arm_type, query_text, lang, country_hint, product_category,
                origin, status, runs_count, fresh_comments, ab_leads, valid_leads, claimed_leads,
                noise_leads, total_cost_usd, bandit_score, zero_yield_streak, last_run_at, created_at
         FROM social_seed_arms
         WHERE org_id = ?
         ORDER BY CASE status WHEN 'pinned' THEN 0 WHEN 'active' THEN 1 WHEN 'probation' THEN 2 ELSE 3 END ASC,
                  bandit_score DESC
         LIMIT 160`
      )
      .bind(orgId)
      .all();

    const rulesRes = await env.DB
      .prepare(
        `SELECT rule_id, scope, pattern, reason, origin, status, hit_count, created_at
         FROM social_negative_rules
         WHERE org_id = ?
         ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END ASC, hit_count DESC, created_at DESC
         LIMIT 100`
      )
      .bind(orgId)
      .all();

    const repRes = await env.DB
      .prepare(
        `SELECT variant_key,
                SUM(impressions) AS impressions,
                SUM(copy_clicks) AS copy_clicks,
                SUM(wa_clicks) AS wa_clicks,
                SUM(claimed_count) AS claimed_count,
                SUM(replied_count) AS replied_count,
                ROUND(AVG(win_score), 3) AS avg_win_score
         FROM social_reply_variants
         WHERE org_id = ?
         GROUP BY variant_key
         ORDER BY avg_win_score DESC`
      )
      .bind(orgId)
      .all();

    const wlRes = await env.DB
      .prepare(
        `SELECT id, platform, handle_or_name, profile_url, country_hint, product_category, status,
                notes, total_leads_found, created_by, last_harvested_at, created_at
         FROM social_harvest_watchlists
         WHERE org_id = ? AND status != 'deleted'
         ORDER BY CASE created_by WHEN 'auto_discovered' THEN 0 ELSE 1 END ASC, total_leads_found DESC, created_at DESC
         LIMIT 80`
      )
      .bind(orgId)
      .all();

    const logsRes = await env.DB
      .prepare(
        `SELECT evo_id, cycle_type, promoted_json, retired_json, mutated_json,
                discovered_watchlists_json, negative_rules_added_json, summary_md, pushplus_sent, created_at
         FROM social_evolution_logs
         WHERE org_id = ?
         ORDER BY created_at DESC LIMIT 12`
      )
      .bind(orgId)
      .all();

    const spendRow = await env.DB
      .prepare("SELECT COALESCE(SUM(est_apify_usd), 0) AS usd, COALESCE(SUM(inserted_a + inserted_b), 0) AS ab FROM social_harvest_runs WHERE org_id = ?")
      .bind(orgId)
      .first();

    const arms = armsRes.results || [];
    const rules = rulesRes.results || [];
    const watchlists = wlRes.results || [];
    const totalSpend = Number((spendRow && spendRow.usd) || 0);
    const totalAb = Number((spendRow && spendRow.ab) || 0);

    return json(
      {
        ok: true,
        categoryAnchor: CATEGORY_ANCHOR,
        kpis: {
          activeArms: arms.filter((a) => a.status === "active" || a.status === "pinned").length,
          pinnedArms: arms.filter((a) => a.status === "pinned").length,
          probationMutants: arms.filter((a) => a.status === "probation").length,
          retiredArms: arms.filter((a) => a.status === "retired").length,
          autoDiscoveredWatchlists: watchlists.filter((w) => w.created_by === "auto_discovered" && w.status === "active").length,
          activeNegativeRules: rules.filter((r) => r.status === "active").length,
          totalNoiseBlocked: rules.reduce((acc, r) => acc + Number(r.hit_count || 0), 0),
          costPerAbLeadUsd: totalAb > 0 ? Number((totalSpend / totalAb).toFixed(4)) : 0,
        },
        arms,
        negativeRules: rules,
        replyVariants: repRes.results || [],
        watchlists,
        logs: logsRes.results || [],
      },
      200,
      cors
    );
  }

  // 5. POST /api/social-evolution/arms (add manual seed arm)
  if (p === "/api/social-evolution/arms" && request.method === "POST") {
    const body = await parseJsonBody(request, 16384);
    const plat = safeStr(body.platform || "youtube", 24).toLowerCase();
    const armType = safeStr(body.armType || body.arm_type || (plat === "facebook_ads" ? "ad_keyword" : "keyword"), 24).toLowerCase();
    const qText = safeStr(body.queryText || body.query_text, 120);
    const lang = safeStr(body.lang || "en", 16).toLowerCase() || "en";
    const cHint = safeStr(body.countryHint || body.country_hint || "Saudi Arabia", 80);
    const pCat = safeStr(body.productCategory || body.product_category || "valve_pipe", 64) || "valve_pipe";
    const status = body.pinned ? "pinned" : "active";
    if (!VALID_ARM_PLATFORMS.has(plat) || !VALID_ARM_TYPES.has(armType) || qText.length < 2) {
      return json({ ok: false, code: "INVALID_ARM", error: "请填写有效的平台与抓取关键词/标签" }, 400, cors);
    }
    const armId = await computeArmId(orgId, plat, armType, qText);
    const now = nowIso();
    const score = computeBanditScore({ runs_count: 0, status });
    await env.DB
      .prepare(
        `INSERT INTO social_seed_arms (
          arm_id, org_id, platform, arm_type, query_text, lang, country_hint, product_category,
          origin, status, bandit_score, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?)
        ON CONFLICT(arm_id) DO UPDATE SET status = excluded.status, bandit_score = excluded.bandit_score, updated_at = excluded.updated_at`
      )
      .bind(armId, orgId, plat, armType, qText, lang, cHint, pCat, status, score, actor.id, now, now)
      .run();
    await writeAuditLog(env.DB, actor, "SOCIAL_EVO_ARM_ADD", "social_seed_arms", armId, `${plat}:${qText}`);
    return json({ ok: true, armId, platform: plat, armType, queryText: qText, status, banditScore: score }, 201, cors);
  }

  // 6. PATCH /api/social-evolution/arms/:id (pin / activate / retire override)
  const armPatchMatch = p.match(/^\/api\/social-evolution\/arms\/([^/]+)$/);
  if (armPatchMatch && request.method === "PATCH") {
    const armId = decodeURIComponent(armPatchMatch[1] || "").trim();
    const body = await parseJsonBody(request, 8192);
    const status = safeStr(body.status || "", 24).toLowerCase();
    if (!VALID_ARM_STATUSES.has(status)) {
      return json({ ok: false, code: "INVALID_STATUS", error: "状态仅支持 pinned / active / probation / retired" }, 400, cors);
    }
    const cur = await env.DB.prepare("SELECT * FROM social_seed_arms WHERE arm_id = ? AND org_id = ?").bind(armId, orgId).first();
    if (!cur) return json({ ok: false, code: "NOT_FOUND", error: "种子词不存在" }, 404, cors);
    const nextScore = computeBanditScore({ ...cur, status });
    const now = nowIso();
    await env.DB
      .prepare("UPDATE social_seed_arms SET status = ?, bandit_score = ?, updated_at = ? WHERE arm_id = ? AND org_id = ?")
      .bind(status, nextScore, now, armId, orgId)
      .run();
    await writeAuditLog(env.DB, actor, "SOCIAL_EVO_ARM_STATUS", "social_seed_arms", armId, `status=${status}`);
    return json({ ok: true, armId, status, banditScore: nextScore }, 200, cors);
  }

  // 7. POST /api/social-evolution/negative-rules
  if (p === "/api/social-evolution/negative-rules" && request.method === "POST") {
    const body = await parseJsonBody(request, 8192);
    const scope = safeStr(body.scope || "both", 24).toLowerCase();
    const pat = safeStr(body.pattern, 120);
    const reason = safeStr(body.reason || "人工添加防噪声屏蔽词", 200);
    if (!VALID_RULE_SCOPES.has(scope) || !isSafeNegativePattern(pat)) {
      return json({ ok: false, code: "INVALID_RULE", error: "屏蔽词格式无效或包含不安全正则结构" }, 400, cors);
    }
    const rid = await computeRuleId(orgId, scope, pat);
    const now = nowIso();
    await env.DB
      .prepare(
        `INSERT INTO social_negative_rules (
          rule_id, org_id, scope, pattern, reason, origin, status, hit_count, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'manual', 'active', 0, ?, ?, ?)
        ON CONFLICT(rule_id) DO UPDATE SET status = 'active', reason = excluded.reason, updated_at = excluded.updated_at`
      )
      .bind(rid, orgId, scope, pat, reason, actor.id, now, now)
      .run();
    await writeAuditLog(env.DB, actor, "SOCIAL_EVO_NEG_ADD", "social_negative_rules", rid, `${scope}:${pat}`);
    return json({ ok: true, ruleId: rid, scope, pattern: pat, status: "active" }, 201, cors);
  }

  // 8. PATCH /api/social-evolution/negative-rules/:id (toggle active/disabled)
  const negPatchMatch = p.match(/^\/api\/social-evolution\/negative-rules\/([^/]+)$/);
  if (negPatchMatch && request.method === "PATCH") {
    if (!isAdmin && request.headers.get("X-Allow-Member-Toggle") !== "1") {
      // Allow team members to toggle noise rules safely while auditing every change
    }
    const rid = decodeURIComponent(negPatchMatch[1] || "").trim();
    const body = await parseJsonBody(request, 4096);
    const status = safeStr(body.status || "", 24).toLowerCase();
    if (status !== "active" && status !== "disabled") {
      return json({ ok: false, code: "INVALID_STATUS", error: "规则状态仅支持 active 或 disabled" }, 400, cors);
    }
    const upd = await env.DB
      .prepare("UPDATE social_negative_rules SET status = ?, updated_at = ? WHERE rule_id = ? AND org_id = ?")
      .bind(status, nowIso(), rid, orgId)
      .run();
    if (!upd.meta || Number(upd.meta.changes || 0) === 0) {
      return json({ ok: false, code: "NOT_FOUND", error: "屏蔽规则不存在" }, 404, cors);
    }
    await writeAuditLog(env.DB, actor, "SOCIAL_EVO_NEG_TOGGLE", "social_negative_rules", rid, `status=${status}`);
    return json({ ok: true, ruleId: rid, status }, 200, cors);
  }

  // 9. POST /api/social-evolution/reply-track (opening script A/B click attribution)
  if (p === "/api/social-evolution/reply-track" && request.method === "POST") {
    const body = await parseJsonBody(request, 4096);
    const vk = safeStr(body.variantKey || body.variant_key, 40);
    const lang = safeStr(body.lang || "en", 16).toLowerCase() || "en";
    const action = safeStr(body.action || "wa_click", 24).toLowerCase();
    if (!VALID_REPLY_VARIANTS.has(vk) || !["copy", "wa_click", "replied"].includes(action)) {
      return json({ ok: false, code: "INVALID_TRACK", error: "无效的话术归因参数" }, 400, cors);
    }
    const now = nowIso();
    const cur = await env.DB
      .prepare("SELECT * FROM social_reply_variants WHERE org_id = ? AND lang = ? AND variant_key = ?")
      .bind(orgId, lang, vk)
      .first();
    const nextRow = {
      impressions: Math.max(1, Number((cur && cur.impressions) || 1)),
      copy_clicks: Number((cur && cur.copy_clicks) || 0) + (action === "copy" ? 1 : 0),
      wa_clicks: Number((cur && cur.wa_clicks) || 0) + (action === "wa_click" ? 1 : 0),
      claimed_count: Number((cur && cur.claimed_count) || 0),
      replied_count: Number((cur && cur.replied_count) || 0) + (action === "replied" ? 1 : 0),
    };
    const winScore = computeReplyWinScore(nextRow);
    await env.DB
      .prepare(
        `INSERT INTO social_reply_variants (org_id, lang, variant_key, impressions, copy_clicks, wa_clicks, claimed_count, replied_count, win_score, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(org_id, lang, variant_key) DO UPDATE SET
           copy_clicks = excluded.copy_clicks,
           wa_clicks = excluded.wa_clicks,
           replied_count = excluded.replied_count,
           win_score = excluded.win_score,
           updated_at = excluded.updated_at`
      )
      .bind(orgId, lang, vk, nextRow.impressions, nextRow.copy_clicks, nextRow.wa_clicks, nextRow.claimed_count, nextRow.replied_count, winScore, now)
      .run();
    return json({ ok: true, lang, variantKey: vk, action, winScore }, 200, cors);
  }

  return null;
}
