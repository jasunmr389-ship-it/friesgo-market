// FriesGo Global V4.0 Phase 2: Automated Social Media Harvest API
// Endpoints:
//   - GET  /api/internal/social-harvest/config   : Service-token endpoint returning T1/T2 schedule, watchlists & month-to-date Apify spend
//   - POST /api/internal/social-harvest/ingest   : Service-token endpoint for idempotent lead ingest, opt-out guard & run budget ledger
//   - GET  /api/social-harvest/summary           : Authenticated summary KPIs, platform breakdown & budget usage
//   - GET  /api/social-harvest/leads             : Authenticated multi-filter automated social lead pool
//   - POST /api/social-harvest/leads/:uid/claim  : Authenticated 1-click CRM claim with org-scoped dedupe & collision guard
//   - POST /api/social-harvest/leads/:uid/feedback : Authenticated ROI feedback (valid / noise_competitor / noise_retail / noise_invalid)
//   - GET/PUT /api/social-harvest/config         : View/Update T1/T2 countries, platforms, budget fuse & PushPlus S-tier toggle
//   - GET/POST/DELETE /api/social-harvest/watchlists : Manage competitor YouTube/TikTok/Facebook/Instagram/LinkedIn URLs

import { randomOpsId, timingSafeEqualStr } from "../../../shared/ops_ledger.js";
import { requireLegacyMainInternal } from "../auth.js";
import {
  batchDedupeCandidates,
  ensureCompanyOriginEvidence,
  isBareHomepageUrl,
  upsertCompanyPoolMeta,
} from "./companies.js";
import { recordLeadFeedbackReward } from "./evolution.js";
import { extractCleanDomain, isPublicOrPlatformDomain, json, normalizeCompanyName, nowIso, parseJsonBody, sanitizeSafeHttpUrl, writeAuditLog } from "../utils.js";

function safeStr(v, maxLen = 200) {
  return String(v == null ? "" : v).trim().slice(0, maxLen);
}
const randomId = (prefix) => randomOpsId(prefix);

export const DEFAULT_T1_COUNTRIES = [
  "Saudi Arabia", "United Arab Emirates", "Egypt", "Iraq", "Qatar", "Kuwait", "Oman", "Algeria",
  "Vietnam", "Indonesia", "Thailand", "Myanmar", "Malaysia", "Philippines", "Cambodia",
  "Kazakhstan", "Uzbekistan", "Azerbaijan", "Turkey (Türkiye)",
  "Mexico", "Brazil", "Chile", "Nigeria",
];

export const DEFAULT_T2_COUNTRIES = [
  "Jordan", "Morocco", "India", "Pakistan", "Bangladesh", "Peru", "Colombia", "Argentina", "Ecuador",
  "South Africa", "Kenya", "Tanzania", "Ethiopia", "Ghana", "Angola", "Senegal", "Cote d'Ivoire",
  "Poland", "Romania", "Serbia", "Germany", "Italy", "Spain", "United Kingdom", "United States",
];

const VALID_PLATFORMS = new Set(["youtube", "tiktok", "facebook", "instagram", "linkedin", "reddit", "telegram"]);
const VALID_GRADES = new Set(["A", "B", "C"]);
const VALID_FEEDBACK = new Set(["", "valid", "noise_competitor", "noise_retail", "noise_invalid"]);
const VALID_TIERS = new Set(["T1", "T2", "T3"]);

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

function safeJsonArray(raw, fallback) {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // fallback
  }
  return fallback.slice();
}

function isSafeHttpUrl(raw) {
  return sanitizeSafeHttpUrl(raw, 500);
}

async function computeLeadUid(lead) {
  const explicit = safeStr(lead && lead.leadUid, 120);
  if (explicit && /^sh_[a-z0-9_-]{8,80}$/i.test(explicit)) return explicit;
  const plat = safeStr(lead && lead.platform, 24).toLowerCase() || "youtube";
  const extId = safeStr(lead && (lead.externalCommentId || lead.externalId), 140);
  const seed = extId
    ? `${plat}|id|${extId}`
    : `${plat}|${safeStr(lead && lead.postUrl, 240)}|${safeStr(lead && (lead.authorHandle || lead.authorName), 80).toLowerCase()}|${safeStr(lead && lead.commentText, 240).toLowerCase()}`;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed));
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 22);
  return `sh_${plat.slice(0, 4)}_${hex}`;
}

async function ensureConfigRow(db, orgId) {
  const existing = await db
    .prepare("SELECT * FROM social_harvest_config WHERE org_id = ?")
    .bind(orgId)
    .first();
  if (existing) {
    return {
      orgId,
      enabled: Number(existing.enabled || 0) === 1,
      t1Countries: safeJsonArray(existing.t1_countries_json, DEFAULT_T1_COUNTRIES),
      t2Countries: safeJsonArray(existing.t2_countries_json, DEFAULT_T2_COUNTRIES),
      enabledPlatforms: safeJsonArray(existing.enabled_platforms_json, ["youtube", "tiktok", "facebook", "instagram"]),
      monthlyApifyBudgetUsd: Number(existing.monthly_apify_budget_usd ?? 15.0),
      dailyMaxComments: Number(existing.daily_max_comments ?? 600),
      pushplusSTierEnabled: Number(existing.pushplus_s_tier_enabled ?? 1) === 1,
      updatedBy: existing.updated_by || "",
      updatedAt: existing.updated_at || "",
    };
  }
  const now = nowIso();
  await db
    .prepare(
      `INSERT OR IGNORE INTO social_harvest_config (
        org_id, enabled, t1_countries_json, t2_countries_json, enabled_platforms_json,
        monthly_apify_budget_usd, daily_max_comments, pushplus_s_tier_enabled, updated_by, updated_at
      ) VALUES (?, 1, ?, ?, ?, 15.0, 600, 1, 'system', ?)`
    )
    .bind(
      orgId,
      JSON.stringify(DEFAULT_T1_COUNTRIES),
      JSON.stringify(DEFAULT_T2_COUNTRIES),
      JSON.stringify(["youtube", "tiktok", "facebook", "instagram"]),
      now
    )
    .run();
  return {
    orgId,
    enabled: true,
    t1Countries: DEFAULT_T1_COUNTRIES.slice(),
    t2Countries: DEFAULT_T2_COUNTRIES.slice(),
    enabledPlatforms: ["youtube", "tiktok", "facebook", "instagram"],
    monthlyApifyBudgetUsd: 15.0,
    dailyMaxComments: 600,
    pushplusSTierEnabled: true,
    updatedBy: "system",
    updatedAt: now,
  };
}

async function getMonthSpend(db, orgId, ym) {
  const row = await db
    .prepare("SELECT COALESCE(SUM(est_apify_usd), 0) AS spend, COUNT(*) AS runs, MAX(finished_at) AS latest_run_at FROM social_harvest_runs WHERE org_id = ? AND ym = ?")
    .bind(orgId, ym)
    .first();
  return {
    ym,
    monthApifySpendUsd: Number(((row && row.spend) || 0).toFixed(4)),
    monthRuns: Number((row && row.runs) || 0),
    latestRunAt: (row && row.latest_run_at) || "",
  };
}

async function loadOptOutSet(db, orgId) {
  const optEmails = new Set();
  const optPhones = new Set();
  try {
    const res = await db
      .prepare(
        `SELECT cc.email, cc.phone_e164
         FROM company_contacts cc
         JOIN companies c ON c.id = cc.company_id
         WHERE c.org_id = ? AND (c.opt_out_status != 'none' OR c.compliance_status = 'blocked' OR cc.opt_out_flag = 1)
         LIMIT 2000`
      )
      .bind(orgId)
      .all();
    for (const r of res.results || []) {
      const em = safeStr(r.email, 160).toLowerCase();
      const ph = safeStr(r.phone_e164, 40).replace(/[^\d]/g, "");
      if (em) optEmails.add(em);
      if (ph.length >= 7) optPhones.add(ph);
    }
  } catch {
    // Graceful if older schema lacks opt_out_status
  }
  return { optEmails, optPhones };
}

export async function handleAutoSocialRoutes(request, env, cors, url) {
  const p = url.pathname;
  if (!p.startsWith("/api/internal/social-harvest/") && !p.startsWith("/api/social-harvest/")) {
    return null;
  }

  // ===== 1. Internal Service-Token Config Fetch (for GitHub Actions Harvester) =====
  if (p === "/api/internal/social-harvest/config" && request.method === "GET") {
    const auth = verifyInternalServiceToken(request, env, cors);
    if (!auth.ok) return auth.res;
    const orgId = safeStr(url.searchParams.get("org_id") || "org_friesgo_main", 64) || "org_friesgo_main";
    const ym = nowIso().slice(0, 7);
    const config = await ensureConfigRow(env.DB, orgId);
    const spend = await getMonthSpend(env.DB, orgId, ym);
    const wlRes = await env.DB
      .prepare(
        `SELECT id, platform, handle_or_name, profile_url, country_hint, product_category, tier, notes
         FROM social_harvest_watchlists
         WHERE org_id = ? AND status = 'active'
         ORDER BY tier ASC, updated_at DESC LIMIT 100`
      )
      .bind(orgId)
      .all();
    // Also merge active watchlists from V3.1 competitor_watchlists if present
    let legacyWatchlists = [];
    try {
      const lRes = await env.DB
        .prepare(
          `SELECT id, platform, handle_or_name, profile_url, product_line
           FROM competitor_watchlists
           WHERE org_id = ? AND status = 'active' AND profile_url != ''
           ORDER BY updated_at DESC LIMIT 60`
        )
        .bind(orgId)
        .all();
      legacyWatchlists = (lRes.results || []).map((r) => ({
        id: r.id,
        platform: r.platform,
        handle_or_name: r.handle_or_name,
        profile_url: r.profile_url,
        country_hint: "",
        product_category: r.product_line || "",
        tier: "T1",
        source: "v3_watchlist",
      }));
    } catch {
      legacyWatchlists = [];
    }

    const seenUrls = new Set();
    const combinedWatchlists = [];
    for (const w of [...(wlRes.results || []), ...legacyWatchlists]) {
      const uKey = String(w.profile_url || "").trim().toLowerCase();
      if (!uKey || seenUrls.has(uKey)) continue;
      seenUrls.add(uKey);
      combinedWatchlists.push(w);
    }

    const remainingApifyUsd = Math.max(0, Number((config.monthlyApifyBudgetUsd - spend.monthApifySpendUsd).toFixed(4)));
    return json(
      {
        ok: true,
        config,
        budget: {
          ...spend,
          monthlyCapUsd: config.monthlyApifyBudgetUsd,
          remainingApifyUsd,
          budgetFused: remainingApifyUsd <= 0.01,
        },
        watchlists: combinedWatchlists,
      },
      200,
      cors
    );
  }

  // ===== 2. Internal Service-Token Batch Ingest =====
  if (p === "/api/internal/social-harvest/ingest" && request.method === "POST") {
    const auth = verifyInternalServiceToken(request, env, cors);
    if (!auth.ok) return auth.res;
    const body = await parseJsonBody(request, 2_000_000);
    const orgId = safeStr(body.org_id || "org_friesgo_main", 64) || "org_friesgo_main";
    const leads = Array.isArray(body.leads) ? body.leads.slice(0, 400) : [];
    const runMeta = body.run && typeof body.run === "object" ? body.run : {};
    const now = nowIso();
    const ym = now.slice(0, 7);
    const { optEmails, optPhones } = await loadOptOutSet(env.DB, orgId);

    let insertedA = 0;
    let insertedB = 0;
    let insertedC = 0;
    let skippedDup = 0;
    let skippedOptOut = 0;
    const newSTierLeads = [];

    for (const raw of leads) {
      if (!raw || typeof raw !== "object") continue;
      const platform = safeStr(raw.platform || "youtube", 24).toLowerCase();
      const platNorm = VALID_PLATFORMS.has(platform) ? platform : "youtube";
      const commentText = safeStr(raw.commentText || raw.comment_text, 1200);
      if (!commentText) continue;

      const email = safeStr(raw.contactEmail || raw.contact_email, 160).toLowerCase();
      const phone = safeStr(raw.contactPhone || raw.contact_phone, 64);
      const wa = safeStr(raw.contactWhatsapp || raw.contact_whatsapp, 64) || phone;
      const phoneDigits = phone.replace(/[^\d]/g, "");
      const waDigits = wa.replace(/[^\d]/g, "");
      if ((email && optEmails.has(email)) || (phoneDigits && optPhones.has(phoneDigits)) || (waDigits && optPhones.has(waDigits))) {
        skippedOptOut++;
        continue;
      }

      const leadUid = await computeLeadUid({
        leadUid: raw.leadUid || raw.lead_uid,
        platform: platNorm,
        externalCommentId: raw.externalCommentId || raw.external_id,
        postUrl: raw.postUrl || raw.post_url,
        authorHandle: raw.authorHandle || raw.author_handle,
        authorName: raw.authorName || raw.author_name,
        commentText,
      });

      const existing = await env.DB
        .prepare("SELECT lead_uid, notified_s_tier FROM social_harvest_leads WHERE lead_uid = ?")
        .bind(leadUid)
        .first();
      if (existing) {
        await env.DB
          .prepare("UPDATE social_harvest_leads SET last_seen_at = ?, seen_count = seen_count + 1 WHERE lead_uid = ?")
          .bind(now, leadUid)
          .run();
        skippedDup++;
        continue;
      }

      const gradeRaw = safeStr(raw.intentGrade || raw.intent_grade || "B", 4).toUpperCase();
      const grade = VALID_GRADES.has(gradeRaw) ? gradeRaw : "B";
      const score = Math.min(100, Math.max(0, parseInt(raw.intentScore ?? raw.intent_score ?? (grade === "A" ? 85 : grade === "B" ? 55 : 15), 10) || 50));
      const tierRaw = safeStr(raw.tier || "T1", 4).toUpperCase();
      const tier = VALID_TIERS.has(tierRaw) ? tierRaw : "T1";
      const website = isSafeHttpUrl(raw.contactWebsite || raw.contact_website);
      const hasContact = email || phone || wa || website ? 1 : 0;
      const countryEn = safeStr(raw.countryEn || raw.country_en || "Global", 80) || "Global";
      const countryCn = safeStr(raw.countryCn || raw.country_cn || countryEn, 80) || countryEn;
      const lang = safeStr(raw.lang || "en", 16).toLowerCase() || "en";
      const authorName = safeStr(raw.authorName || raw.author_name || "Social User", 120);
      const authorHandle = safeStr(raw.authorHandle || raw.author_handle, 120);
      const authorProfileUrl = isSafeHttpUrl(raw.authorProfileUrl || raw.author_profile_url);
      const postTitle = safeStr(raw.postTitle || raw.post_title, 240);
      const postUrl = isSafeHttpUrl(raw.postUrl || raw.post_url);
      const commentZh = safeStr(raw.commentZh || raw.comment_zh || commentText, 1200);
      const suggestedReply = safeStr(raw.suggestedReply || raw.suggested_reply, 600);
      const prodCat = safeStr(raw.productCategory || raw.product_category || "chemical_env", 64);
      const prodTags = safeStr(raw.productTags || raw.product_tags || prodCat, 160);
      const publishedAt = safeStr(raw.publishedAt || raw.published_at || now.slice(0, 10), 40);
      const sourceMode = safeStr(raw.sourceMode || raw.source_mode || "keyword_discovery", 40);
      const watchlistHandle = safeStr(raw.watchlistHandle || raw.watchlist_handle, 120);
      const notifiedFlag = grade === "A" && Number(raw.notifiedSTier || raw.notified_s_tier || 0) === 1 ? 1 : 0;

      await env.DB
        .prepare(
          `INSERT INTO social_harvest_leads (
            lead_uid, org_id, platform, source_mode, watchlist_handle,
            country_en, country_cn, lang, tier, product_category, product_tags,
            intent_grade, intent_score, author_name, author_handle, author_profile_url,
            comment_text, comment_zh, post_title, post_url, published_at,
            contact_phone, contact_whatsapp, contact_email, contact_website, has_contact,
            suggested_reply, feedback_status, notified_s_tier, first_seen_at, last_seen_at, seen_count, raw_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 1, ?)`
        )
        .bind(
          leadUid, orgId, platNorm, sourceMode, watchlistHandle,
          countryEn, countryCn, lang, tier, prodCat, prodTags,
          grade, score, authorName, authorHandle, authorProfileUrl,
          commentText, commentZh, postTitle, postUrl, publishedAt,
          phone, wa, email, website, hasContact,
          suggestedReply, notifiedFlag, now, now, JSON.stringify(raw).slice(0, 3000)
        )
        .run();

      if (grade === "A") {
        insertedA++;
        newSTierLeads.push({
          leadUid,
          platform: platNorm,
          countryEn,
          countryCn,
          lang,
          productCategory: prodCat,
          authorName,
          commentText,
          commentZh,
          postTitle,
          postTitleZh: safeStr(raw.postTitleZh || raw.post_title_zh, 240),
          postUrl,
          publishedAt,
          replyCount: raw.replyCount === undefined || raw.replyCount === null ? null : Number(raw.replyCount),
          bioEnriched: Boolean(raw.bioEnriched),
          signalKind: safeStr(raw.signalKind || "", 40),
          contactPhone: phone,
          contactWhatsapp: wa,
          contactEmail: email,
          contactWebsite: website,
          suggestedReply,
        });
      } else if (grade === "B") {
        insertedB++;
      } else {
        insertedC++;
      }
    }

    const runId = safeStr(runMeta.runId || runMeta.run_id, 80) || randomId("shrun");
    const estUsd = Math.max(0, Number(runMeta.estApifyUsd ?? runMeta.est_apify_usd ?? 0) || 0);
    await env.DB
      .prepare(
        `INSERT OR REPLACE INTO social_harvest_runs (
          run_id, org_id, ym, trigger_source, tier_scope, platforms_json,
          scanned_comments, inserted_a, inserted_b, inserted_c,
          skipped_dup, skipped_opt_out, s_tier_notified,
          est_apify_usd, budget_fused, status, error_summary, started_at, finished_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        runId,
        orgId,
        ym,
        safeStr(runMeta.triggerSource || "cron", 40),
        safeStr(runMeta.tierScope || "T1", 40),
        JSON.stringify(Array.isArray(runMeta.platforms) ? runMeta.platforms : []),
        Math.max(0, parseInt(runMeta.scannedComments || leads.length, 10) || leads.length),
        insertedA,
        insertedB,
        insertedC,
        skippedDup,
        skippedOptOut,
        Math.max(0, parseInt(runMeta.sTierNotified || 0, 10) || 0),
        estUsd,
        runMeta.budgetFused ? 1 : 0,
        safeStr(runMeta.status || "ok", 32),
        safeStr(runMeta.errorSummary || "", 500),
        safeStr(runMeta.startedAt || now, 40),
        now
      )
      .run();

    const spend = await getMonthSpend(env.DB, orgId, ym);
    return json(
      {
        ok: true,
        runId,
        counts: {
          received: leads.length,
          insertedA,
          insertedB,
          insertedC,
          skippedDup,
          skippedOptOut,
        },
        newSTierLeads,
        budget: spend,
      },
      200,
      cors
    );
  }

  // ===== Authenticated Team Member Endpoints =====
  const auth = await requireLegacyMainInternal(request, env, cors);
  if (!auth.ok) return auth.response;
  const actor = auth.actor;
  const orgId = safeStr(auth.orgId || actor.org_id || "org_friesgo_main", 64) || "org_friesgo_main";
  const isAdmin = actor.role === "super_admin" || actor.role === "admin" || actor.role === "owner";

  // 3. GET /api/social-harvest/summary
  if (p === "/api/social-harvest/summary" && request.method === "GET") {
    const ym = nowIso().slice(0, 7);
    const config = await ensureConfigRow(env.DB, orgId);
    const spend = await getMonthSpend(env.DB, orgId, ym);
    const stats = await env.DB
      .prepare(
        `SELECT
          COUNT(*) AS total_leads,
          SUM(CASE WHEN intent_grade = 'A' THEN 1 ELSE 0 END) AS grade_a,
          SUM(CASE WHEN intent_grade = 'B' THEN 1 ELSE 0 END) AS grade_b,
          SUM(CASE WHEN intent_grade = 'C' THEN 1 ELSE 0 END) AS grade_c,
          SUM(CASE WHEN has_contact = 1 THEN 1 ELSE 0 END) AS with_contact,
          SUM(CASE WHEN claimed_company_id IS NOT NULL AND claimed_company_id != '' THEN 1 ELSE 0 END) AS claimed_count,
          SUM(CASE WHEN feedback_status = 'valid' THEN 1 ELSE 0 END) AS feedback_valid,
          SUM(CASE WHEN feedback_status LIKE 'noise_%' THEN 1 ELSE 0 END) AS feedback_noise,
          MAX(first_seen_at) AS latest_lead_at
         FROM social_harvest_leads
         WHERE org_id = ?`
      )
      .bind(orgId)
      .first();
    const byPlatRes = await env.DB
      .prepare("SELECT platform, COUNT(*) AS cnt, SUM(CASE WHEN intent_grade = 'A' THEN 1 ELSE 0 END) AS a_cnt FROM social_harvest_leads WHERE org_id = ? GROUP BY platform ORDER BY cnt DESC")
      .bind(orgId)
      .all();
    const byCountryRes = await env.DB
      .prepare("SELECT country_en, country_cn, COUNT(*) AS cnt FROM social_harvest_leads WHERE org_id = ? AND intent_grade IN ('A','B') GROUP BY country_en, country_cn ORDER BY cnt DESC LIMIT 40")
      .bind(orgId)
      .all();
    const wlCntRow = await env.DB
      .prepare("SELECT COUNT(*) AS cnt FROM social_harvest_watchlists WHERE org_id = ? AND status = 'active'")
      .bind(orgId)
      .first();

    return json(
      {
        ok: true,
        summary: {
          totalLeads: Number((stats && stats.total_leads) || 0),
          gradeA: Number((stats && stats.grade_a) || 0),
          gradeB: Number((stats && stats.grade_b) || 0),
          gradeC: Number((stats && stats.grade_c) || 0),
          withContact: Number((stats && stats.with_contact) || 0),
          claimedCount: Number((stats && stats.claimed_count) || 0),
          feedbackValid: Number((stats && stats.feedback_valid) || 0),
          feedbackNoise: Number((stats && stats.feedback_noise) || 0),
          latestLeadAt: (stats && stats.latest_lead_at) || "",
          activeWatchlists: Number((wlCntRow && wlCntRow.cnt) || 0),
          byPlatform: byPlatRes.results || [],
          topCountries: byCountryRes.results || [],
          config,
          budget: {
            ...spend,
            monthlyCapUsd: config.monthlyApifyBudgetUsd,
            remainingApifyUsd: Math.max(0, Number((config.monthlyApifyBudgetUsd - spend.monthApifySpendUsd).toFixed(4))),
          },
        },
      },
      200,
      cors
    );
  }

  // 4. GET /api/social-harvest/leads
  if (p === "/api/social-harvest/leads" && request.method === "GET") {
    const grade = safeStr(url.searchParams.get("grade") || "", 8).toUpperCase();
    const platform = safeStr(url.searchParams.get("platform") || "", 24).toLowerCase();
    const country = safeStr(url.searchParams.get("country") || "", 80);
    const hasContact = url.searchParams.get("has_contact") === "1";
    const hideNoise = url.searchParams.get("include_noise") !== "1";
    const q = safeStr(url.searchParams.get("q") || "", 100);
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "40", 10) || 40));
    const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10) || 0);

    const where = ["org_id = ?"];
    const binds = [orgId];
    if (grade && VALID_GRADES.has(grade)) {
      where.push("intent_grade = ?");
      binds.push(grade);
    } else if (hideNoise) {
      where.push("intent_grade IN ('A', 'B')");
    }
    if (hideNoise) {
      where.push("(feedback_status = '' OR feedback_status = 'valid')");
    }
    if (platform && VALID_PLATFORMS.has(platform)) {
      where.push("platform = ?");
      binds.push(platform);
    }
    if (country) {
      where.push("(country_en = ? OR country_cn = ?)");
      binds.push(country, country);
    }
    if (hasContact) {
      where.push("has_contact = 1");
    }
    if (q) {
      const like = `%${q}%`;
      where.push("(comment_zh LIKE ? OR comment_text LIKE ? OR author_name LIKE ? OR post_title LIKE ? OR contact_phone LIKE ? OR contact_email LIKE ?)");
      binds.push(like, like, like, like, like, like);
    }
    const whereSql = where.join(" AND ");
    const cntRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM social_harvest_leads WHERE ${whereSql}`).bind(...binds).first();
    const rowsRes = await env.DB
      .prepare(
        `SELECT lead_uid, platform, source_mode, watchlist_handle, country_en, country_cn, lang, tier,
                product_category, product_tags, intent_grade, intent_score,
                author_name, author_handle, author_profile_url, comment_text, comment_zh,
                post_title, post_url, published_at, contact_phone, contact_whatsapp, contact_email,
                contact_website, has_contact, suggested_reply, feedback_status, claimed_company_id,
                first_seen_at, last_seen_at, seen_count, raw_json
         FROM social_harvest_leads
         WHERE ${whereSql}
         ORDER BY CASE intent_grade WHEN 'A' THEN 1 WHEN 'B' THEN 2 ELSE 3 END ASC,
                  has_contact DESC, published_at DESC, intent_score DESC, first_seen_at DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...binds, limit, offset)
      .all();

    return json(
      {
        ok: true,
        total: Number((cntRow && cntRow.cnt) || 0),
        leads: rowsRes.results || [],
      },
      200,
      cors
    );
  }

  // 5. POST /api/social-harvest/leads/:uid/claim
  const claimMatch = p.match(/^\/api\/social-harvest\/leads\/([^/]+)\/claim$/);
  if (claimMatch && request.method === "POST") {
    const leadUid = decodeURIComponent(claimMatch[1] || "").trim();
    if (!leadUid || !/^[a-zA-Z0-9_.:-]{4,120}$/.test(leadUid)) {
      return json({ ok: false, code: "INVALID_LEAD_UID", error: "无效的社媒线索编号" }, 400, cors);
    }
    const lead = await env.DB
      .prepare("SELECT * FROM social_harvest_leads WHERE lead_uid = ? AND org_id = ?")
      .bind(leadUid, orgId)
      .first();
    if (!lead) return json({ ok: false, code: "NOT_FOUND", error: "社媒线索不存在" }, 404, cors);
    if (lead.claimed_company_id) {
      return json({ ok: true, alreadyClaimed: true, companyId: lead.claimed_company_id, message: "该线索已认领进团队客户库" }, 200, cors);
    }

    const canonicalName = safeStr(lead.author_name || lead.author_handle || `${lead.platform.toUpperCase()} Buyer`, 140);
    const phoneUse = lead.contact_whatsapp || lead.contact_phone || "";
    const dedupe = await batchDedupeCandidates(
      env.DB,
      [
        {
          canonical_name: canonicalName,
          country_en: lead.country_en,
          email: lead.contact_email,
          phone: phoneUse,
        },
      ],
      orgId
    );
    const hit = dedupe[0];
    const safeSocOrigin = sanitizeSafeHttpUrl(lead.post_url || "", 320) || sanitizeSafeHttpUrl(lead.author_profile_url || "", 320);
    if (hit && hit.status === "existing" && hit.matched_company_id) {
      await env.DB
        .prepare("UPDATE social_harvest_leads SET claimed_company_id = ? WHERE lead_uid = ? AND org_id = ?")
        .bind(hit.matched_company_id, leadUid, orgId)
        .run();
      if (safeSocOrigin) {
        const curPm = await env.DB.prepare("SELECT evidence_url FROM company_pool_meta WHERE company_id = ?").bind(hit.matched_company_id).first();
        const curEv = sanitizeSafeHttpUrl((curPm && curPm.evidence_url) || "", 320);
        if (!curEv || (!isBareHomepageUrl(safeSocOrigin) && isBareHomepageUrl(curEv))) {
          await upsertCompanyPoolMeta(env.DB, hit.matched_company_id, { evidence_url: safeSocOrigin }, orgId);
        }
        await ensureCompanyOriginEvidence(env.DB, hit.matched_company_id, safeSocOrigin, `social_${lead.platform || "social"}`, actor.id, nowIso());
      }
      return json(
        {
          ok: true,
          alreadyClaimed: true,
          dedupedExisting: true,
          companyId: hit.matched_company_id,
          message: "团队客户库中已存在同联系方式/同客户，已自动关联防撞单",
        },
        200,
        cors
      );
    }

    const companyId = randomId("cmp");
    const now = nowIso();
    const normName = normalizeCompanyName(canonicalName);
    const rawDomain = extractCleanDomain(lead.contact_email || lead.contact_website || "");
    const domain = isPublicOrPlatformDomain(rawDomain) ? "" : rawDomain;
    const noteText = safeStr(
      `社媒自动截流(${lead.platform.toUpperCase()}·${lead.intent_grade}级)｜${lead.comment_zh || lead.comment_text}｜原帖:${lead.post_url || ""}`,
      500
    );

    await env.DB
      .prepare(
        `INSERT INTO companies (
          id, org_id, canonical_name, norm_name, country_en, city,
          website, website_domain, industry_type, buyer_type, product_summary, note,
          derived_contact_status, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, 'social_inquiry', ?, ?, 'uncontacted', ?, ?, ?)`
      )
      .bind(
        companyId,
        orgId,
        canonicalName,
        normName,
        lead.country_en || "Global",
        lead.contact_website || "",
        domain,
        `social_${lead.platform}`,
        safeStr(lead.product_tags || lead.product_category, 240),
        noteText,
        actor.id,
        now,
        now
      )
      .run();

    if (lead.contact_email || phoneUse) {
      await env.DB
        .prepare(
          `INSERT INTO company_contacts (
            id, company_id, name, role, email, phone_e164, source_type, created_at, updated_at
          ) VALUES (?, ?, ?, 'buyer', ?, ?, ?, ?, ?)`
        )
        .bind(
          randomId("ct"),
          companyId,
          canonicalName,
          lead.contact_email || "",
          phoneUse,
          `auto_social:${lead.platform}`,
          now,
          now
        )
        .run();
    }

    if (safeSocOrigin) {
      await ensureCompanyOriginEvidence(env.DB, companyId, safeSocOrigin, `social_${lead.platform || "social"}`, actor.id, now);
    }
    await upsertCompanyPoolMeta(
      env.DB,
      companyId,
      {
        source_channel: `social_${String(lead.platform || "youtube").toLowerCase()}`,
        source_ref_id: leadUid,
        product_line: String(lead.product_category || "all"),
        tier_grade: ["S", "A", "B", "C"].includes(String(lead.intent_grade || "").toUpperCase()) ? String(lead.intent_grade).toUpperCase() : "B",
        peer_class: "buyer",
        evidence_url: safeSocOrigin || sanitizeSafeHttpUrl(lead.contact_website || "", 320),
        triage_reason: "从社媒热盘一键认领入池",
        triage_updated_by: actor.display_name,
      },
      orgId
    );

    await env.DB
      .prepare("UPDATE social_harvest_leads SET claimed_company_id = ? WHERE lead_uid = ? AND org_id = ?")
      .bind(companyId, leadUid, orgId)
      .run();

    await recordLeadFeedbackReward(env.DB, orgId, lead, "claim");
    await writeAuditLog(env.DB, actor, "SOCIAL_LEAD_CLAIM", "social_harvest_leads", leadUid, `company=${companyId}; platform=${lead.platform}`);
    return json({ ok: true, alreadyClaimed: false, companyId, message: "已一键认领进团队客户库" }, 201, cors);
  }

  // 6. POST /api/social-harvest/leads/:uid/feedback
  const fbMatch = p.match(/^\/api\/social-harvest\/leads\/([^/]+)\/feedback$/);
  if (fbMatch && request.method === "POST") {
    const leadUid = decodeURIComponent(fbMatch[1] || "").trim();
    const body = await parseJsonBody(request, 8192);
    const status = safeStr(body.status || "", 32);
    if (!VALID_FEEDBACK.has(status)) {
      return json({ ok: false, code: "INVALID_FEEDBACK", error: "无效的反馈状态" }, 400, cors);
    }
    const leadRow = await env.DB
      .prepare("SELECT lead_uid, lang, raw_json, feedback_status FROM social_harvest_leads WHERE lead_uid = ? AND org_id = ?")
      .bind(leadUid, orgId)
      .first();
    if (!leadRow) {
      return json({ ok: false, code: "NOT_FOUND", error: "社媒线索不存在" }, 404, cors);
    }
    const now = nowIso();
    await env.DB
      .prepare("UPDATE social_harvest_leads SET feedback_status = ?, feedback_by = ?, feedback_at = ? WHERE lead_uid = ? AND org_id = ?")
      .bind(status, actor.id, now, leadUid, orgId)
      .run();
    if (leadRow.feedback_status !== status) {
      if (status === "valid") await recordLeadFeedbackReward(env.DB, orgId, leadRow, "valid");
      else if (status.startsWith("noise_")) await recordLeadFeedbackReward(env.DB, orgId, leadRow, "noise");
    }
    return json({ ok: true, leadUid, feedbackStatus: status }, 200, cors);
  }

  // 7. GET/PUT /api/social-harvest/config
  if (p === "/api/social-harvest/config" && request.method === "GET") {
    const config = await ensureConfigRow(env.DB, orgId);
    const spend = await getMonthSpend(env.DB, orgId, nowIso().slice(0, 7));
    return json({ ok: true, config, budget: spend }, 200, cors);
  }
  if (p === "/api/social-harvest/config" && request.method === "PUT") {
    if (!isAdmin) {
      return json({ ok: false, code: "FORBIDDEN", error: "仅管理员/负责人可修改自动抓取调度与预算熔断上限" }, 403, cors);
    }
    const cur = await ensureConfigRow(env.DB, orgId);
    const body = await parseJsonBody(request, 32768);
    const enabled = body.enabled !== undefined ? (body.enabled ? 1 : 0) : (cur.enabled ? 1 : 0);
    const t1 = Array.isArray(body.t1Countries)
      ? Array.from(new Set(body.t1Countries.map((x) => safeStr(x, 80)).filter(Boolean))).slice(0, 60)
      : cur.t1Countries;
    const t2 = Array.isArray(body.t2Countries)
      ? Array.from(new Set(body.t2Countries.map((x) => safeStr(x, 80)).filter(Boolean))).slice(0, 80)
      : cur.t2Countries;
    const platforms = Array.isArray(body.enabledPlatforms)
      ? Array.from(new Set(body.enabledPlatforms.map((x) => safeStr(x, 24).toLowerCase()).filter((x) => VALID_PLATFORMS.has(x))))
      : cur.enabledPlatforms;
    const budgetUsd =
      body.monthlyApifyBudgetUsd !== undefined
        ? Math.min(500, Math.max(0, Number(body.monthlyApifyBudgetUsd) || 0))
        : cur.monthlyApifyBudgetUsd;
    const dailyMax =
      body.dailyMaxComments !== undefined
        ? Math.min(5000, Math.max(20, parseInt(body.dailyMaxComments, 10) || 600))
        : cur.dailyMaxComments;
    const pushEnabled =
      body.pushplusSTierEnabled !== undefined ? (body.pushplusSTierEnabled ? 1 : 0) : (cur.pushplusSTierEnabled ? 1 : 0);
    const now = nowIso();

    await env.DB
      .prepare(
        `UPDATE social_harvest_config
         SET enabled = ?, t1_countries_json = ?, t2_countries_json = ?, enabled_platforms_json = ?,
             monthly_apify_budget_usd = ?, daily_max_comments = ?, pushplus_s_tier_enabled = ?,
             updated_by = ?, updated_at = ?
         WHERE org_id = ?`
      )
      .bind(
        enabled,
        JSON.stringify(t1),
        JSON.stringify(t2),
        JSON.stringify(platforms.length ? platforms : ["youtube"]),
        budgetUsd,
        dailyMax,
        pushEnabled,
        actor.id,
        now,
        orgId
      )
      .run();

    await writeAuditLog(env.DB, actor, "SOCIAL_HARVEST_CONFIG_UPDATE", "social_harvest_config", orgId, `t1=${t1.length}; budget=$${budgetUsd}`);
    const next = await ensureConfigRow(env.DB, orgId);
    return json({ ok: true, config: next }, 200, cors);
  }

  // 8. Watchlists CRUD (/api/social-harvest/watchlists)
  if (p === "/api/social-harvest/watchlists" && request.method === "GET") {
    const res = await env.DB
      .prepare(
        `SELECT id, platform, handle_or_name, profile_url, country_hint, product_category, tier, status, notes, last_harvested_at, total_leads_found, created_by, created_at
         FROM social_harvest_watchlists
         WHERE org_id = ? AND status != 'deleted'
         ORDER BY tier ASC, created_at DESC LIMIT 120`
      )
      .bind(orgId)
      .all();
    return json({ ok: true, watchlists: res.results || [] }, 200, cors);
  }

  if (p === "/api/social-harvest/watchlists" && request.method === "POST") {
    const body = await parseJsonBody(request, 16384);
    const plat = safeStr(body.platform || "youtube", 24).toLowerCase();
    if (!VALID_PLATFORMS.has(plat)) {
      return json({ ok: false, code: "INVALID_PLATFORM", error: "平台仅支持 youtube / tiktok / facebook / instagram / linkedin" }, 400, cors);
    }
    const profileUrl = isSafeHttpUrl(body.profileUrl || body.profile_url);
    if (!profileUrl) {
      return json({ ok: false, code: "INVALID_URL", error: "请填写有效的 http/https 竞品主页或视频/帖子链接" }, 400, cors);
    }
    const handle = safeStr(body.handleOrName || body.handle_or_name || profileUrl.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60), 120);
    const countryHint = safeStr(body.countryHint || body.country_hint, 80);
    const prodCat = safeStr(body.productCategory || body.product_category, 64);
    const tierRaw = safeStr(body.tier || "T1", 4).toUpperCase();
    const tier = VALID_TIERS.has(tierRaw) ? tierRaw : "T1";
    const notes = safeStr(body.notes || "", 240);
    const id = randomId("shwl");
    const now = nowIso();

    try {
      await env.DB
        .prepare(
          `INSERT INTO social_harvest_watchlists (
            id, org_id, platform, handle_or_name, profile_url, country_hint, product_category, tier, status, notes, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
        )
        .bind(id, orgId, plat, handle, profileUrl, countryHint, prodCat, tier, notes, actor.id, now, now)
        .run();
    } catch {
      return json({ ok: false, code: "DUPLICATE_WATCHLIST", error: "该竞品主页链接已在自动监控名单中" }, 409, cors);
    }
    return json({ ok: true, id, platform: plat, handleOrName: handle, profileUrl, tier }, 201, cors);
  }

  // 8b. POST /api/social-harvest/watchlists/seed-valve-pipe (V5.2 1-click curated 24 global Valve & PE/HDPE Pipe competitor pack)
  if (p === "/api/social-harvest/watchlists/seed-valve-pipe" && request.method === "POST") {
    const CURATED_VALVE_PIPE_WATCHLISTS = [
      // YouTube (8 global Valve & HDPE Pipe leaders — 0 Apify cost)
      ["youtube", "AVK Group Valves", "https://www.youtube.com/@AVKGroup", "Global", "valve_pipe", "T1", "全球市政水务阀门标杆"],
      ["youtube", "GF Piping Systems", "https://www.youtube.com/@GFPipingSystems", "Global", "valve_pipe", "T1", "PE100/HDPE管道与工业阀龙头"],
      ["youtube", "McElroy HDPE Fusion", "https://www.youtube.com/@McElroyFusion", "Saudi Arabia", "valve_pipe", "T1", "HDPE热熔焊机工程商高活跃频道"],
      ["youtube", "KSB Industrial Valves & Pumps", "https://www.youtube.com/@KSBGroup", "Global", "valve_pipe", "T1", "工业阀门与水泵工程频道"],
      ["youtube", "Victaulic Piping & Valves", "https://www.youtube.com/@Victaulic", "United Arab Emirates", "valve_pipe", "T1", "管件与沟槽阀工程频道"],
      ["youtube", "Bray Industrial Valves", "https://www.youtube.com/@BrayInternational", "United Arab Emirates", "valve_pipe", "T1", "蝶阀与工业控制阀标杆"],
      ["youtube", "AGRU PE100 Piping", "https://www.youtube.com/@AGRUKunststofftechnik", "Global", "valve_pipe", "T1", "PE100工业管道系统"],
      ["youtube", "Ritmo HDPE Welding", "https://www.youtube.com/@RitmoSpa", "Global", "valve_pipe", "T1", "PE管电熔与对接焊机"],
      // TikTok (6 high-engagement Valve & HDPE Pipe accounts)
      ["tiktok", "HDPE Pipe Global", "https://www.tiktok.com/@hdpepipe", "Saudi Arabia", "valve_pipe", "T1", "HDPE管道出海询盘池"],
      ["tiktok", "Industrial Valve Hub", "https://www.tiktok.com/@industrialvalve", "United Arab Emirates", "valve_pipe", "T1", "工业闸阀蝶阀球阀询盘"],
      ["tiktok", "LESSO Piping Group", "https://www.tiktok.com/@lessogroup", "Vietnam", "valve_pipe", "T1", "头部管材同行出海号"],
      ["tiktok", "Pipa HDPE Indonesia", "https://www.tiktok.com/@pipahdpe", "Indonesia", "valve_pipe", "T1", "印尼PE给水管买盘"],
      ["tiktok", "Valves & Piping Pro", "https://www.tiktok.com/@valvesandpiping", "Nigeria", "valve_pipe", "T1", "工业阀门法兰实战号"],
      ["tiktok", "Butt Fusion HDPE", "https://www.tiktok.com/@buttfusion", "Malaysia", "valve_pipe", "T1", "HDPE管道热熔施工买盘"],
      // Facebook (6 competitor & infrastructure pages)
      ["facebook", "AVK Valves Official", "https://www.facebook.com/AVKGroup", "Saudi Arabia", "valve_pipe", "T1", "中东/全球水务阀门主页"],
      ["facebook", "GF Piping Systems FB", "https://www.facebook.com/GFPipingSystems", "United Arab Emirates", "valve_pipe", "T1", "PE管道与工业阀主页"],
      ["facebook", "McElroy Fusion FB", "https://www.facebook.com/McElroyFusion", "Mexico", "valve_pipe", "T1", "美洲/中东HDPE工程商主页"],
      ["facebook", "LESSO Group FB", "https://www.facebook.com/LESSOGroup", "Indonesia", "valve_pipe", "T1", "东南亚PE管道出口同行主页"],
      ["facebook", "Neway Valve FB", "https://www.facebook.com/NewayValve", "United Arab Emirates", "valve_pipe", "T1", "工业闸阀球阀出口同行主页"],
      ["facebook", "Wavin Piping FB", "https://www.facebook.com/WavinGlobal", "Mexico", "valve_pipe", "T1", "市政塑料管道国际标杆"],
      // Instagram (4 engineering & valve pages)
      ["instagram", "GF Piping Systems IG", "https://www.instagram.com/gfpipingsystems/", "Global", "valve_pipe", "T1", "IG工业管道标杆"],
      ["instagram", "AVK Group IG", "https://www.instagram.com/avkgroup/", "Saudi Arabia", "valve_pipe", "T1", "IG市政阀门标杆"],
      ["instagram", "McElroy Fusion IG", "https://www.instagram.com/mcelroyfusion/", "United Arab Emirates", "valve_pipe", "T1", "IG HDPE工程施工号"],
      ["instagram", "Bray Controls IG", "https://www.instagram.com/braycontrols/", "Mexico", "valve_pipe", "T1", "IG工业蝶阀标杆"],
    ];
    const now = nowIso();
    const stmts = CURATED_VALVE_PIPE_WATCHLISTS.map(([plat, handle, url, cHint, prodCat, tier, notes]) =>
      env.DB
        .prepare(
          `INSERT OR IGNORE INTO social_harvest_watchlists (
            id, org_id, platform, handle_or_name, profile_url, country_hint, product_category, tier, status, notes, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
        )
        .bind(randomId("shwl"), orgId, plat, handle, url, cHint, prodCat, tier, notes, actor.id, now, now)
    );
    const results = await env.DB.batch(stmts);
    const insertedCount = results.reduce((sum, r) => sum + Number((r && r.meta && r.meta.changes) || 0), 0);
    await writeAuditLog(env.DB, actor, "SOCIAL_WATCHLIST_SEED_PACK", "social_harvest_watchlists", orgId, `seeded=${insertedCount}/${CURATED_VALVE_PIPE_WATCHLISTS.length}`);
    return json(
      {
        ok: true,
        totalInPack: CURATED_VALVE_PIPE_WATCHLISTS.length,
        insertedCount,
        skippedExisting: CURATED_VALVE_PIPE_WATCHLISTS.length - insertedCount,
        message: `已导入 ${insertedCount} 家全球阀门/PE管头部竞品监控主页（已存在 ${CURATED_VALVE_PIPE_WATCHLISTS.length - insertedCount} 家自动跳过）`,
      },
      200,
      cors
    );
  }

  const wlItemMatch = p.match(/^\/api\/social-harvest\/watchlists\/([^/]+)$/);
  if (wlItemMatch && request.method === "PATCH") {
    const wid = decodeURIComponent(wlItemMatch[1] || "").trim();
    const body = await parseJsonBody(request, 4096);
    const status = safeStr(body.status || "", 24).toLowerCase();
    if (status !== "active" && status !== "paused") {
      return json({ ok: false, code: "INVALID_STATUS", error: "监控状态仅支持 active 或 paused" }, 400, cors);
    }
    const upd = await env.DB
      .prepare("UPDATE social_harvest_watchlists SET status = ?, updated_at = ? WHERE id = ? AND org_id = ?")
      .bind(status, nowIso(), wid, orgId)
      .run();
    if (!upd.meta || Number(upd.meta.changes || 0) === 0) {
      return json({ ok: false, code: "NOT_FOUND", error: "监控项不存在" }, 404, cors);
    }
    return json({ ok: true, id: wid, status }, 200, cors);
  }
  if (wlItemMatch && request.method === "DELETE") {
    const wid = decodeURIComponent(wlItemMatch[1] || "").trim();
    const res = await env.DB
      .prepare("DELETE FROM social_harvest_watchlists WHERE id = ? AND org_id = ?")
      .bind(wid, orgId)
      .run();
    if (!res.meta || Number(res.meta.changes || 0) === 0) {
      return json({ ok: false, code: "NOT_FOUND", error: "监控项不存在" }, 404, cors);
    }
    return json({ ok: true, deletedId: wid }, 200, cors);
  }

  return null;
}
