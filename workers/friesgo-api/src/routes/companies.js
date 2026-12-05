// Unified Enterprise Master Pool, Batch Dedupe, Lossless Reversible Merge,
// Physically Isolated OSM Raw Pool (ODbL), Quotes/Compliance Ledger, and Metadata Search Logs

import { timingSafeEqualStr } from "../../../shared/ops_ledger.js";
import { requireLegacyMainInternal } from "../auth.js";
import { randomId } from "../crypto.js";
import {
  addDaysIso,
  addSecondsIso,
  dbHasColumn,
  deriveContactStatus,
  extractCleanDomain,
  formatBjtShort,
  isPublicOrPlatformDomain,
  json,
  monotonicCompliance,
  monotonicOptOut,
  normalizeCompanyName,
  normalizeOptionalWebsiteUrl,
  normalizePhoneDigits,
  nowIso,
  parseJsonBody,
  safeJsonParse,
  sanitizeSafeHttpUrl,
  writeAuditLog,
} from "../utils.js";

const SANCTION_RED_COUNTRIES = new Set([
  "russia", "russian federation", "iran", "syria", "north korea", "dprk", "afghanistan", "venezuela",
]);
const RU_REEXPORT_HINT_RE = /(?:@[\w.-]+\.ru\b|https?:\/\/[^\s/]+\.ru(?:\/|$|\s)|\b[a-z0-9-]+\.ru\b|\+7\s?\(?(?:495|499|812|9\d{2})\b)/i;
const INVALID_SYNC_NAMES = new Set([
  "global", "world", "unknown", "n/a", "none", "null", "ifc", "adb", "afdb", "idb", "ebrd", "world bank",
  "china", "中企", "中国", "我国", "外媒", "快讯", "要闻", "政府", "国家", "业主", "采购方", "未提及",
]);
const NON_INDUSTRIAL_INTEL_RE =
  /(?:\bbein\s*media\b|broadcast(?:ing)?|转播权|超级联赛|football\s+league|\bbanobras\b|\bdevelopment\s+bank\b|\bcentral\s+bank\b|\bministry\s+of\s+finance\b|financial\s+inclusion|digitalization\s+kit|运输设备|passenger\s+vehicle|car\s+production|\bcfao\s+mobility\b)/i;
const INDUSTRIAL_OVERRIDE_RE =
  /\b(?:valve|pipe|hdpe|pe100|flange|pump|slurry|solar|photovoltaic|pv|chiller|hvac|district\s+cooling|boiler|xps|switchgear|substation|cable|irrigation)\b|阀门|管道|泵|光伏|暖通|供水|灌溉|电缆/i;
const BUYER_ROLE_ZH_MAP = {
  awarded_contractor: "EPC总包商",
  epc_contractor: "EPC总包商",
  epc_news: "EPC工程商",
  project_owner: "市政/能源业主",
  social_buyer: "社媒询价买家",
  mep_subcontractor: "机电/管道分包商",
  distributor_importer: "工程分销商/进口商",
  industrial_end_user: "工业终端工厂",
};
const PROD_TAG_ZH_MAP = {
  valve: "工业阀门",
  valve_pipe: "工业阀门 · HDPE管道",
  pump: "工业泵",
  pump_hydraulic: "工业泵 · 液压设备",
  pipe: "HDPE/工业管道",
  cable: "电力电缆",
  cable_power: "电力电缆 · 配电开关",
  power: "光伏/电力设备",
  solar_gen: "光伏与发电机组",
  steel: "钢结构/紧固件",
  steel_fastener: "钢结构 · 高强紧固件",
  infra: "市政基建工程",
  agri: "农业灌溉水利",
  heating: "供热换热/暖通设备",
  heating_boiler: "工业锅炉与换热",
  water_cold: "水处理与制冷",
  building_materials: "XPS保温/工程建材",
  mining_wear: "矿山耐磨浆体设备",
  machinery_agri: "工程及农用机械",
  automation_air: "空压与自动化设备",
  construction_hardware: "建筑五金与起重",
};

function isOpsServiceAuthorized(request, env) {
  const opsHeader = String(request.headers.get("X-OPS-Service-Token") || "").trim();
  const expectedOps = String((env && env.OPS_SERVICE_TOKEN) || "").trim();
  return Boolean(opsHeader && expectedOps && timingSafeEqualStr(opsHeader, expectedOps));
}

function inferChineseCompanyMeta(name, buyerRole, productTags, projectTitle) {
  const text = `${name || ""} ${productTags || ""} ${projectTitle || ""}`;
  const rawRole = String(buyerRole || "").trim();
  const buyerTypeZh = BUYER_ROLE_ZH_MAP[rawRole] || (/[\u4e00-\u9fff]/.test(rawRole) ? rawRole : "工业采购商");
  let industryZh = "综合工业工程";
  if (/irrigation|滴灌|灌溉|农业|agri/i.test(text)) industryZh = "农业灌溉与水利";
  else if (/water|supply|sewer|drainage|desalination|供水|排水|水务|水厂/i.test(text)) industryZh = "市政供水与排水工程";
  else if (/solar|pv|photovoltaic|power|substation|光伏|电站|电力|电网/i.test(text)) industryZh = "光伏与电力能源";
  else if (/hvac|district\s*cooling|heating|btp|itp|boiler|供冷|供热|暖通|制冷/i.test(text)) industryZh = "暖通与区域供冷供热";
  else if (/mining|slurry|smelter|oil|gas|lng|refiner|矿山|矿业|石化|油气/i.test(text)) industryZh = "工业流体与矿业";
  else if (/rail|metro|highway|bridge|port|building|铁路|公路|基建|建筑/i.test(text)) industryZh = "市政交通与基建";

  const tags = String(productTags || "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const zhProds = [];
  for (const t of tags) {
    const mapped = PROD_TAG_ZH_MAP[t] || t;
    for (const part of mapped.split(" · ")) {
      if (part && !zhProds.includes(part)) zhProds.push(part);
    }
  }
  const productSummaryZh = zhProds.slice(0, 5).join(" · ") || "工业流体与工程设备";
  return { buyerTypeZh, industryZh, productSummaryZh };
}

export function extractPhoneLast9(raw) {
  const d = normalizePhoneDigits(raw || "");
  return d.length >= 9 ? d.slice(-9) : "";
}

async function hasTable(db, tableName) {
  try {
    const r = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").bind(tableName).first();
    return Boolean(r && r.name);
  } catch {
    return false;
  }
}

const STALE_REMINDER_DEFAULT_DAYS = 27;
const TERMINAL_STAGES = new Set(["已成交", "无意向", "已作废", "同行/竞争对手"]);

function getLastActivitySql(hasContactEvents) {
  return hasContactEvents
    ? "COALESCE((SELECT MAX(ce.occurred_at) FROM contact_events ce WHERE ce.company_id = c.id), c.updated_at, c.created_at)"
    : "COALESCE(c.updated_at, c.created_at)";
}

function buildStaleActiveWhere(hasMeta, hasContactEvents) {
  const peerGuard = hasMeta ? "AND COALESCE(pm.peer_class, 'buyer') != 'direct_peer' " : "";
  const lastExpr = getLastActivitySql(hasContactEvents);
  return (
    "c.pool_stage = 'active' " +
    peerGuard +
    "AND COALESCE(c.stage, '') NOT IN ('已成交', '无意向', '已作废', '同行/竞争对手') " +
    "AND COALESCE(c.opt_out_status, 'none') = 'none' " +
    "AND COALESCE(c.compliance_status, 'pending') != 'blocked' " +
    `AND ${lastExpr} <= ?`
  );
}

function computeStaleDaysFromIso(lastIso, nowMs = Date.now()) {
  const ts = Date.parse(String(lastIso || ""));
  if (!Number.isFinite(ts) || ts <= 0) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / 86400000));
}

function chunkArray(arr, size = 40) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

async function preloadChunkDedupeMaps(db, orgId, hasOrgIdCol, hasMeta, candidates) {
  const existingIds = new Set();
  const byDomain = new Map();
  const byNormCountry = new Map();
  const byPhone9 = new Map();
  const bySourceRef = new Map();

  const claimedSet = new Set();
  const domainSet = new Set();
  const normSet = new Set();
  const phone9Set = new Set();
  const refKeyList = [];

  for (const c of candidates) {
    if (c.claimedId) claimedSet.add(c.claimedId);
    if (c.corpDom && !isPublicOrPlatformDomain(c.corpDom)) domainSet.add(c.corpDom.toLowerCase());
    if (c.normName) normSet.add(c.normName);
    if (c.phone9) phone9Set.add(c.phone9);
    if (c.refKey) refKeyList.push(c.refKey);
  }

  const orgFilterC = hasOrgIdCol ? "c.org_id = ? AND " : "";
  const orgBinds = hasOrgIdCol ? [orgId] : [];

  for (const chunk of chunkArray([...claimedSet])) {
    const ph = chunk.map(() => "?").join(",");
    const rows = (
      await db
        .prepare(`SELECT c.id FROM companies c WHERE ${orgFilterC}c.deleted_at IS NULL AND c.merged_into_id IS NULL AND c.id IN (${ph})`)
        .bind(...orgBinds, ...chunk)
        .all()
    ).results || [];
    for (const r of rows) existingIds.add(r.id);
  }

  for (const chunk of chunkArray([...domainSet])) {
    const ph = chunk.map(() => "?").join(",");
    const rows = (
      await db
        .prepare(`SELECT c.id, c.website_domain FROM companies c WHERE ${orgFilterC}c.deleted_at IS NULL AND c.merged_into_id IS NULL AND lower(c.website_domain) IN (${ph})`)
        .bind(...orgBinds, ...chunk)
        .all()
    ).results || [];
    for (const r of rows) {
      existingIds.add(r.id);
      if (r.website_domain && !isPublicOrPlatformDomain(r.website_domain)) {
        byDomain.set(String(r.website_domain).toLowerCase(), r.id);
      }
    }
  }

  for (const chunk of chunkArray([...normSet])) {
    const ph = chunk.map(() => "?").join(",");
    const rows = (
      await db
        .prepare(`SELECT c.id, c.norm_name, c.country_en FROM companies c WHERE ${orgFilterC}c.deleted_at IS NULL AND c.merged_into_id IS NULL AND c.norm_name IN (${ph})`)
        .bind(...orgBinds, ...chunk)
        .all()
    ).results || [];
    for (const r of rows) {
      existingIds.add(r.id);
      if (r.norm_name) byNormCountry.set(`${r.norm_name}|${String(r.country_en || "").toLowerCase()}`, r.id);
    }
  }

  for (const chunk of chunkArray([...phone9Set])) {
    const ph = chunk.map(() => "?").join(",");
    const ctRows = (
      await db
        .prepare(
          `SELECT cc.company_id, cc.phone_e164 FROM company_contacts cc
           INNER JOIN companies c ON c.id = cc.company_id
           WHERE ${orgFilterC}c.deleted_at IS NULL AND c.merged_into_id IS NULL
             AND cc.deleted_at IS NULL AND length(cc.phone_e164) >= 9
             AND substr(cc.phone_e164, -9) IN (${ph})`
        )
        .bind(...orgBinds, ...chunk)
        .all()
    ).results || [];
    for (const ct of ctRows) {
      const l9 = extractPhoneLast9(ct.phone_e164);
      if (l9) {
        existingIds.add(ct.company_id);
        byPhone9.set(l9, ct.company_id);
      }
    }
    if (hasMeta) {
      const pmRows = (
        await db
          .prepare(
            `SELECT pm.company_id, pm.phone_last9 FROM company_pool_meta pm
             INNER JOIN companies c ON c.id = pm.company_id
             WHERE ${orgFilterC}c.deleted_at IS NULL AND c.merged_into_id IS NULL AND pm.phone_last9 IN (${ph})`
          )
          .bind(...orgBinds, ...chunk)
          .all()
      ).results || [];
      for (const pm of pmRows) {
        if (pm.phone_last9) {
          existingIds.add(pm.company_id);
          byPhone9.set(pm.phone_last9, pm.company_id);
        }
      }
    }
  }

  if (hasMeta && refKeyList.length) {
    const refPairs = new Map();
    for (const rk of refKeyList) {
      const idx = rk.indexOf(":");
      if (idx > 0) refPairs.set(rk, [rk.slice(0, idx), rk.slice(idx + 1)]);
    }
    const refIds = [...new Set([...refPairs.values()].map((p) => p[1]).filter(Boolean))];
    for (const chunk of chunkArray(refIds)) {
      const ph = chunk.map(() => "?").join(",");
      const pmRows = (
        await db
          .prepare(
            `SELECT pm.company_id, pm.source_channel, pm.source_ref_id FROM company_pool_meta pm
             INNER JOIN companies c ON c.id = pm.company_id
             WHERE ${orgFilterC}c.deleted_at IS NULL AND c.merged_into_id IS NULL AND pm.source_ref_id IN (${ph})`
          )
          .bind(...orgBinds, ...chunk)
          .all()
      ).results || [];
      for (const pm of pmRows) {
        if (pm.source_channel && pm.source_ref_id) {
          existingIds.add(pm.company_id);
          bySourceRef.set(`${pm.source_channel}:${pm.source_ref_id}`, pm.company_id);
        }
      }
    }
  }

  return { existingIds, byDomain, byNormCountry, byPhone9, bySourceRef };
}

function addDaysYmd(days) {
  const dt = new Date(Date.now() + Number(days || 0) * 86400000);
  return dt.toISOString().slice(0, 10);
}

function assessV6Compliance(countryEn, text, url) {
  const cLow = String(countryEn || "").trim().toLowerCase();
  const hay = `${text || ""} ${url || ""}`;
  if (SANCTION_RED_COUNTRIES.has(cLow)) {
    return { compliance: "blocked", russiaRisk: "blocked", noteHint: "⛔ 高危制裁国红灯阻断，严禁开展交易" };
  }
  if (RU_REEXPORT_HINT_RE.test(hay)) {
    return { compliance: "review", russiaRisk: "suspect", noteHint: "🔴 疑似涉俄转口线索（发现 .ru 域名/邮箱或俄区号），禁止自动推进，须人工复核最终用途" };
  }
  if (cLow === "belarus") {
    return { compliance: "review", russiaRisk: "clear", noteHint: "🟡 白俄罗斯替代需求：签约前须核实合规本币收款路径与最终用途" };
  }
  return { compliance: "unchecked", russiaRisk: "clear", noteHint: "" };
}

export async function upsertCompanyPoolMeta(db, companyId, meta, orgId = "org_friesgo_main") {
  if (!(await hasTable(db, "company_pool_meta"))) return null;
  const now = nowIso();
  const tierGrade = ["S", "A", "B", "C"].includes(meta.tier_grade) ? meta.tier_grade : "B";
  const peerClass = ["buyer", "direct_peer", "potential_partner", "suspect_peer"].includes(meta.peer_class) ? meta.peer_class : "buyer";
  const importCap = ["verified_importer", "wholesale_chain", "project_contractor", "retail_single", "unverified"].includes(meta.import_capability)
    ? meta.import_capability
    : "unverified";
  const ruRisk = ["clear", "suspect", "blocked"].includes(meta.russia_reexport_risk) ? meta.russia_reexport_risk : "clear";
  const phoneLast9 = String(meta.phone_last9 || "").replace(/\D+/g, "").slice(-9);
  const existing = await db.prepare("SELECT * FROM company_pool_meta WHERE company_id = ?").bind(companyId).first();
  if (!existing) {
    await db
      .prepare(
        `INSERT INTO company_pool_meta (
           company_id, org_id, source_channel, source_ref_id, product_line, tier_grade, peer_class,
           import_capability, russia_reexport_risk, phone_last9, evidence_url, plan_b_wake_at,
           triage_reason, triage_updated_by, triage_updated_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        companyId,
        orgId || "org_friesgo_main",
        String(meta.source_channel || "manual").slice(0, 48),
        String(meta.source_ref_id || "").slice(0, 140),
        String(meta.product_line || "all").slice(0, 48),
        tierGrade,
        peerClass,
        importCap,
        ruRisk,
        phoneLast9,
        String(meta.evidence_url || "").slice(0, 320),
        String(meta.plan_b_wake_at || "").slice(0, 20),
        String(meta.triage_reason || "").slice(0, 240),
        String(meta.triage_updated_by || "").slice(0, 80),
        String(meta.triage_updated_at || (meta.triage_updated_by ? now : "")).slice(0, 40),
        now,
        now
      )
      .run();
  } else {
    await db
      .prepare(
        `UPDATE company_pool_meta
         SET source_channel = ?, source_ref_id = ?, product_line = ?, tier_grade = ?, peer_class = ?,
             import_capability = ?, russia_reexport_risk = ?, phone_last9 = ?, evidence_url = ?,
             plan_b_wake_at = ?, triage_reason = ?, triage_updated_by = ?, triage_updated_at = ?, updated_at = ?
         WHERE company_id = ?`
      )
      .bind(
        meta.source_channel != null ? String(meta.source_channel).slice(0, 48) : existing.source_channel,
        meta.source_ref_id != null ? String(meta.source_ref_id).slice(0, 140) : existing.source_ref_id,
        meta.product_line != null ? String(meta.product_line).slice(0, 48) : existing.product_line,
        meta.tier_grade != null ? tierGrade : existing.tier_grade,
        meta.peer_class != null ? peerClass : existing.peer_class,
        meta.import_capability != null ? importCap : existing.import_capability,
        meta.russia_reexport_risk != null ? ruRisk : existing.russia_reexport_risk,
        phoneLast9 || existing.phone_last9,
        meta.evidence_url != null ? String(meta.evidence_url).slice(0, 320) : existing.evidence_url,
        meta.plan_b_wake_at != null ? String(meta.plan_b_wake_at).slice(0, 20) : existing.plan_b_wake_at,
        meta.triage_reason != null ? String(meta.triage_reason).slice(0, 240) : existing.triage_reason,
        meta.triage_updated_by != null ? String(meta.triage_updated_by).slice(0, 80) : existing.triage_updated_by,
        meta.triage_updated_at != null ? String(meta.triage_updated_at).slice(0, 40) : (meta.triage_updated_by ? now : existing.triage_updated_at),
        now,
        companyId
      )
      .run();
  }
  return db.prepare("SELECT * FROM company_pool_meta WHERE company_id = ?").bind(companyId).first();
}

export function isBareHomepageUrl(rawUrl) {
  const safe = sanitizeSafeHttpUrl(rawUrl || "", 320);
  if (!safe) return false;
  try {
    const u = new URL(safe);
    return (u.pathname === "" || u.pathname === "/") && !u.search && !u.hash;
  } catch {
    return false;
  }
}

export function extractFirstHttpUrlFromText(text) {
  const m = String(text || "").match(/https?:\/\/[^\s<>"'`|｜）)\]]+/i);
  return m ? sanitizeSafeHttpUrl(m[0], 320) : "";
}

function pickOriginLabelAndKind(channel, fallbackKind = "origin") {
  const ch = String(channel || "").toLowerCase();
  if (ch === "intel_buyer" || ch === "intel_item" || /^(worldbank|adb|afdb|idb|ebrd|ungm|tender|award)/.test(ch)) {
    return { origin_label: "查看标讯原文", origin_kind: "tender" };
  }
  if (ch.startsWith("social_") || /^(youtube|tiktok|facebook|instagram|linkedin|reddit|telegram)/.test(ch)) {
    return { origin_label: "查看社媒原帖", origin_kind: "social" };
  }
  if (ch === "dd_source") {
    return { origin_label: "查看背调依据", origin_kind: "dd_source" };
  }
  return { origin_label: "查看来源原文", origin_kind: fallbackKind };
}

export function resolveCompanyOrigin({ company = {}, poolMeta = null, sources = [] } = {}) {
  const ch = (poolMeta && poolMeta.source_channel) || company.pm_source_channel || "";
  const pmUrl = sanitizeSafeHttpUrl((poolMeta && poolMeta.evidence_url) || company.pm_evidence_url || "", 320);
  const srcHttpUrls = (Array.isArray(sources) ? sources : [])
    .map((s) => ({
      url: sanitizeSafeHttpUrl(typeof s === "string" ? s : (s && s.source_url) || "", 320),
      type: typeof s === "string" ? "" : String((s && s.source_type) || ""),
    }))
    .filter((x) => Boolean(x.url));
  const nonHomePm = pmUrl && !isBareHomepageUrl(pmUrl) ? pmUrl : "";
  const nonHomeSrc = srcHttpUrls.find((x) => !isBareHomepageUrl(x.url));
  const ddObj = company.dd_profile || company.dd || safeJsonParse(company.dd_json, {});
  const ddUrl = Array.isArray(ddObj.source_urls)
    ? ddObj.source_urls.map((u) => sanitizeSafeHttpUrl(u, 320)).find(Boolean) || ""
    : "";
  const noteUrl = extractFirstHttpUrlFromText(company.note || "");

  if (nonHomePm) return { origin_url: nonHomePm, ...pickOriginLabelAndKind(ch, "evidence") };
  if (nonHomeSrc) return { origin_url: nonHomeSrc.url, ...pickOriginLabelAndKind(ch || nonHomeSrc.type, "evidence") };
  if (pmUrl) return { origin_url: pmUrl, ...pickOriginLabelAndKind(ch, "homepage") };
  if (srcHttpUrls.length) return { origin_url: srcHttpUrls[0].url, ...pickOriginLabelAndKind(ch || srcHttpUrls[0].type, "evidence") };
  if (ddUrl) return { origin_url: ddUrl, ...pickOriginLabelAndKind("dd_source", "dd_source") };
  if (noteUrl) return { origin_url: noteUrl, ...pickOriginLabelAndKind(ch || "note", "note") };
  return { origin_url: "", origin_label: "", origin_kind: "" };
}

const VALID_SOURCE_EV_TYPES = new Set(["website", "worldbank", "customs_csv", "expo", "manual", "osm", "migration"]);
function normalizeSourceEvType(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (VALID_SOURCE_EV_TYPES.has(s)) return s;
  if (/worldbank|adb|afdb|idb|ebrd|ungm|tender|award/.test(s)) return "worldbank";
  return "manual";
}

export async function ensureCompanyOriginEvidence(db, companyId, url, sourceType = "manual", actorId = "system", now = nowIso()) {
  const safeUrl = sanitizeSafeHttpUrl(url || "", 320);
  if (!safeUrl) return false;
  const existing = await db
    .prepare("SELECT id FROM source_evidences WHERE company_id = ? AND source_url = ? LIMIT 1")
    .bind(companyId, safeUrl)
    .first();
  if (existing && existing.id) return false;
  const normType = normalizeSourceEvType(sourceType);
  await db
    .prepare(
      `INSERT INTO source_evidences (id, company_id, field_scope, source_type, source_url, license_class, verified_by, verified_at, schema_version, created_at)
       VALUES (?, ?, 'company', ?, ?, 'independent', ?, ?, 1, ?)`
    )
    .bind(randomId("src"), companyId, normType, safeUrl, String(actorId || "system").slice(0, 64), now, now)
    .run();
  return true;
}

async function preloadIntelOriginMap(db, buyers) {
  const out = new Map();
  if (!buyers.length || !(await hasTable(db, "intel_archive_items"))) return out;
  const byUid = new Map();
  const uids = [...new Set(buyers.map((b) => String(b.latest_project_uid || "").trim()).filter(Boolean))];
  for (const chunk of chunkArray(uids)) {
    const ph = chunk.map(() => "?").join(",");
    const rows = (
      await db
        .prepare(`SELECT item_uid, source_url FROM intel_archive_items WHERE COALESCE(source_url, '') LIKE 'http%' AND item_uid IN (${ph})`)
        .bind(...chunk)
        .all()
    ).results || [];
    for (const r of rows) {
      const safe = sanitizeSafeHttpUrl(r.source_url, 320);
      if (safe) byUid.set(r.item_uid, safe);
    }
  }
  const missingKeys = [];
  for (const b of buyers) {
    const uidUrl = b.latest_project_uid ? byUid.get(b.latest_project_uid) : "";
    if (uidUrl) {
      out.set(b.buyer_key, uidUrl);
    } else if (b.buyer_key) {
      missingKeys.push(b.buyer_key);
    }
  }
  for (const chunk of chunkArray([...new Set(missingKeys)])) {
    const ph = chunk.map(() => "?").join(",");
    const rows = (
      await db
        .prepare(
          `SELECT buyer_key, source_url FROM intel_archive_items
           WHERE COALESCE(source_url, '') LIKE 'http%' AND buyer_key IN (${ph})
           ORDER BY item_date DESC, last_seen_at DESC`
        )
        .bind(...chunk)
        .all()
    ).results || [];
    for (const r of rows) {
      if (out.has(r.buyer_key)) continue;
      const safe = sanitizeSafeHttpUrl(r.source_url, 320);
      if (safe) out.set(r.buyer_key, safe);
    }
  }
  return out;
}

export async function recomputeCompanyDerivedState(db, companyId) {
  const comp = await db.prepare("SELECT * FROM companies WHERE id = ?").bind(companyId).first();
  if (!comp) return null;
  const now = nowIso();
  const evRankRow = await db
    .prepare(
      `SELECT MAX(CASE WHEN action_outcome = 'unsubscribed' THEN 2 WHEN action_outcome = 'rejected' THEN 1 ELSE 0 END) AS max_opt_rank
       FROM contact_events WHERE company_id = ?`
    )
    .bind(companyId)
    .first();
  const maxEvRank = Number((evRankRow && evRankRow.max_opt_rank) || 0);
  const evImpliedOptOut = maxEvRank >= 2 ? "all_blocked" : maxEvRank === 1 ? "marketing_blocked" : "none";
  const authoritativeOptOut = monotonicOptOut(comp.opt_out_status, evImpliedOptOut);

  if (authoritativeOptOut !== "none") {
    await db.prepare("DELETE FROM contact_locks WHERE company_id = ?").bind(companyId).run();
  }

  const activeLock =
    authoritativeOptOut === "none"
      ? await db
          .prepare("SELECT * FROM contact_locks WHERE company_id = ? AND expires_at > ?")
          .bind(companyId, now)
          .first()
      : null;
  const evRows = await db
    .prepare(
      "SELECT event_id, employee_id, employee_name, channel, action_outcome, summary, next_action, next_follow_date, occurred_at FROM contact_events WHERE company_id = ? ORDER BY occurred_at DESC LIMIT 50"
    )
    .bind(companyId)
    .all();
  const events = evRows.results || [];
  const derived = deriveContactStatus({
    optOutStatus: authoritativeOptOut,
    complianceStatus: comp.compliance_status,
    activeLock,
    events,
  });
  const lastSummary = events[0]
    ? {
        event_id: events[0].event_id,
        employee_id: events[0].employee_id,
        employee_name: events[0].employee_name,
        channel: events[0].channel,
        action_outcome: events[0].action_outcome,
        summary: events[0].summary,
        occurred_at: events[0].occurred_at,
      }
    : {};
  await db
    .prepare(
      `UPDATE companies
       SET opt_out_status = CASE
             WHEN ? = 'all_blocked' OR opt_out_status = 'all_blocked' THEN 'all_blocked'
             WHEN ? = 'marketing_blocked' OR opt_out_status = 'marketing_blocked' THEN 'marketing_blocked'
             ELSE opt_out_status
           END,
           derived_contact_status = ?,
           last_event_summary_json = ?,
           updated_at = ?
       WHERE id = ?`
    )
    .bind(authoritativeOptOut, authoritativeOptOut, derived, JSON.stringify(lastSummary), now, companyId)
    .run();
  return { derived, optOutStatus: authoritativeOptOut, lastSummary, activeLock, events };
}

/**
 * Classify a batch of candidate leads against the authoritative `companies` table.
 * High-confidence match:
 *   1. Exact google_place_id
 *   2. Exact non-public corporate website_domain (ONLY if same country OR exact name match; cross-country/different name on shared domain -> suspect_duplicate to protect group subsidiaries!)
 *   3. Exact normalized company name + same country + same city (when city present)
 * Suspect duplicate (ALWAYS requires human review — NEVER auto-merge):
 *   - Same shared corporate domain with different company name or different country (subsidiaries/branches)
 *   - Same normalized company name in same country with different/missing city
 *   - Same email or phone matching an existing company contact
 */
export async function batchDedupeCandidates(db, rawCandidates, orgId = null) {
  const candidates = (Array.isArray(rawCandidates) ? rawCandidates : []).slice(0, 100);
  if (!candidates.length) return [];
  const scopeClause = orgId ? " AND org_id = ?" : "";
  const scopeBind = orgId ? [orgId] : [];

  const placeIds = new Set();
  const domains = new Set();
  const normNames = new Set();
  const emails = new Set();
  const phones = new Set();
  const phoneLast9s = new Set();

  const prepared = candidates.map((c, idx) => {
    const name = String((c && (c.company || c.canonical_name || c.name)) || "").trim();
    const normName = normalizeCompanyName(name);
    const country = String((c && (c.country_en || c.country)) || "").trim();
    const city = String((c && c.city) || "").trim();
    const dom = extractCleanDomain((c && (c.website_domain || c.website || c.domain || c.email)) || "");
    const corpDom = isPublicOrPlatformDomain(dom) ? "" : dom;
    const placeId = String((c && (c.google_place_id || c.placeId)) || "").trim();
    const email = String((c && c.email) || "").trim().toLowerCase();
    const phoneDigits = normalizePhoneDigits((c && (c.phone_e164 || c.phone || c.whatsapp)) || "");
    const phoneLast9 = extractPhoneLast9(phoneDigits);

    if (placeId) placeIds.add(placeId);
    if (corpDom) domains.add(corpDom);
    if (normName) normNames.add(normName);
    if (email) emails.add(email);
    if (phoneDigits.length >= 7) phones.add(phoneDigits);
    if (phoneLast9) phoneLast9s.add(phoneLast9);

    return { idx, raw: c, name, normName, country, city, corpDom, placeId, email, phoneDigits, phoneLast9 };
  });

  const byId = new Map();
  const addComp = (row) => {
    if (row && row.id && !row.deleted_at && !row.merged_into_id) byId.set(row.id, row);
  };

  async function queryIn(sqlPrefix, values, extraBinds = []) {
    const arr = Array.from(values);
    if (!arr.length) return [];
    const ph = arr.map(() => "?").join(",");
    const res = await db.prepare(`${sqlPrefix} (${ph})`).bind(...extraBinds, ...arr).all();
    return res.results || [];
  }

  if (placeIds.size) {
    (
      await queryIn(
        `SELECT * FROM companies WHERE deleted_at IS NULL AND merged_into_id IS NULL${scopeClause} AND google_place_id IN`,
        placeIds,
        scopeBind
      )
    ).forEach(addComp);
  }
  if (domains.size) {
    (
      await queryIn(
        `SELECT * FROM companies WHERE deleted_at IS NULL AND merged_into_id IS NULL${scopeClause} AND website_domain IN`,
        domains,
        scopeBind
      )
    ).forEach(addComp);
  }
  if (normNames.size) {
    (
      await queryIn(
        `SELECT * FROM companies WHERE deleted_at IS NULL AND merged_into_id IS NULL${scopeClause} AND norm_name IN`,
        normNames,
        scopeBind
      )
    ).forEach(addComp);
  }

  const contactByEmail = new Map();
  const contactByPhone = new Map();
  const companyByPhoneLast9 = new Map();
  if (emails.size) {
    const cRows = await queryIn(
      `SELECT company_id, email, phone_e164 FROM company_contacts WHERE deleted_at IS NULL${scopeClause} AND lower(email) IN`,
      emails,
      scopeBind
    );
    const extraCompIds = new Set();
    for (const cr of cRows) {
      if (cr.email) contactByEmail.set(cr.email.toLowerCase(), cr.company_id);
      if (!byId.has(cr.company_id)) extraCompIds.add(cr.company_id);
    }
    if (extraCompIds.size) {
      (
        await queryIn(
          `SELECT * FROM companies WHERE deleted_at IS NULL AND merged_into_id IS NULL${scopeClause} AND id IN`,
          extraCompIds,
          scopeBind
        )
      ).forEach(addComp);
    }
  }
  if (phones.size) {
    const cRows = await queryIn(
      `SELECT company_id, phone_e164 FROM company_contacts WHERE deleted_at IS NULL${scopeClause} AND phone_e164 IN`,
      phones,
      scopeBind
    );
    const extraCompIds = new Set();
    for (const cr of cRows) {
      if (cr.phone_e164) contactByPhone.set(cr.phone_e164, cr.company_id);
      const l9 = extractPhoneLast9(cr.phone_e164);
      if (l9) companyByPhoneLast9.set(l9, cr.company_id);
      if (!byId.has(cr.company_id)) extraCompIds.add(cr.company_id);
    }
    if (extraCompIds.size) {
      (
        await queryIn(
          `SELECT * FROM companies WHERE deleted_at IS NULL AND merged_into_id IS NULL${scopeClause} AND id IN`,
          extraCompIds,
          scopeBind
        )
      ).forEach(addComp);
    }
  }
  if (phoneLast9s.size && (await hasTable(db, "company_pool_meta"))) {
    const mRows = await queryIn(
      `SELECT company_id, phone_last9 FROM company_pool_meta WHERE phone_last9 != ''${scopeClause} AND phone_last9 IN`,
      phoneLast9s,
      scopeBind
    );
    const extraCompIds = new Set();
    for (const mr of mRows) {
      if (mr.phone_last9) companyByPhoneLast9.set(mr.phone_last9, mr.company_id);
      if (!byId.has(mr.company_id)) extraCompIds.add(mr.company_id);
    }
    if (extraCompIds.size) {
      (
        await queryIn(
          `SELECT * FROM companies WHERE deleted_at IS NULL AND merged_into_id IS NULL${scopeClause} AND id IN`,
          extraCompIds,
          scopeBind
        )
      ).forEach(addComp);
    }
  }

  // Fetch active locks for matched companies in one batch query
  const lockMap = new Map();
  const matchedIds = Array.from(byId.keys());
  if (matchedIds.length) {
    const now = nowIso();
    const ph = matchedIds.map(() => "?").join(",");
    const lockRes = await db
      .prepare(`SELECT * FROM contact_locks WHERE expires_at > ? AND company_id IN (${ph})`)
      .bind(now, ...matchedIds)
      .all();
    for (const lk of lockRes.results || []) {
      lockMap.set(lk.company_id, lk);
    }
  }

  const allMatched = Array.from(byId.values());

  function summarizeMatch(row) {
    const lk = lockMap.get(row.id) || null;
    const status =
      row.opt_out_status !== "none" || row.compliance_status === "blocked"
        ? "stopped"
        : lk
          ? "preparing"
          : row.derived_contact_status || "uncontacted";
    return {
      id: row.id,
      canonical_name: row.canonical_name,
      country_en: row.country_en,
      city: row.city,
      website_domain: row.website_domain,
      pool_stage: row.pool_stage,
      derived_contact_status: status,
      opt_out_status: row.opt_out_status,
      compliance_status: row.compliance_status,
      last_event_summary: safeJsonParse(row.last_event_summary_json, {}),
      active_lock: lk
        ? { employee_name: lk.employee_name, channel: lk.channel, expires_at: lk.expires_at }
        : null,
    };
  }

  return prepared.map((p) => {
    let highMatch = null;
    let highReason = "";
    const suspects = [];

    for (const c of allMatched) {
      // 1. Exact Google Place ID
      if (p.placeId && c.google_place_id && c.google_place_id === p.placeId) {
        highMatch = c;
        highReason = "相同 Google Place ID";
        break;
      }
      // 2. Corporate domain match
      if (p.corpDom && c.website_domain && c.website_domain === p.corpDom) {
        const sameCountry = !p.country || !c.country_en || p.country.toLowerCase() === c.country_en.toLowerCase();
        const sameName = p.normName && c.norm_name && p.normName === c.norm_name;
        if (sameCountry && sameName) {
          highMatch = c;
          highReason = `相同企业官网域名 (${p.corpDom}) 且名称/国家一致`;
          break;
        }
        suspects.push({
          company: summarizeMatch(c),
          reason: `共享官网域名 (${p.corpDom}) 但名称或国家不同（可能是集团/子公司/分支机构，禁止自动盲合）`,
        });
        continue;
      }
      // 3. Normalized name + country match
      if (p.normName && c.norm_name && p.normName === c.norm_name) {
        const sameCountry = p.country && c.country_en && p.country.toLowerCase() === c.country_en.toLowerCase();
        const sameCity = p.city && c.city && p.city.toLowerCase() === c.city.toLowerCase();
        if (sameCountry && sameCity) {
          highMatch = c;
          highReason = `相同规范化企业名 + 同国家 (${c.country_en}) + 同城市 (${c.city})`;
          break;
        }
        if (sameCountry) {
          suspects.push({
            company: summarizeMatch(c),
            reason: `同国家同名企业（城市信息不一致或待核实，请人工确认是否为分支机构）`,
          });
        }
      }
    }

    if (!highMatch) {
      if (p.email && contactByEmail.has(p.email)) {
        const cid = contactByEmail.get(p.email);
        const comp = byId.get(cid);
        if (comp && !suspects.some((s) => s.company.id === cid)) {
          suspects.push({ company: summarizeMatch(comp), reason: `存在相同联系人邮箱 (${p.email})` });
        }
      }
      if (p.phoneDigits && contactByPhone.has(p.phoneDigits)) {
        const cid = contactByPhone.get(p.phoneDigits);
        const comp = byId.get(cid);
        if (comp && !suspects.some((s) => s.company.id === cid)) {
          suspects.push({ company: summarizeMatch(comp), reason: `存在相同联系电话（可能为集团总机，请人工核对）` });
        }
      }
      if (p.phoneLast9 && companyByPhoneLast9.has(p.phoneLast9)) {
        const cid = companyByPhoneLast9.get(p.phoneLast9);
        const comp = byId.get(cid);
        if (comp && !suspects.some((s) => s.company.id === cid)) {
          suspects.push({ company: summarizeMatch(comp), reason: `存在相同后9位号码（…${p.phoneLast9}），疑似跨区号/跨格式重复号码` });
        }
      }
    }

    if (highMatch) {
      return {
        index: p.idx,
        status: "high_match",
        reason: highReason,
        match: summarizeMatch(highMatch),
      };
    }
    if (suspects.length) {
      return {
        index: p.idx,
        status: "suspect_duplicate",
        reason: suspects[0].reason,
        candidates: suspects.slice(0, 3),
      };
    }
    return {
      index: p.idx,
      status: "new",
      reason: "公海库暂无匹配记录",
    };
  });
}

export async function handleCompanyRoutes(request, env, cors, url) {
  const path = url.pathname;
  const method = request.method;

  // 1. Paginated Global Pool / My Follow-ups / Team Activity list (strictly paginated <=50, indexed)
  if (path === "/api/companies" && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;

    const view = url.searchParams.get("view") || "pool"; // pool | mine | team
    const bucket = String(url.searchParams.get("bucket") || "").trim().toLowerCase(); // raw | pool | mine | plan_b | peer
    const country = String(url.searchParams.get("country") || "").trim();
    const poolStage = String(url.searchParams.get("pool_stage") || "").trim();
    const contactStatus = String(url.searchParams.get("contact_status") || "").trim();
    const buyerTypeFilter = String(url.searchParams.get("buyer_type") || "").trim().toLowerCase();
    const tierGrade = String(url.searchParams.get("tier_grade") || "").trim().toUpperCase();
    const peerClass = String(url.searchParams.get("peer_class") || "").trim().toLowerCase();
    const sourceChannel = String(url.searchParams.get("source_channel") || "").trim().toLowerCase();
    const planBOnly = url.searchParams.get("plan_b") === "1";
    const staleOnly = url.searchParams.get("stale_only") === "1";
    const staleDaysThreshold = Math.min(
      365,
      Math.max(1, parseInt(url.searchParams.get("stale_days") || String(STALE_REMINDER_DEFAULT_DAYS), 10) || STALE_REMINDER_DEFAULT_DAYS)
    );
    const includeCounts = url.searchParams.get("include_counts") === "1";
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "30", 10) || 30));
    const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10) || 0);
    const hasMeta = await hasTable(env.DB, "company_pool_meta");
    const hasContactEvents = await hasTable(env.DB, "contact_events");
    const lastActivitySql = getLastActivitySql(hasContactEvents);
    const staleCutoffIso = addDaysIso(-staleDaysThreshold);
    const stale27CutoffIso = addDaysIso(-STALE_REMINDER_DEFAULT_DAYS);

    const where = ["c.deleted_at IS NULL", "c.merged_into_id IS NULL"];
    const binds = [];
    if (staleOnly) {
      where.push(buildStaleActiveWhere(hasMeta, hasContactEvents));
      binds.push(staleCutoffIso);
    }
    if (auth.v4) {
      where.push("c.org_id = ?");
      binds.push(auth.orgId);
    }

    if (country && country !== "ALL") {
      where.push("c.country_en = ?");
      binds.push(country);
    }
    if (!bucket && poolStage && ["raw_pending", "verified_pool", "active"].includes(poolStage)) {
      where.push("c.pool_stage = ?");
      binds.push(poolStage);
    }
    if (contactStatus && contactStatus !== "all") {
      where.push("c.derived_contact_status = ?");
      binds.push(contactStatus);
    }
    if (buyerTypeFilter && buyerTypeFilter !== "all") {
      if (buyerTypeFilter === "non_target") {
        where.push("c.dd_json LIKE ?");
        binds.push('%"is_target_buyer":false%');
      } else {
        const mappedLabel = BUYER_ROLE_ZH_MAP[buyerTypeFilter] || buyerTypeFilter;
        where.push("(lower(c.buyer_type) = ? OR c.buyer_type = ? OR c.dd_json LIKE ?)");
        binds.push(buyerTypeFilter, mappedLabel, `%"buyer_type_code":"${buyerTypeFilter}"%`);
      }
    }
    if (hasMeta) {
      if (["S", "A", "B", "C"].includes(tierGrade)) {
        where.push("COALESCE(pm.tier_grade, 'B') = ?");
        binds.push(tierGrade);
      }
      if (peerClass === "non_peer") {
        where.push("COALESCE(pm.peer_class, 'buyer') != 'direct_peer'");
      } else if (["buyer", "direct_peer", "potential_partner", "suspect_peer"].includes(peerClass)) {
        where.push("COALESCE(pm.peer_class, 'buyer') = ?");
        binds.push(peerClass);
      }
      if (sourceChannel && sourceChannel !== "all") {
        where.push("COALESCE(pm.source_channel, 'manual') = ?");
        binds.push(sourceChannel);
      }
      if (planBOnly || bucket === "plan_b") {
        where.push("COALESCE(pm.plan_b_wake_at, '') != ''");
      }
    }
    if (bucket === "raw") {
      where.push("c.pool_stage = 'raw_pending'");
      if (hasMeta) where.push("COALESCE(pm.peer_class, 'buyer') != 'direct_peer'");
    } else if (bucket === "pool") {
      where.push("c.pool_stage = 'verified_pool'");
      if (hasMeta) where.push("COALESCE(pm.peer_class, 'buyer') != 'direct_peer' AND COALESCE(pm.plan_b_wake_at, '') = ''");
    } else if (bucket === "mine") {
      where.push("(c.pool_stage = 'active' OR c.created_by = ? OR c.updated_by = ? OR EXISTS (SELECT 1 FROM contact_events ce WHERE ce.company_id = c.id AND ce.employee_id = ?))");
      binds.push(auth.actor.id, auth.actor.id, auth.actor.id);
      if (hasMeta) where.push("COALESCE(pm.peer_class, 'buyer') != 'direct_peer'");
    } else if (bucket === "peer" && hasMeta) {
      where.push("pm.peer_class = 'direct_peer'");
    } else if (view === "mine" && !bucket) {
      where.push(
        "(c.created_by = ? OR c.updated_by = ? OR EXISTS (SELECT 1 FROM contact_events ce WHERE ce.company_id = c.id AND ce.employee_id = ?))"
      );
      binds.push(auth.actor.id, auth.actor.id, auth.actor.id);
    }
    if (q) {
      where.push(
        "(lower(c.canonical_name) LIKE ? OR lower(c.city) LIKE ? OR lower(c.website_domain) LIKE ? OR lower(c.product_summary) LIKE ? OR lower(c.industry_type) LIKE ? OR lower(c.buyer_type) LIKE ? OR lower(c.note) LIKE ? OR lower(c.dd_json) LIKE ?)"
      );
      const like = `%${q}%`;
      binds.push(like, like, like, like, like, like, like, like);
    }

    const metaJoinSql = hasMeta ? "LEFT JOIN company_pool_meta pm ON pm.company_id = c.id" : "";
    const metaSelectSql = hasMeta
      ? `, pm.source_channel AS pm_source_channel, pm.source_ref_id AS pm_source_ref_id, pm.product_line AS pm_product_line,
         pm.tier_grade AS pm_tier_grade, pm.peer_class AS pm_peer_class, pm.import_capability AS pm_import_capability,
         pm.russia_reexport_risk AS pm_russia_reexport_risk, pm.phone_last9 AS pm_phone_last9, pm.evidence_url AS pm_evidence_url,
         pm.plan_b_wake_at AS pm_plan_b_wake_at, pm.triage_reason AS pm_triage_reason, pm.triage_updated_by AS pm_triage_updated_by,
         pm.triage_updated_at AS pm_triage_updated_at`
      : "";

    const whereSql = where.join(" AND ");
    const cntRow = await env.DB
      .prepare(`SELECT COUNT(*) AS total FROM companies c ${metaJoinSql} WHERE ${whereSql}`)
      .bind(...binds)
      .first();

    const now = nowIso();
    const listRes = await env.DB
      .prepare(
        `SELECT c.*,
                ${lastActivitySql} AS last_activity_at,
                l.lock_id AS active_lock_id, l.employee_id AS lock_emp_id, l.employee_name AS lock_emp_name,
                l.channel AS lock_channel, l.expires_at AS lock_expires_at${metaSelectSql}
         FROM companies c
         ${metaJoinSql}
         LEFT JOIN contact_locks l ON l.company_id = c.id AND l.expires_at > ?
         WHERE ${whereSql}
         ORDER BY c.updated_at DESC
         LIMIT ? OFFSET ?`
      )
      .bind(now, ...binds, limit, offset)
      .all();

    const rawRows = listRes.results || [];
    const primaryContactMap = new Map();
    const srcEvMap = new Map();
    if (rawRows.length) {
      const ids = rawRows.map((r) => r.id);
      const ph = ids.map(() => "?").join(",");
      const ctRes = await env.DB
        .prepare(`SELECT company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok FROM company_contacts WHERE deleted_at IS NULL AND company_id IN (${ph}) ORDER BY created_at ASC`)
        .bind(...ids)
        .all();
      for (const ct of ctRes.results || []) {
        if (!primaryContactMap.has(ct.company_id)) primaryContactMap.set(ct.company_id, ct);
      }
      const seRes = await env.DB
        .prepare(`SELECT company_id, source_type, source_url FROM source_evidences WHERE company_id IN (${ph}) AND COALESCE(source_url, '') LIKE 'http%' ORDER BY verified_at DESC, created_at DESC`)
        .bind(...ids)
        .all();
      for (const se of seRes.results || []) {
        if (!srcEvMap.has(se.company_id)) srcEvMap.set(se.company_id, []);
        srcEvMap.get(se.company_id).push(se);
      }
    }

    let bucketCounts = null;
    if (includeCounts) {
      const orgCond = auth.v4 ? " AND c.org_id = ?" : "";
      const orgArg = auth.v4 ? [auth.orgId] : [];
      const staleWhereSql = buildStaleActiveWhere(hasMeta, hasContactEvents);
      const bRow = await env.DB
        .prepare(
          hasMeta
            ? `SELECT
                 COUNT(*) AS total,
                 SUM(CASE WHEN c.pool_stage = 'raw_pending' AND COALESCE(pm.peer_class,'buyer') != 'direct_peer' THEN 1 ELSE 0 END) AS raw_cnt,
                 SUM(CASE WHEN c.pool_stage = 'verified_pool' AND COALESCE(pm.peer_class,'buyer') != 'direct_peer' AND COALESCE(pm.plan_b_wake_at,'') = '' THEN 1 ELSE 0 END) AS pool_cnt,
                 SUM(CASE WHEN c.pool_stage = 'active' AND COALESCE(pm.peer_class,'buyer') != 'direct_peer' THEN 1 ELSE 0 END) AS active_cnt,
                 SUM(CASE WHEN COALESCE(pm.plan_b_wake_at,'') != '' THEN 1 ELSE 0 END) AS plan_b_cnt,
                 SUM(CASE WHEN pm.peer_class = 'direct_peer' THEN 1 ELSE 0 END) AS peer_cnt,
                 SUM(CASE WHEN ${staleWhereSql} THEN 1 ELSE 0 END) AS stale_27d_cnt
               FROM companies c
               LEFT JOIN company_pool_meta pm ON pm.company_id = c.id
               WHERE c.deleted_at IS NULL AND c.merged_into_id IS NULL${orgCond}`
            : `SELECT
                 COUNT(*) AS total,
                 SUM(CASE WHEN c.pool_stage = 'raw_pending' THEN 1 ELSE 0 END) AS raw_cnt,
                 SUM(CASE WHEN c.pool_stage = 'verified_pool' THEN 1 ELSE 0 END) AS pool_cnt,
                 SUM(CASE WHEN c.pool_stage = 'active' THEN 1 ELSE 0 END) AS active_cnt,
                 0 AS plan_b_cnt,
                 0 AS peer_cnt,
                 SUM(CASE WHEN ${staleWhereSql} THEN 1 ELSE 0 END) AS stale_27d_cnt
               FROM companies c
               WHERE c.deleted_at IS NULL AND c.merged_into_id IS NULL${orgCond}`
        )
        .bind(stale27CutoffIso, ...orgArg)
        .first();
      bucketCounts = {
        total: Number((bRow && bRow.total) || 0),
        raw: Number((bRow && bRow.raw_cnt) || 0),
        pool: Number((bRow && bRow.pool_cnt) || 0),
        active: Number((bRow && bRow.active_cnt) || 0),
        plan_b: Number((bRow && bRow.plan_b_cnt) || 0),
        peer: Number((bRow && bRow.peer_cnt) || 0),
        stale_27d: Number((bRow && bRow.stale_27d_cnt) || 0),
      };
    }

    const nowMs = Date.now();
    const items = rawRows.map((r) => {
      const hasLock = Boolean(r.active_lock_id && r.lock_expires_at > now);
      const effectiveStatus =
        r.opt_out_status !== "none" || r.compliance_status === "blocked"
          ? "stopped"
          : hasLock
            ? "preparing"
            : r.derived_contact_status;
      const lastActivityAt = String(r.last_activity_at || r.updated_at || r.created_at || "");
      const staleDays = computeStaleDaysFromIso(lastActivityAt, nowMs);
      const isTerminalStage = TERMINAL_STAGES.has(String(r.stage || ""));
      const isStale27d =
        String(r.pool_stage || "") === "active" &&
        !isTerminalStage &&
        String(r.opt_out_status || "none") === "none" &&
        String(r.compliance_status || "pending") !== "blocked" &&
        String(r.pm_peer_class || "buyer") !== "direct_peer" &&
        staleDays >= STALE_REMINDER_DEFAULT_DAYS;
      const ct = primaryContactMap.get(r.id) || null;
      const origin = resolveCompanyOrigin({
        company: r,
        poolMeta: hasMeta ? { source_channel: r.pm_source_channel, evidence_url: r.pm_evidence_url } : null,
        sources: srcEvMap.get(r.id) || [],
      });
      return {
        id: r.id,
        canonical_name: r.canonical_name,
        origin_url: origin.origin_url,
        origin_label: origin.origin_label,
        origin_kind: origin.origin_kind,
        aliases: safeJsonParse(r.aliases_json, []),
        country_en: r.country_en,
        city: r.city,
        address: r.address,
        website: r.website,
        website_domain: r.website_domain,
        industry_type: r.industry_type,
        buyer_type: r.buyer_type,
        product_summary: r.product_summary,
        pool_stage: r.pool_stage,
        parent_company_id: r.parent_company_id,
        google_place_id: r.google_place_id,
        compliance_status: r.compliance_status,
        opt_out_status: r.opt_out_status,
        stage: r.stage,
        next_follow_date: r.next_follow_date,
        cadence_step: r.cadence_step,
        cadence_label: r.cadence_label,
        note: r.note,
        dd_profile: safeJsonParse(r.dd_json, {}),
        derived_contact_status: effectiveStatus,
        last_activity_at: lastActivityAt,
        stale_days: staleDays,
        is_stale_27d: isStale27d,
        last_event_summary: safeJsonParse(r.last_event_summary_json, {}),
        primary_contact: ct
          ? {
              name: ct.name || "",
              role: ct.role || "",
              email: ct.email || "",
              email_verify_level: ct.email_verify_level || "guessed",
              phone_e164: ct.phone_e164 || "",
              whatsapp_ok: Boolean(ct.whatsapp_ok),
            }
          : null,
        pool_meta: hasMeta
          ? {
              source_channel: r.pm_source_channel || "manual",
              source_ref_id: r.pm_source_ref_id || "",
              product_line: r.pm_product_line || "all",
              tier_grade: r.pm_tier_grade || "B",
              peer_class: r.pm_peer_class || "buyer",
              import_capability: r.pm_import_capability || "unverified",
              russia_reexport_risk: r.pm_russia_reexport_risk || "clear",
              phone_last9: r.pm_phone_last9 || "",
              evidence_url: r.pm_evidence_url || "",
              plan_b_wake_at: r.pm_plan_b_wake_at || "",
              triage_reason: r.pm_triage_reason || "",
              triage_updated_by: r.pm_triage_updated_by || "",
              triage_updated_at: r.pm_triage_updated_at || "",
            }
          : null,
        active_lock: hasLock
          ? {
              lock_id: r.active_lock_id,
              employee_id: r.lock_emp_id,
              employee_name: r.lock_emp_name,
              channel: r.lock_channel,
              expires_at: r.lock_expires_at,
            }
          : null,
        version: r.version,
        updated_at: r.updated_at,
        created_at: r.created_at,
      };
    });

    return json(
      {
        ok: true,
        total: Number((cntRow && cntRow.total) || 0),
        limit,
        offset,
        syncedAt: now,
        ...(bucketCounts ? { bucketCounts } : {}),
        items,
      },
      200,
      cors
    );
  }

  // 2. Batch Dedupe API (Map / Radar / CSV / Manual — single batch query, no N+1)
  if (path === "/api/companies/dedupe-batch" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 256 * 1024);
    const items = Array.isArray(body.items) ? body.items : [];
    const results = await batchDedupeCandidates(env.DB, items, auth.v4 ? auth.orgId : null);
    return json({ ok: true, results }, 200, cors);
  }

  // 3. Create Company in Unified Master Pool (with source provenance & Google Terms guard)
  if (path === "/api/companies" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 128 * 1024);

    // Reject storing raw Google Places business fields as company record
    if (String(body.source_type || "").toLowerCase() === "gmaps_raw") {
      return json(
        { error: "按 Google Maps Platform 条款，禁止将 Google 原始商户字段直接写入公海主库；请先独立核实官网信息后手工建档（仅可合法附带 Place ID）", code: "GMAPS_TERMS_BLOCKED" },
        400,
        cors
      );
    }

    const name = String(body.canonical_name || body.company || "").trim();
    const country = String(body.country_en || body.country || "").trim();
    if (!name || !country) {
      return json({ error: "请填写企业名称与所在国家" }, 400, cors);
    }
    const city = String(body.city || "").trim();
    const address = String(body.address || "").trim();
    const webNorm = normalizeOptionalWebsiteUrl(body.website || "", 300);
    if (!webNorm.ok) {
      return json({ error: webNorm.error, code: "INVALID_WEBSITE_URL" }, 400, cors);
    }
    const website = webNorm.url;
    const safeSourceUrl = sanitizeSafeHttpUrl(body.source_url || "", 300) || website;
    const safeEvidenceUrl = sanitizeSafeHttpUrl(body.evidence_url || "", 300) || safeSourceUrl;
    const domRaw = extractCleanDomain(website || body.email || "");
    const corpDom = isPublicOrPlatformDomain(domRaw) ? "" : domRaw;
    const normName = normalizeCompanyName(name);
    const placeId = String(body.google_place_id || "").trim() || null;
    const sourceType = ["website", "worldbank", "customs_csv", "expo", "manual", "osm", "migration"].includes(body.source_type)
      ? body.source_type
      : "manual";
    const poolStage = ["raw_pending", "verified_pool", "active"].includes(body.pool_stage)
      ? body.pool_stage
      : "verified_pool";

    // Run dedupe unless caller explicitly passed force_create_new=true after human review
    if (!body.force_create_new) {
      const check = await batchDedupeCandidates(
        env.DB,
        [
          {
            canonical_name: name,
            country_en: country,
            city,
            website_domain: corpDom,
            google_place_id: placeId || "",
            email: body.email || "",
            phone: body.phone || "",
          },
        ],
        auth.v4 ? auth.orgId : null
      );
      const first = check[0];
      if (first && first.status === "high_match") {
        return json(
          {
            ok: false,
            code: "DUPLICATE_HIGH_MATCH",
            error: `公海库已存在高置信匹配企业「${first.match.canonical_name}」（${first.reason}），已避免重复建档`,
            match: first.match,
          },
          409,
          cors
        );
      }
      if (first && first.status === "suspect_duplicate") {
        return json(
          {
            ok: false,
            code: "DUPLICATE_SUSPECT_REVIEW",
            error: `检测到疑似重复企业（${first.reason}），请人工核对后选择关联已有企业或确认作为独立分支新建`,
            candidates: first.candidates,
          },
          409,
          cors
        );
      }
    }

    const id = String(body.id || "").trim() || randomId("cmp");
    const now = nowIso();
    const compStatus = ["unchecked", "review", "approved", "blocked"].includes(body.compliance_status)
      ? body.compliance_status
      : "unchecked";
    const optOut = ["none", "marketing_blocked", "all_blocked"].includes(body.opt_out_status)
      ? body.opt_out_status
      : "none";
    const derived = optOut !== "none" || compStatus === "blocked" ? "stopped" : "uncontacted";

    const compIdOrFallbackDd = body.dd && typeof body.dd === "object" ? { ...body.dd } : {};
    if (Array.isArray(compIdOrFallbackDd.source_urls)) {
      compIdOrFallbackDd.source_urls = compIdOrFallbackDd.source_urls.map((u) => sanitizeSafeHttpUrl(u, 300)).filter(Boolean).slice(0, 5);
    }

    const hasOrgIdCol = await dbHasColumn(env.DB, "companies", "org_id");
    const targetOrgId = auth.v4 ? auth.orgId : "org_friesgo_main";
    if (hasOrgIdCol) {
      await env.DB
        .prepare(
          `INSERT INTO companies (
             id, org_id, canonical_name, norm_name, aliases_json, country_en, city, address, website, website_domain,
             industry_type, buyer_type, product_summary, pool_stage, parent_company_id, google_place_id,
             compliance_status, dd_json, opt_out_status, opt_out_meta_json, stage, next_follow_date,
             cadence_step, cadence_label, note, last_event_summary_json, derived_contact_status,
             version, merged_into_id, deleted_at, created_by, updated_by, schema_version, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, 0, '', ?, '{}', ?, 1, NULL, NULL, ?, ?, 1, ?, ?)`
        )
        .bind(
          id,
          targetOrgId,
          name,
          normName,
          JSON.stringify(Array.isArray(body.aliases) ? body.aliases : []),
          country,
          city,
          address,
          website,
          corpDom,
          String(body.industry_type || "").trim(),
          String(body.buyer_type || "").trim(),
          String(body.product_summary || body.product || "").trim(),
          poolStage,
          body.parent_company_id || null,
          placeId,
          compStatus,
          JSON.stringify(compIdOrFallbackDd),
          optOut,
          String(body.stage || "待开发"),
          String(body.next_follow_date || ""),
          String(body.note || ""),
          derived,
          auth.actor.id,
          auth.actor.id,
          now,
          now
        )
        .run();
    } else {
      await env.DB
        .prepare(
          `INSERT INTO companies (
             id, canonical_name, norm_name, aliases_json, country_en, city, address, website, website_domain,
             industry_type, buyer_type, product_summary, pool_stage, parent_company_id, google_place_id,
             compliance_status, dd_json, opt_out_status, opt_out_meta_json, stage, next_follow_date,
             cadence_step, cadence_label, note, last_event_summary_json, derived_contact_status,
             version, merged_into_id, deleted_at, created_by, updated_by, schema_version, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, 0, '', ?, '{}', ?, 1, NULL, NULL, ?, ?, 1, ?, ?)`
        )
        .bind(
          id,
          name,
          normName,
          JSON.stringify(Array.isArray(body.aliases) ? body.aliases : []),
          country,
          city,
          address,
          website,
          corpDom,
          String(body.industry_type || "").trim(),
          String(body.buyer_type || "").trim(),
          String(body.product_summary || body.product || "").trim(),
          poolStage,
          body.parent_company_id || null,
          placeId,
          compStatus,
          JSON.stringify(compIdOrFallbackDd),
          optOut,
          String(body.stage || "待开发"),
          String(body.next_follow_date || ""),
          String(body.note || ""),
          derived,
          auth.actor.id,
          auth.actor.id,
          now,
          now
        )
        .run();
    }

    // Optional initial contact
    if (body.email || body.phone || body.contact_name) {
      const ctId = randomId("ct");
      await env.DB
        .prepare(
          `INSERT INTO company_contacts (id, company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok, source_type, verified_at, opt_out_flag, deleted_at, schema_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, ?)`
        )
        .bind(
          ctId,
          id,
          String(body.contact_name || "").trim(),
          String(body.contact_role || "").trim(),
          String(body.email || "").trim().toLowerCase(),
          ["guessed", "mx_ok", "verified"].includes(body.email_verify_level) ? body.email_verify_level : "guessed",
          normalizePhoneDigits(body.phone || ""),
          body.whatsapp_ok ? 1 : 0,
          sourceType,
          now,
          now,
          now
        )
        .run();
    }

    // Record independent source provenance
    await env.DB
      .prepare(
        `INSERT INTO source_evidences (id, company_id, field_scope, source_type, source_url, license_class, verified_by, verified_at, schema_version, created_at)
         VALUES (?, ?, 'company', ?, ?, ?, ?, ?, 1, ?)`
      )
      .bind(
        randomId("src"),
        id,
        sourceType,
        safeSourceUrl,
        sourceType === "osm" ? "ODbL" : "independent",
        auth.actor.id,
        now,
        now
      )
      .run();

    await writeAuditLog(env.DB, auth.actor, "CREATE_COMPANY", "company", id, `${name} (${country}) via ${sourceType}`);
    const v6Check = assessV6Compliance(country, `${name} ${body.email || ""} ${body.phone || ""} ${body.note || ""}`, website);
    const poolMeta = await upsertCompanyPoolMeta(
      env.DB,
      id,
      {
        source_channel: body.source_channel || sourceType,
        source_ref_id: body.source_ref_id || "",
        product_line: body.product_line || "all",
        tier_grade: body.tier_grade || "B",
        peer_class: body.peer_class || "buyer",
        import_capability: body.import_capability || "unverified",
        russia_reexport_risk: body.russia_reexport_risk || v6Check.russiaRisk,
        phone_last9: extractPhoneLast9(body.phone || body.whatsapp || ""),
        evidence_url: safeEvidenceUrl,
        plan_b_wake_at: body.plan_b_wake_at || "",
        triage_reason: body.triage_reason || "",
        triage_updated_by: auth.actor.display_name,
      },
      auth.v4 ? auth.orgId : "org_friesgo_main"
    );
    const created = await env.DB.prepare("SELECT * FROM companies WHERE id = ?").bind(id).first();
    return json({ ok: true, company: created, ...(poolMeta ? { pool_meta: poolMeta } : {}) }, 201, cors);
  }

  // 3b. V6.0 Unified Customer Pool Backfill & Idempotent Sync (Intel Buyers + Social Harvest Leads -> companies + company_pool_meta)
  if (path === "/api/companies/sync-sources" && method === "POST") {
    const opsHeader = String(request.headers.get("X-OPS-Service-Token") || "").trim();
    const expectedOps = String((env && env.OPS_SERVICE_TOKEN) || "").trim();
    let actor = null;
    let orgId = "org_friesgo_main";
    let isV4 = false;
    if (opsHeader && expectedOps && timingSafeEqualStr(opsHeader, expectedOps)) {
      actor = { id: "system_v6_sync", display_name: "V6统一库同步引擎", role: "super_admin" };
    } else {
      const auth = await requireLegacyMainInternal(request, env, cors);
      if (!auth.ok) return auth.response;
      actor = auth.actor;
      orgId = auth.v4 ? auth.orgId : "org_friesgo_main";
      isV4 = Boolean(auth.v4);
    }

    const body = await parseJsonBody(request, 16384);
    const includeIntel = body.include_intel !== false;
    const includeSocial = body.include_social !== false;
    const forceIncludeColdSocial = body.force_include_cold_social === true;
    const batchSize = Math.min(500, Math.max(1, parseInt(String(body.batch_size || "200"), 10) || 200));
    const intelCursor = String(body.intel_cursor || "").trim();
    const socialCursor = String(body.social_cursor || "").trim();
    const now = nowIso();
    const hasMeta = await hasTable(env.DB, "company_pool_meta");
    const hasIntel = includeIntel && (await hasTable(env.DB, "intel_buyers"));
    const hasSocial = includeSocial && (await hasTable(env.DB, "social_harvest_leads"));

    const hasOrgIdCol = await dbHasColumn(env.DB, "companies", "org_id");

    // Keyset-paginated unclaimed queries (no full-table scan / no 500-row starvation truncation)
    let buyers = [];
    let intelHasMore = false;
    let nextIntelCursor = intelCursor;
    let remainingIntel = 0;
    if (hasIntel) {
      const intelRaw = (
        await env.DB
          .prepare(
            `SELECT * FROM intel_buyers
             WHERE COALESCE(claimed_company_id, '') = '' AND (? = '' OR buyer_key > ?)
             ORDER BY buyer_key ASC
             LIMIT ?`
          )
          .bind(intelCursor, intelCursor, batchSize + 1)
          .all()
      ).results || [];
      if (intelRaw.length > batchSize) {
        intelHasMore = true;
        buyers = intelRaw.slice(0, batchSize);
      } else {
        buyers = intelRaw;
      }
      if (buyers.length) {
        nextIntelCursor = String(buyers[buyers.length - 1].buyer_key || "");
      }
      if (intelHasMore && nextIntelCursor) {
        const remRow = await env.DB
          .prepare("SELECT COUNT(*) AS cnt FROM intel_buyers WHERE COALESCE(claimed_company_id, '') = '' AND buyer_key > ?")
          .bind(nextIntelCursor)
          .first();
        remainingIntel = Number((remRow && remRow.cnt) || 0);
      }
    }

    let leads = [];
    let socialHasMore = false;
    let nextSocialCursor = socialCursor;
    let remainingSocial = 0;
    if (hasSocial) {
      const socialRaw = (
        await env.DB
          .prepare(
            `SELECT * FROM social_harvest_leads
             WHERE COALESCE(claimed_company_id, '') = ''
               AND intent_grade IN ('S','A','B')
               AND COALESCE(feedback_status, '') NOT LIKE 'noise%'
               AND (? = '' OR lead_uid > ?)
             ORDER BY lead_uid ASC
             LIMIT ?`
          )
          .bind(socialCursor, socialCursor, batchSize + 1)
          .all()
      ).results || [];
      if (socialRaw.length > batchSize) {
        socialHasMore = true;
        leads = socialRaw.slice(0, batchSize);
      } else {
        leads = socialRaw;
      }
      if (leads.length) {
        nextSocialCursor = String(leads[leads.length - 1].lead_uid || "");
      }
      if (socialHasMore && nextSocialCursor) {
        const remRow = await env.DB
          .prepare(
            `SELECT COUNT(*) AS cnt FROM social_harvest_leads
             WHERE COALESCE(claimed_company_id, '') = ''
               AND intent_grade IN ('S','A','B')
               AND COALESCE(feedback_status, '') NOT LIKE 'noise%'
               AND lead_uid > ?`
          )
          .bind(nextSocialCursor)
          .first();
        remainingSocial = Number((remRow && remRow.cnt) || 0);
      }
    }

    // Bounded chunked dedupe index lookup (avoids loading entire companies/contacts tables into RAM)
    const dedupeCandidates = [];
    for (const b of buyers) {
      const bName = String(b.buyer_name || "").trim();
      if (!bName) continue;
      const bDom = extractCleanDomain(String(b.contact_email || "").trim().toLowerCase());
      dedupeCandidates.push({
        claimedId: b.claimed_company_id || "",
        refKey: `intel_buyer:${b.buyer_key}`,
        corpDom: isPublicOrPlatformDomain(bDom) ? "" : bDom,
        phone9: extractPhoneLast9(String(b.contact_phone || "").trim()),
        normName: normalizeCompanyName(bName),
      });
    }
    for (const s of leads) {
      const rawAuthor = String(s.author_name || s.author_handle || "").replace(/^@+/, "").trim();
      const sName = rawAuthor ? `${rawAuthor} (${String(s.platform || "social").toUpperCase()})` : `社媒买家 ${String(s.lead_uid || "").slice(0, 10)}`;
      const sEmail = String(s.contact_email || "").trim().toLowerCase();
      const sWebsite = sanitizeSafeHttpUrl(s.contact_website || "", 260);
      const sDom = extractCleanDomain(sWebsite || sEmail);
      const srcChan = `social_${String(s.platform || "youtube").toLowerCase()}`;
      dedupeCandidates.push({
        claimedId: s.claimed_company_id || "",
        refKey: `${srcChan}:${s.lead_uid}`,
        corpDom: isPublicOrPlatformDomain(sDom) ? "" : sDom,
        phone9: extractPhoneLast9(String(s.contact_whatsapp || s.contact_phone || "").trim()),
        normName: normalizeCompanyName(sName),
      });
    }

    const { existingIds, byDomain, byNormCountry, byPhone9, bySourceRef } = dedupeCandidates.length
      ? await preloadChunkDedupeMaps(env.DB, orgId, hasOrgIdCol, hasMeta, dedupeCandidates)
      : { existingIds: new Set(), byDomain: new Map(), byNormCountry: new Map(), byPhone9: new Map(), bySourceRef: new Map() };

    let intelInserted = 0;
    let intelSkipped = 0;
    let socialInserted = 0;
    let socialSkipped = 0;
    let socialKeptHotInbox = 0;

    const intelOriginMap = buyers.length ? await preloadIntelOriginMap(env.DB, buyers) : new Map();

    if (buyers.length) {
      for (const b of buyers) {
        const name = String(b.buyer_name || "").trim();
        if (!name || name.length < 2 || INVALID_SYNC_NAMES.has(name.toLowerCase())) {
          intelSkipped++;
          continue;
        }
        const rawIntelText = `${name} ${b.latest_project_title || ""} ${b.product_tags || ""}`;
        if (NON_INDUSTRIAL_INTEL_RE.test(rawIntelText) && !INDUSTRIAL_OVERRIDE_RE.test(rawIntelText)) {
          intelSkipped++;
          continue;
        }
        const metaZh = inferChineseCompanyMeta(name, b.buyer_role, b.product_tags, b.latest_project_title);
        const country = String(b.country_en || "Global").trim() || "Global";
        const normName = normalizeCompanyName(name);
        const email = String(b.contact_email || "").trim().toLowerCase();
        const phone = String(b.contact_phone || "").trim();
        const domRaw = extractCleanDomain(email);
        const corpDom = isPublicOrPlatformDomain(domRaw) ? "" : domRaw;
        const phone9 = extractPhoneLast9(phone);
        const refKey = `intel_buyer:${b.buyer_key}`;

        const matchedId =
          (b.claimed_company_id && existingIds.has(b.claimed_company_id) ? b.claimed_company_id : null) ||
          bySourceRef.get(refKey) ||
          (corpDom ? byDomain.get(corpDom) : null) ||
          (phone9 ? byPhone9.get(phone9) : null) ||
          byNormCountry.get(`${normName}|${country.toLowerCase()}`) ||
          null;

        const intelOriginUrl = intelOriginMap.get(b.buyer_key) || "";
        const bestEvidenceUrl = intelOriginUrl || (corpDom ? `https://${corpDom}` : "");

        if (matchedId) {
          intelSkipped++;
          if (!b.claimed_company_id) {
            await env.DB.prepare("UPDATE intel_buyers SET claimed_company_id = ? WHERE buyer_key = ?").bind(matchedId, b.buyer_key).run();
          }
          if (hasMeta && bestEvidenceUrl) {
            const pm = await env.DB.prepare("SELECT evidence_url FROM company_pool_meta WHERE company_id = ?").bind(matchedId).first();
            const curEv = sanitizeSafeHttpUrl((pm && pm.evidence_url) || "", 320);
            if (!curEv || (intelOriginUrl && !isBareHomepageUrl(intelOriginUrl) && isBareHomepageUrl(curEv))) {
              await upsertCompanyPoolMeta(env.DB, matchedId, { evidence_url: bestEvidenceUrl }, orgId);
            }
          }
          if (intelOriginUrl) {
            await ensureCompanyOriginEvidence(env.DB, matchedId, intelOriginUrl, "worldbank", actor.id, now);
          }
          continue;
        }

        const compId = randomId("cmp");
        const hasCt = Boolean(email || phone || b.has_contact);
        const compCheck = assessV6Compliance(country, `${name} ${email} ${phone} ${b.latest_project_title || ""}`, "");
        const poolStage = hasCt || Number(b.award_count || 0) >= 1 ? "verified_pool" : "raw_pending";
        const tierGrade = Number(b.award_count || 0) >= 1 && hasCt ? "S" : hasCt || Number(b.project_count || 0) >= 2 ? "A" : "B";
        const impCap = /epc|contractor|builder|engineering/i.test(String(b.buyer_role || "")) ? "project_contractor" : "unverified";
        const prodLine = String(b.product_tags || "").split(",")[0].trim() || "all";
        const noteParts = [
          `[商机总库自动汇入] 项目数 ${Number(b.project_count || 1)} / 中标 ${Number(b.award_count || 0)}`,
          b.latest_project_title ? `最新项目：${String(b.latest_project_title).slice(0, 140)}` : "",
          b.latest_amount ? `金额：${b.latest_amount}` : "",
          compCheck.noteHint,
        ].filter(Boolean);
        const derived = compCheck.compliance === "blocked" ? "stopped" : "uncontacted";

        if (hasOrgIdCol) {
          await env.DB
            .prepare(
              `INSERT INTO companies (
                 id, org_id, canonical_name, norm_name, aliases_json, country_en, city, address, website, website_domain,
                 industry_type, buyer_type, product_summary, pool_stage, parent_company_id, google_place_id,
                 compliance_status, dd_json, opt_out_status, opt_out_meta_json, stage, next_follow_date,
                 cadence_step, cadence_label, note, last_event_summary_json, derived_contact_status,
                 version, merged_into_id, deleted_at, created_by, updated_by, schema_version, created_at, updated_at
               ) VALUES (?, ?, ?, ?, '[]', ?, '', '', ?, ?, ?, ?, ?, ?, NULL, NULL, ?, '{}', 'none', '{}', '待开发', '', 0, '', ?, '{}', ?, 1, NULL, NULL, ?, ?, 1, ?, ?)`
            )
            .bind(
              compId,
              orgId,
              name.slice(0, 160),
              normName,
              country,
              corpDom ? `https://${corpDom}` : "",
              corpDom,
              metaZh.industryZh.slice(0, 60),
              metaZh.buyerTypeZh.slice(0, 60),
              metaZh.productSummaryZh.slice(0, 160),
              poolStage,
              compCheck.compliance,
              noteParts.join(" · ").slice(0, 480),
              derived,
              actor.id,
              actor.id,
              now,
              now
            )
            .run();
        } else {
          await env.DB
            .prepare(
              `INSERT INTO companies (
                 id, canonical_name, norm_name, aliases_json, country_en, city, address, website, website_domain,
                 industry_type, buyer_type, product_summary, pool_stage, parent_company_id, google_place_id,
                 compliance_status, dd_json, opt_out_status, opt_out_meta_json, stage, next_follow_date,
                 cadence_step, cadence_label, note, last_event_summary_json, derived_contact_status,
                 version, merged_into_id, deleted_at, created_by, updated_by, schema_version, created_at, updated_at
               ) VALUES (?, ?, ?, '[]', ?, '', '', ?, ?, ?, ?, ?, ?, NULL, NULL, ?, '{}', 'none', '{}', '待开发', '', 0, '', ?, '{}', ?, 1, NULL, NULL, ?, ?, 1, ?, ?)`
            )
            .bind(
              compId,
              name.slice(0, 160),
              normName,
              country,
              corpDom ? `https://${corpDom}` : "",
              corpDom,
              metaZh.industryZh.slice(0, 60),
              metaZh.buyerTypeZh.slice(0, 60),
              metaZh.productSummaryZh.slice(0, 160),
              poolStage,
              compCheck.compliance,
              noteParts.join(" · ").slice(0, 480),
              derived,
              actor.id,
              actor.id,
              now,
              now
            )
            .run();
        }

        if (email || phone) {
          await env.DB
            .prepare(
              `INSERT INTO company_contacts (id, company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok, source_type, verified_at, opt_out_flag, deleted_at, schema_version, created_at, updated_at)
               VALUES (?, ?, '', ?, ?, 'mx_ok', ?, 0, 'worldbank', ?, 0, NULL, 1, ?, ?)`
            )
            .bind(randomId("ct"), compId, String(b.buyer_role || "").slice(0, 60), email, normalizePhoneDigits(phone), now, now, now)
            .run();
        }

        await env.DB
          .prepare(
            `INSERT INTO source_evidences (id, company_id, field_scope, source_type, source_url, license_class, verified_by, verified_at, schema_version, created_at)
             VALUES (?, ?, 'company', 'worldbank', ?, 'independent', ?, ?, 1, ?)`
          )
          .bind(randomId("src"), compId, intelOriginUrl || `intel_buyer:${b.buyer_key}`, actor.id, now, now)
          .run();

        await upsertCompanyPoolMeta(
          env.DB,
          compId,
          {
            source_channel: "intel_buyer",
            source_ref_id: b.buyer_key,
            product_line: prodLine,
            tier_grade: tierGrade,
            peer_class: "buyer",
            import_capability: impCap,
            russia_reexport_risk: compCheck.russiaRisk,
            phone_last9: phone9,
            evidence_url: bestEvidenceUrl,
            triage_reason: "V6商机买家自动汇入统一公海",
            triage_updated_by: actor.display_name,
          },
          orgId
        );

        await env.DB.prepare("UPDATE intel_buyers SET claimed_company_id = ? WHERE buyer_key = ?").bind(compId, b.buyer_key).run();
        existingIds.add(compId);
        bySourceRef.set(refKey, compId);
        if (corpDom) byDomain.set(corpDom, compId);
        if (phone9) byPhone9.set(phone9, compId);
        byNormCountry.set(`${normName}|${country.toLowerCase()}`, compId);
        intelInserted++;
      }
    }

    if (leads.length) {
      for (const s of leads) {
        const rawAuthor = String(s.author_name || s.author_handle || "").replace(/^@+/, "").trim();
        const name = rawAuthor ? `${rawAuthor} (${String(s.platform || "social").toUpperCase()})` : `社媒买家 ${String(s.lead_uid || "").slice(0, 10)}`;
        const country = String(s.country_en || "Global").trim() || "Global";
        const normName = normalizeCompanyName(name);
        const email = String(s.contact_email || "").trim().toLowerCase();
        const phone = String(s.contact_whatsapp || s.contact_phone || "").trim();
        const website = sanitizeSafeHttpUrl(s.contact_website || "", 260);
        const safePostUrl = sanitizeSafeHttpUrl(s.post_url || "", 300);
        const safeAuthorUrl = sanitizeSafeHttpUrl(s.author_profile_url || "", 260);
        const safeSocWeb = website || safeAuthorUrl || safePostUrl;
        const domRaw = extractCleanDomain(website || email);
        const corpDom = isPublicOrPlatformDomain(domRaw) ? "" : domRaw;
        const phone9 = extractPhoneLast9(phone);
        const srcChannel = `social_${String(s.platform || "youtube").toLowerCase()}`;
        const refKey = `${srcChannel}:${s.lead_uid}`;

        const matchedId =
          (s.claimed_company_id && existingIds.has(s.claimed_company_id) ? s.claimed_company_id : null) ||
          bySourceRef.get(refKey) ||
          (corpDom ? byDomain.get(corpDom) : null) ||
          (phone9 ? byPhone9.get(phone9) : null) ||
          byNormCountry.get(`${normName}|${country.toLowerCase()}`) ||
          null;

        const bestSocEvidence = safePostUrl || safeAuthorUrl;
        if (matchedId) {
          socialSkipped++;
          if (!s.claimed_company_id) {
            await env.DB.prepare("UPDATE social_harvest_leads SET claimed_company_id = ? WHERE lead_uid = ?").bind(matchedId, s.lead_uid).run();
          }
          if (hasMeta && bestSocEvidence) {
            const pm = await env.DB.prepare("SELECT evidence_url FROM company_pool_meta WHERE company_id = ?").bind(matchedId).first();
            const curEv = sanitizeSafeHttpUrl((pm && pm.evidence_url) || "", 320);
            if (!curEv || (!isBareHomepageUrl(bestSocEvidence) && isBareHomepageUrl(curEv))) {
              await upsertCompanyPoolMeta(env.DB, matchedId, { evidence_url: bestSocEvidence }, orgId);
            }
          }
          if (bestSocEvidence) {
            await ensureCompanyOriginEvidence(env.DB, matchedId, bestSocEvidence, "manual", actor.id, now);
          }
          continue;
        }

        const isEntityLead = ["ig_contractor_profile", "fb_advertiser_page", "linkedin_public_rfq"].includes(
          String(s.source_mode || "").toLowerCase()
        );
        const hasDirectContact = Boolean(email || phone || corpDom);
        if (!forceIncludeColdSocial && !hasDirectContact && !isEntityLead) {
          socialKeptHotInbox++;
          continue;
        }

        const compId = randomId("cmp");
        const hasCt = Boolean(email || phone || s.has_contact);
        const compCheck = assessV6Compliance(country, `${name} ${email} ${phone} ${s.comment_text || ""}`, `${website} ${s.post_url || ""}`);
        const socialMetaZh = inferChineseCompanyMeta(name, "social_buyer", s.product_tags || s.product_category || "", s.comment_zh || s.comment_text || "");
        const grade = ["S", "A", "B", "C"].includes(String(s.intent_grade || "").toUpperCase()) ? String(s.intent_grade).toUpperCase() : "B";
        const poolStage = grade === "S" || grade === "A" || hasCt ? "verified_pool" : "raw_pending";
        const noteParts = [
          `[社媒热盘·${String(s.platform || "social").toUpperCase()}·${grade}级] ${String(s.comment_zh || s.comment_text || "").slice(0, 180)}`,
          s.post_url ? `原帖：${s.post_url}` : "",
          compCheck.noteHint,
        ].filter(Boolean);
        const derived = compCheck.compliance === "blocked" ? "stopped" : "uncontacted";

        if (hasOrgIdCol) {
          await env.DB
            .prepare(
              `INSERT INTO companies (
                 id, org_id, canonical_name, norm_name, aliases_json, country_en, city, address, website, website_domain,
                 industry_type, buyer_type, product_summary, pool_stage, parent_company_id, google_place_id,
                 compliance_status, dd_json, opt_out_status, opt_out_meta_json, stage, next_follow_date,
                 cadence_step, cadence_label, note, last_event_summary_json, derived_contact_status,
                 version, merged_into_id, deleted_at, created_by, updated_by, schema_version, created_at, updated_at
               ) VALUES (?, ?, ?, ?, '[]', ?, '', '', ?, ?, ?, ?, ?, ?, NULL, NULL, ?, '{}', 'none', '{}', '待开发', '', 0, '', ?, '{}', ?, 1, NULL, NULL, ?, ?, 1, ?, ?)`
            )
            .bind(
              compId,
              orgId,
              name.slice(0, 160),
              normName,
              country,
              safeSocWeb,
              corpDom,
              socialMetaZh.industryZh.slice(0, 60),
              socialMetaZh.buyerTypeZh.slice(0, 60),
              socialMetaZh.productSummaryZh.slice(0, 160),
              poolStage,
              compCheck.compliance,
              noteParts.join(" · ").slice(0, 480),
              derived,
              actor.id,
              actor.id,
              now,
              now
            )
            .run();
        } else {
          await env.DB
            .prepare(
              `INSERT INTO companies (
                 id, canonical_name, norm_name, aliases_json, country_en, city, address, website, website_domain,
                 industry_type, buyer_type, product_summary, pool_stage, parent_company_id, google_place_id,
                 compliance_status, dd_json, opt_out_status, opt_out_meta_json, stage, next_follow_date,
                 cadence_step, cadence_label, note, last_event_summary_json, derived_contact_status,
                 version, merged_into_id, deleted_at, created_by, updated_by, schema_version, created_at, updated_at
               ) VALUES (?, ?, ?, '[]', ?, '', '', ?, ?, ?, ?, ?, ?, NULL, NULL, ?, '{}', 'none', '{}', '待开发', '', 0, '', ?, '{}', ?, 1, NULL, NULL, ?, ?, 1, ?, ?)`
            )
            .bind(
              compId,
              name.slice(0, 160),
              normName,
              country,
              safeSocWeb,
              corpDom,
              socialMetaZh.industryZh.slice(0, 60),
              socialMetaZh.buyerTypeZh.slice(0, 60),
              socialMetaZh.productSummaryZh.slice(0, 160),
              poolStage,
              compCheck.compliance,
              noteParts.join(" · ").slice(0, 480),
              derived,
              actor.id,
              actor.id,
              now,
              now
            )
            .run();
        }

        if (email || phone || rawAuthor) {
          let rawObj = {};
          try {
            rawObj = s.raw_json ? JSON.parse(String(s.raw_json)) : {};
          } catch {}
          const emailVerifyLevel = email ? (rawObj && rawObj.emailMxValid === true ? "mx_ok" : "guessed") : "guessed";
          const verifiedAtVal = emailVerifyLevel === "mx_ok" ? now : null;
          await env.DB
            .prepare(
              `INSERT INTO company_contacts (id, company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok, source_type, verified_at, opt_out_flag, deleted_at, schema_version, created_at, updated_at)
               VALUES (?, ?, ?, 'social_inquirer', ?, ?, ?, ?, 'manual', ?, 0, NULL, 1, ?, ?)`
            )
            .bind(
              randomId("ct"),
              compId,
              rawAuthor.slice(0, 80),
              email,
              emailVerifyLevel,
              normalizePhoneDigits(phone),
              s.contact_whatsapp ? 1 : 0,
              verifiedAtVal,
              now,
              now
            )
            .run();
        }

        await env.DB
          .prepare(
            `INSERT INTO source_evidences (id, company_id, field_scope, source_type, source_url, license_class, verified_by, verified_at, schema_version, created_at)
             VALUES (?, ?, 'company', 'manual', ?, 'independent', ?, ?, 1, ?)`
          )
          .bind(randomId("src"), compId, safePostUrl || safeAuthorUrl, actor.id, now, now)
          .run();

        await upsertCompanyPoolMeta(
          env.DB,
          compId,
          {
            source_channel: srcChannel,
            source_ref_id: s.lead_uid,
            product_line: String(s.product_category || "all"),
            tier_grade: grade,
            peer_class: "buyer",
            import_capability: "unverified",
            russia_reexport_risk: compCheck.russiaRisk,
            phone_last9: phone9,
            evidence_url: safePostUrl || safeAuthorUrl,
            triage_reason: "V6社媒热盘自动汇入统一公海",
            triage_updated_by: actor.display_name,
          },
          orgId
        );

        await env.DB.prepare("UPDATE social_harvest_leads SET claimed_company_id = ? WHERE lead_uid = ?").bind(compId, s.lead_uid).run();
        existingIds.add(compId);
        bySourceRef.set(refKey, compId);
        if (corpDom) byDomain.set(corpDom, compId);
        if (phone9) byPhone9.set(phone9, compId);
        byNormCountry.set(`${normName}|${country.toLowerCase()}`, compId);
        socialInserted++;
      }
    }

    const totalNowRow = await (hasOrgIdCol
      ? env.DB.prepare("SELECT COUNT(*) AS cnt FROM companies WHERE org_id = ? AND deleted_at IS NULL AND merged_into_id IS NULL").bind(orgId)
      : env.DB.prepare("SELECT COUNT(*) AS cnt FROM companies WHERE deleted_at IS NULL AND merged_into_id IS NULL")
    ).first();
    await writeAuditLog(
      env.DB,
      actor,
      "SYNC_UNIFIED_POOL_SOURCES",
      "database",
      orgId,
      JSON.stringify({
        intelInserted,
        intelSkipped,
        socialInserted,
        socialSkipped,
        socialKeptHotInbox,
        hasMore: Boolean(intelHasMore || socialHasMore),
        isV4,
      })
    );
    return json(
      {
        ok: true,
        synced: {
          intel_inserted: intelInserted,
          intel_skipped: intelSkipped,
          social_inserted: socialInserted,
          social_skipped: socialSkipped,
          social_kept_hot_inbox: socialKeptHotInbox,
          total_companies_now: Number((totalNowRow && totalNowRow.cnt) || 0),
          has_more: Boolean(intelHasMore || socialHasMore),
          next_intel_cursor: nextIntelCursor,
          next_social_cursor: nextSocialCursor,
          remaining_intel: remainingIntel,
          remaining_social: remainingSocial,
          batch_size: batchSize,
        },
      },
      200,
      cors
    );
  }

  // 3b-2. V6.5 Internal Company Chinese Profile Queue & Enrichment Apply (X-OPS-Service-Token)
  if (path === "/api/internal/companies/profile-queue" && method === "GET") {
    if (!isOpsServiceAuthorized(request, env)) {
      return json({ error: "Forbidden: invalid X-OPS-Service-Token" }, 403, cors);
    }
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "30", 10) || 30));
    const force = url.searchParams.get("force") === "1";
    const hasOrgIdCol = await dbHasColumn(env.DB, "companies", "org_id");
    const orgGuardSql = hasOrgIdCol ? "org_id = 'org_friesgo_main' AND " : "";
    const whereSql = force
      ? `${orgGuardSql}deleted_at IS NULL AND merged_into_id IS NULL`
      : `${orgGuardSql}deleted_at IS NULL AND merged_into_id IS NULL
         AND (COALESCE(dd_json, '') IN ('', '{}') OR dd_json NOT LIKE '%"profile_v":%' OR dd_json LIKE '%"profile_refresh_requested":true%')`;
    const cntRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM companies WHERE ${whereSql}`).first();
    const listRes = await env.DB
      .prepare(
        `SELECT id, canonical_name, country_en, city, website, website_domain, industry_type, buyer_type, product_summary, note, pool_stage, dd_json
         FROM companies
         WHERE ${whereSql}
         ORDER BY CASE WHEN dd_json LIKE '%"profile_refresh_requested":true%' THEN 0 ELSE 1 END, updated_at DESC
         LIMIT ?`
      )
      .bind(limit)
      .all();
    const rows = listRes.results || [];
    const ctMap = new Map();
    if (rows.length) {
      const ids = rows.map((r) => r.id);
      const ph = ids.map(() => "?").join(",");
      const ctRes = await env.DB
        .prepare(`SELECT company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok FROM company_contacts WHERE deleted_at IS NULL AND company_id IN (${ph})`)
        .bind(...ids)
        .all();
      for (const ct of ctRes.results || []) {
        if (!ctMap.has(ct.company_id)) ctMap.set(ct.company_id, []);
        ctMap.get(ct.company_id).push(ct);
      }
    }
    return json(
      {
        ok: true,
        total_pending: Number((cntRow && cntRow.cnt) || 0),
        items: rows.map((r) => ({
          id: r.id,
          canonical_name: r.canonical_name,
          country_en: r.country_en,
          city: r.city || "",
          website: r.website || "",
          website_domain: r.website_domain || "",
          industry_type: r.industry_type || "",
          buyer_type: r.buyer_type || "",
          product_summary: r.product_summary || "",
          note: r.note || "",
          pool_stage: r.pool_stage || "raw_pending",
          existing_contacts: ctMap.get(r.id) || [],
        })),
      },
      200,
      cors
    );
  }

  if (path === "/api/internal/companies/profile-apply" && method === "POST") {
    if (!isOpsServiceAuthorized(request, env)) {
      return json({ error: "Forbidden: invalid X-OPS-Service-Token" }, 403, cors);
    }
    const body = await parseJsonBody(request, 512 * 1024);
    const updates = Array.isArray(body.updates) ? body.updates.slice(0, 60) : [];
    const softDeleteNonTarget = body.soft_delete_non_target === true;
    const hasOrgIdCol = await dbHasColumn(env.DB, "companies", "org_id");
    const orgGuardSql = hasOrgIdCol ? " AND org_id = 'org_friesgo_main'" : "";
    const now = nowIso();
    let updated = 0;
    let contactsAdded = 0;
    let softDeleted = 0;
    let skipped = 0;

    for (const item of updates) {
      if (!item || typeof item !== "object" || !item.id) {
        skipped++;
        continue;
      }
      const cid = String(item.id).trim();
      const cur = await env.DB
        .prepare(`SELECT * FROM companies WHERE id = ?${orgGuardSql} AND deleted_at IS NULL AND merged_into_id IS NULL`)
        .bind(cid)
        .first();
      if (!cur) {
        skipped++;
        continue;
      }

      const prof = item.profile && typeof item.profile === "object" ? item.profile : {};
      const existingDd = safeJsonParse(cur.dd_json, {});
      const cleanSourceUrls = Array.isArray(prof.source_urls)
        ? prof.source_urls.map((u) => sanitizeSafeHttpUrl(u, 300)).filter(Boolean).slice(0, 5)
        : [];
      const mergedDd = {
        ...(existingDd && typeof existingDd === "object" ? existingDd : {}),
        profile_v: Number(prof.profile_v || 1),
        summary_zh: String(prof.summary_zh || "").trim().slice(0, 500),
        buyer_type_code: String(prof.buyer_type_code || "").trim().slice(0, 48),
        buyer_type_zh: String(prof.buyer_type_zh || item.buyer_type || "").trim().slice(0, 60),
        industry_zh: String(prof.industry_zh || item.industry_type || "").trim().slice(0, 60),
        products_zh: String(prof.products_zh || item.product_summary || "").trim().slice(0, 180),
        fit_reason_zh: String(prof.fit_reason_zh || "").trim().slice(0, 260),
        pitch_angle_zh: String(prof.pitch_angle_zh || "").trim().slice(0, 260),
        scale_hint_zh: String(prof.scale_hint_zh || "").trim().slice(0, 80),
        is_target_buyer: item.is_target_buyer !== false && prof.is_target_buyer !== false,
        reject_reason_zh: String(prof.reject_reason_zh || "").trim().slice(0, 180),
        source_urls: cleanSourceUrls,
        enriched_at: String(prof.enriched_at || now),
        profile_refresh_requested: false,
      };

      const isTarget = mergedDd.is_target_buyer !== false;
      let shouldSoftDelete = false;
      if (!isTarget && softDeleteNonTarget) {
        const [evCnt, qtCnt] = await Promise.all([
          env.DB.prepare("SELECT COUNT(*) AS cnt FROM contact_events WHERE company_id = ?").bind(cid).first(),
          env.DB.prepare("SELECT COUNT(*) AS cnt FROM quote_records WHERE company_id = ?").bind(cid).first(),
        ]);
        if (Number((evCnt && evCnt.cnt) || 0) === 0 && Number((qtCnt && qtCnt.cnt) || 0) === 0) {
          shouldSoftDelete = true;
        }
      }

      const nextIndustry = String(item.industry_type || mergedDd.industry_zh || cur.industry_type || "").trim().slice(0, 60);
      const nextBuyerType = String(item.buyer_type || mergedDd.buyer_type_zh || cur.buyer_type || "").trim().slice(0, 60);
      const nextProdSummary = String(item.product_summary || mergedDd.products_zh || cur.product_summary || "").trim().slice(0, 160);
      const nextCity = cur.city ? cur.city : String(item.city || "").trim().slice(0, 80);

      let nextWebsite = String(cur.website || "").trim();
      let nextDom = String(cur.website_domain || "").trim();
      const candWebRaw = String(item.website || "").trim();
      const candWebNorm = candWebRaw ? normalizeOptionalWebsiteUrl(candWebRaw, 260) : { ok: false, url: "" };
      if (candWebNorm.ok && candWebNorm.url && (!nextWebsite || !nextDom || isPublicOrPlatformDomain(nextDom))) {
        const candDom = extractCleanDomain(candWebNorm.url);
        if (candDom && !isPublicOrPlatformDomain(candDom)) {
          nextWebsite = candWebNorm.url;
          nextDom = candDom.slice(0, 120);
        }
      }

      if (shouldSoftDelete) {
        await env.DB
          .prepare(
            `UPDATE companies
             SET industry_type = ?, buyer_type = ?, product_summary = ?, dd_json = ?,
                 deleted_at = ?, updated_by = 'v65_profile_enricher', updated_at = ?, version = version + 1
             WHERE id = ?${orgGuardSql}`
          )
          .bind(nextIndustry, nextBuyerType, nextProdSummary, JSON.stringify(mergedDd), now, now, cid)
          .run();
        softDeleted++;
        updated++;
        continue;
      }

      await env.DB
        .prepare(
          `UPDATE companies
           SET industry_type = ?, buyer_type = ?, product_summary = ?, city = ?, website = ?, website_domain = ?,
               dd_json = ?, updated_by = 'v65_profile_enricher', updated_at = ?, version = version + 1
           WHERE id = ?${orgGuardSql}`
        )
        .bind(nextIndustry, nextBuyerType, nextProdSummary, nextCity, nextWebsite, nextDom, JSON.stringify(mergedDd), now, cid)
        .run();

      const newContacts = Array.isArray(item.contacts) ? item.contacts.slice(0, 5) : [];
      if (newContacts.length) {
        const curCts = (
          await env.DB.prepare("SELECT email, phone_e164 FROM company_contacts WHERE company_id = ? AND deleted_at IS NULL").bind(cid).all()
        ).results || [];
        const seenEmails = new Set(curCts.map((x) => String(x.email || "").toLowerCase()).filter(Boolean));
        const seenPhones = new Set(curCts.map((x) => normalizePhoneDigits(x.phone_e164 || "")).filter(Boolean));
        for (const nc of newContacts) {
          if (!nc || typeof nc !== "object") continue;
          const em = String(nc.email || "").trim().toLowerCase();
          const ph = normalizePhoneDigits(nc.phone || nc.phone_e164 || "");
          if (!em && ph.length < 7) continue;
          if ((em && seenEmails.has(em)) || (!em && ph && seenPhones.has(ph))) continue;
          const vLevel = ["verified", "mx_ok", "guessed"].includes(nc.email_verify_level) ? nc.email_verify_level : "guessed";
          await env.DB
            .prepare(
              `INSERT INTO company_contacts (id, company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok, source_type, verified_at, opt_out_flag, deleted_at, schema_version, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'website', ?, 0, NULL, 1, ?, ?)`
            )
            .bind(
              randomId("ct"),
              cid,
              String(nc.name || "").trim().slice(0, 80),
              String(nc.role || "website_public").trim().slice(0, 60),
              em,
              vLevel,
              ph,
              nc.whatsapp_ok ? 1 : 0,
              vLevel === "mx_ok" || vLevel === "verified" ? now : null,
              now,
              now
            )
            .run();
          if (em) seenEmails.add(em);
          if (ph) seenPhones.add(ph);
          contactsAdded++;
        }
      }

      if (mergedDd.source_urls.length) {
        await env.DB
          .prepare(
            `INSERT INTO source_evidences (id, company_id, field_scope, source_type, source_url, license_class, verified_by, verified_at, schema_version, created_at)
             VALUES (?, ?, 'dd_profile', 'website', ?, 'independent', 'v65_profile_enricher', ?, 1, ?)`
          )
          .bind(randomId("src"), cid, String(mergedDd.source_urls[0] || nextWebsite || "").slice(0, 300), now, now)
          .run();
      }
      updated++;
    }

    await writeAuditLog(
      env.DB,
      { id: "v65_profile_enricher", display_name: "V6.5 中文企业画像引擎", role: "super_admin" },
      "APPLY_COMPANY_PROFILES",
      "database",
      "org_friesgo_main",
      `updated=${updated}; contactsAdded=${contactsAdded}; softDeleted=${softDeleted}; skipped=${skipped}`
    );
    return json({ ok: true, updated, contacts_added: contactsAdded, soft_deleted: softDeleted, skipped }, 200, cors);
  }

  // User-facing: mark company for prioritized Chinese profile refresh
  const reqProfileMatch = path.match(/^\/api\/companies\/([^/]+)\/request-profile$/);
  if (reqProfileMatch && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const compId = decodeURIComponent(reqProfileMatch[1]);
    const cur = auth.v4
      ? await env.DB.prepare("SELECT id, dd_json FROM companies WHERE id = ? AND org_id = ? AND deleted_at IS NULL").bind(compId, auth.orgId).first()
      : await env.DB.prepare("SELECT id, dd_json FROM companies WHERE id = ? AND deleted_at IS NULL").bind(compId).first();
    if (!cur) return json({ error: "企业档案不存在" }, 404, cors);
    const existingDd = safeJsonParse(cur.dd_json, {});
    const nextDd = {
      ...(existingDd && typeof existingDd === "object" ? existingDd : {}),
      profile_refresh_requested: true,
      profile_refresh_requested_at: nowIso(),
    };
    await env.DB
      .prepare("UPDATE companies SET dd_json = ?, updated_by = ?, updated_at = ? WHERE id = ?")
      .bind(JSON.stringify(nextDd), auth.actor.id, nowIso(), compId)
      .run();
    return json({ ok: true, id: compId, queued: true }, 200, cors);
  }

  // 3c. V6.0 Inline 1-Click Status / Funnel / Plan-B / Peer Triage
  const compTriageMatch = path.match(/^\/api\/companies\/([^/]+)\/triage$/);
  if (compTriageMatch && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const compId = decodeURIComponent(compTriageMatch[1]);
    const cur = auth.v4
      ? await env.DB.prepare("SELECT * FROM companies WHERE id = ? AND org_id = ? AND deleted_at IS NULL").bind(compId, auth.orgId).first()
      : await env.DB.prepare("SELECT * FROM companies WHERE id = ? AND deleted_at IS NULL").bind(compId).first();
    if (!cur) return json({ error: "企业档案不存在" }, 404, cors);

    const body = await parseJsonBody(request, 32768);
    const action = String(body.action || "update_meta").trim().toLowerCase();
    const reason = String(body.reason || body.triage_reason || "").trim().slice(0, 220);
    const now = nowIso();

    // Multi-user lock guard: prevent overriding an active follow-up lock held by another colleague
    const activeLock = await env.DB
      .prepare("SELECT * FROM contact_locks WHERE company_id = ? AND expires_at > ?")
      .bind(compId, now)
      .first();
    const isAdmin = ["super_admin", "admin"].includes(String((auth.actor && auth.actor.role) || "").toLowerCase());
    if (activeLock && activeLock.employee_id !== auth.actor.id && !isAdmin) {
      return json(
        {
          error: `该客户正由 ${activeLock.employee_name || "同事"} 锁定跟进（锁至 ${formatBjtShort(activeLock.expires_at)}），仅认领人或管理员可执行分流操作`,
          code: "LOCKED_BY_OTHER",
        },
        409,
        cors
      );
    }

    const ACTION_MAP = {
      follow_up: { stage: "待开发", pool_stage: "verified_pool", eventOutcome: null, nextDays: 2 },
      promote_pool: { stage: cur.stage || "待开发", pool_stage: "verified_pool", eventOutcome: null, nextDays: 1 },
      claim: { stage: cur.stage === "待开发" ? "已建联" : cur.stage, pool_stage: "active", eventOutcome: null, nextDays: 1 },
      release: { stage: "待开发", pool_stage: "verified_pool", eventOutcome: null, nextDays: 0 },
      contacted: { stage: "已建联", pool_stage: "active", eventOutcome: "sent", nextDays: 3 },
      interested: { stage: "有意向", pool_stage: "active", eventOutcome: "replied", nextDays: 2 },
      in_progress: { stage: "推进中", pool_stage: "active", eventOutcome: "replied", nextDays: 3 },
      quoted: { stage: "已报价", pool_stage: "active", eventOutcome: "quoted", nextDays: 4 },
      won: { stage: "已成交", pool_stage: "active", eventOutcome: "quoted", nextDays: 14 },
      no_intent: { stage: "无意向", pool_stage: "verified_pool", eventOutcome: "no_need", nextDays: 0 },
      plan_b: { stage: "Plan B 备选", pool_stage: "verified_pool", eventOutcome: "no_need", nextDays: 90, isPlanB: true },
      direct_peer: { stage: "同行过滤", pool_stage: "raw_pending", eventOutcome: "rejected", optOut: "marketing_blocked", peerClass: "direct_peer", nextDays: 0 },
      potential_partner: { stage: "潜在合作方", pool_stage: "verified_pool", eventOutcome: null, peerClass: "potential_partner", nextDays: 14 },
      update_meta: { stage: cur.stage, pool_stage: cur.pool_stage, eventOutcome: null, nextDays: null },
    };

    const spec = ACTION_MAP[action];
    if (!spec) {
      return json({ error: `不支持的分流动作 action=${action}` }, 400, cors);
    }

    const nextStage = typeof body.stage === "string" && body.stage.trim() ? body.stage.trim().slice(0, 40) : spec.stage;
    const nextPoolStage = ["raw_pending", "verified_pool", "active"].includes(body.pool_stage) ? body.pool_stage : spec.pool_stage;
    const nextOptOut = spec.optOut ? monotonicOptOut(cur.opt_out_status, spec.optOut) : cur.opt_out_status;
    const nextFollowDate =
      typeof body.next_follow_date === "string"
        ? body.next_follow_date.trim().slice(0, 20)
        : spec.nextDays != null
          ? spec.nextDays > 0
            ? addDaysYmd(spec.nextDays)
            : ""
          : cur.next_follow_date;
    const nextNote = reason
      ? [cur.note || "", `[${now.slice(0, 10)} ${auth.actor.display_name} · ${nextStage}] ${reason}`].filter(Boolean).join("\n").slice(-1500)
      : cur.note;

    await env.DB
      .prepare(
        `UPDATE companies
         SET stage = ?, pool_stage = ?, opt_out_status = ?, next_follow_date = ?, note = ?,
             version = version + 1, updated_by = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(nextStage, nextPoolStage, nextOptOut, nextFollowDate, nextNote, auth.actor.id, now, compId)
      .run();

    // Sync contact_locks ownership when entering active follow-up or exiting to Plan B / Peer / No-Intent / Release
    const activeFollowActions = new Set(["claim", "contacted", "interested", "in_progress", "quoted", "won"]);
    const releaseLockActions = new Set(["direct_peer", "no_intent", "plan_b", "release"]);
    let activeLockId = activeLock ? activeLock.lock_id : null;
    if (releaseLockActions.has(action) || nextOptOut !== "none") {
      await env.DB.prepare("DELETE FROM contact_locks WHERE company_id = ?").bind(compId).run();
      activeLockId = null;
    } else if (activeFollowActions.has(action) && (!activeLock || activeLock.employee_id === auth.actor.id)) {
      const claimTtlSec = Math.max(60, Number((env && env.CLAIM_LOCK_TTL_SECONDS) || 86400));
      const ttlSec = action === "claim" ? claimTtlSec : Math.max(60, Number((env && env.LOCK_TTL_SECONDS) || 600));
      const expiresAt = addSecondsIso(ttlSec);
      const triageLockId = randomId("lck");
      const lockRes = await env.DB
        .prepare(
          `INSERT INTO contact_locks (company_id, lock_id, employee_id, session_id, employee_name, channel, locked_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(company_id) DO UPDATE SET
             lock_id = excluded.lock_id,
             employee_id = excluded.employee_id,
             session_id = excluded.session_id,
             employee_name = excluded.employee_name,
             channel = excluded.channel,
             locked_at = excluded.locked_at,
             expires_at = excluded.expires_at
           WHERE contact_locks.expires_at <= excluded.locked_at
              OR contact_locks.employee_id = excluded.employee_id`
        )
        .bind(
          compId,
          triageLockId,
          auth.actor.id,
          String(auth.sessionId || "sess_triage"),
          auth.actor.display_name,
          String(body.channel || "crm_triage").slice(0, 32),
          now,
          expiresAt
        )
        .run();
      if (!lockRes || !lockRes.meta || lockRes.meta.changes === 0) {
        return json({ error: "该客户刚被其他同事锁定跟进，请刷新列表后查看", code: "LOCKED_BY_OTHER" }, 409, cors);
      }
      activeLockId = triageLockId;
    }

    const planBWake =
      spec.isPlanB
        ? String(body.plan_b_wake_at || addDaysYmd(90)).slice(0, 20)
        : action === "interested" || action === "in_progress" || action === "quoted" || action === "won"
          ? ""
          : body.plan_b_wake_at;

    const metaUpdates = {
      tier_grade: body.tier_grade,
      peer_class: spec.peerClass || body.peer_class,
      import_capability: body.import_capability,
      russia_reexport_risk: body.russia_reexport_risk,
      product_line: body.product_line,
      plan_b_wake_at: planBWake,
      triage_reason: reason || `一键分流: ${action}`,
      triage_updated_by: auth.actor.display_name,
      triage_updated_at: now,
    };
    const poolMeta = await upsertCompanyPoolMeta(env.DB, compId, metaUpdates, auth.v4 ? auth.orgId : "org_friesgo_main");

    if (spec.eventOutcome) {
      await env.DB
        .prepare(
          `INSERT INTO contact_events (event_id, company_id, contact_id, employee_id, employee_name, channel, action_outcome, summary, next_action, next_follow_date, occurred_at, schema_version, created_at)
           VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .bind(
          randomId("ev"),
          compId,
          auth.actor.id,
          auth.actor.display_name,
          String(body.channel || "crm_triage").slice(0, 32),
          spec.eventOutcome,
          reason || `一键标记为「${nextStage}」`,
          spec.isPlanB ? `Plan B 季度唤醒 (${planBWake})` : nextFollowDate ? `下次跟进 ${nextFollowDate}` : "",
          nextFollowDate,
          now,
          now
        )
        .run();
    }

    let negativeRuleAdded = false;
    if (action === "direct_peer" && (await hasTable(env.DB, "social_negative_rules"))) {
      const pattern = cur.website_domain || cur.canonical_name;
      if (pattern && pattern.length >= 3) {
        try {
          const nr = await env.DB
            .prepare(
              `INSERT OR IGNORE INTO social_negative_rules (rule_id, org_id, scope, pattern, reason, origin, status, hit_count, created_by, created_at, updated_at)
               VALUES (?, ?, 'both', ?, ?, 'peer_triage', 'active', 0, ?, ?, ?)`
            )
            .bind(
              randomId("neg"),
              auth.v4 ? auth.orgId : "org_friesgo_main",
              String(pattern).slice(0, 120),
              `直接同行黑名单反馈 (${cur.canonical_name})`,
              auth.actor.display_name,
              now,
              now
            )
            .run();
          negativeRuleAdded = Boolean(nr && nr.meta && nr.meta.changes > 0);
        } catch {
          negativeRuleAdded = false;
        }
      }
    }

    await recomputeCompanyDerivedState(env.DB, compId);
    await writeAuditLog(env.DB, auth.actor, "TRIAGE_COMPANY", "company", compId, `action=${action}; stage=${nextStage}; pool=${nextPoolStage}`);
    const updated = await env.DB.prepare("SELECT * FROM companies WHERE id = ?").bind(compId).first();
    return json({ ok: true, company: updated, lock_id: activeLockId, ...(poolMeta ? { pool_meta: poolMeta } : {}), negative_rule_added: negativeRuleAdded }, 200, cors);
  }

  // 4. Lossless Reversible Merge (super_admin | manager)
  if (path === "/api/companies/merge" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin", "manager"] });
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 32768);
    const sourceId = String(body.source_id || "").trim();
    const targetId = String(body.target_id || "").trim();
    if (!sourceId || !targetId || sourceId === targetId) {
      return json({ error: "请提供不同的源企业 ID 与目标主档 ID" }, 400, cors);
    }

    const orgSql = auth.v4 ? " AND org_id = ?" : "";
    const orgBinds = auth.v4 ? [auth.orgId] : [];
    const src = await env.DB.prepare(`SELECT * FROM companies WHERE id = ? AND deleted_at IS NULL AND merged_into_id IS NULL${orgSql}`).bind(sourceId, ...orgBinds).first();
    const tgt = await env.DB.prepare(`SELECT * FROM companies WHERE id = ? AND deleted_at IS NULL AND merged_into_id IS NULL${orgSql}`).bind(targetId, ...orgBinds).first();
    if (!src || !tgt) return json({ error: "源企业或目标企业不存在或已被合并" }, 404, cors);

    const now = nowIso();
    // Preserve full reversible snapshot of reassigned child IDs in audit log
    const movedContacts = (await env.DB.prepare("SELECT id FROM company_contacts WHERE company_id = ?").bind(sourceId).all()).results.map((r) => r.id);
    const movedEvents = (await env.DB.prepare("SELECT event_id FROM contact_events WHERE company_id = ?").bind(sourceId).all()).results.map((r) => r.event_id);
    const movedQuotes = (await env.DB.prepare("SELECT quote_id FROM quote_records WHERE company_id = ?").bind(sourceId).all()).results.map((r) => r.quote_id);
    const movedCompLogs = (await env.DB.prepare("SELECT log_id FROM compliance_order_logs WHERE company_id = ?").bind(sourceId).all()).results.map((r) => r.log_id);
    const movedSources = (await env.DB.prepare("SELECT id FROM source_evidences WHERE company_id = ?").bind(sourceId).all()).results.map((r) => r.id);

    await env.DB.prepare("UPDATE company_contacts SET company_id = ?, updated_at = ? WHERE company_id = ?").bind(targetId, now, sourceId).run();
    await env.DB.prepare("UPDATE contact_events SET company_id = ? WHERE company_id = ?").bind(targetId, sourceId).run();
    await env.DB.prepare("UPDATE quote_records SET company_id = ?, updated_at = ? WHERE company_id = ?").bind(targetId, now, sourceId).run();
    await env.DB.prepare("UPDATE compliance_order_logs SET company_id = ? WHERE company_id = ?").bind(targetId, sourceId).run();
    await env.DB.prepare("UPDATE source_evidences SET company_id = ? WHERE company_id = ?").bind(targetId, sourceId).run();
    await env.DB.prepare("DELETE FROM contact_locks WHERE company_id = ?").bind(sourceId).run();

    // Merge aliases, product_summary, monotonic opt_out & compliance_status onto target
    const aliases = new Set(safeJsonParse(tgt.aliases_json, []));
    if (src.canonical_name && src.canonical_name !== tgt.canonical_name) aliases.add(src.canonical_name);
    safeJsonParse(src.aliases_json, []).forEach((a) => aliases.add(a));

    const mergedOptOut = monotonicOptOut(tgt.opt_out_status, src.opt_out_status);
    const mergedComp = monotonicCompliance(tgt.compliance_status, src.compliance_status, false);
    const mergedProducts = [tgt.product_summary, src.product_summary].filter(Boolean).join(" / ").slice(0, 400);
    const mergedNote = [tgt.note, src.note ? `[合并自 ${src.canonical_name}] ${src.note}` : ""].filter(Boolean).join("\n");

    await env.DB
      .prepare(
        `UPDATE companies
         SET aliases_json = ?, opt_out_status = ?, compliance_status = ?, product_summary = ?,
             note = ?, version = version + 1, updated_by = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(JSON.stringify(Array.from(aliases)), mergedOptOut, mergedComp, mergedProducts, mergedNote, auth.actor.id, now, targetId)
      .run();

    await env.DB
      .prepare("UPDATE companies SET merged_into_id = ?, updated_by = ?, updated_at = ? WHERE id = ?")
      .bind(targetId, auth.actor.id, now, sourceId)
      .run();

    await recomputeCompanyDerivedState(env.DB, targetId);

    const undoManifest = {
      sourceId,
      targetId,
      movedContacts,
      movedEvents,
      movedQuotes,
      movedCompLogs,
      movedSources,
    };
    const auditId = await writeAuditLog(env.DB, auth.actor, "MERGE_COMPANY", "company", targetId, JSON.stringify(undoManifest));
    return json({ ok: true, targetId, sourceId, auditId, moved: { contacts: movedContacts.length, events: movedEvents.length, quotes: movedQuotes.length, complianceLogs: movedCompLogs.length } }, 200, cors);
  }

  // 5. Reversible Unmerge (super_admin)
  if (path === "/api/companies/unmerge" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"] });
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 16384);
    const auditId = String(body.audit_id || "").trim();
    const aud = await env.DB.prepare("SELECT * FROM audit_logs WHERE id = ? AND action = 'MERGE_COMPANY'").bind(auditId).first();
    if (!aud) return json({ error: "未找到对应的合并审计记录" }, 404, cors);

    const m = safeJsonParse(aud.diff_summary, null);
    if (!m || !m.sourceId || !m.targetId) return json({ error: "合并还原清单损坏" }, 400, cors);
    if (auth.v4) {
      const srcMain = await env.DB.prepare("SELECT id FROM companies WHERE id = ? AND org_id = ?").bind(m.sourceId, auth.orgId).first();
      const tgtMain = await env.DB.prepare("SELECT id FROM companies WHERE id = ? AND org_id = ?").bind(m.targetId, auth.orgId).first();
      if (!srcMain || !tgtMain) return json({ error: "源企业或目标企业不属于当前主空间" }, 404, cors);
    }
    const now = nowIso();

    await env.DB.prepare("UPDATE companies SET merged_into_id = NULL, updated_by = ?, updated_at = ? WHERE id = ?").bind(auth.actor.id, now, m.sourceId).run();
    for (const cid of m.movedContacts || []) {
      await env.DB.prepare("UPDATE company_contacts SET company_id = ?, updated_at = ? WHERE id = ?").bind(m.sourceId, now, cid).run();
    }
    for (const eid of m.movedEvents || []) {
      await env.DB.prepare("UPDATE contact_events SET company_id = ? WHERE event_id = ?").bind(m.sourceId, eid).run();
    }
    for (const qid of m.movedQuotes || []) {
      await env.DB.prepare("UPDATE quote_records SET company_id = ?, updated_at = ? WHERE quote_id = ?").bind(m.sourceId, now, qid).run();
    }
    for (const lid of m.movedCompLogs || []) {
      await env.DB.prepare("UPDATE compliance_order_logs SET company_id = ? WHERE log_id = ?").bind(m.sourceId, lid).run();
    }
    for (const sid of m.movedSources || []) {
      await env.DB.prepare("UPDATE source_evidences SET company_id = ? WHERE id = ?").bind(m.sourceId, sid).run();
    }
    await recomputeCompanyDerivedState(env.DB, m.targetId);
    await recomputeCompanyDerivedState(env.DB, m.sourceId);
    await writeAuditLog(env.DB, auth.actor, "UNMERGE_COMPANY", "company", m.sourceId, `restored from merge audit ${auditId}`);
    return json({ ok: true, restoredSourceId: m.sourceId, targetId: m.targetId }, 200, cors);
  }

  // 6. OSM Raw Pending Pool (Physically isolated ODbL table)
  if (path === "/api/osm-pool" && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const country = String(url.searchParams.get("country") || "").trim();
    const onlyUnpromoted = url.searchParams.get("all") !== "1";
    const where = [];
    const binds = [];
    if (auth.v4) {
      where.push("org_id = ?");
      binds.push(auth.orgId);
    }
    if (country && country !== "ALL") {
      where.push("country_en = ?");
      binds.push(country);
    }
    if (onlyUnpromoted) where.push("promoted_company_id IS NULL");
    const sqlWhere = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const rows = await env.DB
      .prepare(`SELECT * FROM raw_osm_pool ${sqlWhere} ORDER BY collected_at DESC LIMIT 60`)
      .bind(...binds)
      .all();
    return json({ ok: true, license: "ODbL 1.0 (Collective Database isolated table)", items: rows.results || [] }, 200, cors);
  }

  if (path === "/api/osm-pool/ingest" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 256 * 1024);
    const leads = (Array.isArray(body.items) ? body.items : []).slice(0, 100);
    const now = nowIso();
    let inserted = 0;
    for (const it of leads) {
      if (!it || it._source === "gmaps") continue; // Strict defense: NEVER allow Google rows into OSM pool
      const nm = String(it.company || it.name || "").trim();
      const ctry = String(it.country || it.country_en || "").trim();
      if (!nm || !ctry) continue;
      const osmRef = String(it.osm_ref || it.mapsUrl || `${ctry}|${it.city || ""}|${nm.toLowerCase()}`).slice(0, 240);
      const id = randomId("osm");
      const res = await env.DB
        .prepare(
          `INSERT OR IGNORE INTO raw_osm_pool (id, osm_ref, country_en, city, name, category, raw_tags_json, collected_by, collected_at, promoted_company_id, license_tag, schema_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'ODbL', 1, ?, ?)`
        )
        .bind(
          id,
          osmRef,
          ctry,
          String(it.city || "").trim(),
          nm,
          String(it.category || "").trim(),
          JSON.stringify({ phone: it.phone || "", email: it.email || "", website: it.website || "", address: it.address || "", mapsUrl: it.mapsUrl || "" }),
          auth.actor.id,
          now,
          now,
          now
        )
        .run();
      if (res && res.meta && res.meta.changes > 0) inserted++;
    }
    return json({ ok: true, ingested: inserted, totalSubmitted: leads.length }, 200, cors);
  }

  const osmPromMatch = path.match(/^\/api\/osm-pool\/([^/]+)\/promote$/);
  if (osmPromMatch && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const osmId = decodeURIComponent(osmPromMatch[1]);
    const raw = auth.v4
      ? await env.DB.prepare("SELECT * FROM raw_osm_pool WHERE id = ? AND org_id = ?").bind(osmId, auth.orgId).first()
      : await env.DB.prepare("SELECT * FROM raw_osm_pool WHERE id = ?").bind(osmId).first();
    if (!raw) return json({ error: "OSM 待核实线索不存在" }, 404, cors);
    if (raw.promoted_company_id) {
      return json({ ok: true, alreadyPromoted: true, companyId: raw.promoted_company_id }, 200, cors);
    }
    const body = await parseJsonBody(request, 32768);
    const tags = safeJsonParse(raw.raw_tags_json, {});
    const website = String(body.website || tags.website || "").trim();
    const domRaw = extractCleanDomain(website || body.email || tags.email || "");
    const corpDom = isPublicOrPlatformDomain(domRaw) ? "" : domRaw;
    const now = nowIso();
    const compId = randomId("cmp");

    await env.DB
      .prepare(
        `INSERT INTO companies (
           id, canonical_name, norm_name, aliases_json, country_en, city, address, website, website_domain,
           industry_type, buyer_type, product_summary, pool_stage, compliance_status, dd_json, opt_out_status,
           opt_out_meta_json, stage, next_follow_date, cadence_step, cadence_label, note, last_event_summary_json,
           derived_contact_status, version, created_by, updated_by, schema_version, created_at, updated_at
         ) VALUES (?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, 'verified_pool', 'unchecked', '{}', 'none', '{}', '待开发', '', 0, '', ?, '{}', 'uncontacted', 1, ?, ?, 1, ?, ?)`
      )
      .bind(
        compId,
        String(body.canonical_name || raw.name).trim(),
        normalizeCompanyName(body.canonical_name || raw.name),
        raw.country_en,
        String(body.city || raw.city || "").trim(),
        String(body.address || tags.address || "").trim(),
        website,
        corpDom,
        raw.category,
        String(body.buyer_type || "").trim(),
        String(body.product_summary || "").trim(),
        String(body.note || `核实自 OSM 线索池 (${raw.osm_ref})`),
        auth.actor.id,
        auth.actor.id,
        now,
        now
      )
      .run();

    if (body.email || body.phone || tags.email || tags.phone) {
      await env.DB
        .prepare(
          `INSERT INTO company_contacts (id, company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok, source_type, verified_at, opt_out_flag, schema_version, created_at, updated_at)
           VALUES (?, ?, '', '', ?, 'guessed', ?, 0, 'osm', ?, 0, 1, ?, ?)`
        )
        .bind(
          randomId("ct"),
          compId,
          String(body.email || tags.email || "").trim().toLowerCase(),
          normalizePhoneDigits(body.phone || tags.phone || ""),
          now,
          now,
          now
        )
        .run();
    }

    await env.DB
      .prepare(
        `INSERT INTO source_evidences (id, company_id, field_scope, source_type, source_url, license_class, verified_by, verified_at, schema_version, created_at)
         VALUES (?, ?, 'company', 'osm', ?, 'ODbL', ?, ?, 1, ?)`
      )
      .bind(randomId("src"), compId, String(tags.mapsUrl || website || ""), auth.actor.id, now, now)
      .run();

    await env.DB
      .prepare("UPDATE raw_osm_pool SET promoted_company_id = ?, updated_at = ? WHERE id = ?")
      .bind(compId, now, osmId)
      .run();

    await writeAuditLog(env.DB, auth.actor, "PROMOTE_OSM_TO_POOL", "company", compId, `from raw_osm_pool=${osmId}`);
    return json({ ok: true, companyId: compId }, 201, cors);
  }

  // 7. Team Search Task Metadata Ledger (metadata ONLY — never stores Google raw results)
  if (path === "/api/scrape-tasks" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 16384);
    const id = randomId("tsk");
    const now = nowIso();
    await env.DB
      .prepare(
        `INSERT INTO scrape_task_logs (id, country_en, city, radius_km, keyword, profile_key, engine, employee_id, raw_count, verified_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        String(body.country_en || "").slice(0, 60),
        String(body.city || "").slice(0, 80),
        Math.min(100, Math.max(1, parseInt(body.radius_km || 30, 10) || 30)),
        String(body.keyword || "").slice(0, 120),
        String(body.profile_key || "all").slice(0, 40),
        body.engine === "gmaps" ? "gmaps" : "osm",
        auth.actor.id,
        Math.max(0, parseInt(body.raw_count || 0, 10) || 0),
        Math.max(0, parseInt(body.verified_count || 0, 10) || 0),
        now
      )
      .run();
    return json({ ok: true, id }, 201, cors);
  }

  if (path === "/api/scrape-tasks" && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const rows = await env.DB
      .prepare(
        `SELECT t.*, e.display_name AS employee_name
         FROM scrape_task_logs t
         LEFT JOIN employees e ON e.id = t.employee_id
         ORDER BY t.created_at DESC LIMIT 40`
      )
      .all();
    return json({ ok: true, tasks: rows.results || [] }, 200, cors);
  }

  // 8. Company Detail / Update / Child Contacts, Quotes & Compliance Logs
  const compContactMatch = path.match(/^\/api\/companies\/([^/]+)\/contacts$/);
  if (compContactMatch && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const compId = decodeURIComponent(compContactMatch[1]);
    const comp = auth.v4
      ? await env.DB.prepare("SELECT id FROM companies WHERE id = ? AND org_id = ? AND deleted_at IS NULL").bind(compId, auth.orgId).first()
      : await env.DB.prepare("SELECT id FROM companies WHERE id = ? AND deleted_at IS NULL").bind(compId).first();
    if (!comp) return json({ error: "企业不存在" }, 404, cors);
    const body = await parseJsonBody(request, 16384);
    const name = String(body.name || "").trim().slice(0, 80);
    const role = String(body.role || "").trim().slice(0, 80);
    const email = String(body.email || "").trim().toLowerCase().slice(0, 120);
    const phoneDigits = normalizePhoneDigits(body.phone || body.phone_e164 || "");
    if (!name && !email && !phoneDigits) {
      return json({ error: "请至少填写联系人姓名、邮箱或电话之一" }, 400, cors);
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "联系人邮箱格式无效" }, 400, cors);
    }
    const verifyLevel = ["guessed", "mx_ok", "verified"].includes(body.email_verify_level) ? body.email_verify_level : "guessed";
    const id = randomId("ct");
    const now = nowIso();
    await env.DB
      .prepare(
        `INSERT INTO company_contacts (id, company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok, source_type, verified_at, opt_out_flag, schema_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, 0, 1, ?, ?)`
      )
      .bind(id, compId, name, role, email, verifyLevel, phoneDigits, body.whatsapp_ok ? 1 : 0, now, now, now)
      .run();
    const created = await env.DB.prepare("SELECT * FROM company_contacts WHERE id = ?").bind(id).first();
    return json({ ok: true, contact: created }, 201, cors);
  }

  const compQuoteMatch = path.match(/^\/api\/companies\/([^/]+)\/quotes$/);
  if (compQuoteMatch && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const compId = decodeURIComponent(compQuoteMatch[1]);
    const comp = auth.v4
      ? await env.DB
          .prepare("SELECT id, canonical_name, compliance_status, opt_out_status FROM companies WHERE id = ? AND org_id = ? AND deleted_at IS NULL")
          .bind(compId, auth.orgId)
          .first()
      : await env.DB
          .prepare("SELECT id, canonical_name, compliance_status, opt_out_status FROM companies WHERE id = ? AND deleted_at IS NULL")
          .bind(compId)
          .first();
    if (!comp) return json({ error: "企业不存在" }, 404, cors);

    const body = await parseJsonBody(request, 65536);
    const quoteTier = body.quote_tier === "formal" ? "formal" : body.quote_tier === "indicative" ? "indicative" : "";
    if (!quoteTier) {
      return json({ error: "quote_tier 必须为 indicative 或 formal" }, 400, cors);
    }
    const sentConfirmed = body.sent_confirmed ? 1 : 0;

    // D06: Authoritative server-side business & compliance gates (cannot be bypassed by direct API calls!)
    if (comp.compliance_status === "blocked") {
      return json(
        { error: "⛔ 该企业处于合规阻断状态（blocked），禁止保存正式或已发报价记录", code: "COMPLIANCE_BLOCKED_QUOTE_FORBIDDEN" },
        403,
        cors
      );
    }
    if (comp.opt_out_status !== "none" && (quoteTier === "formal" || sentConfirmed === 1)) {
      return json(
        { error: "⛔ 该企业已登记拒绝/退订（" + comp.opt_out_status + "），禁止出具正式报价或标记已发送", code: "OPTOUT_QUOTE_FORBIDDEN" },
        403,
        cors
      );
    }
    if (quoteTier === "formal" && comp.compliance_status !== "approved") {
      return json(
        { error: "⚠️ 出具正式报价（Formal）前须先完成客户背调并审批通过（approved），当前状态：" + comp.compliance_status, code: "DD_APPROVAL_REQUIRED" },
        403,
        cors
      );
    }

    const payload = body.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "缺少有效报价明细 payload 对象" }, 400, cors);
    }
    // Validate numeric integrity across all known pricing fields (reject negative, NaN, Infinity, qty <= 0)
    const nonNegFields = ["fob", "cif", "fobTotal", "cifTotal", "unitPrice", "unitFob", "unitCif", "factoryRmb", "freightUsd", "localRmb", "marginPct", "price", "total", "amount"];
    for (const k of nonNegFields) {
      if (payload[k] !== undefined && payload[k] !== null && payload[k] !== "") {
        const num = Number(payload[k]);
        if (!Number.isFinite(num) || num < 0) {
          return json({ error: `报价字段 ${k} 数值无效（严禁负数、NaN 或无穷大）`, code: "INVALID_QUOTE_PAYLOAD" }, 400, cors);
        }
      }
    }
    if (payload.qty !== undefined && payload.qty !== null && payload.qty !== "") {
      const qNum = Number(payload.qty);
      if (!Number.isFinite(qNum) || qNum <= 0) {
        return json({ error: "报价数量 qty 必须大于 0", code: "INVALID_QUOTE_PAYLOAD" }, 400, cors);
      }
    }
    if (payload.fx !== undefined && payload.fx !== null && payload.fx !== "") {
      const fxNum = Number(payload.fx);
      if (!Number.isFinite(fxNum) || fxNum <= 0) {
        return json({ error: "核算汇率 fx 必须大于 0", code: "INVALID_QUOTE_PAYLOAD" }, 400, cors);
      }
    }

    const quoteId = String(body.quote_id || "").trim() || randomId("qt");
    if (body.quote_id) {
      const existingQuote = await env.DB.prepare("SELECT company_id FROM quote_records WHERE quote_id = ?").bind(quoteId).first();
      if (existingQuote && existingQuote.company_id !== compId) {
        return json({ error: "报价记录 ID 归属其他企业，禁止跨客户覆盖", code: "QUOTE_ID_OWNERSHIP_CONFLICT" }, 403, cors);
      }
    }
    const refNo = String(body.ref_no || "").trim().slice(0, 64);
    const now = nowIso();
    await env.DB
      .prepare(
        `INSERT INTO quote_records (quote_id, company_id, ref_no, quote_tier, profile_version, payload_json, sent_confirmed, created_by, schema_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(quote_id) DO UPDATE SET
           ref_no = excluded.ref_no, quote_tier = excluded.quote_tier, payload_json = excluded.payload_json,
           sent_confirmed = excluded.sent_confirmed, updated_at = excluded.updated_at
         WHERE quote_records.company_id = excluded.company_id`
      )
      .bind(
        quoteId,
        compId,
        refNo,
        quoteTier,
        parseInt(body.profile_version || 1, 10) || 1,
        JSON.stringify(payload),
        sentConfirmed,
        auth.actor.id,
        now,
        now
      )
      .run();

    if (quoteTier === "formal" || sentConfirmed === 1) {
      await writeAuditLog(
        env.DB,
        auth.actor,
        "SAVE_CLOUD_QUOTE",
        "company",
        compId,
        `quote_id=${quoteId}; tier=${quoteTier}; sent=${sentConfirmed}; ref=${refNo}`
      );
    }
    return json({ ok: true, quote_id: quoteId, quote_tier: quoteTier, sent_confirmed: sentConfirmed }, 201, cors);
  }

  const compLogMatch = path.match(/^\/api\/companies\/([^/]+)\/compliance-logs$/);
  if (compLogMatch && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const compId = decodeURIComponent(compLogMatch[1]);
    const comp = auth.v4
      ? await env.DB.prepare("SELECT id, compliance_status FROM companies WHERE id = ? AND org_id = ? AND deleted_at IS NULL").bind(compId, auth.orgId).first()
      : await env.DB.prepare("SELECT id, compliance_status FROM companies WHERE id = ? AND deleted_at IS NULL").bind(compId).first();
    if (!comp) return json({ error: "企业不存在" }, 404, cors);

    const body = await parseJsonBody(request, 65536);
    const orderRef = String(body.order_ref || "").trim().slice(0, 80);
    const decision = String(body.decision || "review").trim();
    if (!["approved", "review", "blocked", "pending"].includes(decision)) {
      return json({ error: "无效合规结论 decision（仅允许 approved / review / blocked / pending）" }, 400, cors);
    }
    const checks = body.checks;
    const validChecksObj = checks && typeof checks === "object";
    const confirmedCount = Array.isArray(checks)
      ? checks.filter((c) => Boolean(c && (c === true || c.checked || c.ok || c.status === "ok" || c.passed))).length
      : validChecksObj
        ? Object.keys(checks).filter((k) => Boolean(checks[k])).length
        : 0;

    // D06: Reject empty/unverified approved compliance records and blocked-company approvals!
    if (decision === "approved") {
      if (comp.compliance_status === "blocked") {
        return json({ error: "⛔ 该企业处于合规阻断状态，禁止归档为逐单合规通过（approved）", code: "COMPLIANCE_BLOCKED_APPROVAL_FORBIDDEN" }, 403, cors);
      }
      if (!orderRef || orderRef.length < 2) {
        return json({ error: "归档逐单合规通过（approved）必须填写有效订单/报价编号 order_ref", code: "ORDER_REF_REQUIRED" }, 400, cors);
      }
      if (confirmedCount < 1) {
        return json({ error: "归档逐单合规通过（approved）必须包含已核查确认项，禁止提交空 checks", code: "COMPLIANCE_CHECKS_REQUIRED" }, 400, cors);
      }
    }

    const logId = String(body.log_id || "").trim() || randomId("pcl");
    if (body.log_id) {
      const existingLog = await env.DB.prepare("SELECT company_id FROM compliance_order_logs WHERE log_id = ?").bind(logId).first();
      if (existingLog && existingLog.company_id !== compId) {
        return json({ error: "合规记录 ID 归属其他企业，禁止跨客户覆盖", code: "COMPLIANCE_LOG_OWNERSHIP_CONFLICT" }, 403, cors);
      }
    }
    const now = nowIso();
    await env.DB
      .prepare(
        `INSERT INTO compliance_order_logs (log_id, order_ref, company_id, decision, checks_json, reviewer, saved_at, schema_version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(log_id) DO UPDATE SET order_ref = excluded.order_ref, decision = excluded.decision, checks_json = excluded.checks_json, reviewer = excluded.reviewer, saved_at = excluded.saved_at
         WHERE compliance_order_logs.company_id = excluded.company_id`
      )
      .bind(
        logId,
        orderRef,
        compId,
        decision,
        JSON.stringify(validChecksObj ? checks : {}),
        auth.actor.display_name,
        now,
        now
      )
      .run();
    await writeAuditLog(env.DB, auth.actor, "SAVE_COMPLIANCE_LOG", "company", compId, `log_id=${logId}; order=${orderRef}; decision=${decision}; checks=${confirmedCount}`);
    return json({ ok: true, log_id: logId, decision }, 201, cors);
  }

  // Decision 6: Read-only 27-day unfollowed active customer silent reminder (ZERO auto-reclaim)
  if (path === "/api/companies/stale-reminders" && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;

    const days = Math.min(
      365,
      Math.max(1, parseInt(url.searchParams.get("days") || String(STALE_REMINDER_DEFAULT_DAYS), 10) || STALE_REMINDER_DEFAULT_DAYS)
    );
    const scope = String(url.searchParams.get("scope") || "all").trim();
    const hasMeta = await hasTable(env.DB, "company_pool_meta");
    const hasContactEvents = await hasTable(env.DB, "contact_events");
    const lastActivitySql = getLastActivitySql(hasContactEvents);
    const cutoffIso = addDaysIso(-days);

    const where = ["c.deleted_at IS NULL", "c.merged_into_id IS NULL", buildStaleActiveWhere(hasMeta, hasContactEvents)];
    const binds = [cutoffIso];
    if (auth.v4) {
      where.push("c.org_id = ?");
      binds.push(auth.orgId);
    }

    const metaJoin = hasMeta ? "LEFT JOIN company_pool_meta pm ON pm.company_id = c.id" : "";
    const metaCols = hasMeta
      ? ", pm.tier_grade AS pm_tier_grade, pm.product_line AS pm_product_line"
      : ", 'B' AS pm_tier_grade, 'all' AS pm_product_line";

    const now = nowIso();
    const rows = (
      await env.DB
        .prepare(
          `SELECT c.id, c.canonical_name, c.country_en, c.stage, c.pool_stage, c.next_follow_date,
                  c.created_by, c.updated_by, c.created_at, c.updated_at,
                  ${lastActivitySql} AS last_activity_at,
                  l.employee_id AS lock_emp_id, l.employee_name AS lock_emp_name${metaCols}
           FROM companies c
           ${metaJoin}
           LEFT JOIN contact_locks l ON l.company_id = c.id AND l.expires_at > ?
           WHERE ${where.join(" AND ")}
           ORDER BY last_activity_at ASC
           LIMIT 200`
        )
        .bind(now, ...binds)
        .all()
    ).results || [];

    const nowMs = Date.now();
    const actorId = auth.actor.id;
    let mineStale = 0;
    const mapped = rows.map((r) => {
      const lastActivityAt = String(r.last_activity_at || r.updated_at || r.created_at || "");
      const staleDays = computeStaleDaysFromIso(lastActivityAt, nowMs);
      const isMine = r.lock_emp_id === actorId || r.updated_by === actorId || r.created_by === actorId;
      if (isMine) mineStale++;
      return {
        id: r.id,
        canonical_name: r.canonical_name,
        country_en: r.country_en,
        stage: r.stage,
        pool_stage: r.pool_stage,
        next_follow_date: r.next_follow_date || "",
        tier_grade: r.pm_tier_grade || "B",
        product_line: r.pm_product_line || "all",
        owner_id: r.lock_emp_id || r.updated_by || r.created_by || "",
        owner_name: r.lock_emp_name || "",
        is_mine: isMine,
        last_activity_at: lastActivityAt,
        stale_days: staleDays,
        is_stale_27d: staleDays >= STALE_REMINDER_DEFAULT_DAYS,
      };
    });

    const items = scope === "mine" ? mapped.filter((x) => x.is_mine) : mapped;
    return json(
      {
        ok: true,
        threshold_days: days,
        auto_reclaim_enabled: false,
        total_stale: mapped.length,
        mine_stale: mineStale,
        items,
      },
      200,
      cors
    );
  }

  // Decision 2A: Provenance Backfill Preview (dry_run: true default) & Idempotent Apply
  if (path === "/api/companies/backfill-provenance" && method === "POST") {
    const opsHeader = String(request.headers.get("X-OPS-Service-Token") || "").trim();
    const expectedOps = String((env && env.OPS_SERVICE_TOKEN) || "").trim();
    let actor = null;
    let orgId = "org_friesgo_main";
    let isV4 = false;
    if (opsHeader && expectedOps && timingSafeEqualStr(opsHeader, expectedOps)) {
      actor = { id: "system_provenance_backfill", display_name: "原文溯源回填引擎", role: "super_admin" };
    } else {
      const auth = await requireLegacyMainInternal(request, env, cors);
      if (!auth.ok) return auth.response;
      if (auth.actor.role !== "super_admin") {
        return json({ error: "仅总负责人或运维令牌可执行来源回填", code: "FORBIDDEN" }, 403, cors);
      }
      actor = auth.actor;
      orgId = auth.v4 ? auth.orgId : "org_friesgo_main";
      isV4 = Boolean(auth.v4);
    }

    const body = await parseJsonBody(request, 16384);
    const dryRun = body.dry_run !== false;
    const upgradeHomepage = body.upgrade_homepage !== false;
    const limit = Math.min(1000, Math.max(1, parseInt(String(body.limit || "500"), 10) || 500));
    const hasMeta = await hasTable(env.DB, "company_pool_meta");
    const hasIntelBuyers = await hasTable(env.DB, "intel_buyers");
    const hasIntelItems = await hasTable(env.DB, "intel_archive_items");
    const hasSocialLeads = await hasTable(env.DB, "social_harvest_leads");
    const hasOrgIdCol = await dbHasColumn(env.DB, "companies", "org_id");

    const metaJoin = hasMeta ? "LEFT JOIN company_pool_meta pm ON pm.company_id = c.id" : "";
    const metaSel = hasMeta ? ", pm.source_channel AS pm_source_channel, pm.source_ref_id AS pm_source_ref_id, pm.evidence_url AS pm_evidence_url" : "";
    const compRows = (
      await (hasOrgIdCol
        ? env.DB
            .prepare(
              `SELECT c.id, c.canonical_name, c.website, c.note, c.dd_json${metaSel}
               FROM companies c ${metaJoin}
               WHERE c.org_id = ? AND c.deleted_at IS NULL AND c.merged_into_id IS NULL
               ORDER BY c.created_at ASC LIMIT ?`
            )
            .bind(orgId, limit)
        : env.DB
            .prepare(
              `SELECT c.id, c.canonical_name, c.website, c.note, c.dd_json${metaSel}
               FROM companies c ${metaJoin}
               WHERE c.deleted_at IS NULL AND c.merged_into_id IS NULL
               ORDER BY c.created_at ASC LIMIT ?`
            )
            .bind(limit)
      ).all()
    ).results || [];

    const compIds = compRows.map((r) => r.id);
    const srcEvByComp = new Map();
    for (const chunk of chunkArray(compIds)) {
      const ph = chunk.map(() => "?").join(",");
      const rows = (
        await env.DB
          .prepare(`SELECT company_id, source_type, source_url FROM source_evidences WHERE company_id IN (${ph}) AND COALESCE(source_url, '') LIKE 'http%' ORDER BY verified_at DESC, created_at DESC`)
          .bind(...chunk)
          .all()
      ).results || [];
      for (const se of rows) {
        if (!srcEvByComp.has(se.company_id)) srcEvByComp.set(se.company_id, []);
        srcEvByComp.get(se.company_id).push(se);
      }
    }

    const intelUrlByComp = new Map();
    if (hasIntelItems) {
      for (const chunk of chunkArray(compIds)) {
        const ph = chunk.map(() => "?").join(",");
        const directItems = (
          await env.DB
            .prepare(`SELECT claimed_company_id, source_url FROM intel_archive_items WHERE claimed_company_id IN (${ph}) AND COALESCE(source_url, '') LIKE 'http%' ORDER BY item_date DESC`)
            .bind(...chunk)
            .all()
        ).results || [];
        for (const it of directItems) {
          if (intelUrlByComp.has(it.claimed_company_id)) continue;
          const safe = sanitizeSafeHttpUrl(it.source_url, 320);
          if (safe) intelUrlByComp.set(it.claimed_company_id, safe);
        }
      }
      if (hasIntelBuyers) {
        const buyersList = [];
        for (const chunk of chunkArray(compIds)) {
          const ph = chunk.map(() => "?").join(",");
          const rows = (
            await env.DB
              .prepare(`SELECT buyer_key, latest_project_uid, claimed_company_id FROM intel_buyers WHERE claimed_company_id IN (${ph})`)
              .bind(...chunk)
              .all()
          ).results || [];
          for (const b of rows) buyersList.push({ ...b, targetCompId: b.claimed_company_id });
        }
        const metaBuyerKeys = [...new Set(compRows.filter((r) => r.pm_source_channel === "intel_buyer" && r.pm_source_ref_id).map((r) => r.pm_source_ref_id))];
        for (const chunk of chunkArray(metaBuyerKeys)) {
          const ph = chunk.map(() => "?").join(",");
          const rows = (
            await env.DB
              .prepare(`SELECT buyer_key, latest_project_uid, claimed_company_id FROM intel_buyers WHERE buyer_key IN (${ph})`)
              .bind(...chunk)
              .all()
          ).results || [];
          const keyToComp = new Map(compRows.filter((r) => r.pm_source_channel === "intel_buyer" && r.pm_source_ref_id).map((r) => [r.pm_source_ref_id, r.id]));
          for (const b of rows) {
            const cid = b.claimed_company_id || keyToComp.get(b.buyer_key);
            if (cid) buyersList.push({ ...b, targetCompId: cid });
          }
        }
        const originByBuyerKey = buyersList.length ? await preloadIntelOriginMap(env.DB, buyersList) : new Map();
        for (const b of buyersList) {
          const u = originByBuyerKey.get(b.buyer_key);
          if (u && b.targetCompId && !intelUrlByComp.has(b.targetCompId)) {
            intelUrlByComp.set(b.targetCompId, u);
          }
        }
      }
    }

    const socialUrlByComp = new Map();
    if (hasSocialLeads) {
      for (const chunk of chunkArray(compIds)) {
        const ph = chunk.map(() => "?").join(",");
        const rows = (
          await env.DB
            .prepare(`SELECT claimed_company_id, post_url, author_profile_url FROM social_harvest_leads WHERE claimed_company_id IN (${ph})`)
            .bind(...chunk)
            .all()
        ).results || [];
        for (const sl of rows) {
          if (socialUrlByComp.has(sl.claimed_company_id)) continue;
          const safe = sanitizeSafeHttpUrl(sl.post_url || "", 320) || sanitizeSafeHttpUrl(sl.author_profile_url || "", 320);
          if (safe) socialUrlByComp.set(sl.claimed_company_id, safe);
        }
      }
      const socRefIds = compRows
        .filter((r) => String(r.pm_source_channel || "").startsWith("social_") && r.pm_source_ref_id)
        .map((r) => ({ cid: r.id, uid: r.pm_source_ref_id }));
      for (const chunk of chunkArray([...new Set(socRefIds.map((x) => x.uid))])) {
        const ph = chunk.map(() => "?").join(",");
        const rows = (
          await env.DB
            .prepare(`SELECT lead_uid, post_url, author_profile_url FROM social_harvest_leads WHERE lead_uid IN (${ph})`)
            .bind(...chunk)
            .all()
        ).results || [];
        const uidMap = new Map(socRefIds.map((x) => [x.uid, x.cid]));
        for (const sl of rows) {
          const cid = uidMap.get(sl.lead_uid);
          if (cid && !socialUrlByComp.has(cid)) {
            const safe = sanitizeSafeHttpUrl(sl.post_url || "", 320) || sanitizeSafeHttpUrl(sl.author_profile_url || "", 320);
            if (safe) socialUrlByComp.set(cid, safe);
          }
        }
      }
    }

    let alreadyHasOrigin = 0;
    let canFillMissing = 0;
    let canUpgradeHomepage = 0;
    let unrecoverable = 0;
    let updatedCount = 0;
    const samples = [];
    const now = nowIso();

    for (const r of compRows) {
      const curEv = sanitizeSafeHttpUrl(r.pm_evidence_url || "", 320);
      const ddObj = safeJsonParse(r.dd_json, {});
      const ddUrl = Array.isArray(ddObj.source_urls) ? ddObj.source_urls.map((u) => sanitizeSafeHttpUrl(u, 320)).find(Boolean) || "" : "";
      const noteUrl = extractFirstHttpUrlFromText(r.note || "");
      const srcRows = srcEvByComp.get(r.id) || [];
      const nonHomeSrc = srcRows.find((s) => !isBareHomepageUrl(s.source_url));
      const candidates = [
        { url: intelUrlByComp.get(r.id) || "", sourceType: "worldbank" },
        { url: socialUrlByComp.get(r.id) || "", sourceType: "manual" },
        { url: nonHomeSrc ? nonHomeSrc.source_url : "", sourceType: (nonHomeSrc && nonHomeSrc.source_type) || "manual" },
        { url: srcRows.length ? srcRows[0].source_url : "", sourceType: (srcRows[0] && srcRows[0].source_type) || "manual" },
        { url: ddUrl, sourceType: "manual" },
        { url: noteUrl, sourceType: "manual" },
      ].filter((c) => Boolean(c.url));
      const bestNonHome = candidates.find((c) => !isBareHomepageUrl(c.url));
      const bestAny = bestNonHome || candidates[0] || null;

      if (curEv && !isBareHomepageUrl(curEv)) {
        alreadyHasOrigin++;
        continue;
      }
      if (!curEv && bestAny) {
        canFillMissing++;
        if (samples.length < 15) {
          samples.push({ id: r.id, canonical_name: r.canonical_name, action: "fill_missing", to_url: bestAny.url });
        }
        if (!dryRun) {
          if (hasMeta) await upsertCompanyPoolMeta(env.DB, r.id, { evidence_url: bestAny.url }, orgId);
          await ensureCompanyOriginEvidence(env.DB, r.id, bestAny.url, bestAny.sourceType, actor.id, now);
          updatedCount++;
        }
        continue;
      }
      if (curEv && isBareHomepageUrl(curEv)) {
        if (upgradeHomepage && bestNonHome && bestNonHome.url !== curEv) {
          canUpgradeHomepage++;
          if (samples.length < 15) {
            samples.push({ id: r.id, canonical_name: r.canonical_name, action: "upgrade_homepage", from_url: curEv, to_url: bestNonHome.url });
          }
          if (!dryRun) {
            if (hasMeta) await upsertCompanyPoolMeta(env.DB, r.id, { evidence_url: bestNonHome.url }, orgId);
            await ensureCompanyOriginEvidence(env.DB, r.id, bestNonHome.url, bestNonHome.sourceType, actor.id, now);
            updatedCount++;
          }
        } else {
          alreadyHasOrigin++;
        }
        continue;
      }
      unrecoverable++;
      if (samples.length < 15) {
        samples.push({ id: r.id, canonical_name: r.canonical_name, action: "unrecoverable" });
      }
    }

    if (!dryRun && updatedCount > 0) {
      await writeAuditLog(
        env.DB,
        actor,
        "BACKFILL_PROVENANCE_URLS",
        "database",
        orgId,
        JSON.stringify({ updatedCount, canFillMissing, canUpgradeHomepage, unrecoverable, isV4 })
      );
    }

    return json(
      {
        ok: true,
        dry_run: dryRun,
        upgrade_homepage: upgradeHomepage,
        updated_count: updatedCount,
        summary: {
          total_scanned: compRows.length,
          already_has_origin: alreadyHasOrigin,
          can_fill_missing: canFillMissing,
          can_upgrade_homepage: canUpgradeHomepage,
          unrecoverable,
        },
        samples,
      },
      200,
      cors
    );
  }

  const compIdMatch = path.match(/^\/api\/companies\/([^/]+)$/);
  if (compIdMatch && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const compId = decodeURIComponent(compIdMatch[1]);
    const comp = auth.v4
      ? await env.DB.prepare("SELECT * FROM companies WHERE id = ? AND org_id = ?").bind(compId, auth.orgId).first()
      : await env.DB.prepare("SELECT * FROM companies WHERE id = ?").bind(compId).first();
    if (!comp) return json({ error: "企业档案不存在" }, 404, cors);
    const now = nowIso();
    const [contacts, events, quotes, compLogs, sources, activeLock, poolMeta] = await Promise.all([
      env.DB.prepare("SELECT * FROM company_contacts WHERE company_id = ? AND deleted_at IS NULL ORDER BY created_at ASC").bind(compId).all(),
      env.DB.prepare("SELECT * FROM contact_events WHERE company_id = ? ORDER BY occurred_at DESC LIMIT 80").bind(compId).all(),
      env.DB.prepare("SELECT * FROM quote_records WHERE company_id = ? ORDER BY created_at DESC LIMIT 30").bind(compId).all(),
      env.DB.prepare("SELECT * FROM compliance_order_logs WHERE company_id = ? ORDER BY saved_at DESC LIMIT 30").bind(compId).all(),
      env.DB.prepare("SELECT * FROM source_evidences WHERE company_id = ? ORDER BY verified_at DESC LIMIT 20").bind(compId).all(),
      env.DB.prepare("SELECT * FROM contact_locks WHERE company_id = ? AND expires_at > ?").bind(compId, now).first(),
      hasTable(env.DB, "company_pool_meta").then((ok) =>
        ok ? env.DB.prepare("SELECT * FROM company_pool_meta WHERE company_id = ?").bind(compId).first() : null
      ),
    ]);
    const origin = resolveCompanyOrigin({ company: comp, poolMeta, sources: sources.results || [] });
    return json(
      {
        ok: true,
        origin,
        company: {
          ...comp,
          origin_url: origin.origin_url,
          origin_label: origin.origin_label,
          origin_kind: origin.origin_kind,
          aliases: safeJsonParse(comp.aliases_json, []),
          dd: safeJsonParse(comp.dd_json, {}),
          dd_profile: safeJsonParse(comp.dd_json, {}),
          opt_out_meta: safeJsonParse(comp.opt_out_meta_json, {}),
          last_event_summary: safeJsonParse(comp.last_event_summary_json, {}),
        },
        ...(poolMeta ? { pool_meta: poolMeta } : {}),
        contacts: contacts.results || [],
        events: events.results || [],
        quotes: (quotes.results || []).map((q) => ({ ...q, payload: safeJsonParse(q.payload_json, {}) })),
        complianceLogs: (compLogs.results || []).map((l) => ({ ...l, checks: safeJsonParse(l.checks_json, {}) })),
        sources: sources.results || [],
        activeLock: activeLock || null,
      },
      200,
      cors
    );
  }

  if (compIdMatch && method === "PATCH") {
    const auth = await requireLegacyMainInternal(request, env, cors);
    if (!auth.ok) return auth.response;
    const compId = decodeURIComponent(compIdMatch[1]);
    const body = await parseJsonBody(request, 65536);

    const cur = auth.v4
      ? await env.DB.prepare("SELECT * FROM companies WHERE id = ? AND org_id = ? AND deleted_at IS NULL").bind(compId, auth.orgId).first()
      : await env.DB.prepare("SELECT * FROM companies WHERE id = ? AND deleted_at IS NULL").bind(compId).first();
    if (!cur) return json({ error: "企业档案不存在" }, 404, cors);

    // Optimistic concurrency check to prevent stale offline device overwriting newer server changes
    if (body.expected_version != null && Number(body.expected_version) !== Number(cur.version)) {
      return json(
        {
          error: `并发版本冲突：服务器已更新至 v${cur.version}（你的本地副本为 v${body.expected_version}），请刷新最新资料后再修改`,
          code: "VERSION_CONFLICT",
          latestVersion: cur.version,
          latestCompany: cur,
        },
        409,
        cors
      );
    }

    const now = nowIso();
    const nextName = typeof body.canonical_name === "string" && body.canonical_name.trim() ? body.canonical_name.trim() : cur.canonical_name;
    let nextWebsite = cur.website;
    if (typeof body.website === "string") {
      const webNorm = normalizeOptionalWebsiteUrl(body.website, 300);
      if (!webNorm.ok) {
        return json({ error: webNorm.error, code: "INVALID_WEBSITE_URL" }, 400, cors);
      }
      nextWebsite = webNorm.url;
    }
    const domRaw = extractCleanDomain(nextWebsite);
    const nextDom = nextWebsite ? (isPublicOrPlatformDomain(domRaw) ? cur.website_domain : domRaw) : cur.website_domain;

    // Monotonic non-downgrade protection for opt_out_status & compliance_status='blocked'
    const nextOptOut = body.opt_out_status ? monotonicOptOut(cur.opt_out_status, body.opt_out_status) : cur.opt_out_status;
    const allowUnblock = auth.actor.role === "super_admin" && Boolean(body.admin_compliance_override_reason);
    const rawIncomingDd = body.dd && typeof body.dd === "object"
      ? body.dd
      : (body.dd_json && typeof body.dd_json === "object" ? body.dd_json : null);
    if (
      body.compliance_status &&
      ["approved", "blocked"].includes(body.compliance_status) &&
      body.compliance_status !== cur.compliance_status &&
      auth.actor.role === "staff"
    ) {
      const hasValidDdEvidence = Boolean(
        rawIncomingDd &&
        rawIncomingDd.invalidApprove !== true &&
        String(rawIncomingDd.reviewer || "").trim().length >= 1 &&
        (
          String(rawIncomingDd.evidence || "").trim().length >= 2 ||
          (rawIncomingDd.checks && typeof rawIncomingDd.checks === "object" && Object.values(rawIncomingDd.checks).some(Boolean))
        )
      );
      if (!hasValidDdEvidence) {
        return json(
          { error: "普通成员将企业设为合规通过/阻断须附带完整背调审核人与核查依据，禁止空背调直接变更", code: "COMPLIANCE_DD_EVIDENCE_REQUIRED" },
          403,
          cors
        );
      }
    }
    const nextCompliance = body.compliance_status
      ? monotonicCompliance(cur.compliance_status, body.compliance_status, allowUnblock)
      : cur.compliance_status;
    let nextDdJson = cur.dd_json;
    if (rawIncomingDd) {
      const existingDd = safeJsonParse(cur.dd_json, {});
      const cleanDd = { ...(existingDd && typeof existingDd === "object" ? existingDd : {}), ...rawIncomingDd };
      if (Array.isArray(cleanDd.source_urls)) {
        cleanDd.source_urls = cleanDd.source_urls.map((u) => sanitizeSafeHttpUrl(u, 300)).filter(Boolean).slice(0, 5);
      }
      nextDdJson = JSON.stringify(cleanDd);
    }

    const nextPoolStage = ["raw_pending", "verified_pool", "active"].includes(body.pool_stage) ? body.pool_stage : cur.pool_stage;
    const nextOptOutMeta =
      nextOptOut !== cur.opt_out_status
        ? JSON.stringify({
            updated_by: auth.actor.display_name,
            updated_at: now,
            reason: String(body.opt_out_reason || "客户拒绝/退订").slice(0, 200),
          })
        : cur.opt_out_meta_json;

    const res = await env.DB
      .prepare(
        `UPDATE companies
         SET canonical_name = ?, norm_name = ?, city = ?, address = ?, website = ?, website_domain = ?,
             industry_type = ?, buyer_type = ?, product_summary = ?, pool_stage = ?,
             compliance_status = ?, dd_json = ?, opt_out_status = ?, opt_out_meta_json = ?,
             stage = ?, next_follow_date = ?, cadence_step = ?, cadence_label = ?, note = ?,
             version = version + 1, updated_by = ?, updated_at = ?
         WHERE id = ? AND version = ?`
      )
      .bind(
        nextName,
        normalizeCompanyName(nextName),
        typeof body.city === "string" ? body.city.trim() : cur.city,
        typeof body.address === "string" ? body.address.trim() : cur.address,
        nextWebsite,
        nextDom,
        typeof body.industry_type === "string" ? body.industry_type.trim() : cur.industry_type,
        typeof body.buyer_type === "string" ? body.buyer_type.trim() : cur.buyer_type,
        typeof body.product_summary === "string" ? body.product_summary.trim() : cur.product_summary,
        nextPoolStage,
        nextCompliance,
        nextDdJson,
        nextOptOut,
        nextOptOutMeta,
        typeof body.stage === "string" ? body.stage.trim() : cur.stage,
        typeof body.next_follow_date === "string" ? body.next_follow_date.trim() : cur.next_follow_date,
        body.cadence_step != null ? parseInt(body.cadence_step, 10) || 0 : cur.cadence_step,
        typeof body.cadence_label === "string" ? body.cadence_label.trim() : cur.cadence_label,
        typeof body.note === "string" ? body.note : cur.note,
        auth.actor.id,
        now,
        compId,
        cur.version
      )
      .run();

    if (!res || !res.meta || res.meta.changes === 0) {
      return json({ error: "并发更新冲突，请刷新后重试", code: "VERSION_CONFLICT" }, 409, cors);
    }

    // Optional contact add
    if (body.add_contact && typeof body.add_contact === "object") {
      const ac = body.add_contact;
      await env.DB
        .prepare(
          `INSERT INTO company_contacts (id, company_id, name, role, email, email_verify_level, phone_e164, whatsapp_ok, source_type, verified_at, opt_out_flag, schema_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, 0, 1, ?, ?)`
        )
        .bind(
          randomId("ct"),
          compId,
          String(ac.name || "").trim(),
          String(ac.role || "").trim(),
          String(ac.email || "").trim().toLowerCase(),
          ["guessed", "mx_ok", "verified"].includes(ac.email_verify_level) ? ac.email_verify_level : "guessed",
          normalizePhoneDigits(ac.phone || ""),
          ac.whatsapp_ok ? 1 : 0,
          now,
          now,
          now
        )
        .run();
    }

    await recomputeCompanyDerivedState(env.DB, compId);
    if (nextOptOut !== cur.opt_out_status || nextCompliance !== cur.compliance_status) {
      await writeAuditLog(
        env.DB,
        auth.actor,
        "UPDATE_COMPANY_COMPLIANCE_OR_OPTOUT",
        "company",
        compId,
        `opt_out:${cur.opt_out_status}->${nextOptOut}; compliance:${cur.compliance_status}->${nextCompliance}`
      );
    }
    const updated = await env.DB.prepare("SELECT * FROM companies WHERE id = ?").bind(compId).first();
    return json({ ok: true, company: updated }, 200, cors);
  }

  return null;
}
