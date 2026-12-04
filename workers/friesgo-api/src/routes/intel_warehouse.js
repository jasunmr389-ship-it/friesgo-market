// FriesGo Global V3.2 Step 1: Zero-Waste Permanent Opportunity & Buyer Intelligence Warehouse API
// Endpoints:
//   - POST /api/internal/intel/ingest   : Internal service-token endpoint called automatically after every daily radar fetch
//   - GET  /api/intel/summary           : Authenticated summary counts, country/product/category breakdowns
//   - GET  /api/intel/items             : Authenticated multi-filter archive search (country, region, cat, product, has_contact, active_only, q)
//   - GET  /api/intel/buyers            : Authenticated aggregated global buyer / EPC / design institute directory (repeat-winner tracking)
//   - POST /api/intel/items/:uid/claim  : Authenticated 1-click claim into CRM `companies` table with dedupe & collision detection

import { randomOpsId, timingSafeEqualStr } from "../../../shared/ops_ledger.js";
import { requireLegacyMainInternal } from "../auth.js";
import {
  batchDedupeCandidates,
  ensureCompanyOriginEvidence,
  isBareHomepageUrl,
  upsertCompanyPoolMeta,
} from "./companies.js";
import { extractCleanDomain, isPublicOrPlatformDomain, json, normalizeCompanyName, nowIso, parseJsonBody, sanitizeSafeHttpUrl } from "../utils.js";

function safeStr(v, maxLen = 200) {
  return String(v == null ? "" : v).trim().slice(0, maxLen);
}
const randomId = (prefix) => randomOpsId(prefix);

const INVALID_BUYER_NAMES = new Set([
  "global", "world", "unknown", "n/a", "none", "null", "ifc", "adb", "afdb", "idb", "ebrd", "world bank",
  "china", "india", "vietnam", "mexico", "brazil", "indonesia", "saudi arabia", "norway", "japan", "korea",
  "turkey", "egypt", "nigeria", "jordan", "peru", "thailand", "malaysia", "philippines", "kazakhstan", "uzbekistan",
  "中企", "中国", "我国", "外媒", "快讯", "要闻", "首单", "西非首单", "挪威", "越南", "印尼", "沙特", "阿联酋",
  "巴西", "墨西哥", "泰国", "印度", "尼日利亚", "埃及", "土耳其", "政府", "国家", "业主", "采购方", "未提及",
]);
const INVALID_BUYER_RE = /(?:^view\s+notice$|首单|要闻|快讯|测试|战略|这笔账|碳减排|减排量)/i;

function isValidBuyerEntity(name) {
  const s = safeStr(name, 180);
  if (!s || s.length < 2) return false;
  if (INVALID_BUYER_NAMES.has(s.toLowerCase())) return false;
  if (INVALID_BUYER_RE.test(s)) return false;
  return true;
}

const PRODUCT_TAG_RULES = [
  ["valve", /\bvalves?\b|阀门|球阀|闸阀|蝶阀|泵阀/i],
  ["pump", /\bpumps?\b|水泵|离心泵|排涝泵|灌溉泵|渣浆泵|泵站/i],
  ["pipe", /\bpipes?\b|\bpipelines?\b|\bhdpe\b|\bpvc\b|管道|管件|法兰|供水|排水|输水|管网/i],
  ["cable", /\bcables?\b|\bwire\b|\btransmission\b|电缆|电线|光缆|输电/i],
  ["power", /\bsolar\b|\bphotovoltaic\b|\bpower\b|\bsubstation\b|\btransformer\b|\bswitchgear\b|\bgenerator\b|\bgrid\b|\bstorage\b|\bbattery\b|光伏|电站|电力|电网|变压器|开关柜|发电机|储能|配电/i],
  ["steel", /\bsteel\b|\bstructural\b|\bwarehouse\b|\bfactory\b|\broof\b|\bfastener\b|钢结构|钢构|厂房|彩钢|紧固件|建材/i],
  ["heating", /\bheating\b|\bdistrict\s+heating\b|\bboiler\b|\bthermal\b|\bhvac\b|\bchiller\b|\bheat\s+exchanger\b|热力|供热|供暖|锅炉|换热|保温管/i],
  ["mining", /\bmining\b|\bmineral\b|\brefinery\b|\boil\b|\bgas\b|\bpetrochemical\b|\bsmelter\b|矿山|油气|石化|冶炼/i],
  ["agri", /\bagricult\w*\b|\birrigation\b|\bfarm\b|\bgrain\b|\bcold\s+storage\b|农业|灌溉|农机|冷链|粮仓/i],
  ["infra", /\broad\b|\bbridge\b|\bport\b|\brail\b|\bairport\b|\bdam\b|\bcivil\s+works\b|\bconstruction\b|\bwater\b|\bsanitation\b|基建|道路|桥梁|港口|大坝|土建|水务/i],
];

export function classifyProductTags(item) {
  const hay = [
    item && item.productsCn,
    item && item.productsEn,
    item && item.titleCn,
    item && item.title,
    item && item.summary,
    item && item.angleCn,
  ]
    .filter(Boolean)
    .join(" ");
  const tags = [];
  for (const [tag, re] of PRODUCT_TAG_RULES) {
    if (re.test(hay)) tags.push(tag);
  }
  return tags.length ? tags : ["infra"];
}

export function normalizeBuyerKey(buyerName, countryEn) {
  const norm = normalizeCompanyName(buyerName || "").replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  if (!norm || norm.length < 2) return "";
  const cNorm = String(countryEn || "global")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");
  return `${norm.slice(0, 48)}|${cNorm.slice(0, 32)}`;
}

export function deriveBuyerInfo(item) {
  const cat = String((item && item.cat) || "news").trim();
  const contractor = safeStr(item && (item.contractor || item.awardedContractor), 180);
  const entity = safeStr(item && item.entity, 180);
  const rawBuyer = contractor || entity;
  const buyerName = isValidBuyerEntity(rawBuyer) ? rawBuyer : "";
  let buyerRole = "project_owner";
  if (cat === "award" && contractor) buyerRole = "awarded_contractor";
  else if (cat === "design") buyerRole = "design_institute";
  else if (cat === "news") buyerRole = "epc_news";
  else if (cat === "weather") buyerRole = "disaster_signal";
  return {
    buyerName,
    buyerRole,
    buyerKey: buyerName ? normalizeBuyerKey(buyerName, (item && item.country) || "Global") : "",
  };
}

export function deriveSourceKey(item) {
  const cat = String((item && item.cat) || "news").trim();
  const id = String((item && item.id) || "").trim();
  const src = String((item && item.source) || "").toLowerCase();
  if (id.startsWith("ebrd_") || src.includes("ebrd")) return "ebrd";
  if (id.startsWith("adb_") || src.includes("asian development bank") || src.includes("亚行")) return "adb";
  if (cat === "design" || id.startsWith("wb_cs_")) return "worldbank_design";
  if (cat === "award" || id.startsWith("wb_aw_")) return "worldbank_award";
  if (cat === "loan" || id.startsWith("wb_")) return "worldbank_tender";
  if (id.startsWith("pw_")) return "power_crisis";
  if (cat === "weather" || id.startsWith("gdacs_")) return "gdacs";
  return "gnews";
}

function mergeTagCsv(a, b) {
  const set = new Set();
  for (const raw of [a, b]) {
    for (const t of String(raw || "").split(",")) {
      const s = t.trim();
      if (s) set.add(s);
    }
  }
  return Array.from(set).sort().join(",");
}

function authenticateIntelIngest(request, env, cors) {
  if (!env || !env.DB || !env.OPS_SERVICE_TOKEN) {
    return {
      ok: false,
      res: json({ ok: false, code: "INTEL_INGEST_UNCONFIGURED", error: "DB or OPS_SERVICE_TOKEN not configured" }, 503, cors),
    };
  }
  if (String(request.headers.get("Authorization") || "").trim()) {
    return {
      ok: false,
      res: json({ ok: false, code: "USER_BEARER_FORBIDDEN", error: "Use X-OPS-Service-Token on internal ingest" }, 403, cors),
    };
  }
  const provided = String(request.headers.get("X-OPS-Service-Token") || "").trim();
  const okPrimary = timingSafeEqualStr(provided, env.OPS_SERVICE_TOKEN);
  const okPrev = env.OPS_SERVICE_TOKEN_PREV ? timingSafeEqualStr(provided, env.OPS_SERVICE_TOKEN_PREV) : false;
  if (!okPrimary && !okPrev) {
    return {
      ok: false,
      res: json({ ok: false, code: "INTEL_INGEST_AUTH_FAILED", error: "Invalid X-OPS-Service-Token" }, 401, cors),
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

async function computeStableUid(item) {
  const rawId = safeStr(item && item.id, 120);
  const srcKey = deriveSourceKey(item);
  // World Bank / EBRD / ADB IDs are naturally stable across runs; news_N / pw_N / gdacs_N indices shift daily, so hash URL+title!
  if (rawId && /^(wb_|ebrd_|adb_)/i.test(rawId)) {
    return rawId;
  }
  const seed = `${srcKey}|${safeStr(item && item.url, 300)}|${safeStr(item && item.title, 200)}`;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed));
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 20);
  return `${srcKey}_${hex}`;
}

async function runStatementsInBatches(db, statements, chunkSize = 40) {
  if (!statements.length) return;
  const canBatch = typeof db.batch === "function";
  for (let i = 0; i < statements.length; i += chunkSize) {
    const chunk = statements.slice(i, i + chunkSize);
    if (canBatch) {
      await db.batch(chunk);
    } else {
      for (const stmt of chunk) {
        await stmt.run();
      }
    }
  }
}

export async function ingestRadarFeedToWarehouse(db, feed) {
  const items = Array.isArray(feed && feed.items) ? feed.items : [];
  const now = nowIso();
  let insertedNew = 0;
  let updatedExisting = 0;
  const touchedBuyers = new Set();

  // 1. Normalize all incoming items in memory
  const normalized = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const itemUid = await computeStableUid(raw);
    const sourceKey = deriveSourceKey(raw);
    const cat = safeStr(raw.cat || "news", 32);
    const catLabel = safeStr(raw.catLabel, 64);
    const countryEn = safeStr(raw.country || "Global", 80) || "Global";
    const countryCn = safeStr(raw.countryCn || countryEn, 80) || countryEn;
    const region = safeStr(raw.region || "全球", 40) || "全球";
    const productTags = classifyProductTags(raw).join(",");
    const title = safeStr(raw.title, 320);
    const titleCn = safeStr(raw.titleCn || title, 320);
    const summary = safeStr(raw.summary, 600);
    const { buyerName, buyerRole, buyerKey } = deriveBuyerInfo(raw);
    const contactEmail = safeStr(raw.contactEmail, 160).toLowerCase();
    const contactPhone = safeStr(raw.contactPhone, 80);
    const hasContact = contactEmail || contactPhone ? 1 : 0;
    const amount = safeStr(raw.contractPrice || raw.amount, 80);
    const itemDate = safeStr(raw.awardDate || raw.date, 20);
    const deadline = safeStr(raw.deadline, 20);
    const procGroup = safeStr(raw.procGroup, 16);
    const sourceName = safeStr(raw.source, 100);
    const sourceUrl = sanitizeSafeHttpUrl(raw.url, 500);
    const productsCn = safeStr(raw.productsCn, 240);
    const angleCn = safeStr(raw.angleCn, 400);
    const rawJson = JSON.stringify(raw).slice(0, 4000);
    normalized.push({
      itemUid,
      sourceKey,
      cat,
      catLabel,
      countryEn,
      countryCn,
      region,
      productTags,
      title,
      titleCn,
      summary,
      buyerName,
      buyerRole,
      buyerKey,
      contactEmail,
      contactPhone,
      hasContact,
      amount,
      itemDate,
      deadline,
      procGroup,
      sourceName,
      sourceUrl,
      productsCn,
      angleCn,
      rawJson,
    });
  }

  // 2. Bulk pre-fetch existing item_uids (chunks of 50)
  const existingItemUids = new Set();
  const uniqueItemUids = Array.from(new Set(normalized.map((x) => x.itemUid)));
  for (let i = 0; i < uniqueItemUids.length; i += 50) {
    const chunk = uniqueItemUids.slice(i, i + 50);
    const placeholders = chunk.map(() => "?").join(",");
    const res = await db
      .prepare(`SELECT item_uid FROM intel_archive_items WHERE item_uid IN (${placeholders})`)
      .bind(...chunk)
      .all();
    for (const r of (res && res.results) || []) {
      if (r && r.item_uid) existingItemUids.add(r.item_uid);
    }
  }

  // 3. Bulk pre-fetch existing buyers (chunks of 50)
  const buyerState = new Map();
  const uniqueBuyerKeys = Array.from(new Set(normalized.map((x) => x.buyerKey).filter(Boolean)));
  for (let i = 0; i < uniqueBuyerKeys.length; i += 50) {
    const chunk = uniqueBuyerKeys.slice(i, i + 50);
    const placeholders = chunk.map(() => "?").join(",");
    const res = await db
      .prepare(
        `SELECT buyer_key, buyer_role, product_tags, latest_project_date FROM intel_buyers WHERE buyer_key IN (${placeholders})`
      )
      .bind(...chunk)
      .all();
    for (const r of (res && res.results) || []) {
      if (r && r.buyer_key) {
        buyerState.set(r.buyer_key, {
          buyer_role: r.buyer_role || "",
          product_tags: r.product_tags || "",
          latest_project_date: r.latest_project_date || "",
        });
      }
    }
  }

  // 4. Prepare batched item + buyer statements
  const itemStmts = [];
  const buyerStmts = [];

  for (const x of normalized) {
    const isNewItem = !existingItemUids.has(x.itemUid);
    if (isNewItem) {
      existingItemUids.add(x.itemUid);
      itemStmts.push(
        db
          .prepare(
            `INSERT INTO intel_archive_items (
              item_uid, source_key, cat, cat_label, country_en, country_cn, region, product_tags,
              title, title_cn, summary, buyer_name, buyer_key, buyer_role,
              contact_email, contact_phone, has_contact, amount, item_date, deadline, proc_group,
              source_name, source_url, products_cn, angle_cn, raw_json,
              first_seen_at, last_seen_at, seen_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
          )
          .bind(
            x.itemUid,
            x.sourceKey,
            x.cat,
            x.catLabel,
            x.countryEn,
            x.countryCn,
            x.region,
            x.productTags,
            x.title,
            x.titleCn,
            x.summary,
            x.buyerName,
            x.buyerKey,
            x.buyerRole,
            x.contactEmail,
            x.contactPhone,
            x.hasContact,
            x.amount,
            x.itemDate,
            x.deadline,
            x.procGroup,
            x.sourceName,
            x.sourceUrl,
            x.productsCn,
            x.angleCn,
            x.rawJson,
            now,
            now
          )
      );
      insertedNew += 1;
    } else {
      itemStmts.push(
        db
          .prepare(
            `UPDATE intel_archive_items
             SET cat_label = CASE WHEN ? != '' THEN ? ELSE cat_label END,
                 country_en = ?, country_cn = ?, region = ?, product_tags = ?,
                 title_cn = CASE WHEN ? != '' THEN ? ELSE title_cn END,
                 summary = CASE WHEN ? != '' THEN ? ELSE summary END,
                 contact_email = CASE WHEN ? != '' THEN ? ELSE contact_email END,
                 contact_phone = CASE WHEN ? != '' THEN ? ELSE contact_phone END,
                 has_contact = CASE WHEN ? = 1 OR has_contact = 1 THEN 1 ELSE 0 END,
                 deadline = CASE WHEN ? != '' THEN ? ELSE deadline END,
                 last_seen_at = ?,
                 seen_count = seen_count + 1
             WHERE item_uid = ?`
          )
          .bind(
            x.catLabel,
            x.catLabel,
            x.countryEn,
            x.countryCn,
            x.region,
            x.productTags,
            x.titleCn,
            x.titleCn,
            x.summary,
            x.summary,
            x.contactEmail,
            x.contactEmail,
            x.contactPhone,
            x.contactPhone,
            x.hasContact,
            x.deadline,
            x.deadline,
            now,
            x.itemUid
          )
      );
      updatedExisting += 1;
    }

    // Aggregate into `intel_buyers` (only increment project/award/design counts when item_uid is brand new!)
    if (x.buyerKey && x.buyerName) {
      touchedBuyers.add(x.buyerKey);
      const existingBuyer = buyerState.get(x.buyerKey);
      const addAward = x.cat === "award" ? 1 : 0;
      const addDesign = x.cat === "design" ? 1 : 0;
      if (!existingBuyer) {
        buyerState.set(x.buyerKey, {
          buyer_role: x.buyerRole,
          product_tags: x.productTags,
          latest_project_date: x.itemDate,
        });
        buyerStmts.push(
          db
            .prepare(
              `INSERT INTO intel_buyers (
                buyer_key, buyer_name, buyer_role, country_en, country_cn, region,
                contact_email, contact_phone, has_contact, product_tags,
                project_count, award_count, design_count,
                latest_project_uid, latest_project_date, latest_project_title, latest_amount,
                first_seen_at, last_seen_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              x.buyerKey,
              x.buyerName,
              x.buyerRole,
              x.countryEn,
              x.countryCn,
              x.region,
              x.contactEmail,
              x.contactPhone,
              x.hasContact,
              x.productTags,
              addAward,
              addDesign,
              x.itemUid,
              x.itemDate,
              x.titleCn || x.title,
              x.amount,
              now,
              now
            )
        );
      } else {
        const mergedTags = mergeTagCsv(existingBuyer.product_tags, x.productTags);
        const isNewer = x.itemDate && (!existingBuyer.latest_project_date || x.itemDate >= existingBuyer.latest_project_date);
        const nextRole =
          x.buyerRole === "awarded_contractor" || existingBuyer.buyer_role === "awarded_contractor"
            ? "awarded_contractor"
            : x.buyerRole === "design_institute" || existingBuyer.buyer_role === "design_institute"
              ? "design_institute"
              : existingBuyer.buyer_role || x.buyerRole;
        buyerState.set(x.buyerKey, {
          buyer_role: nextRole,
          product_tags: mergedTags,
          latest_project_date: isNewer ? x.itemDate : existingBuyer.latest_project_date,
        });
        buyerStmts.push(
          db
            .prepare(
              `UPDATE intel_buyers
               SET buyer_role = ?,
                   contact_email = CASE WHEN ? != '' THEN ? ELSE contact_email END,
                   contact_phone = CASE WHEN ? != '' THEN ? ELSE contact_phone END,
                   has_contact = CASE WHEN ? = 1 OR has_contact = 1 THEN 1 ELSE 0 END,
                   product_tags = ?,
                   project_count = project_count + ?,
                   award_count = award_count + ?,
                   design_count = design_count + ?,
                   latest_project_uid = CASE WHEN ? = 1 THEN ? ELSE latest_project_uid END,
                   latest_project_date = CASE WHEN ? = 1 THEN ? ELSE latest_project_date END,
                   latest_project_title = CASE WHEN ? = 1 THEN ? ELSE latest_project_title END,
                   latest_amount = CASE WHEN ? = 1 AND ? != '' THEN ? ELSE latest_amount END,
                   last_seen_at = ?
               WHERE buyer_key = ?`
            )
            .bind(
              nextRole,
              x.contactEmail,
              x.contactEmail,
              x.contactPhone,
              x.contactPhone,
              x.hasContact,
              mergedTags,
              isNewItem ? 1 : 0,
              isNewItem ? addAward : 0,
              isNewItem ? addDesign : 0,
              isNewer ? 1 : 0,
              x.itemUid,
              isNewer ? 1 : 0,
              x.itemDate,
              isNewer ? 1 : 0,
              x.titleCn || x.title,
              isNewer ? 1 : 0,
              x.amount,
              x.amount,
              now,
              x.buyerKey
            )
        );
      }
    }
  }

  await runStatementsInBatches(db, itemStmts, 40);
  await runStatementsInBatches(db, buyerStmts, 40);

  const totItemsRow = await db.prepare("SELECT COUNT(*) AS cnt FROM intel_archive_items").first();
  const totBuyersRow = await db.prepare("SELECT COUNT(*) AS cnt FROM intel_buyers").first();
  return {
    ingested: normalized.length,
    insertedNew,
    updatedExisting,
    buyersTouched: touchedBuyers.size,
    totalArchiveItems: Number((totItemsRow && totItemsRow.cnt) || 0),
    totalBuyers: Number((totBuyersRow && totBuyersRow.cnt) || 0),
  };
}

export async function handleIntelWarehouseRoutes(request, env, cors, url) {
  const path = url.pathname;

  // 1. Internal service-token auto-ingest endpoint (called daily by GitHub Actions after radar fetch)
  if (path === "/api/internal/intel/ingest" && request.method === "POST") {
    const auth = authenticateIntelIngest(request, env, cors);
    if (!auth.ok) return auth.res;
    const body = await parseJsonBody(request);
    if (!body || !body.feed || !Array.isArray(body.feed.items)) {
      return json({ ok: false, error: "feed.items array is required" }, 400, cors);
    }
    const stats = await ingestRadarFeedToWarehouse(env.DB, body.feed);
    return json({ ok: true, envName: auth.envName, ...stats }, 200, cors);
  }

  if (!path.startsWith("/api/intel/")) return null;

  // All team-facing warehouse endpoints require active main-org internal membership (multi-tenant isolation, QA01)
  const auth = await requireLegacyMainInternal(request, env, cors);
  if (!auth.ok) return auth.response;
  const actor = auth.actor;
  const scopedOrgId = auth.v4 ? (auth.orgId || "org_friesgo_main") : null;

  // 2. GET /api/intel/summary
  if (path === "/api/intel/summary" && request.method === "GET") {
    const totals = await env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM intel_archive_items) AS total_items,
        (SELECT COUNT(*) FROM intel_archive_items WHERE has_contact = 1) AS items_with_contact,
        (SELECT COUNT(*) FROM intel_archive_items WHERE claimed_company_id IS NOT NULL AND claimed_company_id != '') AS claimed_items,
        (SELECT COUNT(*) FROM intel_buyers) AS total_buyers,
        (SELECT COUNT(*) FROM intel_buyers WHERE project_count >= 2) AS repeat_buyers,
        (SELECT MAX(last_seen_at) FROM intel_archive_items) AS latest_ingested_at`
    ).first();

    const byCatRes = await env.DB.prepare(
      "SELECT cat, COUNT(*) AS cnt FROM intel_archive_items GROUP BY cat ORDER BY cnt DESC"
    ).all();
    const topCountriesRes = await env.DB.prepare(
      "SELECT country_en, country_cn, region, COUNT(*) AS cnt FROM intel_archive_items GROUP BY country_en, country_cn, region ORDER BY cnt DESC LIMIT 20"
    ).all();
    const tagRows = await env.DB.prepare("SELECT product_tags FROM intel_archive_items").all();
    const productCounts = {};
    for (const r of tagRows.results || []) {
      for (const t of String((r && r.product_tags) || "").split(",")) {
        const k = t.trim();
        if (k) productCounts[k] = (productCounts[k] || 0) + 1;
      }
    }

    return json(
      {
        ok: true,
        summary: {
          totalItems: Number((totals && totals.total_items) || 0),
          itemsWithContact: Number((totals && totals.items_with_contact) || 0),
          claimedItems: Number((totals && totals.claimed_items) || 0),
          totalBuyers: Number((totals && totals.total_buyers) || 0),
          repeatBuyers: Number((totals && totals.repeat_buyers) || 0),
          latestIngestedAt: (totals && totals.latest_ingested_at) || null,
          byCategory: byCatRes.results || [],
          topCountries: topCountriesRes.results || [],
          byProductTag: productCounts,
        },
      },
      200,
      cors
    );
  }

  // 3. GET /api/intel/items
  if (path === "/api/intel/items" && request.method === "GET") {
    const sp = url.searchParams;
    const country = safeStr(sp.get("country"), 80);
    const region = safeStr(sp.get("region"), 40);
    const cat = safeStr(sp.get("cat"), 32);
    const product = safeStr(sp.get("product"), 32).toLowerCase();
    const hasContact = sp.get("has_contact") === "1";
    const activeOnly = sp.get("active_only") === "1";
    const q = safeStr(sp.get("q"), 100).toLowerCase();
    const limit = Math.max(1, Math.min(100, Number(sp.get("limit") || 30)));
    const offset = Math.max(0, Number(sp.get("offset") || 0));

    const where = [];
    const binds = [];
    if (country) {
      where.push("(LOWER(country_en) = LOWER(?) OR country_cn = ?)");
      binds.push(country, country);
    }
    if (region) {
      where.push("region = ?");
      binds.push(region);
    }
    if (cat) {
      where.push("cat = ?");
      binds.push(cat);
    }
    if (product) {
      where.push("(',' || product_tags || ',') LIKE ?");
      binds.push(`%,${product},%`);
    }
    if (hasContact) {
      where.push("has_contact = 1");
    }
    if (activeOnly) {
      const todayBjt = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
      where.push("(deadline = '' OR deadline >= ?)");
      binds.push(todayBjt);
    }
    if (q) {
      where.push(
        "(LOWER(title) LIKE ? OR LOWER(title_cn) LIKE ? OR LOWER(buyer_name) LIKE ? OR LOWER(country_cn) LIKE ? OR LOWER(country_en) LIKE ? OR LOWER(products_cn) LIKE ? OR LOWER(contact_email) LIKE ?)"
      );
      const like = `%${q}%`;
      binds.push(like, like, like, like, like, like, like);
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const countRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM intel_archive_items ${whereSql}`)
      .bind(...binds)
      .first();
    const rowsRes = await env.DB.prepare(
      `SELECT item_uid, source_key, cat, cat_label, country_en, country_cn, region, product_tags,
              title, title_cn, summary, buyer_name, buyer_key, buyer_role,
              contact_email, contact_phone, has_contact, amount, item_date, deadline, proc_group,
              source_name, source_url, products_cn, angle_cn,
              first_seen_at, last_seen_at, seen_count, claimed_company_id
       FROM intel_archive_items
       ${whereSql}
       ORDER BY item_date DESC, last_seen_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...binds, limit, offset)
      .all();

    return json(
      {
        ok: true,
        total: Number((countRow && countRow.cnt) || 0),
        limit,
        offset,
        items: rowsRes.results || [],
      },
      200,
      cors
    );
  }

  // 4. GET /api/intel/buyers
  if (path === "/api/intel/buyers" && request.method === "GET") {
    const sp = url.searchParams;
    const country = safeStr(sp.get("country"), 80);
    const region = safeStr(sp.get("region"), 40);
    const role = safeStr(sp.get("role"), 40);
    const product = safeStr(sp.get("product"), 32).toLowerCase();
    const hasContact = sp.get("has_contact") === "1";
    const minProjects = Math.max(1, Number(sp.get("min_projects") || 1));
    const q = safeStr(sp.get("q"), 100).toLowerCase();
    const limit = Math.max(1, Math.min(100, Number(sp.get("limit") || 30)));
    const offset = Math.max(0, Number(sp.get("offset") || 0));

    const where = ["project_count >= ?"];
    const binds = [minProjects];
    if (country) {
      where.push("(LOWER(country_en) = LOWER(?) OR country_cn = ?)");
      binds.push(country, country);
    }
    if (region) {
      where.push("region = ?");
      binds.push(region);
    }
    if (role) {
      where.push("buyer_role = ?");
      binds.push(role);
    }
    if (product) {
      where.push("(',' || product_tags || ',') LIKE ?");
      binds.push(`%,${product},%`);
    }
    if (hasContact) {
      where.push("has_contact = 1");
    }
    if (q) {
      where.push("(LOWER(buyer_name) LIKE ? OR LOWER(country_cn) LIKE ? OR LOWER(country_en) LIKE ? OR LOWER(contact_email) LIKE ? OR LOWER(latest_project_title) LIKE ?)");
      const like = `%${q}%`;
      binds.push(like, like, like, like, like);
    }

    const whereSql = `WHERE ${where.join(" AND ")}`;
    const countRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM intel_buyers ${whereSql}`)
      .bind(...binds)
      .first();
    const rowsRes = await env.DB.prepare(
      `SELECT * FROM intel_buyers
       ${whereSql}
       ORDER BY project_count DESC, award_count DESC, latest_project_date DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...binds, limit, offset)
      .all();

    return json(
      {
        ok: true,
        total: Number((countRow && countRow.cnt) || 0),
        limit,
        offset,
        buyers: rowsRes.results || [],
      },
      200,
      cors
    );
  }

  // 5. POST /api/intel/items/:uid/claim -> 1-click claim into `companies` CRM with dedupe guard
  const claimMatch = path.match(/^\/api\/intel\/items\/([^/]+)\/claim$/);
  if (claimMatch && request.method === "POST") {
    let itemUid = "";
    try {
      itemUid = decodeURIComponent(claimMatch[1]);
    } catch {
      return json({ ok: false, code: "INVALID_ITEM_UID", error: "无效的商机编号格式" }, 400, cors);
    }
    const item = await env.DB.prepare("SELECT * FROM intel_archive_items WHERE item_uid = ?").bind(itemUid).first();
    if (!item) {
      return json({ ok: false, code: "INTEL_ITEM_NOT_FOUND", error: "未找到该归档商机" }, 404, cors);
    }
    if (item.claimed_company_id) {
      return json(
        { ok: true, alreadyClaimed: true, companyId: item.claimed_company_id, message: "该商机已认领入团队公海" },
        200,
        cors
      );
    }

    const canonicalName = safeStr(item.buyer_name || item.title_cn || item.title, 140);
    if (!canonicalName) {
      return json({ ok: false, error: "该线索缺少可建档公司或项目名称" }, 400, cors);
    }

    // Collision / dedupe check strictly scoped to authorized org (QA01)
    const dedupe = await batchDedupeCandidates(
      env.DB,
      [
        {
          canonical_name: canonicalName,
          country_en: item.country_en,
          email: item.contact_email,
          phone: item.contact_phone,
        },
      ],
      scopedOrgId
    );
    const hit = dedupe[0];
    const safeOriginUrl = sanitizeSafeHttpUrl(item.source_url || "", 320);
    if (hit && hit.status === "existing" && hit.matched_company_id) {
      await env.DB.prepare("UPDATE intel_archive_items SET claimed_company_id = ? WHERE item_uid = ?")
        .bind(hit.matched_company_id, itemUid)
        .run();
      if (item.buyer_key) {
        await env.DB.prepare("UPDATE intel_buyers SET claimed_company_id = ? WHERE buyer_key = ?")
          .bind(hit.matched_company_id, item.buyer_key)
          .run();
      }
      if (safeOriginUrl) {
        const curPm = await env.DB.prepare("SELECT evidence_url FROM company_pool_meta WHERE company_id = ?").bind(hit.matched_company_id).first();
        const curEv = sanitizeSafeHttpUrl((curPm && curPm.evidence_url) || "", 320);
        if (!curEv || (!isBareHomepageUrl(safeOriginUrl) && isBareHomepageUrl(curEv))) {
          await upsertCompanyPoolMeta(env.DB, hit.matched_company_id, { evidence_url: safeOriginUrl }, scopedOrgId || "org_friesgo_main");
        }
        await ensureCompanyOriginEvidence(env.DB, hit.matched_company_id, safeOriginUrl, item.source_key || "worldbank", actor.id, nowIso());
      }
      return json(
        {
          ok: true,
          alreadyClaimed: true,
          dedupedExisting: true,
          companyId: hit.matched_company_id,
          message: "团队客户库中已存在该企业，已自动关联防撞单",
        },
        200,
        cors
      );
    }

    const companyId = randomId("cmp");
    const now = nowIso();
    const normName = normalizeCompanyName(canonicalName);
    const rawDomain = extractCleanDomain(item.contact_email || "");
    const domain = isPublicOrPlatformDomain(rawDomain) ? "" : rawDomain;
    const noteText = safeStr(`自动商机沉淀库加入｜${item.source_name || item.source_key}｜${item.title_cn || item.title}｜${item.source_url || ""}`, 500);
    if (scopedOrgId) {
      await env.DB.prepare(
        `INSERT INTO companies (
          id, org_id, canonical_name, norm_name, country_en, city,
          website, website_domain, industry_type, buyer_type, product_summary, note,
          derived_contact_status, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, 'uncontacted', ?, ?, ?)`
      )
        .bind(
          companyId,
          scopedOrgId,
          canonicalName,
          normName,
          item.country_en || "Global",
          domain,
          item.cat_label || item.cat || "intel_warehouse",
          item.buyer_role || "project_owner",
          safeStr(item.products_cn || item.title_cn, 240),
          noteText,
          actor.id,
          now,
          now
        )
        .run();
    } else {
      await env.DB.prepare(
        `INSERT INTO companies (
          id, canonical_name, norm_name, country_en, city,
          website, website_domain, industry_type, buyer_type, product_summary, note,
          derived_contact_status, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, 'uncontacted', ?, ?, ?)`
      )
        .bind(
          companyId,
          canonicalName,
          normName,
          item.country_en || "Global",
          domain,
          item.cat_label || item.cat || "intel_warehouse",
          item.buyer_role || "project_owner",
          safeStr(item.products_cn || item.title_cn, 240),
          noteText,
          actor.id,
          now,
          now
        )
        .run();
    }

    if (item.contact_email || item.contact_phone) {
      const contactId = randomId("ct");
      await env.DB.prepare(
        `INSERT INTO company_contacts (
          id, company_id, name, role, email, phone_e164, source_type, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          contactId,
          companyId,
          canonicalName,
          item.buyer_role || "procurement",
          item.contact_email || "",
          item.contact_phone || "",
          `intel_warehouse:${item.source_key}`,
          now,
          now
        )
        .run();
    }

    if (safeOriginUrl) {
      await ensureCompanyOriginEvidence(env.DB, companyId, safeOriginUrl, item.source_key || "worldbank", actor.id, now);
    }
    await upsertCompanyPoolMeta(
      env.DB,
      companyId,
      {
        source_channel: "intel_item",
        source_ref_id: item.buyer_key || itemUid,
        product_line: String(item.product_tags || "").split(",")[0].trim() || "all",
        tier_grade: item.has_contact ? "A" : "B",
        peer_class: "buyer",
        evidence_url: safeOriginUrl || (domain ? `https://${domain}` : ""),
        triage_reason: "从商机沉淀库一键认领入池",
        triage_updated_by: actor.display_name,
      },
      scopedOrgId || "org_friesgo_main"
    );

    await env.DB.prepare("UPDATE intel_archive_items SET claimed_company_id = ? WHERE item_uid = ?")
      .bind(companyId, itemUid)
      .run();
    if (item.buyer_key) {
      await env.DB.prepare("UPDATE intel_buyers SET claimed_company_id = ? WHERE buyer_key = ?")
        .bind(companyId, item.buyer_key)
        .run();
    }

    return json(
      {
        ok: true,
        alreadyClaimed: false,
        companyId,
        collisionWarning: hit && hit.status === "suspect_duplicate" ? hit : null,
        message: "已一键加入团队客户库并关联档案",
      },
      201,
      cors
    );
  }

  return null;
}
