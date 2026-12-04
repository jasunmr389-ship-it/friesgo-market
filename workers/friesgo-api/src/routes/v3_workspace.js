// FriesGo Global V3.0 Slice 1 - Multi-Tenant Authenticated Workspace Routes
// Implements:
//   - REV01: Strict org logical isolation (X-FG-Org-Id, zero silent fallback, user-granted support_access_grants)
//   - REV09: Application review & separated activation (partner / tool_trial / team_career)
//   - NEW01: Approved product catalog & verified certifications management
//   - ACQ01-12: Platform-agnostic manual social discovery (FB/IG/LI + YouTube future), 4-tier signals,
//               explainable tags, dedupe, audit, reply draft vs confirmed manual send, source comparison
//   - UX02-05 / REV07-08: Today's action queue + Personal WeChat desensitized cards, Projects & buyer roles,
//                         3-tier blind-dedupe Deal Reg, intake receipt vs protection record
//   - ENG01: Atomic D1 DB.batch() with op_id conditional side-effect proof + strong idempotency after requireAuth
//   - ENG03: Auth-proxied attachments (zero unauthenticated presigned URLs; immediate 401 on session revoke)

import { requireAuth, resolveTenantContext, runIdempotentOperation } from "../auth.js";
import { base64ToBytes, bytesToBase64, hashPassword, randomHex, randomId, sha256Hex, validatePasswordStrength } from "../crypto.js";
import { formatMinor, getCurrencySpec, parseExactSafeIntBigInt } from "../money.js";
import {
  addDaysIso,
  addSecondsIso,
  extractCleanDomain,
  isPublicOrPlatformDomain,
  json,
  monotonicOptOut,
  normalizeCompanyName,
  nowIso,
  parseJsonBody,
  redactPii,
  safeJsonParse,
  writeAuditLog,
} from "../utils.js";
import {
  VALID_WATCHLIST_PLATFORMS,
  VALID_WATCHLIST_STATUSES,
  buildFactGroundedMultiLangDraft,
  computeContentFingerprint,
  neutralizeFormulaInjection,
  normalizeContactKey,
  normalizeStructuredCertDetails,
  parseSmartPasteBlocks,
  sanitizePureText,
  sanitizeSafeHttpUrl,
} from "../social_assist.js";

async function hasV5SocialSchema(db) {
  try {
    const row = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'competitor_watchlists'")
      .first();
    return Boolean(row && row.name === "competitor_watchlists");
  } catch {
    return false;
  }
}

async function hasV6CollabSchema(db) {
  try {
    const row = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'support_requests'")
      .first();
    return Boolean(row && row.name === "support_requests");
  } catch {
    return false;
  }
}

function encodeKeysetCursor(createdAt, id) {
  const raw = JSON.stringify({ c: String(createdAt || ""), id: String(id || "") });
  return bytesToBase64(new TextEncoder().encode(raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeKeysetCursor(cursorStr) {
  const raw = String(cursorStr || "").trim();
  if (!raw || raw.length > 512) return null;
  try {
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (raw.length % 4)) % 4);
    const jsonStr = new TextDecoder().decode(base64ToBytes(b64));
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed.c !== "string" || typeof parsed.id !== "string" || !parsed.c || !parsed.id) return null;
    return { created_at: parsed.c, id: parsed.id };
  } catch {
    return null;
  }
}

const VALID_TARGET_TYPES = new Set(["competitor", "kol", "group", "hashtag", "association", "buyer_account"]);
const VALID_SUPPORT_REQ_TYPES = new Set(["tech_spec", "quotation", "cert_compliance", "sample", "delivery", "logistics", "other"]);
const VALID_SUPPORT_REQ_PRIORITIES = new Set(["low", "normal", "high", "urgent"]);
const VALID_TASK_PLATFORMS = new Set(["facebook", "instagram", "linkedin", "youtube", "website", "radar", "other"]);
const VALID_SIGNAL_PLATFORMS = new Set([
  "facebook",
  "instagram",
  "linkedin",
  "youtube",
  "website",
  "worldbank",
  "gdacs",
  "news",
  "manual_import",
  "other",
]);
const VALID_ACQ_MODES = new Set([
  "manual_discovery",
  "owned_account_inquiry",
  "owned_ad_form",
  "partner_referral",
  "radar_signal",
  "file_import",
]);
const VALID_SIGNAL_TIERS = new Set(["market_event", "potential_demand", "verified_opportunity", "direct_inquiry"]);
const VALID_AUDIT_STATUSES = new Set([
  "pending_verify",
  "verified_valid",
  "approved",
  "duplicate",
  "expired",
  "seller_ad",
  "irrelevant",
  "rejected",
]);
const VALID_READINESS = new Set(["direct_supply", "needs_confirmation", "intelligence_only"]);
const VALID_BUYER_ROLES = new Set([
  "owner",
  "designer",
  "epc",
  "subcontractor",
  "importer",
  "distributor",
  "buyer",
  "unknown",
]);
const VALID_REG_TIERS = new Set(["relationship_reg", "demand_reg", "project_reg"]);
const VALID_QUOTE_TIERS = new Set(["indicative", "official", "formal"]);
const VALID_INCOTERMS = new Set(["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"]);
const VALID_ATTACH_ENTITY_TYPES = new Set(["demand_signal", "deal_registration", "inquiry", "company", "project", "application", "support_request"]);

function isManagerRole(ctx) {
  return ctx.role === "super_admin" || ctx.role === "manager";
}

function isInternalRole(ctx) {
  return ctx.role === "super_admin" || ctx.role === "manager" || ctx.role === "staff";
}

// A4 / S02: Strictly verify an assignee belongs to orgId as an active member;
// legacy main-org internal fallback ONLY applies when the employee has ZERO org_memberships rows of any status
// (never allowing an independent_trial Org B user or disabled-membership partner to receive main-org leads!).
async function isValidActiveOrgAssignee(db, orgId, employeeId) {
  const cleanEmpId = String(employeeId || "").trim();
  if (!cleanEmpId) return false;
  const targetMem = await db
    .prepare(
      `SELECT m.employee_id
       FROM org_memberships m
       JOIN employees e ON e.id = m.employee_id
       WHERE m.org_id = ? AND m.employee_id = ? AND m.status = 'active' AND e.status = 'active'
       LIMIT 1`
    )
    .bind(orgId, cleanEmpId)
    .first();
  if (targetMem) return true;
  if (orgId === "org_friesgo_main") {
    const legacyEmp = await db
      .prepare(
        `SELECT e.id
         FROM employees e
         WHERE e.id = ? AND e.status = 'active' AND e.role IN ('super_admin','manager','staff')
           AND NOT EXISTS (SELECT 1 FROM org_memberships m WHERE m.employee_id = e.id)
         LIMIT 1`
      )
      .bind(cleanEmpId)
      .first();
    return Boolean(legacyEmp);
  }
  return false;
}

function isPartnerRole(ctx) {
  return ctx.role === "partner_followup" || ctx.role === "partner_referrer";
}

function rejectReadOnlySupport(ctx, method, cors) {
  if (ctx.role === "support_readonly" && method !== "GET") {
    return json(
      { ok: false, code: "SUPPORT_GRANT_READ_ONLY", error: "当前处于受限只读排障授权模式，禁止写入目标独立空间数据" },
      403,
      cors
    );
  }
  return null;
}

/**
 * S03: Enforce signal-level access control for partners (must be creator, referrer, or active assignee).
 */
async function canActorAccessSignal(db, ctx, actorId, sig) {
  if (!sig || sig.org_id !== ctx.orgId) return false;
  if (!isPartnerRole(ctx)) return true;
  if (sig.created_by === actorId || sig.referrer_employee_id === actorId) return true;
  const asg = await db
    .prepare(
      `SELECT 1 AS ok FROM lead_assignments
       WHERE org_id = ? AND signal_id = ? AND primary_assignee_id = ? AND assignment_status IN ('pending_accept','accepted')
       LIMIT 1`
    )
    .bind(ctx.orgId, sig.id, actorId)
    .first();
  return Boolean(asg);
}

/**
 * S04: Enforce partner entity-level access control for attachments (visibility + parent entity ownership/assignment).
 */
async function canPartnerAccessEntity(db, ctx, actorId, entityType, entityId) {
  if (!entityId) return false;
  if (entityType === "demand_signal") {
    const sig = await db.prepare("SELECT * FROM demand_signals WHERE id = ? AND org_id = ?").bind(entityId, ctx.orgId).first();
    return Boolean(sig && (await canActorAccessSignal(db, ctx, actorId, sig)));
  }
  if (entityType === "deal_registration") {
    const r = await db
      .prepare("SELECT 1 AS ok FROM deal_registrations WHERE id = ? AND org_id = ? AND partner_employee_id = ? LIMIT 1")
      .bind(entityId, ctx.orgId, actorId)
      .first();
    return Boolean(r);
  }
  if (entityType === "inquiry") {
    const r = await db
      .prepare(
        `SELECT 1 AS ok FROM inquiries
         WHERE id = ? AND org_id = ?
           AND (referrer_employee_id = ? OR primary_owner_id = ? OR id IN (
             SELECT inquiry_id FROM lead_assignments
             WHERE org_id = ? AND primary_assignee_id = ? AND assignment_status IN ('pending_accept','accepted') AND inquiry_id != ''
           ))
         LIMIT 1`
      )
      .bind(entityId, ctx.orgId, actorId, actorId, ctx.orgId, actorId)
      .first();
    return Boolean(r);
  }
  if (entityType === "company") {
    const r = await db
      .prepare(
        `SELECT 1 AS ok FROM companies
         WHERE id = ? AND org_id = ? AND deleted_at IS NULL
           AND (primary_owner_id = ? OR source_contributor_id = ? OR id IN (
             SELECT company_id FROM lead_assignments
             WHERE org_id = ? AND primary_assignee_id = ? AND assignment_status IN ('pending_accept','accepted') AND company_id != ''
           ))
         LIMIT 1`
      )
      .bind(entityId, ctx.orgId, actorId, actorId, ctx.orgId, actorId)
      .first();
    return Boolean(r);
  }
  if (entityType === "project") {
    const r = await db
      .prepare(
        `SELECT 1 AS ok FROM projects
         WHERE id = ? AND org_id = ?
           AND (created_by = ? OR primary_owner_id = ? OR id IN (
             SELECT project_id FROM lead_assignments
             WHERE org_id = ? AND primary_assignee_id = ? AND assignment_status IN ('pending_accept','accepted') AND project_id != ''
           ))
         LIMIT 1`
      )
      .bind(entityId, ctx.orgId, actorId, actorId, ctx.orgId, actorId)
      .first();
    return Boolean(r);
  }
  return false;
}

async function canActorAccessAttachment(db, ctx, actorId, att) {
  if (!att || att.org_id !== ctx.orgId) return false;
  if (!isPartnerRole(ctx)) return true;
  if (att.uploaded_by === actorId) return true;
  if (String(att.visibility || "internal_only") !== "org_authorized") return false;
  return canPartnerAccessEntity(db, ctx, actorId, att.entity_type, att.entity_id);
}

/**
 * S05: Authoritative opt-out / compliance lock check for BOTH unlinked and company-linked signals.
 */
async function checkSignalOptOutState(db, ctx, sig) {
  const signalOptedOut = Number(sig.opt_out_locked || 0) === 1 || sig.contact_result === "opted_out";
  let companyOptOutStatus = "none";
  let complianceBlocked = false;
  if (sig.linked_company_id) {
    const cmp = await db
      .prepare("SELECT opt_out_status, compliance_status FROM companies WHERE id = ? AND org_id = ?")
      .bind(sig.linked_company_id, ctx.orgId)
      .first();
    if (cmp) {
      companyOptOutStatus = cmp.opt_out_status || "none";
      complianceBlocked = cmp.compliance_status === "blocked";
    }
  }
  return {
    blocked: signalOptedOut || companyOptOutStatus !== "none" || complianceBlocked,
    signalOptedOut,
    companyOptOutStatus,
    complianceBlocked,
  };
}

/**
 * N02: Strict task spend & currency validator (rejects fractional/negative/unsafe integers and missing/unknown currencies).
 */
function parseTaskSpendStrict(actualSpendRaw, currencyRaw, fallbackCurrency = "") {
  if (actualSpendRaw === null || actualSpendRaw === undefined || actualSpendRaw === "") {
    const cleanCur = String(currencyRaw ?? fallbackCurrency ?? "").trim().toUpperCase().slice(0, 10);
    return { ok: true, minor: null, currency: cleanCur };
  }
  let minorBig;
  try {
    minorBig = parseExactSafeIntBigInt(actualSpendRaw, "actual_spend_minor", { allowNegative: false });
  } catch (err) {
    return { ok: false, code: "INVALID_SPEND_AMOUNT", error: `投入金额 actual_spend_minor 须为非负精确最小货币单位整数：${err.message}` };
  }
  const curCode = String(currencyRaw ?? fallbackCurrency ?? "").trim().toUpperCase();
  if (!curCode) {
    return { ok: false, code: "SPEND_CURRENCY_REQUIRED", error: "登记实际投入金额时必须明确币种 spend_currency（如 USD/CNY/JPY）" };
  }
  let spec;
  try {
    spec = getCurrencySpec(curCode);
  } catch {
    return { ok: false, code: "INVALID_SPEND_CURRENCY", error: `不支持的币种 ${curCode}（仅支持 USD/CNY/EUR/GBP/JPY/AED/SAR）` };
  }
  return { ok: true, minor: Number(minorBig), currency: spec.code };
}

/**
 * N03: Parse occurred_at for timestamped discovery task effort/spend ledger entries.
 * Bare YYYY-MM-DD defaults to 12:00 UTC+8 (04:00:00.000Z) so it unambiguously lands inside that UTC+8 calendar day.
 */
function parseEffortOccurredAt(raw, fallbackIso) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return { ok: true, iso: fallbackIso };
  }
  const s = String(raw).trim();
  const bare = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (bare) {
    const y = Number(bare[1]);
    const m = Number(bare[2]);
    const d = Number(bare[3]);
    const chk = new Date(Date.UTC(y, m - 1, d));
    if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) {
      return { ok: false, code: "INVALID_OCCURRED_AT", error: `投入发生日期无效：${s}` };
    }
    return { ok: true, iso: new Date(Date.UTC(y, m - 1, d, 4, 0, 0)).toISOString() };
  }
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) {
    return { ok: false, code: "INVALID_OCCURRED_AT", error: `投入发生时间 occurred_at 格式无效：${s}` };
  }
  return { ok: true, iso: new Date(ms).toISOString() };
}

/**
 * N02/N03: Summarize a per-currency BigInt minor map into deterministic API fields without ever summing mixed currencies.
 */
function summarizeSpendMap(spendMapBig) {
  const spendByCurrency = {};
  const currencyCodes = [];
  if (spendMapBig && spendMapBig.size > 0) {
    for (const [code, minorBig] of Array.from(spendMapBig.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      currencyCodes.push(code);
      let decimals = 2;
      let formatted = `${code} ${minorBig.toString()}`;
      try {
        const spec = getCurrencySpec(code);
        decimals = spec.decimals;
        formatted = `${spec.code} ${formatMinor(minorBig, spec.code)}`;
      } catch {}
      spendByCurrency[code] = {
        minor: Number(minorBig),
        decimals,
        formatted,
      };
    }
  }
  let spendStatus = "unknown_not_recorded";
  let actualSpendMinor = null;
  let spendCurrency = null;
  let spendDisplay = "未记录";
  if (currencyCodes.length === 1) {
    spendStatus = "recorded";
    spendCurrency = currencyCodes[0];
    actualSpendMinor = spendByCurrency[spendCurrency].minor;
    spendDisplay = spendByCurrency[spendCurrency].formatted;
  } else if (currencyCodes.length > 1) {
    spendStatus = "multi_currency_separate";
    spendCurrency = "MULTI";
    actualSpendMinor = null;
    spendDisplay = currencyCodes.map((c) => spendByCurrency[c].formatted).join(" + ");
  }
  return { spendByCurrency, spendStatus, actualSpendMinor, spendCurrency, spendDisplay };
}

/**
 * N03: Reconcile hours and per-currency spend across a list of discovery_task_efforts ledger rows.
 */
function summarizeEffortRows(rows) {
  let hoursTenths = 0;
  const spendByCurBig = new Map();
  let spendRecordedCount = 0;
  for (const r of rows || []) {
    hoursTenths += Number(r.hours_delta_tenths || 0);
    if (r.spend_delta_minor !== null && r.spend_delta_minor !== undefined) {
      const curCode = String(r.spend_currency || "UNSPECIFIED").trim().toUpperCase() || "UNSPECIFIED";
      const deltaBig = BigInt(Math.trunc(Number(r.spend_delta_minor) || 0));
      spendRecordedCount += 1;
      spendByCurBig.set(curCode, (spendByCurBig.get(curCode) || 0n) + deltaBig);
    }
  }
  const summary = summarizeSpendMap(spendByCurBig);
  return {
    entryCount: (rows || []).length,
    hoursTenths,
    spendRecordedCount,
    spendByCurBig,
    ...summary,
  };
}

/**
 * I01: Authoritative CAS + Conditionally-Gated Ledger Writer for discovery_tasks & discovery_task_efforts.
 * - Statement 1 atomically claims `effort_version = currentVer -> currentVer + 1` and stamps `last_effort_op_id = opId`.
 * - Statements 2..K insert ledger rows via `INSERT ... SELECT ... WHERE EXISTS (... last_effort_op_id = opId AND effort_version = nextVer)`.
 * - If ANY concurrent writer committed between our SELECT and our DB.batch(), Statement 1 yields `changes = 0` AND Statements 2..K insert 0 rows!
 * - Relative operations without explicit `expectedVersion` automatically retry up to `maxRetries` times with a fresh DB read & re-validation;
 *   explicit `expectedVersion` mismatches or stale absolute overwrites return `409 TASK_EFFORT_CONFLICT` with zero partial writes.
 */
async function commitTaskEffortCas(db, { orgId, taskId, actorId, expectedVersion = null, maxRetries = 6, computePlan }) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const task = await db
      .prepare("SELECT * FROM discovery_tasks WHERE id = ? AND org_id = ?")
      .bind(taskId, orgId)
      .first();
    if (!task) {
      return { ok: false, status: 404, code: "TASK_NOT_FOUND", error: "发现任务不存在" };
    }
    const currentVer = Number(task.effort_version || 1);
    if (expectedVersion !== null && expectedVersion !== currentVer) {
      return {
        ok: false,
        status: 409,
        code: "TASK_EFFORT_CONFLICT",
        current_version: currentVer,
        error: "该任务投入版本已变更，请刷新最新汇总后重试",
      };
    }

    const prevEffRes = await db
      .prepare("SELECT * FROM discovery_task_efforts WHERE org_id = ? AND task_id = ? ORDER BY occurred_at ASC, created_at ASC")
      .bind(orgId, taskId)
      .all();
    const prevEffs = prevEffRes.results || [];

    const plan = computePlan(task, prevEffs);
    if (!plan || !plan.ok) {
      return plan || { ok: false, status: 400, code: "INVALID_EFFORT_PLAN", error: "无效的任务投入变更" };
    }

    const now = plan.now || nowIso();
    const effortInserts = Array.isArray(plan.effortInserts) ? plan.effortInserts : [];

    // Reconcile cumulative totals strictly from authoritative ledger rows + planned inserts
    const simulated = [
      ...prevEffs,
      ...effortInserts.map((x) => ({
        hours_delta_tenths: x.hours_delta_tenths,
        spend_delta_minor: x.spend_delta_minor,
        spend_currency: x.spend_currency,
      })),
    ];
    const nextSummary = summarizeEffortRows(simulated);
    if (nextSummary.hoursTenths < 0) {
      return { ok: false, status: 400, code: "NEGATIVE_CUMULATIVE_NOT_ALLOWED", error: "更正后任务累计工时不能为负数" };
    }
    for (const [cur, amtBig] of nextSummary.spendByCurBig.entries()) {
      if (amtBig < 0n) {
        return { ok: false, status: 400, code: "NEGATIVE_CUMULATIVE_NOT_ALLOWED", error: `更正后任务 ${cur} 累计费用不能为负数` };
      }
    }

    const meta = plan.taskMeta || {};
    const setClauses = [];
    const setBinds = [];
    if (meta.title !== undefined) {
      setClauses.push("title = ?");
      setBinds.push(meta.title);
    }
    if (meta.country_scope !== undefined) {
      setClauses.push("country_scope = ?");
      setBinds.push(meta.country_scope);
    }
    if (meta.product_keywords !== undefined) {
      setClauses.push("product_keywords = ?");
      setBinds.push(meta.product_keywords);
    }
    if (meta.status !== undefined) {
      setClauses.push("status = ?");
      setBinds.push(meta.status);
    }
    setClauses.push(
      "hours_logged_tenths = ?",
      "actual_spend_minor = ?",
      "spend_currency = ?",
      "effort_version = ?",
      "last_effort_op_id = ?",
      "updated_at = ?"
    );
    const opId = randomId("effop");
    const nextVer = currentVer + 1;
    setBinds.push(
      nextSummary.hoursTenths,
      nextSummary.actualSpendMinor,
      nextSummary.spendCurrency || "",
      nextVer,
      opId,
      now,
      taskId,
      orgId,
      currentVer
    );

    const nextTitle = meta.title !== undefined ? meta.title : task.title;
    const nextCountry = meta.country_scope !== undefined ? meta.country_scope : task.country_scope;
    const nextProdKw = meta.product_keywords !== undefined ? meta.product_keywords : task.product_keywords;
    const nextStatus = meta.status !== undefined ? meta.status : task.status;

    const stmts = [
      // Statement 1: Authoritative CAS gate on discovery_tasks (touches ONLY explicitly requested metadata + effort columns!)
      db
        .prepare(
          `UPDATE discovery_tasks
           SET ${setClauses.join(", ")}
           WHERE id = ? AND org_id = ? AND effort_version = ?`
        )
        .bind(...setBinds),
    ];

    // Statements 2..K: Conditionally-gated ledger inserts — execute ONLY when Statement 1 won CAS with (opId, nextVer)!
    for (const row of effortInserts) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO discovery_task_efforts (
               id, org_id, task_id, occurred_at, hours_delta_tenths, spend_delta_minor, spend_currency,
               entry_type, note, created_by, created_at
             )
             SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
             WHERE EXISTS (
               SELECT 1 FROM discovery_tasks
               WHERE id = ? AND org_id = ? AND last_effort_op_id = ? AND effort_version = ?
             )`
          )
          .bind(
            row.id,
            orgId,
            taskId,
            row.occurred_at,
            row.hours_delta_tenths,
            row.spend_delta_minor,
            row.spend_currency,
            row.entry_type,
            row.note,
            actorId,
            now,
            taskId,
            orgId,
            opId,
            nextVer
          )
      );
    }

    const batchRes = await executeAtomicBatch(db, stmts);
    const casChanges = Number((batchRes && batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes) || 0);
    if (casChanges === 1) {
      return {
        ok: true,
        effortVersion: nextVer,
        opId,
        effortInserts,
        reconciled: nextSummary,
        taskMeta: {
          title: nextTitle,
          country_scope: nextCountry,
          product_keywords: nextProdKw,
          status: nextStatus,
        },
        attemptsUsed: attempt + 1,
      };
    }

    // CAS lost (casChanges === 0 -> 0 ledger rows inserted): fail fast when caller supplied expectedVersion or retries exhausted
    if (expectedVersion !== null || attempt >= maxRetries) {
      const latest = await db
        .prepare("SELECT effort_version FROM discovery_tasks WHERE id = ? AND org_id = ?")
        .bind(taskId, orgId)
        .first();
      return {
        ok: false,
        status: 409,
        code: "TASK_EFFORT_CONFLICT",
        current_version: Number((latest && latest.effort_version) || currentVer),
        error: "该任务投入存在并发更新冲突，请刷新最新汇总后重试",
      };
    }
  }
  return {
    ok: false,
    status: 409,
    code: "TASK_EFFORT_CONFLICT",
    error: "该任务投入存在并发更新冲突，请稍后重试",
  };
}

/**
 * N04: Strict half-open date window parser (bare YYYY-MM-DD interpreted in UTC+8 by default so same-day to=YYYY-MM-DD includes entire day).
 */
function parseDateWindow(fromRaw, toRaw, tzOffsetRaw) {
  let tzOffsetMinutes = 480; // Default Asia/Shanghai / Asia/Singapore (UTC+8)
  if (tzOffsetRaw !== undefined && tzOffsetRaw !== null && String(tzOffsetRaw).trim() !== "") {
    const n = Number(tzOffsetRaw);
    if (!Number.isInteger(n) || n < -720 || n > 840) {
      return { ok: false, code: "INVALID_DATE_RANGE", error: "时区偏移 tz_offset_minutes 须为 -720 至 840 之间的整数分钟" };
    }
    tzOffsetMinutes = n;
  }

  function parseDateBoundary(raw, isEnd) {
    if (!raw) return { ok: true, iso: null, ms: null, exclusive: false };
    const bare = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (bare) {
      const y = Number(bare[1]);
      const m = Number(bare[2]);
      const d = Number(bare[3]);
      const check = new Date(Date.UTC(y, m - 1, d));
      if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
        return { ok: false, error: `日期 ${raw} 不存在` };
      }
      const utcMs = Date.UTC(y, m - 1, isEnd ? d + 1 : d) - tzOffsetMinutes * 60000;
      return { ok: true, iso: new Date(utcMs).toISOString(), ms: utcMs, exclusive: isEnd };
    }
    const ms = Date.parse(raw);
    if (!Number.isFinite(ms)) {
      return { ok: false, error: `日期时间格式无效：${raw}（请使用 YYYY-MM-DD 或 ISO-8601）` };
    }
    return { ok: true, iso: new Date(ms).toISOString(), ms, exclusive: false };
  }

  const start = parseDateBoundary(fromRaw, false);
  if (!start.ok) return { ok: false, code: "INVALID_DATE_RANGE", error: start.error };
  const end = parseDateBoundary(toRaw, true);
  if (!end.ok) return { ok: false, code: "INVALID_DATE_RANGE", error: end.error };

  if (start.ms !== null && end.ms !== null) {
    if ((end.exclusive && start.ms >= end.ms) || (!end.exclusive && start.ms > end.ms)) {
      return { ok: false, code: "INVALID_DATE_RANGE", error: `无效日期区间：起始时间 (${fromRaw}) 晚于截止时间 (${toRaw})` };
    }
  }

  return {
    ok: true,
    tzOffsetMinutes,
    fromRaw: fromRaw || null,
    toRaw: toRaw || null,
    startIsoUtc: start.iso,
    endIsoUtc: end.iso,
    endExclusive: end.exclusive,
    matches(tsStr) {
      if (start.ms === null && end.ms === null) return true;
      const ms = Date.parse(String(tsStr || ""));
      if (!Number.isFinite(ms)) return false;
      if (start.ms !== null && ms < start.ms) return false;
      if (end.ms !== null) {
        if (end.exclusive ? ms >= end.ms : ms > end.ms) return false;
      }
      return true;
    },
  };
}

/**
 * ACQ05: Deterministic, explainable demand signal triage (works 100% with AI off; never outputs opaque black-box scores).
 */
function buildExplainableJudgment({ demandSummary, countryEn, productLine, buyerRole, publishedAt, contactChannel, sourceUrl }) {
  const txt = String(demandSummary || "").toLowerCase();
  const missing = [];
  if (!countryEn) missing.push("country_en");
  if (!productLine || productLine === "unspecified") missing.push("product_line");
  if (!buyerRole || buyerRole === "unknown") missing.push("buyer_role");
  if (!publishedAt) missing.push("published_at");
  if (!contactChannel) missing.push("contact_channel");
  if (!/\d/.test(txt)) missing.push("quantity_or_spec_numbers");

  const sellerHints = /(we supply|factory direct|manufacturer in china|wholesale price|moq\s*\d|dm us for price|whatsapp us for catalog)/i;
  const buyerHints = /(looking for|need supplier|rfq|request for quotation|tender|project requirement|need distributor|seeking manufacturer|procurement|询价|采购|求购|招标)/i;
  const hasSpecHints = /(dn\d+|pn\d+|sdr\d+|hdpe|pe100|kv|mm2|xlpe|astm|api\s*6|iso\s*\d|ton|tons|meter|meters|pcs)/i;

  let demandClarity = "partial_needs_clarification";
  const reasons = [];
  if (sellerHints.test(txt) && !buyerHints.test(txt)) {
    demandClarity = "suspected_seller_ad";
    reasons.push("文本包含典型卖方推销表述且缺乏买方采购意图，建议核实后归类为同行卖货广告");
  } else if (buyerHints.test(txt) && hasSpecHints.test(txt)) {
    demandClarity = "explicit_procurement_with_specs";
    reasons.push("包含明确采购意图词与基础规格/数量线索");
  } else if (buyerHints.test(txt)) {
    demandClarity = "explicit_intent_missing_specs";
    reasons.push("包含采购意图词，但缺少具体技术规格或数量，首轮沟通优先补齐规格");
  } else {
    reasons.push("未见明确采购关键词，暂标为待人工核实语境");
  }

  let timeliness = "unknown_publish_time";
  if (publishedAt) {
    const ageDays = (Date.now() - Date.parse(publishedAt)) / 86400000;
    if (!Number.isFinite(ageDays)) timeliness = "unknown_publish_time";
    else if (ageDays <= 14) timeliness = "fresh_within_14d";
    else if (ageDays <= 45) timeliness = "moderate_15_to_45d";
    else {
      timeliness = "stale_over_45d";
      reasons.push("原始发布时间已超过 45 天，核实前须确认是否仍在采购窗口内");
    }
  } else {
    reasons.push("原始发布时间未知（已保留 NULL，未编造时间），核实时请确认时效");
  }

  const buyerRoleConfidence =
    buyerRole && buyerRole !== "unknown"
      ? `declared_${buyerRole}_pending_verify`
      : "unverified_role";

  const nextQuestions = [];
  if (missing.includes("product_line") || missing.includes("quantity_or_spec_numbers")) {
    nextQuestions.push("请确认所需产品标准/规格型号及预估采购量（不知晓可由工程师协助选型）");
  }
  if (missing.includes("country_en")) {
    nextQuestions.push("请确认项目所在国家及目的港/交付地");
  }
  if (missing.includes("buyer_role")) {
    nextQuestions.push("请确认贵司在项目中的角色（业主/总包/分包/进口商/分销商）");
  }
  if (!sourceUrl) {
    nextQuestions.push("建议补充原始来源链接或允许留存的来源标识以便复核");
  }

  return {
    judgmentTags: {
      demandClarity,
      timeliness,
      buyerRoleConfidence,
      reasons,
      nextQuestions,
      aiUsed: false,
    },
    missingInfo: missing,
  };
}

/**
 * Helper: Execute an atomic D1 DB.batch() or SQLite transaction for assignment state change + conditional event insert.
 * ENG01 Proof: Side-effect event INSERT checks EXISTS(... WHERE id=? AND org_id=? AND last_op_id=?),
 * ensuring ONLY the winning operation that actually updated the parent row creates an event!
 */
async function executeAtomicBatch(db, stmts) {
  if (typeof db.batch === "function") {
    return db.batch(stmts);
  }
  const results = [];
  for (const s of stmts) {
    results.push(await s.run());
  }
  return results;
}

export async function handleV3WorkspaceRoutes(request, env, cors, url) {
  const path = url.pathname;
  const method = request.method;

  if (!path.startsWith("/api/v3/")) return null;

  // STEP 1: EVERY /api/v3/* route MUST authenticate live session FIRST (ENG01/ENG03: revoked sessions NEVER replay cached responses!)
  const auth = await requireAuth(request, env, cors);
  if (!auth.ok) return auth.response;

  // 1. GET /api/v3/me/contexts — list available org contexts for explicit frontend context switcher
  if (path === "/api/v3/me/contexts" && method === "GET") {
    const now = nowIso();
    const totalMemRow = await env.DB
      .prepare("SELECT COUNT(*) AS cnt FROM org_memberships WHERE employee_id = ?")
      .bind(auth.actor.id)
      .first();
    const totalMemCount = Number((totalMemRow && totalMemRow.cnt) || 0);

    const memRes = await env.DB
      .prepare(
        `SELECT m.id AS membership_id, m.org_id, m.role, m.can_finance_settle, m.partner_ref_code,
                m.partner_approved_title, m.lead_cap_inquiry, m.lead_cap_dev, m.status,
                o.org_type, o.name AS org_name
         FROM org_memberships m
         JOIN orgs o ON o.id = m.org_id
         WHERE m.employee_id = ? AND m.status = 'active' AND o.status = 'active'
         ORDER BY CASE o.org_type WHEN 'company_main' THEN 0 ELSE 1 END, m.created_at ASC`
      )
      .bind(auth.actor.id)
      .all();

    const contexts = (memRes.results || []).map((r) => ({
      membership_id: r.membership_id,
      org_id: r.org_id,
      org_type: r.org_type,
      org_name: r.org_name,
      role: r.role,
      can_finance_settle: Boolean(r.can_finance_settle) || r.role === "super_admin",
      partner_ref_code: r.partner_ref_code || "",
      partner_approved_title: r.partner_approved_title || "",
      lead_cap_inquiry: Number(r.lead_cap_inquiry || 5),
      lead_cap_dev: Number(r.lead_cap_dev || 15),
    }));

    // S02: Backward compatibility ONLY for legacy main-org internal staff with ZERO org_memberships rows of any status!
    // Once an account has ANY org_memberships row (even disabled), NEVER fall back to org_friesgo_main!
    if (totalMemCount === 0 && !contexts.length && ["super_admin", "manager", "staff"].includes(auth.actor.role)) {
      const mainOrg = await env.DB.prepare("SELECT id, org_type, name FROM orgs WHERE id = 'org_friesgo_main'").first();
      contexts.push({
        membership_id: "legacy_main",
        org_id: "org_friesgo_main",
        org_type: (mainOrg && mainOrg.org_type) || "company_main",
        org_name: (mainOrg && mainOrg.name) || "FriesGo Global",
        role: auth.actor.role,
        can_finance_settle: auth.actor.role === "super_admin",
        partner_ref_code: "",
        partner_approved_title: "",
        lead_cap_inquiry: 99,
        lead_cap_dev: 99,
      });
    }

    let supportGrants = [];
    if (auth.actor.role === "super_admin") {
      const gRes = await env.DB
        .prepare(
          `SELECT g.id, g.org_id, g.scope, g.reason, g.expires_at, o.name AS org_name, o.org_type
           FROM support_access_grants g
           JOIN orgs o ON o.id = g.org_id
           WHERE g.grantee_employee_id = ? AND g.revoked_at IS NULL AND g.expires_at > ? AND o.status = 'active'
           ORDER BY g.expires_at ASC`
        )
        .bind(auth.actor.id, now)
        .all();
      supportGrants = gRes.results || [];
    }

    return json(
      {
        ok: true,
        actor: {
          id: auth.actor.id,
          login_id: auth.actor.login_id,
          display_name: auth.actor.display_name,
          role: auth.actor.role,
        },
        contexts,
        supportGrants,
      },
      200,
      cors
    );
  }

  // STEP 2: Strict multi-tenant org context resolution for ALL remaining /api/v3/* endpoints (REV01)
  const ctx = await resolveTenantContext(request, env, auth, cors, { requireExplicitOrgHeader: true });
  if (!ctx.ok) return ctx.response;

  const roErr = rejectReadOnlySupport(ctx, method, cors);
  if (roErr) return roErr;

  // =========================================================================
  // 2. Support Access Grants (REV01: Independent trial user controls admin diagnostics)
  // =========================================================================
  if (path === "/api/v3/support-grants" && method === "GET") {
    const res = await env.DB
      .prepare(
        `SELECT id, org_id, granted_by_employee_id, grantee_employee_id, scope, reason, expires_at, revoked_at, created_at
         FROM support_access_grants
         WHERE org_id = ?
         ORDER BY created_at DESC LIMIT 30`
      )
      .bind(ctx.orgId)
      .all();
    return json({ ok: true, grants: res.results || [] }, 200, cors);
  }

  if (path === "/api/v3/support-grants" && method === "POST") {
    if (ctx.orgType !== "independent_trial" || ctx.role !== "independent_user") {
      return json(
        { ok: false, code: "FORBIDDEN_SUPPORT_GRANT", error: "仅独立空间所有者可向管理员签发限时只读排障授权" },
        403,
        cors
      );
    }
    const body = await parseJsonBody(request, 8192);
    const hours = Math.min(72, Math.max(1, Number(body.ttl_hours || 24) || 24));
    const reason = String(body.reason || "support_diagnostics").trim().slice(0, 200);
    let granteeId = String(body.grantee_employee_id || "").trim();
    if (!granteeId) {
      const sa = await env.DB
        .prepare("SELECT id FROM employees WHERE role = 'super_admin' AND status = 'active' ORDER BY created_at ASC LIMIT 1")
        .first();
      if (!sa) return json({ ok: false, code: "NO_SUPER_ADMIN", error: "未找到有效的系统管理员账号" }, 404, cors);
      granteeId = sa.id;
    } else {
      const sa = await env.DB
        .prepare("SELECT id FROM employees WHERE id = ? AND role = 'super_admin' AND status = 'active'")
        .bind(granteeId)
        .first();
      if (!sa) return json({ ok: false, code: "INVALID_GRANTEE", error: "仅允许向在职总负责人签发只读排障授权" }, 400, cors);
    }

    const now = nowIso();
    const expiresAt = addSecondsIso(hours * 3600);
    const grantId = randomId("sgr");
    await env.DB
      .prepare(
        `INSERT INTO support_access_grants (id, org_id, granted_by_employee_id, grantee_employee_id, scope, reason, expires_at, revoked_at, created_at)
         VALUES (?, ?, ?, ?, 'read_only_diagnostics', ?, ?, NULL, ?)`
      )
      .bind(grantId, ctx.orgId, auth.actor.id, granteeId, reason, expiresAt, now)
      .run();
    await writeAuditLog(env.DB, auth.actor, "SUPPORT_GRANT_CREATED", "support_grant", grantId, `org=${ctx.orgId} grantee=${granteeId} expires=${expiresAt}`);
    return json({ ok: true, grant: { id: grantId, org_id: ctx.orgId, grantee_employee_id: granteeId, scope: "read_only_diagnostics", expires_at: expiresAt } }, 201, cors);
  }

  const revokeGrantMatch = path.match(/^\/api\/v3\/support-grants\/([^/]+)$/);
  if (revokeGrantMatch && method === "DELETE") {
    if (ctx.orgType !== "independent_trial" || ctx.role !== "independent_user") {
      return json({ ok: false, code: "FORBIDDEN_SUPPORT_GRANT", error: "仅独立空间所有者可撤销排障授权" }, 403, cors);
    }
    const grantId = decodeURIComponent(revokeGrantMatch[1]);
    const now = nowIso();
    const res = await env.DB
      .prepare("UPDATE support_access_grants SET revoked_at = ? WHERE id = ? AND org_id = ? AND revoked_at IS NULL")
      .bind(now, grantId, ctx.orgId)
      .run();
    if (Number((res && res.meta && res.meta.changes) || 0) === 0) {
      return json({ ok: false, code: "GRANT_NOT_FOUND", error: "排障授权不存在或已撤销" }, 404, cors);
    }
    await writeAuditLog(env.DB, auth.actor, "SUPPORT_GRANT_REVOKED", "support_grant", grantId, `org=${ctx.orgId}`);
    return json({ ok: true, revoked: true, id: grantId }, 200, cors);
  }

  // =========================================================================
  // 3. Strictly Org-Scoped Companies (REV01 isolation + Partner least privilege)
  // =========================================================================
  if (path === "/api/v3/companies" && method === "GET") {
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
    let rows = [];
    if (isPartnerRole(ctx)) {
      const res = await env.DB
        .prepare(
          `SELECT id, org_id, canonical_name, country_en, city, website_domain, buyer_type, product_summary,
                  opt_out_status, compliance_status, derived_contact_status, primary_owner_id, source_contributor_id, updated_at
           FROM companies
           WHERE org_id = ? AND deleted_at IS NULL AND merged_into_id IS NULL
             AND (
               primary_owner_id = ?
               OR source_contributor_id = ?
               OR id IN (
                 SELECT company_id FROM lead_assignments
                 WHERE org_id = ? AND primary_assignee_id = ? AND assignment_status IN ('pending_accept','accepted') AND company_id != ''
               )
             )
           ORDER BY updated_at DESC LIMIT 200`
        )
        .bind(ctx.orgId, auth.actor.id, auth.actor.id, ctx.orgId, auth.actor.id)
        .all();
      rows = res.results || [];
    } else {
      const res = await env.DB
        .prepare(
          `SELECT id, org_id, canonical_name, country_en, city, website_domain, google_place_id, buyer_type, product_summary,
                  opt_out_status, compliance_status, derived_contact_status, primary_owner_id, source_contributor_id, updated_at
           FROM companies
           WHERE org_id = ? AND deleted_at IS NULL AND merged_into_id IS NULL
           ORDER BY updated_at DESC LIMIT 200`
        )
        .bind(ctx.orgId)
        .all();
      rows = res.results || [];
    }
    if (q) {
      rows = rows.filter(
        (r) =>
          String(r.canonical_name || "").toLowerCase().includes(q) ||
          String(r.country_en || "").toLowerCase().includes(q) ||
          String(r.website_domain || "").toLowerCase().includes(q)
      );
    }
    return json({ ok: true, orgId: ctx.orgId, companies: rows }, 200, cors);
  }

  if (path === "/api/v3/companies" && method === "POST") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_PARTNER_DIRECT_POOL", error: "外部伙伴请通过客户报备入口提交客户，不可直接写入公司主公海池" }, 403, cors);
    }
    const body = await parseJsonBody(request, 32768);
    const canonicalName = String(body.canonical_name || body.company_name || "").trim();
    const countryEn = String(body.country_en || body.country || "").trim();
    if (!canonicalName || !countryEn) {
      return json({ ok: false, code: "COMPANY_FIELDS_REQUIRED", error: "企业名称与国家为必填项" }, 400, cors);
    }
    const normName = normalizeCompanyName(canonicalName);
    const website = String(body.website || "").trim();
    const dom = extractCleanDomain(body.website_domain || website);
    const websiteDomain = isPublicOrPlatformDomain(dom) ? "" : dom;
    const googlePlaceId = String(body.google_place_id || "").trim() || null;
    const now = nowIso();
    const id = randomId("cmp");

    try {
      await env.DB
        .prepare(
          `INSERT INTO companies (
             id, org_id, canonical_name, norm_name, country_en, city, website, website_domain,
             google_place_id, buyer_type, product_summary, pool_stage, primary_owner_id,
             source_contributor_id, created_by, updated_by, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          ctx.orgId,
          canonicalName,
          normName,
          countryEn,
          String(body.city || "").trim(),
          website,
          websiteDomain,
          googlePlaceId,
          String(body.buyer_type || "").trim(),
          String(body.product_summary || "").trim(),
          String(body.primary_owner_id || auth.actor.id).trim(),
          String(body.source_contributor_id || auth.actor.id).trim(),
          auth.actor.id,
          auth.actor.id,
          now,
          now
        )
        .run();
    } catch (err) {
      const msg = String((err && err.message) || "");
      if (msg.includes("UNIQUE")) {
        return json({ ok: false, code: "COMPANY_DUPLICATE_IN_ORG", error: "当前组织空间内已存在相同 google_place_id 的企业记录" }, 409, cors);
      }
      throw err;
    }

    return json({ ok: true, company: { id, org_id: ctx.orgId, canonical_name: canonicalName, country_en: countryEn, website_domain: websiteDomain, google_place_id: googlePlaceId } }, 201, cors);
  }

  const compOptOutMatch = path.match(/^\/api\/v3\/companies\/([^/]+)\/opt-out$/);
  if (compOptOutMatch && method === "POST") {
    const companyId = decodeURIComponent(compOptOutMatch[1]);
    if (isPartnerRole(ctx)) {
      const canOpt = await canPartnerAccessEntity(env.DB, ctx, auth.actor.id, "company", companyId);
      if (!canOpt) {
        return json({ ok: false, code: "FORBIDDEN_COMPANY_OPT_OUT", error: "无权对非本人归属或未分派客户执行退订阻断" }, 403, cors);
      }
    }
    const body = await parseJsonBody(request, 8192);
    const reqLevel = body.level === "marketing_blocked" ? "marketing_blocked" : "all_blocked";
    const row = await env.DB
      .prepare("SELECT id, opt_out_status FROM companies WHERE id = ? AND org_id = ?")
      .bind(companyId, ctx.orgId)
      .first();
    if (!row) {
      return json({ ok: false, code: "COMPANY_NOT_FOUND", error: "企业记录不存在" }, 404, cors);
    }
    const nextLevel = monotonicOptOut(row.opt_out_status, reqLevel);
    const now = nowIso();
    await env.DB
      .prepare(
        `UPDATE companies
         SET opt_out_status = ?, opt_out_meta_json = ?, derived_contact_status = 'stopped', updated_by = ?, updated_at = ?
         WHERE id = ? AND org_id = ?`
      )
      .bind(
        nextLevel,
        JSON.stringify({ reason: String(body.reason || "opt_out_recorded"), actorId: auth.actor.id, recordedAt: now }),
        auth.actor.id,
        now,
        companyId,
        ctx.orgId
      )
      .run();
    await writeAuditLog(env.DB, auth.actor, "V3_COMPANY_OPT_OUT", "company", companyId, `org=${ctx.orgId} level=${nextLevel}`);
    return json({ ok: true, company_id: companyId, opt_out_status: nextLevel, derived_contact_status: "stopped" }, 200, cors);
  }

  // =========================================================================
  // 4. Applications Review & Separated Activation (REV09)
  // =========================================================================
  if (path === "/api/v3/applications" && method === "GET") {
    if (ctx.orgType !== "company_main" || !isManagerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_APPLICATIONS", error: "仅公司主空间主管/总负责人可查看入驻申请列表" }, 403, cors);
    }
    const statusFilter = String(url.searchParams.get("status") || "").trim();
    const typeFilter = String(url.searchParams.get("app_type") || "").trim();
    let sql = `SELECT id, application_no, app_type, partner_mode, applicant_name, country_tz, languages,
                      contact_channel, contact_value, product_lines_json, summary_json,
                      privacy_consent_at, marketing_opt_in, status, reviewer_id, review_note,
                      quiz_passed_at, quiz_score, linked_employee_id, linked_membership_id, created_at, updated_at
               FROM applications WHERE 1=1`;
    const binds = [];
    if (statusFilter) {
      sql += " AND status = ?";
      binds.push(statusFilter);
    }
    if (typeFilter) {
      sql += " AND app_type = ?";
      binds.push(typeFilter);
    }
    sql += " ORDER BY created_at DESC LIMIT 200";
    const res = await env.DB.prepare(sql).bind(...binds).all();
    return json(
      {
        ok: true,
        applications: (res.results || []).map((r) => ({
          ...r,
          product_lines: safeJsonParse(r.product_lines_json, []),
          summary: safeJsonParse(r.summary_json, {}),
        })),
      },
      200,
      cors
    );
  }

  const appPatchMatch = path.match(/^\/api\/v3\/applications\/([^/]+)$/);
  if (appPatchMatch && method === "PATCH") {
    if (ctx.orgType !== "company_main" || !isManagerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_APPLICATIONS", error: "仅主管/总负责人可审核入驻申请" }, 403, cors);
    }
    const appId = decodeURIComponent(appPatchMatch[1]);
    const existing = await env.DB.prepare("SELECT * FROM applications WHERE id = ?").bind(appId).first();
    if (!existing) return json({ ok: false, code: "APPLICATION_NOT_FOUND", error: "申请记录不存在" }, 404, cors);
    if (existing.status === "active") {
      return json(
        { ok: false, code: "APPLICATION_ALREADY_ACTIVATED", error: "该入驻申请已完成正式激活，不可回退审核状态" },
        409,
        cors
      );
    }
    const body = await parseJsonBody(request, 16384);
    const allowedNext = new Set(["pending_review", "interviewing", "need_more_info", "approved", "rejected", "training", "closed"]);
    const nextStatus = String(body.status || existing.status).trim();
    if (!allowedNext.has(nextStatus)) {
      return json({ ok: false, code: "INVALID_STATUS", error: "非法的审核状态（正式激活请调用 /activate 接口）" }, 400, cors);
    }
    const now = nowIso();
    const quizScore = body.quiz_score !== undefined ? Number(body.quiz_score) || 0 : Number(existing.quiz_score || 0);
    const quizPassedAt = body.quiz_passed === true ? now : existing.quiz_passed_at || null;
    await env.DB
      .prepare(
        `UPDATE applications
         SET status = ?, reviewer_id = ?, review_note = ?, quiz_score = ?, quiz_passed_at = ?, updated_at = ?
         WHERE id = ? AND status != 'active'`
      )
      .bind(nextStatus, auth.actor.id, String(body.review_note ?? existing.review_note ?? "").slice(0, 500), quizScore, quizPassedAt, now, appId)
      .run();
    await writeAuditLog(env.DB, auth.actor, "V3_APPLICATION_REVIEWED", "application", appId, `${existing.status} -> ${nextStatus}`);
    return json({ ok: true, id: appId, status: nextStatus, quiz_score: quizScore, quiz_passed_at: quizPassedAt }, 200, cors);
  }

  const appActivateMatch = path.match(/^\/api\/v3\/applications\/([^/]+)\/activate$/);
  if (appActivateMatch && method === "POST") {
    if (ctx.orgType !== "company_main" || !isManagerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_APPLICATIONS", error: "仅主管/总负责人可执行入驻激活" }, 403, cors);
    }
    const appId = decodeURIComponent(appActivateMatch[1]);
    const app = await env.DB.prepare("SELECT * FROM applications WHERE id = ?").bind(appId).first();
    if (!app) return json({ ok: false, code: "APPLICATION_NOT_FOUND", error: "申请记录不存在" }, 404, cors);
    if (app.status === "active" || app.linked_employee_id || app.linked_membership_id) {
      return json(
        { ok: false, code: "APPLICATION_ALREADY_ACTIVATED", error: "该入驻申请已完成激活，不可重复激活" },
        409,
        cors
      );
    }
    if (!["approved", "training"].includes(app.status)) {
      return json(
        { ok: false, code: "ACTIVATION_REQUIRES_APPROVAL", error: "申请与激活严格分离：须先审核至 approved 或 training 状态方可正式激活" },
        409,
        cors
      );
    }
    const body = await parseJsonBody(request, 16384);
    const loginId = String(body.login_id || "").trim().toLowerCase();
    const hasCustomPwd = body.initial_password !== undefined && body.initial_password !== null && String(body.initial_password) !== "";
    const initialPassword = hasCustomPwd ? String(body.initial_password).trim() : `Fg${randomHex(4)}9!`;
    if (!loginId || !/^[a-z0-9._-]{3,40}$/.test(loginId)) {
      return json({ ok: false, code: "INVALID_LOGIN_ID", error: "请指定合法的登录账号 login_id（3–40位字母/数字/._-）" }, 400, cors);
    }
    if (hasCustomPwd) {
      const pwdCheck = validatePasswordStrength(initialPassword);
      if (!pwdCheck.ok) {
        return json({ ok: false, code: "WEAK_PASSWORD", error: pwdCheck.error || "初始密码强度不足" }, 400, cors);
      }
    }

    const now = nowIso();
    const empId = randomId("emp");
    let targetOrgId = "org_friesgo_main";
    let memRole = "staff";

    if (app.app_type === "partner") {
      memRole = app.partner_mode === "referrer" ? "partner_referrer" : "partner_followup";
    } else if (app.app_type === "tool_trial") {
      targetOrgId = randomId("org_trial");
      memRole = "independent_user";
    }

    const membershipId = randomId("mem");
    const partnerRefCode =
      app.app_type === "partner"
        ? String(body.partner_ref_code || `PTN-${randomHex(3).toUpperCase()}`).trim()
        : null;
    const partnerApprovedTitle =
      app.app_type === "partner"
        ? String(body.partner_approved_title || "Authorized Partner Contact").trim().slice(0, 120)
        : "";

    const existsEmp = await env.DB.prepare("SELECT id FROM employees WHERE login_id = ?").bind(loginId).first();
    if (existsEmp) {
      return json({ ok: false, code: "LOGIN_ID_EXISTS", error: "该 login_id 已存在，请更换登录名" }, 409, cors);
    }
    if (partnerRefCode) {
      const existsRef = await env.DB.prepare("SELECT id FROM org_memberships WHERE partner_ref_code = ?").bind(partnerRefCode).first();
      if (existsRef) {
        return json({ ok: false, code: "PARTNER_REF_CODE_EXISTS", error: "该伙伴推荐码已被占用，请更换" }, 409, cors);
      }
    }

    const pwdHash = await hashPassword(initialPassword, env.AUTH_PEPPER);

    // A2: Single atomic CAS DB.batch() — Stmt 1 claims applications.status -> 'active' iff still approved/training & unlinked;
    // Stmts 2..N conditionally INSERT employees / trial org / org_memberships ONLY when Stmt 1 succeeded, preventing double-activation & orphan rows!
    const stmts = [
      env.DB
        .prepare(
          `UPDATE applications
           SET status = 'active', linked_employee_id = ?, linked_membership_id = ?, reviewer_id = ?, updated_at = ?
           WHERE id = ? AND status IN ('approved', 'training') AND linked_employee_id = '' AND linked_membership_id = ''`
        )
        .bind(empId, membershipId, auth.actor.id, now, appId),
      env.DB
        .prepare(
          `INSERT INTO employees (id, login_id, display_name, role, status, pwd_hash, pwd_salt, pwd_iter, must_reset_pwd, gmaps_monthly_cap, created_at, updated_at)
           SELECT ?, ?, ?, 'staff', 'active', ?, ?, ?, 1, 0, ?, ?
           WHERE EXISTS (
             SELECT 1 FROM applications WHERE id = ? AND status = 'active' AND linked_employee_id = ? AND linked_membership_id = ?
           )`
        )
        .bind(empId, loginId, app.applicant_name, pwdHash.hashHex, pwdHash.saltHex, pwdHash.iterations, now, now, appId, empId, membershipId),
    ];

    if (app.app_type === "tool_trial") {
      stmts.push(
        env.DB
          .prepare(
            `INSERT INTO orgs (id, org_type, name, status, settings_json, created_at, updated_at)
             SELECT ?, 'independent_trial', ?, 'active', ?, ?, ?
             WHERE EXISTS (
               SELECT 1 FROM applications WHERE id = ? AND status = 'active' AND linked_employee_id = ? AND linked_membership_id = ?
             )`
          )
          .bind(
            targetOrgId,
            `${app.applicant_name} Independent Workspace`,
            JSON.stringify({ trialOriginApplicationNo: app.application_no }),
            now,
            now,
            appId,
            empId,
            membershipId
          )
      );
    }

    stmts.push(
      env.DB
        .prepare(
          `INSERT INTO org_memberships (
             id, employee_id, org_id, role, partner_ref_code, partner_approved_title,
             status, approved_by, activated_at, created_at, updated_at
           )
           SELECT ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?
           WHERE EXISTS (
             SELECT 1 FROM applications WHERE id = ? AND status = 'active' AND linked_employee_id = ? AND linked_membership_id = ?
           )`
        )
        .bind(membershipId, empId, targetOrgId, memRole, partnerRefCode, partnerApprovedTitle, auth.actor.id, now, now, now, appId, empId, membershipId)
    );

    let batchRes;
    try {
      batchRes = await executeAtomicBatch(env.DB, stmts);
    } catch (err) {
      const msg = String((err && err.message) || err || "");
      if (msg.includes("UNIQUE") && msg.includes("login_id")) {
        return json({ ok: false, code: "LOGIN_ID_EXISTS", error: "该 login_id 已存在，请更换登录名" }, 409, cors);
      }
      if (msg.includes("UNIQUE") && msg.includes("partner_ref_code")) {
        return json({ ok: false, code: "PARTNER_REF_CODE_EXISTS", error: "该伙伴推荐码已被占用，请更换" }, 409, cors);
      }
      throw err;
    }

    const claimed = Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes) || 0);
    if (claimed !== 1) {
      return json(
        { ok: false, code: "APPLICATION_ALREADY_ACTIVATED", error: "该入驻申请已被并发激活，未产生重复账号或空间" },
        409,
        cors
      );
    }

    await writeAuditLog(env.DB, auth.actor, "V3_APPLICATION_ACTIVATED", "application", appId, `emp=${empId} org=${targetOrgId} role=${memRole}`);

    return json(
      {
        ok: true,
        application_id: appId,
        employee_id: empId,
        login_id: loginId,
        initial_password_once: hasCustomPwd ? undefined : initialPassword,
        org_id: targetOrgId,
        membership_id: membershipId,
        role: memRole,
        partner_ref_code: partnerRefCode,
      },
      200,
      cors
    );
  }

  // =========================================================================
  // 5. Approved Product Catalog, Structured Certs & Fact Freshness (NEW01 / V21-P07 / V22-Q07)
  // =========================================================================
  if (path === "/api/v3/catalog" && method === "GET") {
    const res = await env.DB
      .prepare("SELECT * FROM product_catalog_approvals WHERE org_id = ? ORDER BY category_key ASC")
      .bind(ctx.orgId)
      .all();
    return json(
      {
        ok: true,
        categories: (res.results || []).map((r) => {
          const rawLegacyCerts = safeJsonParse(r.verified_certs_json, []);
          const safeStringCerts = Array.isArray(rawLegacyCerts)
            ? rawLegacyCerts.map((x) => (typeof x === "string" ? x : String((x && x.cert_name) || ""))).filter(Boolean)
            : [];
          return {
            ...r,
            approved_specs: safeJsonParse(r.approved_specs_json, {}),
            verified_certs: safeStringCerts,
            cert_details: r.cert_details_json !== undefined ? safeJsonParse(r.cert_details_json, []) : [],
            fact_freshness: r.fact_freshness_json !== undefined ? safeJsonParse(r.fact_freshness_json, {}) : {},
            version: Number(r.version !== undefined && r.version !== null ? r.version : r.catalog_version || 1),
          };
        }),
      },
      200,
      cors
    );
  }

  const catalogPutMatch = path.match(/^\/api\/v3\/catalog\/([^/]+)$/);
  if (catalogPutMatch && method === "PUT") {
    if (!isManagerRole(ctx) && ctx.role !== "independent_user") {
      return json({ ok: false, code: "FORBIDDEN_CATALOG", error: "仅主管/总负责人或独立空间所有者可维护核验产品目录" }, 403, cors);
    }
    const categoryKey = decodeURIComponent(catalogPutMatch[1]).trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!categoryKey) return json({ ok: false, code: "INVALID_CATEGORY_KEY", error: "非法的品类键" }, 400, cors);
    const body = await parseJsonBody(request, 32768);
    const titleEn = String(body.title_en || categoryKey).trim();
    const titleCn = String(body.title_cn || titleEn).trim();
    const supplyStatus = VALID_READINESS.has(body.supply_status) ? body.supply_status : "needs_confirmation";
    const approvedSpecs = body.approved_specs && typeof body.approved_specs === "object" ? body.approved_specs : {};
    const moqNote = String(body.moq_note || "").trim().slice(0, 300);
    const techOwner = String(body.tech_owner_name || auth.actor.display_name).trim().slice(0, 100);
    const reviewDueAt = body.review_due_at ? String(body.review_due_at) : addDaysIso(90);
    const now = nowIso();
    const v6 = await hasV6CollabSchema(env.DB);

    const existing = await env.DB
      .prepare("SELECT * FROM product_catalog_approvals WHERE org_id = ? AND category_key = ?")
      .bind(ctx.orgId, categoryKey)
      .first();

    const currentVersion = existing ? Number(existing.version ?? existing.catalog_version ?? 1) : 0;
    if (existing && body.expected_version !== undefined && body.expected_version !== null && body.expected_version !== "") {
      const expV = Number(body.expected_version);
      if (!Number.isInteger(expV) || expV !== currentVersion) {
        return json(
          {
            ok: false,
            code: "CATALOG_VERSION_CONFLICT",
            error: `目录版本并发冲突（预期 v${expV}，当前最新 v${currentVersion}），请刷新后合并修改`,
            current_version: currentVersion,
          },
          409,
          cors
        );
      }
    }

    // V22-Q07: Preserve existing cert_details_json & fact_freshness_json when old clients omit them!
    let nextCertDetailsJson = existing && existing.cert_details_json !== undefined ? existing.cert_details_json : "[]";
    let normalizedCertDetails = null;
    if (body.cert_details !== undefined) {
      normalizedCertDetails = normalizeStructuredCertDetails(body.cert_details);
      nextCertDetailsJson = JSON.stringify(normalizedCertDetails);
    }

    let nextFactFreshnessJson = existing && existing.fact_freshness_json !== undefined ? existing.fact_freshness_json : "{}";
    if (body.fact_freshness !== undefined && body.fact_freshness && typeof body.fact_freshness === "object" && !Array.isArray(body.fact_freshness)) {
      const ff = body.fact_freshness;
      nextFactFreshnessJson = JSON.stringify({
        specs_verified_at: String(ff.specs_verified_at || "").trim().slice(0, 32),
        moq_verified_at: String(ff.moq_verified_at || "").trim().slice(0, 32),
        certs_verified_at: String(ff.certs_verified_at || "").trim().slice(0, 32),
        next_review_due_at: String(ff.next_review_due_at || "").trim().slice(0, 32),
        owner_note: sanitizePureText(ff.owner_note || "", 240),
      });
    }

    // V22-Q07: Keep verified_certs_json strictly as string[] so old clients NEVER render [object Object]
    let verifiedCerts = [];
    if (Array.isArray(body.verified_certs)) {
      verifiedCerts = body.verified_certs
        .map((x) => (typeof x === "string" ? sanitizePureText(x, 80) : sanitizePureText((x && x.cert_name) || "", 80)))
        .filter(Boolean);
    } else if (normalizedCertDetails !== null) {
      verifiedCerts = normalizedCertDetails
        .filter((c) => c.review_status === "approved" && (!c.valid_until || c.valid_until >= now.slice(0, 10)))
        .map((c) => c.cert_name);
    } else if (existing) {
      const prevCerts = safeJsonParse(existing.verified_certs_json, []);
      if (Array.isArray(prevCerts)) verifiedCerts = prevCerts.map((x) => String(x || "")).filter(Boolean);
    }

    const nextVer = existing ? Number(existing.catalog_version || 1) + 1 : 1;
    const nextRowVersion = currentVersion + 1;
    const recId = existing ? existing.id : randomId("cat");

    if (v6) {
      if (existing) {
        const upd = await env.DB
          .prepare(
            `UPDATE product_catalog_approvals
             SET title_en = ?, title_cn = ?, supply_status = ?, approved_specs_json = ?,
                 verified_certs_json = ?, cert_details_json = ?, fact_freshness_json = ?,
                 moq_note = ?, tech_owner_name = ?, catalog_version = ?, version = ?,
                 approved_by = ?, approved_at = ?, review_due_at = ?, updated_at = ?
             WHERE org_id = ? AND category_key = ? AND version = ?`
          )
          .bind(
            titleEn,
            titleCn,
            supplyStatus,
            JSON.stringify(approvedSpecs),
            JSON.stringify(verifiedCerts),
            nextCertDetailsJson,
            nextFactFreshnessJson,
            moqNote,
            techOwner,
            nextVer,
            nextRowVersion,
            auth.actor.id,
            body.approve === false ? null : now,
            reviewDueAt,
            now,
            ctx.orgId,
            categoryKey,
            currentVersion
          )
          .run();
        if (Number((upd && upd.meta && upd.meta.changes) || 0) !== 1) {
          return json({ ok: false, code: "CATALOG_VERSION_CONFLICT", error: "目录版本并发冲突，请刷新后重试" }, 409, cors);
        }
      } else {
        await env.DB
          .prepare(
            `INSERT INTO product_catalog_approvals (
               id, org_id, category_key, title_en, title_cn, supply_status, approved_specs_json,
               verified_certs_json, cert_details_json, fact_freshness_json, moq_note, tech_owner_name,
               catalog_version, version, approved_by, approved_at, review_due_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            recId,
            ctx.orgId,
            categoryKey,
            titleEn,
            titleCn,
            supplyStatus,
            JSON.stringify(approvedSpecs),
            JSON.stringify(verifiedCerts),
            nextCertDetailsJson,
            nextFactFreshnessJson,
            moqNote,
            techOwner,
            nextVer,
            1,
            auth.actor.id,
            body.approve === false ? null : now,
            reviewDueAt,
            now
          )
          .run();
      }
    } else {
      await env.DB
        .prepare(
          `INSERT INTO product_catalog_approvals (
             id, org_id, category_key, title_en, title_cn, supply_status, approved_specs_json,
             verified_certs_json, moq_note, tech_owner_name, catalog_version, approved_by, approved_at, review_due_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(org_id, category_key) DO UPDATE SET
             title_en = excluded.title_en,
             title_cn = excluded.title_cn,
             supply_status = excluded.supply_status,
             approved_specs_json = excluded.approved_specs_json,
             verified_certs_json = excluded.verified_certs_json,
             moq_note = excluded.moq_note,
             tech_owner_name = excluded.tech_owner_name,
             catalog_version = excluded.catalog_version,
             approved_by = excluded.approved_by,
             approved_at = excluded.approved_at,
             review_due_at = excluded.review_due_at,
             updated_at = excluded.updated_at`
        )
        .bind(
          recId,
          ctx.orgId,
          categoryKey,
          titleEn,
          titleCn,
          supplyStatus,
          JSON.stringify(approvedSpecs),
          JSON.stringify(verifiedCerts),
          moqNote,
          techOwner,
          nextVer,
          auth.actor.id,
          body.approve === false ? null : now,
          reviewDueAt,
          now
        )
        .run();
    }

    await writeAuditLog(env.DB, auth.actor, "V3_CATALOG_UPSERT", "product_catalog", recId, `org=${ctx.orgId} key=${categoryKey} v=${nextVer}`);
    return json(
      {
        ok: true,
        id: recId,
        category_key: categoryKey,
        catalog_version: nextVer,
        version: v6 ? (existing ? nextRowVersion : 1) : nextVer,
        supply_status: supplyStatus,
        verified_certs: verifiedCerts,
        cert_details: safeJsonParse(nextCertDetailsJson, []),
        fact_freshness: safeJsonParse(nextFactFreshnessJson, {}),
      },
      200,
      cors
    );
  }

  // =========================================================================
  // 6. Social Demand Discovery Tasks & Timestamped Effort/Spend Ledger (ACQ01-03 / N02 / N03)
  // =========================================================================
  if (path === "/api/v3/acq/tasks" && method === "GET") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_DISCOVERY_TASK", error: "合作方角色无权查看内部拓客任务与投放花费账本" }, 403, cors);
    }
    const [res, effRes] = await Promise.all([
      env.DB.prepare("SELECT * FROM discovery_tasks WHERE org_id = ? ORDER BY updated_at DESC LIMIT 100").bind(ctx.orgId).all(),
      env.DB.prepare("SELECT * FROM discovery_task_efforts WHERE org_id = ? ORDER BY occurred_at ASC, created_at ASC").bind(ctx.orgId).all(),
    ]);
    const effByTask = new Map();
    for (const e of effRes.results || []) {
      if (!effByTask.has(e.task_id)) effByTask.set(e.task_id, []);
      effByTask.get(e.task_id).push(e);
    }
    const tasks = (res.results || []).map((t) => {
      const rows = effByTask.get(t.id) || [];
      if (rows.length > 0) {
        const s = summarizeEffortRows(rows);
        return {
          ...t,
          effort_entries_count: s.entryCount,
          spend_by_currency: s.spendByCurrency,
          spend_display: s.spendDisplay,
          spend_status: s.spendStatus,
        };
      }
      const fallbackMap = new Map();
      if (t.actual_spend_minor !== null && t.actual_spend_minor !== undefined && t.spend_currency) {
        fallbackMap.set(String(t.spend_currency).toUpperCase(), BigInt(Math.trunc(Number(t.actual_spend_minor) || 0)));
      }
      const fs = summarizeSpendMap(fallbackMap);
      return {
        ...t,
        effort_entries_count: 0,
        spend_by_currency: fs.spendByCurrency,
        spend_display: fs.spendDisplay,
        spend_status: fs.spendStatus,
      };
    });
    return json({ ok: true, tasks }, 200, cors);
  }

  if (path === "/api/v3/acq/tasks" && method === "POST") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_DISCOVERY_TASK", error: "发现任务由内部主管或独立空间所有者创建配置" }, 403, cors);
    }
    const body = await parseJsonBody(request, 16384);
    const platform = String(body.platform || "facebook").trim().toLowerCase();
    const acqMode = String(body.acquisition_mode || "manual_discovery").trim().toLowerCase();
    const title = String(body.title || "").trim();
    if (!VALID_TASK_PLATFORMS.has(platform)) {
      return json({ ok: false, code: "INVALID_PLATFORM", error: "平台仅支持 facebook / instagram / linkedin / youtube / website / radar / other" }, 400, cors);
    }
    if (!VALID_ACQ_MODES.has(acqMode)) {
      return json({ ok: false, code: "INVALID_ACQ_MODE", error: "非法的获客方式枚举" }, 400, cors);
    }
    if (!title) return json({ ok: false, code: "TITLE_REQUIRED", error: "请填写发现任务名称" }, 400, cors);

    let hoursTenths = 0;
    if (body.hours_logged_tenths !== undefined && body.hours_logged_tenths !== null && body.hours_logged_tenths !== "") {
      try {
        hoursTenths = Number(parseExactSafeIntBigInt(body.hours_logged_tenths, "hours_logged_tenths", { allowNegative: false }));
      } catch {
        return json({ ok: false, code: "INVALID_HOURS", error: "工时 hours_logged_tenths 须为非负整数（0.1 小时为单位）" }, 400, cors);
      }
    }
    const spendParsed = parseTaskSpendStrict(body.actual_spend_minor, body.spend_currency, "");
    if (!spendParsed.ok) {
      return json({ ok: false, code: spendParsed.code, error: spendParsed.error }, 400, cors);
    }

    const now = nowIso();
    const occ = parseEffortOccurredAt(body.occurred_at, now);
    if (!occ.ok) {
      return json({ ok: false, code: occ.code, error: occ.error }, 400, cors);
    }
    const createdAt = occ.iso;
    const id = randomId("tsk");
    const productKeywords = String(body.product_keywords || body.product_line || "").trim().slice(0, 300);

    const stmts = [
      env.DB
        .prepare(
          `INSERT INTO discovery_tasks (
             id, org_id, platform, acquisition_mode, title, target_buyer_roles, product_keywords,
             intent_keywords, exclude_keywords, language, country_scope, owner_employee_id,
             review_window_days, candidate_cap, hours_logged_tenths, actual_spend_minor, spend_currency,
             status, created_by, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
        )
        .bind(
          id,
          ctx.orgId,
          platform,
          acqMode,
          title.slice(0, 160),
          String(body.target_buyer_roles || "").slice(0, 200),
          productKeywords,
          String(body.intent_keywords || "").slice(0, 300),
          String(body.exclude_keywords || "").slice(0, 300),
          String(body.language || "").slice(0, 40),
          String(body.country_scope || "ANY").slice(0, 80),
          String(body.owner_employee_id || auth.actor.id).trim(),
          Math.max(1, Math.min(90, Number(body.review_window_days || 14) || 14)),
          Math.max(1, Math.min(1000, Number(body.candidate_cap || 50) || 50)),
          hoursTenths,
          spendParsed.minor,
          spendParsed.currency,
          auth.actor.id,
          createdAt,
          now
        ),
    ];

    // N03: Record timestamped initial effort/spend entry in discovery_task_efforts whenever initial effort or spend (including explicit 0 spend with currency) is supplied
    let initialEffortId = null;
    if (hoursTenths > 0 || spendParsed.minor !== null) {
      initialEffortId = randomId("eff");
      stmts.push(
        env.DB
          .prepare(
            `INSERT INTO discovery_task_efforts (
               id, org_id, task_id, occurred_at, hours_delta_tenths, spend_delta_minor, spend_currency,
               entry_type, note, created_by, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, 'initial', ?, ?, ?)`
          )
          .bind(
            initialEffortId,
            ctx.orgId,
            id,
            occ.iso,
            hoursTenths,
            spendParsed.minor,
            spendParsed.minor !== null ? spendParsed.currency : "",
            String(body.effort_note || "初始建单投入").slice(0, 240),
            auth.actor.id,
            now
          )
      );
    }

    await executeAtomicBatch(env.DB, stmts);

    return json(
      {
        ok: true,
        task: {
          id,
          org_id: ctx.orgId,
          platform,
          acquisition_mode: acqMode,
          title,
          country_scope: String(body.country_scope || "ANY"),
          product_keywords: productKeywords,
          hours_logged_tenths: hoursTenths,
          actual_spend_minor: spendParsed.minor,
          spend_currency: spendParsed.currency,
          effort_version: 1,
          created_at: createdAt,
          initial_effort_id: initialEffortId,
        },
      },
      201,
      cors
    );
  }

  // N03 / I01: Dedicated timestamped effort/spend ledger routes per discovery task (CAS concurrency protected)
  const taskEffortsMatch = path.match(/^\/api\/v3\/acq\/tasks\/([^/]+)\/efforts$/);
  if (taskEffortsMatch && method === "GET") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_DISCOVERY_TASK", error: "合作方角色无权查看内部任务投入明细" }, 403, cors);
    }
    const taskId = decodeURIComponent(taskEffortsMatch[1]);
    const task = await env.DB.prepare("SELECT * FROM discovery_tasks WHERE id = ? AND org_id = ?").bind(taskId, ctx.orgId).first();
    if (!task) return json({ ok: false, code: "TASK_NOT_FOUND", error: "发现任务不存在" }, 404, cors);
    const effRes = await env.DB
      .prepare("SELECT * FROM discovery_task_efforts WHERE org_id = ? AND task_id = ? ORDER BY occurred_at ASC, created_at ASC")
      .bind(ctx.orgId, taskId)
      .all();
    const efforts = effRes.results || [];
    const summary = summarizeEffortRows(efforts);
    return json(
      {
        ok: true,
        task_id: taskId,
        effort_version: Number(task.effort_version || 1),
        efforts,
        reconciled: {
          entry_count: summary.entryCount,
          hours_logged_tenths: summary.hoursTenths,
          actual_spend_minor: summary.actualSpendMinor,
          spend_currency: summary.spendCurrency,
          spend_by_currency: summary.spendByCurrency,
          spend_display: summary.spendDisplay,
          spend_status: summary.spendStatus,
        },
      },
      200,
      cors
    );
  }

  if (taskEffortsMatch && method === "POST") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_DISCOVERY_TASK", error: "无权登记任务投入明细" }, 403, cors);
    }
    const taskId = decodeURIComponent(taskEffortsMatch[1]);
    const body = await parseJsonBody(request, 8192);

    const entryType = String(body.entry_type || "log").trim().toLowerCase();
    if (!["log", "adjustment"].includes(entryType)) {
      return json({ ok: false, code: "INVALID_ENTRY_TYPE", error: "entry_type 仅支持 log（新增投入）或 adjustment（历史更正）" }, 400, cors);
    }
    const allowNeg = entryType === "adjustment";

    let expectedVersion = null;
    if (body.expected_version !== undefined && body.expected_version !== null && body.expected_version !== "") {
      try {
        const vBig = parseExactSafeIntBigInt(body.expected_version, "expected_version", { allowNegative: false });
        if (vBig <= 0n) throw new Error("expected_version must be >= 1");
        expectedVersion = Number(vBig);
      } catch {
        return json({ ok: false, code: "INVALID_VERSION", error: "expected_version 须为正整数" }, 400, cors);
      }
    }

    let hoursDelta = 0;
    if (body.hours_delta_tenths !== undefined && body.hours_delta_tenths !== null && body.hours_delta_tenths !== "") {
      try {
        hoursDelta = Number(parseExactSafeIntBigInt(body.hours_delta_tenths, "hours_delta_tenths", { allowNegative: allowNeg }));
      } catch (err) {
        return json({ ok: false, code: "INVALID_HOURS", error: `工时变动 hours_delta_tenths 无效：${err.message}` }, 400, cors);
      }
    }

    let spendDelta = null;
    let spendCurrency = "";
    if (body.spend_delta_minor !== undefined && body.spend_delta_minor !== null && body.spend_delta_minor !== "") {
      try {
        spendDelta = Number(parseExactSafeIntBigInt(body.spend_delta_minor, "spend_delta_minor", { allowNegative: allowNeg }));
      } catch (err) {
        return json({ ok: false, code: "INVALID_SPEND_AMOUNT", error: `费用变动 spend_delta_minor 无效：${err.message}` }, 400, cors);
      }
      const rawCur = String(body.spend_currency || "").trim().toUpperCase();
      if (!rawCur) {
        return json({ ok: false, code: "SPEND_CURRENCY_REQUIRED", error: "登记费用明细时必须明确币种 spend_currency" }, 400, cors);
      }
      try {
        spendCurrency = getCurrencySpec(rawCur).code;
      } catch {
        return json({ ok: false, code: "INVALID_SPEND_CURRENCY", error: `不支持的币种 ${rawCur}` }, 400, cors);
      }
    }

    if (hoursDelta === 0 && spendDelta === null) {
      return json({ ok: false, code: "EMPTY_EFFORT_ENTRY", error: "请至少填写工时变动或费用投入（含显式 0 费用确认）" }, 400, cors);
    }

    const now = nowIso();
    const occ = parseEffortOccurredAt(body.occurred_at, now);
    if (!occ.ok) {
      return json({ ok: false, code: occ.code, error: occ.error }, 400, cors);
    }

    const noteClean = String(body.note || "").trim().slice(0, 240);
    const casRes = await commitTaskEffortCas(env.DB, {
      orgId: ctx.orgId,
      taskId,
      actorId: auth.actor.id,
      expectedVersion,
      maxRetries: expectedVersion !== null ? 0 : 6,
      computePlan: () => ({
        ok: true,
        now: nowIso(),
        effortInserts: [
          {
            id: randomId("eff"),
            org_id: ctx.orgId,
            task_id: taskId,
            occurred_at: occ.iso,
            hours_delta_tenths: hoursDelta,
            spend_delta_minor: spendDelta,
            spend_currency: spendCurrency,
            entry_type: entryType,
            note: noteClean,
            created_by: auth.actor.id,
          },
        ],
      }),
    });

    if (!casRes.ok) {
      return json(
        {
          ok: false,
          code: casRes.code,
          error: casRes.error,
          ...(casRes.current_version !== undefined ? { current_version: casRes.current_version } : {}),
        },
        casRes.status || 400,
        cors
      );
    }

    const committedRow = casRes.effortInserts[0];
    return json(
      {
        ok: true,
        effort_version: casRes.effortVersion,
        effort: { ...committedRow, created_at: now },
        reconciled: {
          hours_logged_tenths: casRes.reconciled.hoursTenths,
          actual_spend_minor: casRes.reconciled.actualSpendMinor,
          spend_currency: casRes.reconciled.spendCurrency,
          spend_by_currency: casRes.reconciled.spendByCurrency,
          spend_display: casRes.reconciled.spendDisplay,
          spend_status: casRes.reconciled.spendStatus,
        },
      },
      201,
      cors
    );
  }

  const taskPatchMatch = path.match(/^\/api\/v3\/acq\/tasks\/([^/]+)$/);
  if (taskPatchMatch && method === "PATCH") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_DISCOVERY_TASK", error: "无权修改发现任务" }, 403, cors);
    }
    const taskId = decodeURIComponent(taskPatchMatch[1]);
    const body = await parseJsonBody(request, 8192);

    const now = nowIso();
    const occ = parseEffortOccurredAt(body.occurred_at, now);
    if (!occ.ok) {
      return json({ ok: false, code: occ.code, error: occ.error }, 400, cors);
    }

    let expectedVersion = null;
    if (body.expected_version !== undefined && body.expected_version !== null && body.expected_version !== "") {
      try {
        const vBig = parseExactSafeIntBigInt(body.expected_version, "expected_version", { allowNegative: false });
        if (vBig <= 0n) throw new Error("expected_version must be >= 1");
        expectedVersion = Number(vBig);
      } catch {
        return json({ ok: false, code: "INVALID_VERSION", error: "expected_version 须为正整数" }, 400, cors);
      }
    }

    const hasAddHours = body.add_hours_tenths !== undefined && body.add_hours_tenths !== null && body.add_hours_tenths !== "";
    const hasAbsHours = body.hours_logged_tenths !== undefined && body.hours_logged_tenths !== null && body.hours_logged_tenths !== "";
    const spendProvided = body.actual_spend_minor !== undefined || body.spend_currency !== undefined;
    const effortRequested = hasAddHours || hasAbsHours || spendProvided;

    // Pre-validate numeric inputs before DB access
    let parsedAddHours = 0;
    let parsedAbsHours = null;
    if (hasAddHours) {
      try {
        parsedAddHours = Number(parseExactSafeIntBigInt(body.add_hours_tenths, "add_hours_tenths", { allowNegative: false }));
      } catch {
        return json({ ok: false, code: "INVALID_HOURS", error: "追加工时 add_hours_tenths 须为非负整数" }, 400, cors);
      }
    } else if (hasAbsHours) {
      try {
        parsedAbsHours = Number(parseExactSafeIntBigInt(body.hours_logged_tenths, "hours_logged_tenths", { allowNegative: false }));
      } catch {
        return json({ ok: false, code: "INVALID_HOURS", error: "工时 hours_logged_tenths 须为非负整数" }, 400, cors);
      }
    }

    // N03/I01: Metadata-only PATCH (title/status/country_scope/product_keywords, NO hours/spend fields)
    // NEVER touches hours_logged_tenths, actual_spend_minor, spend_currency, or effort_version, so it never clobbers concurrent effort writes!
    if (!effortRequested) {
      const existing = await env.DB.prepare("SELECT * FROM discovery_tasks WHERE id = ? AND org_id = ?").bind(taskId, ctx.orgId).first();
      if (!existing) return json({ ok: false, code: "TASK_NOT_FOUND", error: "发现任务不存在" }, 404, cors);
      if (expectedVersion !== null && expectedVersion !== Number(existing.effort_version || 1)) {
        return json(
          { ok: false, code: "TASK_EFFORT_CONFLICT", current_version: Number(existing.effort_version || 1), error: "任务版本已变更，请刷新后重试" },
          409,
          cors
        );
      }
      const nextTitle = body.title !== undefined && String(body.title || "").trim() ? String(body.title).trim().slice(0, 160) : existing.title;
      const nextCountry = body.country_scope !== undefined ? String(body.country_scope || "ANY").trim().slice(0, 80) : existing.country_scope;
      const nextProdKw = body.product_keywords !== undefined ? String(body.product_keywords || "").trim().slice(0, 300) : existing.product_keywords;
      const nextStatus = ["active", "paused", "completed", "archived"].includes(body.status) ? body.status : existing.status;

      await env.DB
        .prepare(
          `UPDATE discovery_tasks
           SET title = ?, country_scope = ?, product_keywords = ?, status = ?, updated_at = ?
           WHERE id = ? AND org_id = ?`
        )
        .bind(nextTitle, nextCountry, nextProdKw, nextStatus, now, taskId, ctx.orgId)
        .run();

      return json(
        {
          ok: true,
          id: taskId,
          title: nextTitle,
          country_scope: nextCountry,
          product_keywords: nextProdKw,
          hours_logged_tenths: Number(existing.hours_logged_tenths || 0),
          actual_spend_minor: existing.actual_spend_minor,
          spend_currency: existing.spend_currency || "",
          effort_version: Number(existing.effort_version || 1),
          status: nextStatus,
          effort_entries_added: 0,
        },
        200,
        cors
      );
    }

    // I01: Effort-mutating PATCH shares the exact same authoritative CAS + conditional-INSERT writer as POST /efforts!
    // Relative add_hours_tenths (without absolute hours/spend) may retry on CAS unless caller passed explicit expected_version;
    // absolute hours_logged_tenths / actual_spend_minor uses maxRetries = 0 so stale overwrites return 409 TASK_EFFORT_CONFLICT instead of clobbering concurrent writes!
    const isAbsoluteMutation = hasAbsHours || spendProvided;
    const casRes = await commitTaskEffortCas(env.DB, {
      orgId: ctx.orgId,
      taskId,
      actorId: auth.actor.id,
      expectedVersion,
      maxRetries: isAbsoluteMutation || expectedVersion !== null ? 0 : 6,
      computePlan: (existing, prevEffs) => {
        const nextTitle = body.title !== undefined && String(body.title || "").trim() ? String(body.title).trim().slice(0, 160) : existing.title;
        const nextCountry = body.country_scope !== undefined ? String(body.country_scope || "ANY").trim().slice(0, 80) : existing.country_scope;
        const nextProdKw = body.product_keywords !== undefined ? String(body.product_keywords || "").trim().slice(0, 300) : existing.product_keywords;
        const nextStatus = ["active", "paused", "completed", "archived"].includes(body.status) ? body.status : existing.status;

        const prevSummary = summarizeEffortRows(prevEffs);
        const oldHours = prevEffs.length > 0 ? prevSummary.hoursTenths : Number(existing.hours_logged_tenths || 0);
        let hoursDelta = 0;
        let hoursChanged = false;
        if (hasAddHours) {
          hoursDelta = parsedAddHours;
          hoursChanged = hoursDelta !== 0;
        } else if (hasAbsHours) {
          hoursDelta = parsedAbsHours - oldHours;
          hoursChanged = hoursDelta !== 0;
        }

        let spendParsed = {
          ok: true,
          minor: prevEffs.length > 0 ? prevSummary.actualSpendMinor : existing.actual_spend_minor,
          currency: prevEffs.length > 0 ? (prevSummary.spendCurrency || "") : (existing.spend_currency || ""),
        };
        const prevCurUpper = String(prevEffs.length > 0 ? (prevSummary.spendCurrency || "") : (existing.spend_currency || "")).toUpperCase();
        if (spendProvided && prevCurUpper === "MULTI") {
          return {
            ok: false,
            status: 409,
            code: "MULTI_CURRENCY_USE_EFFORTS_LEDGER",
            error: "该任务已包含多币种投入流水，请通过按日投入明细接口（POST /efforts）按具体币种登记追加或更正，不支持单币种绝对覆盖",
          };
        }
        if (spendProvided) {
          const rawSpend = body.actual_spend_minor === undefined ? spendParsed.minor : body.actual_spend_minor;
          spendParsed = parseTaskSpendStrict(rawSpend, body.spend_currency, spendParsed.currency || "");
          if (!spendParsed.ok) {
            return { ok: false, status: 400, code: spendParsed.code, error: spendParsed.error };
          }
        }

        const oldSpendMinor = prevEffs.length > 0 ? prevSummary.actualSpendMinor : (existing.actual_spend_minor === null || existing.actual_spend_minor === undefined ? null : Number(existing.actual_spend_minor));
        const oldSpendCur = String(prevEffs.length > 0 ? (prevSummary.spendCurrency || "") : (existing.spend_currency || "")).toUpperCase();
        const newSpendMinor = spendParsed.minor;
        const newSpendCur = String(spendParsed.currency || "").toUpperCase();
        const spendChanged = spendProvided && (newSpendMinor !== oldSpendMinor || newSpendCur !== oldSpendCur);

        const effortInserts = [];
        if (hoursChanged || spendChanged) {
          if (spendChanged && oldSpendMinor !== null && oldSpendCur && oldSpendCur !== "MULTI" && oldSpendCur !== newSpendCur) {
            effortInserts.push({
              id: randomId("eff"),
              occurred_at: occ.iso,
              hours_delta_tenths: 0,
              spend_delta_minor: -oldSpendMinor,
              spend_currency: oldSpendCur,
              entry_type: "adjustment",
              note: String(body.note || `币种更正冲销 ${oldSpendCur}`).slice(0, 240),
            });
            effortInserts.push({
              id: randomId("eff"),
              occurred_at: occ.iso,
              hours_delta_tenths: hoursDelta,
              spend_delta_minor: newSpendMinor,
              spend_currency: newSpendMinor !== null ? newSpendCur : "",
              entry_type: hoursDelta < 0 ? "adjustment" : "log",
              note: String(body.note || "任务投入更新").slice(0, 240),
            });
          } else {
            let spendDelta = null;
            let spendCurForRow = "";
            if (spendChanged) {
              if (newSpendMinor === null && oldSpendMinor !== null && oldSpendCur && oldSpendCur !== "MULTI") {
                spendDelta = -oldSpendMinor;
                spendCurForRow = oldSpendCur;
              } else if (newSpendMinor !== null) {
                const baseMinor = oldSpendCur === newSpendCur && oldSpendMinor !== null ? oldSpendMinor : 0;
                spendDelta = newSpendMinor - baseMinor;
                spendCurForRow = newSpendCur;
              }
            }
            const isAdj = hoursDelta < 0 || (spendDelta !== null && spendDelta < 0);
            effortInserts.push({
              id: randomId("eff"),
              occurred_at: occ.iso,
              hours_delta_tenths: hoursDelta,
              spend_delta_minor: spendDelta,
              spend_currency: spendCurForRow,
              entry_type: isAdj ? "adjustment" : "log",
              note: String(body.note || (isAdj ? "任务投入更正" : "任务投入追加")).slice(0, 240),
            });
          }
        }

        const taskMeta = {};
        if (body.title !== undefined && String(body.title || "").trim()) taskMeta.title = nextTitle;
        if (body.country_scope !== undefined) taskMeta.country_scope = nextCountry;
        if (body.product_keywords !== undefined) taskMeta.product_keywords = nextProdKw;
        if (["active", "paused", "completed", "archived"].includes(body.status)) taskMeta.status = nextStatus;

        return {
          ok: true,
          now: nowIso(),
          effortInserts,
          taskMeta,
        };
      },
    });

    if (!casRes.ok) {
      return json(
        {
          ok: false,
          code: casRes.code,
          error: casRes.error,
          ...(casRes.current_version !== undefined ? { current_version: casRes.current_version } : {}),
        },
        casRes.status || 400,
        cors
      );
    }

    return json(
      {
        ok: true,
        id: taskId,
        title: casRes.taskMeta.title,
        country_scope: casRes.taskMeta.country_scope,
        product_keywords: casRes.taskMeta.product_keywords,
        hours_logged_tenths: casRes.reconciled.hoursTenths,
        actual_spend_minor: casRes.reconciled.actualSpendMinor,
        spend_currency: casRes.reconciled.spendCurrency || "",
        effort_version: casRes.effortVersion,
        status: casRes.taskMeta.status,
        effort_entries_added: casRes.effortInserts.length,
      },
      200,
      cors
    );
  }

  // =========================================================================
  // 6b. V3.1 Part 1A: Competitor Watchlists, Smart Paste Parser,
  //     Batch Import Consistency Contract (V31-05 / V31-06) & Radar Promotion
  // =========================================================================
  if (path === "/api/v3/acq/watchlists" && method === "GET") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_WATCHLIST_ACCESS", error: "同行观察清单仅对内部成员或独立空间所有者开放" }, 403, cors);
    }
    if (!(await hasV5SocialSchema(env.DB))) {
      return json({ ok: false, code: "V5_SCHEMA_NOT_MIGRATED", error: "当前数据库尚未应用 0005_v3_1_social_assist.sql 迁移" }, 503, cors);
    }
    const v6 = await hasV6CollabSchema(env.DB);
    const statusFilter = String(url.searchParams.get("status") || "").trim().toLowerCase();
    const platFilter = String(url.searchParams.get("platform") || "").trim().toLowerCase();
    const targetTypeFilter = String(url.searchParams.get("target_type") || "").trim().toLowerCase();
    const rawLimit = url.searchParams.get("limit");
    const rawCursor = url.searchParams.get("cursor");
    const rawAsOf = url.searchParams.get("as_of");
    const useCursorPagination = rawLimit !== null || rawCursor !== null || rawAsOf !== null;
    const limit = useCursorPagination ? Math.max(1, Math.min(100, Number(rawLimit || 50) || 50)) : 200;
    const asOf = String(rawAsOf || nowIso()).trim();
    const decodedCursor = rawCursor ? decodeKeysetCursor(rawCursor) : null;
    if (rawCursor && !decodedCursor) {
      return json({ ok: false, code: "INVALID_CURSOR", error: "非法的翻页游标参数 cursor" }, 400, cors);
    }

    let whereSql = "WHERE org_id = ? AND created_at <= ?";
    const baseBinds = [ctx.orgId, asOf];
    if (statusFilter && VALID_WATCHLIST_STATUSES.has(statusFilter)) {
      whereSql += " AND status = ?";
      baseBinds.push(statusFilter);
    }
    if (platFilter && VALID_WATCHLIST_PLATFORMS.has(platFilter)) {
      whereSql += " AND platform = ?";
      baseBinds.push(platFilter);
    }
    if (v6 && targetTypeFilter && VALID_TARGET_TYPES.has(targetTypeFilter)) {
      whereSql += " AND target_type = ?";
      baseBinds.push(targetTypeFilter);
    }

    let pageSql = `SELECT * FROM competitor_watchlists ${whereSql}`;
    const pageBinds = [...baseBinds];
    if (decodedCursor) {
      pageSql += " AND (created_at < ? OR (created_at = ? AND id < ?))";
      pageBinds.push(decodedCursor.created_at, decodedCursor.created_at, decodedCursor.id);
    }
    pageSql += useCursorPagination
      ? ` ORDER BY created_at DESC, id DESC LIMIT ${limit + 1}`
      : ` ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, created_at DESC, id DESC LIMIT ${limit + 1}`;

    const [countRow, wlRes, sigRollupRes] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS cnt FROM competitor_watchlists ${whereSql}`).bind(...baseBinds).first(),
      env.DB.prepare(pageSql).bind(...pageBinds).all(),
      env.DB
        .prepare(
          `SELECT watchlist_id,
                  COUNT(*) AS signals_count,
                  SUM(CASE WHEN audit_status IN ('verified_valid','approved') THEN 1 ELSE 0 END) AS verified_valid_count,
                  SUM(CASE WHEN linked_inquiry_id != '' THEN 1 ELSE 0 END) AS inquiries_count
           FROM demand_signals
           WHERE org_id = ? AND watchlist_id != ''
           GROUP BY watchlist_id`
        )
        .bind(ctx.orgId)
        .all(),
    ]);
    const statsByWl = new Map();
    for (const r of sigRollupRes.results || []) {
      statsByWl.set(r.watchlist_id, {
        signals_count: Number(r.signals_count || 0),
        verified_valid_count: Number(r.verified_valid_count || 0),
        inquiries_count: Number(r.inquiries_count || 0),
      });
    }
    const rawRows = wlRes.results || [];
    const hasMore = rawRows.length > limit;
    const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;
    const lastRow = pageRows.length ? pageRows[pageRows.length - 1] : null;
    const nextCursor = hasMore && lastRow ? encodeKeysetCursor(lastRow.created_at, lastRow.id) : null;
    const total = Number((countRow && countRow.cnt) || 0);

    const nowMs = Date.now();
    const watchlists = pageRows.map((w) => {
      const st = statsByWl.get(w.id) || { signals_count: 0, verified_valid_count: 0, inquiries_count: 0 };
      const cadenceDays = Math.max(1, Number(w.check_cadence_days || 3));
      const lastMs = w.last_checked_at ? Date.parse(w.last_checked_at) : NaN;
      const isDue = w.status === "active" && (!Number.isFinite(lastMs) || (nowMs - lastMs) >= cadenceDays * 86400000);
      return {
        ...w,
        target_type: w.target_type || "competitor",
        priority_reason: w.priority_reason || "",
        owner_employee_id: w.owner_employee_id || w.created_by || "",
        target_regions: safeJsonParse(w.target_regions_json, []),
        ...st,
        is_due_for_check: isDue,
      };
    });
    return json(
      {
        ok: true,
        watchlists,
        pagination: {
          mode: "insert_bounded_as_of_cursor",
          as_of: asOf,
          limit,
          total,
          has_more: hasMore,
          next_cursor: nextCursor,
          semantics_note: "新增上界稳定翻页视图（隔离翻页期间新插入项；编辑或删除可能影响当前页展示，可点刷新获取最新状态）",
        },
      },
      200,
      cors
    );
  }

  if (path === "/api/v3/acq/watchlists" && method === "POST") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_WATCHLIST_WRITE", error: "伙伴角色无权维护同行观察清单" }, 403, cors);
    }
    if (!(await hasV5SocialSchema(env.DB))) {
      return json({ ok: false, code: "V5_SCHEMA_NOT_MIGRATED", error: "当前数据库尚未应用 0005_v3_1_social_assist.sql 迁移" }, 503, cors);
    }
    const v6 = await hasV6CollabSchema(env.DB);
    const body = await parseJsonBody(request, 16384);
    const platform = String(body.platform || "facebook").trim().toLowerCase();
    if (!VALID_WATCHLIST_PLATFORMS.has(platform)) {
      return json({ ok: false, code: "INVALID_PLATFORM", error: "不支持的社媒平台（仅支持 facebook/instagram/linkedin/youtube/other）" }, 400, cors);
    }
    const targetTypeRaw = String(body.target_type || "competitor").trim().toLowerCase();
    if (!VALID_TARGET_TYPES.has(targetTypeRaw)) {
      return json({ ok: false, code: "INVALID_TARGET_TYPE", error: "不支持的目标类型（仅支持 competitor/kol/group/hashtag/association/buyer_account）" }, 400, cors);
    }
    const handle = neutralizeFormulaInjection(sanitizePureText(body.handle_or_name || "", 120));
    if (handle.length < 2) {
      return json({ ok: false, code: "HANDLE_REQUIRED", error: "请填写监测目标账号/群组/标签名称（至少 2 个字符）" }, 400, cors);
    }
    const rawUrl = String(body.profile_url || "").trim();
    const profileUrl = sanitizeSafeHttpUrl(rawUrl, 500);
    if (rawUrl && !profileUrl) {
      return json({ ok: false, code: "INVALID_PROFILE_URL", error: "主页链接仅支持 http:// 或 https:// 协议" }, 400, cors);
    }
    const productLine = sanitizePureText(body.product_line || "", 80);
    const regionsRaw = Array.isArray(body.target_regions)
      ? body.target_regions
      : String(body.target_regions || "")
          .split(/[,，;/|]+/)
          .filter(Boolean);
    const targetRegions = regionsRaw.map((x) => sanitizePureText(x, 60)).filter(Boolean).slice(0, 20);
    const cadenceRaw = Number(body.check_cadence_days === undefined ? 3 : body.check_cadence_days);
    if (!Number.isInteger(cadenceRaw) || cadenceRaw < 1 || cadenceRaw > 30) {
      return json({ ok: false, code: "INVALID_CADENCE", error: "巡检周期须为 1–30 天之间的整数" }, 400, cors);
    }
    const notes = neutralizeFormulaInjection(sanitizePureText(body.notes || "", 500));
    const priorityReason = neutralizeFormulaInjection(sanitizePureText(body.priority_reason || "", 240));
    const ownerEmpId = String(body.owner_employee_id || auth.actor.id).trim().slice(0, 80);

    const dup = await env.DB
      .prepare("SELECT id FROM competitor_watchlists WHERE org_id = ? AND platform = ? AND LOWER(handle_or_name) = LOWER(?) LIMIT 1")
      .bind(ctx.orgId, platform, handle)
      .first();
    if (dup) {
      return json({ ok: false, code: "WATCHLIST_DUPLICATE", error: "该平台下已存在同名观察对象", existing_id: dup.id }, 409, cors);
    }

    const id = randomId("wl");
    const now = nowIso();
    if (v6) {
      await env.DB
        .prepare(
          `INSERT INTO competitor_watchlists (
             id, org_id, platform, handle_or_name, profile_url, product_line,
             target_regions_json, check_cadence_days, last_checked_at, status,
             notes, target_type, priority_reason, owner_employee_id, created_by, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'active', ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(id, ctx.orgId, platform, handle, profileUrl, productLine, JSON.stringify(targetRegions), cadenceRaw, notes, targetTypeRaw, priorityReason, ownerEmpId, auth.actor.id, now, now)
        .run();
    } else {
      await env.DB
        .prepare(
          `INSERT INTO competitor_watchlists (
             id, org_id, platform, handle_or_name, profile_url, product_line,
             target_regions_json, check_cadence_days, last_checked_at, status,
             notes, created_by, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'active', ?, ?, ?, ?)`
        )
        .bind(id, ctx.orgId, platform, handle, profileUrl, productLine, JSON.stringify(targetRegions), cadenceRaw, notes, auth.actor.id, now, now)
        .run();
    }

    await writeAuditLog(env.DB, auth.actor, "V31_WATCHLIST_CREATED", "competitor_watchlist", id, `org=${ctx.orgId} plat=${platform} type=${targetTypeRaw} handle=${handle.slice(0, 60)}`);
    return json(
      {
        ok: true,
        watchlist: {
          id,
          org_id: ctx.orgId,
          platform,
          target_type: targetTypeRaw,
          priority_reason: priorityReason,
          owner_employee_id: ownerEmpId,
          handle_or_name: handle,
          profile_url: profileUrl,
          product_line: productLine,
          target_regions: targetRegions,
          check_cadence_days: cadenceRaw,
          last_checked_at: null,
          status: "active",
          notes,
          signals_count: 0,
          verified_valid_count: 0,
          inquiries_count: 0,
          is_due_for_check: true,
          created_at: now,
          updated_at: now,
        },
      },
      201,
      cors
    );
  }

  const wlPatchMatch = path.match(/^\/api\/v3\/acq\/watchlists\/([^/]+)$/);
  if (wlPatchMatch && method === "PATCH") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_WATCHLIST_WRITE", error: "伙伴角色无权修改同行观察清单" }, 403, cors);
    }
    if (!(await hasV5SocialSchema(env.DB))) {
      return json({ ok: false, code: "V5_SCHEMA_NOT_MIGRATED", error: "当前数据库尚未应用 0005_v3_1_social_assist.sql 迁移" }, 503, cors);
    }
    const v6 = await hasV6CollabSchema(env.DB);
    const wlId = decodeURIComponent(wlPatchMatch[1]);
    const existing = await env.DB
      .prepare("SELECT * FROM competitor_watchlists WHERE id = ? AND org_id = ?")
      .bind(wlId, ctx.orgId)
      .first();
    if (!existing) {
      return json({ ok: false, code: "WATCHLIST_NOT_FOUND", error: "观察清单项不存在或不属于当前组织空间" }, 404, cors);
    }
    const body = await parseJsonBody(request, 16384);
    const nextStatus = body.status !== undefined ? String(body.status).trim().toLowerCase() : existing.status;
    if (!VALID_WATCHLIST_STATUSES.has(nextStatus)) {
      return json({ ok: false, code: "INVALID_STATUS", error: "状态仅支持 active / paused / archived" }, 400, cors);
    }
    const nextTargetType = body.target_type !== undefined ? String(body.target_type).trim().toLowerCase() : (existing.target_type || "competitor");
    if (!VALID_TARGET_TYPES.has(nextTargetType)) {
      return json({ ok: false, code: "INVALID_TARGET_TYPE", error: "不支持的目标类型" }, 400, cors);
    }
    let nextCadence = Number(existing.check_cadence_days || 3);
    if (body.check_cadence_days !== undefined) {
      const c = Number(body.check_cadence_days);
      if (!Number.isInteger(c) || c < 1 || c > 30) {
        return json({ ok: false, code: "INVALID_CADENCE", error: "巡检周期须为 1–30 天之间的整数" }, 400, cors);
      }
      nextCadence = c;
    }
    let nextUrl = existing.profile_url || "";
    if (body.profile_url !== undefined) {
      const rawUrl = String(body.profile_url || "").trim();
      nextUrl = sanitizeSafeHttpUrl(rawUrl, 500);
      if (rawUrl && !nextUrl) {
        return json({ ok: false, code: "INVALID_PROFILE_URL", error: "主页链接仅支持 http:// 或 https:// 协议" }, 400, cors);
      }
    }
    const nextProd = body.product_line !== undefined ? sanitizePureText(body.product_line, 80) : existing.product_line;
    const nextNotes = body.notes !== undefined ? neutralizeFormulaInjection(sanitizePureText(body.notes, 500)) : existing.notes;
    const nextPriorityReason = body.priority_reason !== undefined ? neutralizeFormulaInjection(sanitizePureText(body.priority_reason, 240)) : (existing.priority_reason || "");
    const nextOwner = body.owner_employee_id !== undefined ? String(body.owner_employee_id || "").trim().slice(0, 80) : (existing.owner_employee_id || "");
    const nextRegionsJson =
      body.target_regions !== undefined
        ? JSON.stringify(
            (Array.isArray(body.target_regions) ? body.target_regions : String(body.target_regions || "").split(/[,，;/|]+/))
              .map((x) => sanitizePureText(x, 60))
              .filter(Boolean)
              .slice(0, 20)
          )
        : existing.target_regions_json;
    const now = nowIso();
    const nextLastChecked = body.mark_checked === true ? now : existing.last_checked_at;

    if (v6) {
      await env.DB
        .prepare(
          `UPDATE competitor_watchlists
           SET profile_url = ?, product_line = ?, target_regions_json = ?, check_cadence_days = ?,
               last_checked_at = ?, status = ?, notes = ?, target_type = ?, priority_reason = ?, owner_employee_id = ?, updated_at = ?
           WHERE id = ? AND org_id = ?`
        )
        .bind(nextUrl, nextProd, nextRegionsJson, nextCadence, nextLastChecked, nextStatus, nextNotes, nextTargetType, nextPriorityReason, nextOwner, now, wlId, ctx.orgId)
        .run();
    } else {
      await env.DB
        .prepare(
          `UPDATE competitor_watchlists
           SET profile_url = ?, product_line = ?, target_regions_json = ?, check_cadence_days = ?,
               last_checked_at = ?, status = ?, notes = ?, updated_at = ?
           WHERE id = ? AND org_id = ?`
        )
        .bind(nextUrl, nextProd, nextRegionsJson, nextCadence, nextLastChecked, nextStatus, nextNotes, now, wlId, ctx.orgId)
        .run();
    }

    return json(
      {
        ok: true,
        watchlist: {
          ...existing,
          target_type: nextTargetType,
          priority_reason: nextPriorityReason,
          owner_employee_id: nextOwner,
          profile_url: nextUrl,
          product_line: nextProd,
          target_regions: safeJsonParse(nextRegionsJson, []),
          check_cadence_days: nextCadence,
          last_checked_at: nextLastChecked,
          status: nextStatus,
          notes: nextNotes,
          updated_at: now,
        },
      },
      200,
      cors
    );
  }

  // V31-05: Deterministic Smart Paste Parser (zero DB writes; strictly separates observed vs inferred; defaultSelected=false)
  if (path === "/api/v3/acq/signals/parse-paste" && method === "POST") {
    const body = await parseJsonBody(request, 49152);
    const rawText = String(body.raw_text || "");
    if (!rawText.trim()) {
      return json({ ok: false, code: "EMPTY_PASTE_TEXT", error: "请粘贴至少 1 条评论或需求文本" }, 400, cors);
    }
    if (rawText.length > 30000) {
      return json({ ok: false, code: "PASTE_TOO_LARGE", error: "单次粘贴文本上限为 30,000 字符，请分批处理" }, 400, cors);
    }
    const sourcePlatform = String(body.source_platform || "facebook").trim().toLowerCase();
    if (!VALID_SIGNAL_PLATFORMS.has(sourcePlatform)) {
      return json({ ok: false, code: "INVALID_PLATFORM", error: "不支持的来源平台枚举" }, 400, cors);
    }
    const defaultSourceUrl = String(body.default_source_url || "").trim();
    if (defaultSourceUrl && !sanitizeSafeHttpUrl(defaultSourceUrl)) {
      return json({ ok: false, code: "INVALID_SOURCE_URL", error: "原帖链接仅支持 http:// 或 https:// 协议" }, 400, cors);
    }

    const parsed = await parseSmartPasteBlocks({
      rawText,
      sourcePlatform,
      defaultSourceUrl,
      maxBlocks: 25,
    });

    // Advisory read-only duplicate & opt-out preview strictly scoped to ctx.orgId (ZERO writes!)
    // Security: Partner roles must NOT query org-wide demand_signals or company_contacts (prevents email/phone opt-out oracle).
    const partnerMaskedPaste = isPartnerRole(ctx);
    const hasV5 = await hasV5SocialSchema(env.DB);
    const existingFpSet = new Set();
    const optOutContactSet = new Set();
    if (parsed.candidates.length) {
      const sigRowsRes = partnerMaskedPaste
        ? await env.DB
            .prepare(
              hasV5
                ? "SELECT id, content_fingerprint, contact_channel, opt_out_locked FROM demand_signals WHERE org_id = ? AND created_by = ? AND (source_platform = ? OR opt_out_locked = 1) LIMIT 500"
                : "SELECT id, '' AS content_fingerprint, contact_channel, opt_out_locked FROM demand_signals WHERE org_id = ? AND created_by = ? AND opt_out_locked = 1 LIMIT 500"
            )
            .bind(...(hasV5 ? [ctx.orgId, auth.actor.id, sourcePlatform] : [ctx.orgId, auth.actor.id]))
            .all()
        : await env.DB
            .prepare(
              hasV5
                ? "SELECT id, content_fingerprint, contact_channel, opt_out_locked FROM demand_signals WHERE org_id = ? AND (source_platform = ? OR opt_out_locked = 1) LIMIT 2000"
                : "SELECT id, '' AS content_fingerprint, contact_channel, opt_out_locked FROM demand_signals WHERE org_id = ? AND opt_out_locked = 1 LIMIT 2000"
            )
            .bind(...(hasV5 ? [ctx.orgId, sourcePlatform] : [ctx.orgId]))
            .all();
      for (const r of sigRowsRes.results || []) {
        if (r.content_fingerprint) existingFpSet.add(r.content_fingerprint);
        if (Number(r.opt_out_locked || 0) === 1 && r.contact_channel) {
          const ck = normalizeContactKey(r.contact_channel);
          if (ck) optOutContactSet.add(ck);
        }
      }
      if (!partnerMaskedPaste) {
        const blkContacts = await env.DB
          .prepare(
            `SELECT cc.email, cc.phone_e164
             FROM company_contacts cc
             JOIN companies c ON c.id = cc.company_id
             WHERE c.org_id = ? AND (c.opt_out_status != 'none' OR c.compliance_status = 'blocked' OR cc.opt_out_flag = 1)
             LIMIT 2000`
          )
          .bind(ctx.orgId)
          .all();
        for (const c of blkContacts.results || []) {
          if (c.email) optOutContactSet.add(normalizeContactKey(c.email));
          if (c.phone_e164) optOutContactSet.add(normalizeContactKey(c.phone_e164));
        }
      }
    }

    const candidates = parsed.candidates.map((cand) => {
      const ck = normalizeContactKey(cand.inferred.suggested_contact_channel);
      return {
        ...cand,
        advisory: {
          possibleDuplicateInOrg: existingFpSet.has(cand.content_fingerprint),
          possibleOptOutBlocked: Boolean(ck && optOutContactSet.has(ck)),
        },
      };
    });

    return json(
      {
        ok: true,
        source_platform: sourcePlatform,
        totalDetected: parsed.totalDetected,
        returnedCount: parsed.returnedCount,
        truncated: parsed.truncated,
        hasOversizedBlocks: Boolean(parsed.hasOversizedBlocks),
        maxBlocks: parsed.maxBlocks,
        candidates,
        notice: "所有解析结果默认未勾选（defaultSelected=false），疑似同行广告与反讽吐槽保留展示不自动隐藏，且不会仅凭语种猜测国家；取消操作不会写入数据库。",
      },
      200,
      cors
    );
  }

  // V31-06: Atomic Batch Import with Strict Idempotency, Content-Fingerprint Dedupe,
  //         Same-Contact-Different-Need Collision Hint, Opt-Out Blocking & Zero Side Effects
  if (path === "/api/v3/acq/signals/batch-import" && method === "POST") {
    if (!(await hasV5SocialSchema(env.DB))) {
      return json({ ok: false, code: "V5_SCHEMA_NOT_MIGRATED", error: "当前数据库尚未应用 0005_v3_1_social_assist.sql 迁移" }, 503, cors);
    }
    const body = await parseJsonBody(request, 131072);
    const rawItems = Array.isArray(body.items) ? body.items : null;
    if (!rawItems || !rawItems.length) {
      return json({ ok: false, code: "BATCH_EMPTY", error: "请至少勾选 1 条待导入候选信号" }, 400, cors);
    }
    if (rawItems.length > 25) {
      return json({ ok: false, code: "BATCH_LIMIT_EXCEEDED", error: "单次批量导入上限为 25 条，请分批提交" }, 400, cors);
    }

    const defaultPlatform = String(body.source_platform || "facebook").trim().toLowerCase();
    if (!VALID_SIGNAL_PLATFORMS.has(defaultPlatform)) {
      return json({ ok: false, code: "INVALID_PLATFORM", error: "不支持的默认来源平台枚举" }, 400, cors);
    }
    const defaultAcqMode = String(body.acquisition_mode || "manual_discovery").trim().toLowerCase();
    if (!VALID_ACQ_MODES.has(defaultAcqMode)) {
      return json({ ok: false, code: "INVALID_ACQ_MODE", error: "不支持的默认获客方式枚举" }, 400, cors);
    }

    const watchlistId = String(body.watchlist_id || "").trim();
    if (watchlistId) {
      const wl = await env.DB
        .prepare("SELECT id FROM competitor_watchlists WHERE id = ? AND org_id = ?")
        .bind(watchlistId, ctx.orgId)
        .first();
      if (!wl) {
        return json({ ok: false, code: "WATCHLIST_NOT_FOUND", error: "关联的同行观察对象不存在或不属于当前组织空间" }, 404, cors);
      }
    }
    const taskId = String(body.task_id || "").trim();
    if (taskId) {
      const tRow = await env.DB
        .prepare("SELECT id FROM discovery_tasks WHERE id = ? AND org_id = ?")
        .bind(taskId, ctx.orgId)
        .first();
      if (!tRow) {
        return json({ ok: false, code: "TASK_NOT_FOUND", error: "关联的发现任务不存在或不属于当前组织空间" }, 404, cors);
      }
    }

    const idemKey = String(request.headers.get("X-Idempotency-Key") || body.idem_key || "").trim().slice(0, 128);
    const canonicalPayload = {
      source_platform: defaultPlatform,
      acquisition_mode: defaultAcqMode,
      watchlist_id: watchlistId,
      task_id: taskId,
      items: rawItems.map((it) => ({
        source_platform: String((it && it.source_platform) || defaultPlatform).trim().toLowerCase(),
        acquisition_mode: String((it && it.acquisition_mode) || defaultAcqMode).trim().toLowerCase(),
        external_id: String((it && it.external_id) || "").trim(),
        observed_text: String((it && it.observed_text) || ""),
        demand_summary: String((it && it.demand_summary) || ""),
        source_url: String((it && it.source_url) || "").trim(),
        published_at: it && it.published_at ? String(it.published_at).trim() : null,
        language: String((it && it.language) || "").trim(),
        country_en: String((it && it.country_en) || "").trim(),
        product_line: String((it && it.product_line) || "").trim(),
        company_name: String((it && it.company_name) || "").trim(),
        buyer_role: String((it && it.buyer_role) || "unknown").trim(),
        contact_name: String((it && it.contact_name) || "").trim(),
        contact_channel: String((it && it.contact_channel) || "").trim(),
        signal_tier: String((it && it.signal_tier) || "potential_demand").trim(),
      })),
    };
    const requestSha256 = await sha256Hex(JSON.stringify(canonicalPayload));

    if (idemKey) {
      const prevBatch = await env.DB
        .prepare("SELECT * FROM signal_import_batches WHERE org_id = ? AND actor_id = ? AND idem_key = ? LIMIT 1")
        .bind(ctx.orgId, auth.actor.id, idemKey)
        .first();
      if (prevBatch) {
        if (prevBatch.request_sha256 !== requestSha256) {
          return json(
            {
              ok: false,
              code: "IDEMPOTENCY_PAYLOAD_MISMATCH",
              error: "同一幂等键已被用于不同的批量导入载荷，已拦截防误覆盖",
            },
            409,
            cors
          );
        }
        const cached = safeJsonParse(prevBatch.result_json, {});
        return json({ ...cached, ok: true, batch_id: prevBatch.id, replayed: true }, 200, cors);
      }
    }

    // Load org-scoped existing fingerprints, external_ids, contacts & opt-out sets strictly within ctx.orgId
    const [existingSigsRes, blockedCompaniesRes, blockedContactsRes] = await Promise.all([
      env.DB
        .prepare(
          `SELECT id, source_platform, external_id, content_fingerprint, contact_channel, company_name, opt_out_locked
           FROM demand_signals
           WHERE org_id = ?`
        )
        .bind(ctx.orgId)
        .all(),
      env.DB
        .prepare(
          `SELECT id, norm_name
           FROM companies
           WHERE org_id = ? AND deleted_at IS NULL AND (opt_out_status != 'none' OR compliance_status = 'blocked')`
        )
        .bind(ctx.orgId)
        .all(),
      env.DB
        .prepare(
          `SELECT cc.email, cc.phone_e164
           FROM company_contacts cc
           JOIN companies c ON c.id = cc.company_id
           WHERE c.org_id = ? AND (c.opt_out_status != 'none' OR c.compliance_status = 'blocked' OR cc.opt_out_flag = 1)`
        )
        .bind(ctx.orgId)
        .all(),
    ]);

    const extMap = new Map(); // `${plat}|${ext}` -> signalId
    const fpMap = new Map(); // `${plat}|${fp}` -> signalId
    const contactSignalsMap = new Map(); // normalizedContactKey -> Set(signalIds)
    const optOutContactSet = new Set();
    const optOutNormCompanySet = new Set();

    for (const s of existingSigsRes.results || []) {
      const p = String(s.source_platform || "").toLowerCase();
      if (s.external_id) extMap.set(`${p}|${s.external_id}`, s.id);
      if (s.content_fingerprint) fpMap.set(`${p}|${s.content_fingerprint}`, s.id);
      const ck = normalizeContactKey(s.contact_channel);
      if (ck) {
        if (!contactSignalsMap.has(ck)) contactSignalsMap.set(ck, new Set());
        contactSignalsMap.get(ck).add(s.id);
        if (Number(s.opt_out_locked || 0) === 1) optOutContactSet.add(ck);
      }
      if (Number(s.opt_out_locked || 0) === 1 && s.company_name) {
        const nm = normalizeCompanyName(s.company_name);
        if (nm) optOutNormCompanySet.add(nm);
      }
    }
    for (const c of blockedCompaniesRes.results || []) {
      if (c.norm_name) optOutNormCompanySet.add(c.norm_name);
    }
    for (const cc of blockedContactsRes.results || []) {
      if (cc.email) optOutContactSet.add(normalizeContactKey(cc.email));
      if (cc.phone_e164) optOutContactSet.add(normalizeContactKey(cc.phone_e164));
    }

    const batchId = randomId("imp");
    const now = nowIso();
    const results = [];
    const plannedInserts = []; // { resultIndex, signalId, stmt }

    for (let i = 0; i < rawItems.length; i++) {
      const raw = rawItems[i] && typeof rawItems[i] === "object" ? rawItems[i] : null;
      if (!raw) {
        results.push({ index: i, status: "invalid", reason: "INVALID_ITEM_OBJECT" });
        continue;
      }
      const rawObserved = String(raw.observed_text || "");
      const rawSummary = String(raw.demand_summary || rawObserved || "");
      if (rawObserved.length > 2000 || rawSummary.length > 2000) {
        results.push({ index: i, status: "invalid", reason: "ITEM_TEXT_TOO_LONG", detail: "单条文本上限 2000 字符" });
        continue;
      }
      const plat = String(raw.source_platform || defaultPlatform).trim().toLowerCase();
      const acqMode = String(raw.acquisition_mode || defaultAcqMode).trim().toLowerCase();
      if (!VALID_SIGNAL_PLATFORMS.has(plat)) {
        results.push({ index: i, status: "invalid", reason: "INVALID_PLATFORM" });
        continue;
      }
      if (!VALID_ACQ_MODES.has(acqMode)) {
        results.push({ index: i, status: "invalid", reason: "INVALID_ACQ_MODE" });
        continue;
      }
      const rawUrl = String(raw.source_url || "").trim();
      const sourceUrl = sanitizeSafeHttpUrl(rawUrl, 500);
      if (rawUrl && !sourceUrl) {
        results.push({ index: i, status: "invalid", reason: "INVALID_SOURCE_URL" });
        continue;
      }

      const observedClean = neutralizeFormulaInjection(sanitizePureText(rawObserved || rawSummary, 2000));
      const summaryClean = neutralizeFormulaInjection(sanitizePureText(rawSummary || rawObserved, 2000));
      if (summaryClean.length < 5) {
        results.push({ index: i, status: "invalid", reason: "SUMMARY_TOO_SHORT", detail: "需求摘要至少 5 个有效字符" });
        continue;
      }

      const externalId = sanitizePureText(raw.external_id || "", 120);
      const countryEn = sanitizePureText(raw.country_en || "", 80);
      const productLine = sanitizePureText(raw.product_line || "", 80);
      const companyName = neutralizeFormulaInjection(sanitizePureText(raw.company_name || "", 120));
      const contactName = neutralizeFormulaInjection(sanitizePureText(raw.contact_name || "", 100));
      const contactChannel = neutralizeFormulaInjection(sanitizePureText(raw.contact_channel || "", 160), { allowPhonePlus: true });
      const buyerRole = VALID_BUYER_ROLES.has(raw.buyer_role) ? raw.buyer_role : "unknown";
      const signalTier = VALID_SIGNAL_TIERS.has(raw.signal_tier) ? raw.signal_tier : "potential_demand";
      const readiness = VALID_READINESS.has(raw.fulfillment_readiness) ? raw.fulfillment_readiness : "needs_confirmation";
      const publishedAt = raw.published_at ? sanitizePureText(raw.published_at, 64) : null;
      const lang = sanitizePureText(raw.language || "", 32);

      // S05: Hard opt-out / compliance block check (both contact & company!)
      const contactKey = normalizeContactKey(contactChannel);
      const normCompany = companyName ? normalizeCompanyName(companyName) : "";
      if ((contactKey && optOutContactSet.has(contactKey)) || (normCompany && optOutNormCompanySet.has(normCompany))) {
        results.push({
          index: i,
          status: "blocked_opt_out",
          reason: "OPT_OUT_OR_COMPLIANCE_BLOCKED",
          detail: "该联系方式或企业在本组织空间处于退订/合规阻断锁定状态，已拦截导入",
        });
        continue;
      }

      const fingerprint = await computeContentFingerprint(plat, observedClean || summaryClean);
      const extKey = externalId ? `${plat}|${externalId}` : "";
      const fpKey = fingerprint ? `${plat}|${fingerprint}` : "";

      if (extKey && extMap.has(extKey)) {
        results.push({
          index: i,
          status: "duplicate",
          duplicate_reason: "same_external_id",
          existing_signal_id: extMap.get(extKey),
        });
        continue;
      }
      if (fpKey && fpMap.has(fpKey)) {
        results.push({
          index: i,
          status: "duplicate",
          duplicate_reason: "same_content_fingerprint",
          existing_signal_id: fpMap.get(fpKey),
        });
        continue;
      }

      // Same-contact-different-need collision hint (STILL inserted, NEVER silently discarded!)
      let collisionHint = null;
      if (contactKey && contactSignalsMap.has(contactKey)) {
        collisionHint = {
          kind: "same_contact_different_need",
          existing_signal_ids: Array.from(contactSignalsMap.get(contactKey)).slice(0, 5),
        };
      }

      const { judgmentTags, missingInfo } = buildExplainableJudgment({
        demandSummary: summaryClean,
        countryEn,
        productLine,
        buyerRole,
        publishedAt,
        contactChannel,
        sourceUrl,
      });

      const sigId = randomId("sig");
      if (extKey) extMap.set(extKey, sigId);
      if (fpKey) fpMap.set(fpKey, sigId);
      if (contactKey) {
        if (!contactSignalsMap.has(contactKey)) contactSignalsMap.set(contactKey, new Set());
        contactSignalsMap.get(contactKey).add(sigId);
      }

      const resultIdx = results.length;
      results.push({
        index: i,
        status: "inserted",
        signal_id: sigId,
        audit_status: "pending_verify",
        contact_result: "to_contact",
        content_fingerprint: fingerprint,
        ...(collisionHint ? { collision_hint: collisionHint } : {}),
      });

      const stmt = env.DB
        .prepare(
          `INSERT INTO demand_signals (
             id, org_id, task_id, watchlist_id, source_platform, acquisition_mode, signal_tier,
             source_url, external_id, content_fingerprint, observed_text, import_batch_id,
             published_at, discovered_at, language, country_en, product_line, fulfillment_readiness,
             company_name, buyer_role, contact_name, contact_channel, demand_summary,
             usage_license_scope, ai_inferred_fields_json, judgment_tags_json, missing_info_json,
             audit_status, contact_result, opt_out_locked, opt_out_at, idem_key,
             referrer_employee_id, linked_company_id, created_by, created_at, updated_at
           )
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_verify', 'to_contact', 0, NULL, '', ?, '', ?, ?, ?
           WHERE EXISTS (
             SELECT 1 FROM signal_import_batches WHERE id = ? AND org_id = ?
           )
           AND NOT EXISTS (
             SELECT 1 FROM demand_signals
             WHERE org_id = ? AND source_platform = ?
               AND ((? != '' AND external_id = ?) OR (? != '' AND content_fingerprint = ?))
           )`
        )
        .bind(
          sigId,
          ctx.orgId,
          taskId,
          watchlistId,
          plat,
          acqMode,
          signalTier,
          sourceUrl,
          externalId,
          fingerprint,
          observedClean,
          batchId,
          publishedAt,
          now,
          lang,
          countryEn,
          productLine,
          readiness,
          companyName,
          buyerRole,
          contactName,
          contactChannel,
          summaryClean,
          "manual_paste_review_only",
          JSON.stringify(raw.inferred && typeof raw.inferred === "object" ? raw.inferred : {}),
          JSON.stringify(judgmentTags),
          JSON.stringify(missingInfo),
          isPartnerRole(ctx) ? auth.actor.id : "",
          auth.actor.id,
          now,
          now,
          batchId,
          ctx.orgId,
          ctx.orgId,
          plat,
          externalId,
          externalId,
          fingerprint,
          fingerprint
        );

      plannedInserts.push({ resultIndex: resultIdx, signalId: sigId, stmt });
    }

    const computeSummaryPayload = () => {
      const counts = {
        total: rawItems.length,
        inserted: 0,
        duplicate: 0,
        blocked_opt_out: 0,
        invalid: 0,
        collision_hints: 0,
      };
      for (const r of results) {
        if (r.status === "inserted") {
          counts.inserted += 1;
          if (r.collision_hint) counts.collision_hints += 1;
        } else if (r.status === "duplicate") counts.duplicate += 1;
        else if (r.status === "blocked_opt_out") counts.blocked_opt_out += 1;
        else if (r.status === "invalid") counts.invalid += 1;
      }
      return {
        batch_id: batchId,
        org_id: ctx.orgId,
        source_platform: defaultPlatform,
        watchlist_id: watchlistId || null,
        task_id: taskId || null,
        counts,
        results,
        sideEffectsGuarantee: {
          auditStatusAssigned: "pending_verify",
          autoDispatched: false,
          effortMutated: false,
        },
      };
    };

    const initialPayload = computeSummaryPayload();
    const batchInsertStmt = env.DB
      .prepare(
        `INSERT INTO signal_import_batches (
           id, org_id, actor_id, idem_key, request_sha256, source_platform,
           watchlist_id, task_id, total_count, inserted_count, duplicate_count,
           blocked_opt_out_count, invalid_count, collision_hint_count, result_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        batchId,
        ctx.orgId,
        auth.actor.id,
        idemKey,
        requestSha256,
        defaultPlatform,
        watchlistId,
        taskId,
        initialPayload.counts.total,
        initialPayload.counts.inserted,
        initialPayload.counts.duplicate,
        initialPayload.counts.blocked_opt_out,
        initialPayload.counts.invalid,
        initialPayload.counts.collision_hints,
        JSON.stringify(initialPayload),
        now
      );

    let batchRes;
    try {
      batchRes = await executeAtomicBatch(env.DB, [batchInsertStmt, ...plannedInserts.map((p) => p.stmt)]);
    } catch (err) {
      const msg = String((err && err.message) || err || "");
      if (idemKey && /UNIQUE/i.test(msg)) {
        const winner = await env.DB
          .prepare("SELECT * FROM signal_import_batches WHERE org_id = ? AND actor_id = ? AND idem_key = ? LIMIT 1")
          .bind(ctx.orgId, auth.actor.id, idemKey)
          .first();
        if (winner) {
          if (winner.request_sha256 !== requestSha256) {
            return json(
              { ok: false, code: "IDEMPOTENCY_PAYLOAD_MISMATCH", error: "并发幂等键冲突：载荷不一致，已拦截" },
              409,
              cors
            );
          }
          const cached = safeJsonParse(winner.result_json, {});
          return json({ ...cached, ok: true, batch_id: winner.id, replayed: true }, 200, cors);
        }
      }
      throw err;
    }

    // Reconcile any item that lost a concurrent non-idem content race (changes === 0)
    let raceAdjusted = false;
    for (let k = 0; k < plannedInserts.length; k++) {
      const changes = Number((batchRes[k + 1] && batchRes[k + 1].meta && batchRes[k + 1].meta.changes) || 0);
      if (changes !== 1) {
        raceAdjusted = true;
        const rIdx = plannedInserts[k].resultIndex;
        results[rIdx] = {
          index: results[rIdx].index,
          status: "duplicate",
          duplicate_reason: "concurrent_duplicate",
        };
      }
    }

    const finalPayload = raceAdjusted ? computeSummaryPayload() : initialPayload;
    if (raceAdjusted) {
      await env.DB
        .prepare(
          `UPDATE signal_import_batches
           SET inserted_count = ?, duplicate_count = ?, collision_hint_count = ?, result_json = ?
           WHERE id = ? AND org_id = ?`
        )
        .bind(
          finalPayload.counts.inserted,
          finalPayload.counts.duplicate,
          finalPayload.counts.collision_hints,
          JSON.stringify(finalPayload),
          batchId,
          ctx.orgId
        )
        .run();
    }

    await writeAuditLog(
      env.DB,
      auth.actor,
      "V31_SIGNALS_BATCH_IMPORT",
      "signal_import_batch",
      batchId,
      `org=${ctx.orgId} total=${finalPayload.counts.total} inserted=${finalPayload.counts.inserted} dup=${finalPayload.counts.duplicate} optOut=${finalPayload.counts.blocked_opt_out} invalid=${finalPayload.counts.invalid}`
    );

    return json({ ...finalPayload, ok: true, replayed: false }, 201, cors);
  }

  // Homepage Global Radar -> V3 Demand Signal Promotion (org_friesgo_main / independent_user)
  if (path === "/api/v3/acq/signals/from-radar" && method === "POST") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_RADAR_PROMOTE", error: "仅内部人员或独立空间所有者可将雷达情报转入线索池" }, 403, cors);
    }
    const body = await parseJsonBody(request, 16384);
    const radarId = sanitizePureText(body.radar_id || "", 120);
    const title = neutralizeFormulaInjection(sanitizePureText(body.title || body.titleCn || "", 500));
    if (radarId.length < 2 || title.length < 3) {
      return json({ ok: false, code: "RADAR_ITEM_REQUIRED", error: "缺少雷达情报编号 radar_id 或标题 title" }, 400, cors);
    }

    const existing = await env.DB
      .prepare("SELECT * FROM demand_signals WHERE org_id = ? AND external_id = ? LIMIT 1")
      .bind(ctx.orgId, radarId)
      .first();
    if (existing) {
      return json(
        {
          ok: true,
          alreadyPromoted: true,
          signal: {
            id: existing.id,
            org_id: existing.org_id,
            external_id: existing.external_id,
            source_platform: existing.source_platform,
            audit_status: existing.audit_status,
            contact_result: existing.contact_result,
          },
        },
        200,
        cors
      );
    }

    const cat = String(body.cat || "").trim().toLowerCase();
    const sourcePlatform =
      cat === "award" || cat === "loan" ? "worldbank" : cat === "weather" ? "gdacs" : cat === "news" ? "news" : "other";
    const signalTier = cat === "award" || cat === "loan" ? "verified_opportunity" : "market_event";
    const countryEn = sanitizePureText(body.country || body.country_en || "", 80);
    const products = sanitizePureText(body.products || body.product_line || "", 120);
    const companyName = neutralizeFormulaInjection(sanitizePureText(body.contractor || body.entity || "", 120));
    const contactChannel = neutralizeFormulaInjection(sanitizePureText(body.contact_email || "", 160));
    const sourceUrl = sanitizeSafeHttpUrl(body.source_url || body.url || "", 500);
    const publishedAt = body.published_at ? sanitizePureText(body.published_at, 64) : null;
    const summaryParts = [title];
    if (companyName) summaryParts.push(`主体: ${companyName}`);
    if (products) summaryParts.push(`建议品类: ${products}`);
    if (body.contract_price) summaryParts.push(`合同额: ${sanitizePureText(body.contract_price, 60)}`);
    if (body.deadline) summaryParts.push(`截标日: ${sanitizePureText(body.deadline, 40)}`);
    const demandSummary = neutralizeFormulaInjection(summaryParts.join(" ｜ ").slice(0, 2000));

    // Map product text to standard product_line key if unmistakable
    const prodLow = products.toLowerCase();
    const productLine =
      /阀|valve/.test(prodLow) ? "valves"
      : /pe|hdpe|管/.test(prodLow) ? "pe_pipes"
      : /电缆|cable|xlpe/.test(prodLow) ? "cables"
      : /钢构|钢结构|steel/.test(prodLow) ? "steel_structure"
      : products.slice(0, 80);

    const { judgmentTags, missingInfo } = buildExplainableJudgment({
      demandSummary,
      countryEn,
      productLine,
      buyerRole: cat === "award" ? "epc" : "owner",
      publishedAt,
      contactChannel,
      sourceUrl,
    });

    const id = randomId("sig");
    const now = nowIso();
    const hasV5 = await hasV5SocialSchema(env.DB);
    const fp = hasV5 ? await computeContentFingerprint(sourcePlatform, demandSummary) : "";

    if (hasV5) {
      await env.DB
        .prepare(
          `INSERT INTO demand_signals (
             id, org_id, task_id, watchlist_id, source_platform, acquisition_mode, signal_tier,
             source_url, external_id, content_fingerprint, observed_text, import_batch_id,
             published_at, discovered_at, language, country_en, product_line, fulfillment_readiness,
             company_name, buyer_role, contact_name, contact_channel, demand_summary,
             usage_license_scope, ai_inferred_fields_json, judgment_tags_json, missing_info_json,
             audit_status, contact_result, opt_out_locked, opt_out_at, idem_key,
             referrer_employee_id, linked_company_id, created_by, created_at, updated_at
           ) VALUES (?, ?, '', '', ?, 'radar_signal', ?, ?, ?, ?, ?, '', ?, ?, 'en', ?, ?, 'needs_confirmation', ?, ?, '', ?, ?, 'public_radar_feed', '{}', ?, ?, 'pending_verify', 'to_contact', 0, NULL, '', '', '', ?, ?, ?)`
        )
        .bind(
          id, ctx.orgId, sourcePlatform, signalTier, sourceUrl, radarId, fp, title,
          publishedAt, now, countryEn, productLine, companyName, cat === "award" ? "epc" : "owner",
          contactChannel, demandSummary, JSON.stringify(judgmentTags), JSON.stringify(missingInfo),
          auth.actor.id, now, now
        )
        .run();
    } else {
      await env.DB
        .prepare(
          `INSERT INTO demand_signals (
             id, org_id, task_id, source_platform, acquisition_mode, signal_tier,
             source_url, external_id, published_at, discovered_at, language, country_en,
             product_line, fulfillment_readiness, company_name, buyer_role, contact_name,
             contact_channel, demand_summary, usage_license_scope, ai_inferred_fields_json,
             judgment_tags_json, missing_info_json, audit_status, contact_result,
             opt_out_locked, opt_out_at, idem_key, referrer_employee_id, linked_company_id,
             created_by, created_at, updated_at
           ) VALUES (?, ?, '', ?, 'radar_signal', ?, ?, ?, ?, ?, 'en', ?, ?, 'needs_confirmation', ?, ?, '', ?, ?, 'public_radar_feed', '{}', ?, ?, 'pending_verify', 'to_contact', 0, NULL, '', '', '', ?, ?, ?)`
        )
        .bind(
          id, ctx.orgId, sourcePlatform, signalTier, sourceUrl, radarId,
          publishedAt, now, countryEn, productLine, companyName, cat === "award" ? "epc" : "owner",
          contactChannel, demandSummary, JSON.stringify(judgmentTags), JSON.stringify(missingInfo),
          auth.actor.id, now, now
        )
        .run();
    }

    await writeAuditLog(env.DB, auth.actor, "V31_RADAR_PROMOTED", "demand_signal", id, `org=${ctx.orgId} radar_id=${radarId}`);
    return json(
      {
        ok: true,
        alreadyPromoted: false,
        signal: {
          id,
          org_id: ctx.orgId,
          external_id: radarId,
          source_platform: sourcePlatform,
          acquisition_mode: "radar_signal",
          signal_tier: signalTier,
          audit_status: "pending_verify",
          contact_result: "to_contact",
          country_en: countryEn,
          product_line: productLine,
          demand_summary: demandSummary,
        },
      },
      201,
      cors
    );
  }

  // =========================================================================
  // 7. Social Demand Signals: Intake, Explainable Triage, Audit, Draft vs Manual Send (ACQ04-09)
  // =========================================================================
  if (path === "/api/v3/acq/signals" && method === "GET") {
    const plat = String(url.searchParams.get("platform") || "").trim().toLowerCase();
    const auditStatus = String(url.searchParams.get("audit_status") || "").trim();
    const contactResult = String(url.searchParams.get("contact_result") || "").trim();
    const rawLimit = url.searchParams.get("limit");
    const rawCursor = url.searchParams.get("cursor");
    const rawAsOf = url.searchParams.get("as_of");
    const useCursorPagination = rawLimit !== null || rawCursor !== null || rawAsOf !== null;
    const limit = useCursorPagination ? Math.max(1, Math.min(100, Number(rawLimit || 50) || 50)) : 200;
    const asOf = String(rawAsOf || nowIso()).trim();
    const decodedCursor = rawCursor ? decodeKeysetCursor(rawCursor) : null;
    if (rawCursor && !decodedCursor) {
      return json({ ok: false, code: "INVALID_CURSOR", error: "非法的翻页游标参数 cursor" }, 400, cors);
    }

    // V21-N02: Permission filter strictly BEFORE total count & cursor slice (partners NEVER see org-wide total!)
    let whereSql = "WHERE org_id = ? AND created_at <= ?";
    const baseBinds = [ctx.orgId, asOf];
    if (isPartnerRole(ctx)) {
      whereSql += " AND (created_by = ? OR referrer_employee_id = ? OR id IN (SELECT signal_id FROM lead_assignments WHERE org_id = ? AND primary_assignee_id = ? AND assignment_status IN ('pending_accept','accepted') AND signal_id != ''))";
      baseBinds.push(auth.actor.id, auth.actor.id, ctx.orgId, auth.actor.id);
    }
    if (plat) {
      whereSql += " AND source_platform = ?";
      baseBinds.push(plat);
    }
    if (auditStatus) {
      whereSql += " AND audit_status = ?";
      baseBinds.push(auditStatus);
    }
    if (contactResult) {
      whereSql += " AND contact_result = ?";
      baseBinds.push(contactResult);
    }

    let pageSql = `SELECT * FROM demand_signals ${whereSql}`;
    const pageBinds = [...baseBinds];
    if (decodedCursor) {
      pageSql += " AND (created_at < ? OR (created_at = ? AND id < ?))";
      pageBinds.push(decodedCursor.created_at, decodedCursor.created_at, decodedCursor.id);
    }
    pageSql += ` ORDER BY created_at DESC, id DESC LIMIT ${limit + 1}`;

    const [countRow, res] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS cnt FROM demand_signals ${whereSql}`).bind(...baseBinds).first(),
      env.DB.prepare(pageSql).bind(...pageBinds).all(),
    ]);

    const rawRows = res.results || [];
    const hasMore = rawRows.length > limit;
    const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;
    const lastRow = pageRows.length ? pageRows[pageRows.length - 1] : null;
    const nextCursor = hasMore && lastRow ? encodeKeysetCursor(lastRow.created_at, lastRow.id) : null;
    const total = Number((countRow && countRow.cnt) || 0);

    return json(
      {
        ok: true,
        signals: pageRows.map((r) => ({
          ...r,
          judgment_tags: safeJsonParse(r.judgment_tags_json, {}),
          missing_info: safeJsonParse(r.missing_info_json, []),
          ai_inferred_fields: safeJsonParse(r.ai_inferred_fields_json, {}),
        })),
        pagination: {
          mode: "insert_bounded_as_of_cursor",
          as_of: asOf,
          limit,
          total,
          has_more: hasMore,
          next_cursor: nextCursor,
          semantics_note: "新增上界稳定翻页视图（隔离翻页期间新插入项；编辑或删除可能影响当前页展示，可点刷新获取最新状态）",
        },
      },
      200,
      cors
    );
  }

  if (path === "/api/v3/acq/signals" && method === "POST") {
    const body = await parseJsonBody(request, 32768);
    const idemKey = String(request.headers.get("X-Idempotency-Key") || body.idem_key || "").trim();

    const idemRes = await runIdempotentOperation(env.DB, {
      orgId: ctx.orgId,
      actorId: auth.actor.id,
      scope: "v3_signal_create",
      targetId: "",
      idemKey,
      requestBody: body,
      executor: async ({ idemKey: activeIdemKey }) => {
        // S08 Defense-in-depth: if an out-of-band crash left a committed signal row with same (org_id, created_by, idem_key), return it cleanly!
        if (activeIdemKey) {
          const existingByIdem = await env.DB
            .prepare("SELECT * FROM demand_signals WHERE org_id = ? AND created_by = ? AND idem_key = ? LIMIT 1")
            .bind(ctx.orgId, auth.actor.id, activeIdemKey)
            .first();
          if (existingByIdem) {
            return {
              status: 201,
              body: {
                ok: true,
                signal: {
                  id: existingByIdem.id,
                  org_id: existingByIdem.org_id,
                  source_platform: existingByIdem.source_platform,
                  acquisition_mode: existingByIdem.acquisition_mode,
                  signal_tier: existingByIdem.signal_tier,
                  published_at: existingByIdem.published_at,
                  audit_status: existingByIdem.audit_status,
                  contact_result: existingByIdem.contact_result,
                  judgment_tags: safeJsonParse(existingByIdem.judgment_tags_json, {}),
                  missing_info: safeJsonParse(existingByIdem.missing_info_json, []),
                  duplicateHints: [],
                },
              },
              commitStmts: [],
            };
          }
        }

        const sourcePlatform = String(body.source_platform || "facebook").trim().toLowerCase();
        const acqMode = String(body.acquisition_mode || "manual_discovery").trim().toLowerCase();
        const signalTier = VALID_SIGNAL_TIERS.has(body.signal_tier) ? body.signal_tier : "potential_demand";
        const demandSummary = String(body.demand_summary || "").trim();
        if (!VALID_SIGNAL_PLATFORMS.has(sourcePlatform)) {
          return { status: 400, body: { ok: false, code: "INVALID_PLATFORM", error: "不支持的来源平台枚举" } };
        }
        if (!VALID_ACQ_MODES.has(acqMode)) {
          return { status: 400, body: { ok: false, code: "INVALID_ACQ_MODE", error: "不支持的获客方式枚举" } };
        }
        if (demandSummary.length < 5) {
          return { status: 400, body: { ok: false, code: "SUMMARY_REQUIRED", error: "请填写需求摘要（至少 5 个字符）" } };
        }

        const taskId = String(body.task_id || "").trim();
        if (taskId) {
          const taskRow = await env.DB.prepare("SELECT id FROM discovery_tasks WHERE id = ? AND org_id = ?").bind(taskId, ctx.orgId).first();
          if (!taskRow) {
            return { status: 404, body: { ok: false, code: "TASK_NOT_FOUND", error: "关联的发现任务不存在或不属于当前组织空间" } };
          }
        }

        const externalId = String(body.external_id || "").trim().slice(0, 120);
        const sourceUrl = String(body.source_url || "").trim().slice(0, 500);
        const publishedAt = body.published_at ? String(body.published_at).trim() : null; // ACQ04: unknown stays NULL!
        const countryEn = String(body.country_en || "").trim().slice(0, 80);
        const productLine = String(body.product_line || "").trim().slice(0, 80);
        const companyName = String(body.company_name || "").trim().slice(0, 120);
        const buyerRole = VALID_BUYER_ROLES.has(body.buyer_role) ? body.buyer_role : "unknown";
        const contactChannel = String(body.contact_channel || "").trim().slice(0, 160);
        const readiness = VALID_READINESS.has(body.fulfillment_readiness) ? body.fulfillment_readiness : "needs_confirmation";
        const linkedCompanyId = String(body.linked_company_id || "").trim();

        if (linkedCompanyId) {
          const cmp = await env.DB.prepare("SELECT id FROM companies WHERE id = ? AND org_id = ?").bind(linkedCompanyId, ctx.orgId).first();
          if (!cmp) {
            return { status: 404, body: { ok: false, code: "COMPANY_NOT_FOUND", error: "关联企业不属于当前组织空间" } };
          }
        }

        // Dedupe hint check within current org (ACQ06: preserve original touchpoint, detect same source/external_id)
        const duplicateHints = [];
        if (externalId) {
          const dupExt = await env.DB
            .prepare("SELECT id, audit_status, linked_project_id, linked_inquiry_id FROM demand_signals WHERE org_id = ? AND source_platform = ? AND external_id = ? LIMIT 3")
            .bind(ctx.orgId, sourcePlatform, externalId)
            .all();
          for (const d of dupExt.results || []) {
            duplicateHints.push({ kind: "same_source_external_id", signal_id: d.id, audit_status: d.audit_status });
          }
        }
        if (companyName) {
          const norm = normalizeCompanyName(companyName);
          if (norm) {
            const dupCmp = await env.DB
              .prepare("SELECT id, canonical_name FROM companies WHERE org_id = ? AND norm_name = ? AND deleted_at IS NULL LIMIT 3")
              .bind(ctx.orgId, norm)
              .all();
            for (const c of dupCmp.results || []) {
              // Blind dedupe for partners: never reveal existing internal company names!
              if (!isPartnerRole(ctx)) {
                duplicateHints.push({ kind: "existing_company", company_id: c.id, canonical_name: c.canonical_name });
              }
            }
          }
        }

        const { judgmentTags, missingInfo } = buildExplainableJudgment({
          demandSummary,
          countryEn,
          productLine,
          buyerRole,
          publishedAt,
          contactChannel,
          sourceUrl,
        });

        const now = nowIso();
        const id = randomId("sig");
        const insertStmt = env.DB
          .prepare(
            `INSERT INTO demand_signals (
               id, org_id, task_id, source_platform, acquisition_mode, signal_tier,
               source_url, external_id, published_at, discovered_at, language, country_en,
               product_line, fulfillment_readiness, company_name, buyer_role, contact_name,
               contact_channel, demand_summary, usage_license_scope, ai_inferred_fields_json,
               judgment_tags_json, missing_info_json, audit_status, contact_result,
               opt_out_locked, opt_out_at, idem_key,
               referrer_employee_id, linked_company_id, created_by, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_verify', 'to_contact', 0, NULL, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            id,
            ctx.orgId,
            taskId,
            sourcePlatform,
            acqMode,
            signalTier,
            sourceUrl,
            externalId,
            publishedAt,
            now,
            String(body.language || "").slice(0, 32),
            countryEn,
            productLine,
            readiness,
            companyName,
            buyerRole,
            String(body.contact_name || "").slice(0, 100),
            contactChannel,
            demandSummary,
            String(body.usage_license_scope || "manual_review_only").slice(0, 64),
            JSON.stringify(body.ai_inferred_fields && typeof body.ai_inferred_fields === "object" ? body.ai_inferred_fields : {}),
            JSON.stringify(judgmentTags),
            JSON.stringify(missingInfo),
            activeIdemKey || "",
            isPartnerRole(ctx) ? auth.actor.id : String(body.referrer_employee_id || "").trim(),
            linkedCompanyId,
            auth.actor.id,
            now,
            now
          );

        return {
          status: 201,
          body: {
            ok: true,
            signal: {
              id,
              org_id: ctx.orgId,
              source_platform: sourcePlatform,
              acquisition_mode: acqMode,
              signal_tier: signalTier,
              published_at: publishedAt,
              audit_status: "pending_verify",
              contact_result: "to_contact",
              judgment_tags: judgmentTags,
              missing_info: missingInfo,
              duplicateHints,
            },
          },
          commitStmts: [insertStmt],
        };
      },
    });
    return json({ ...idemRes.body, replayed: Boolean(idemRes.replayed) }, idemRes.status, cors);
  }

  // Signal Audit & Controlled Promotion (ACQ06: prevents duplicate dispatch of same demand)
  const sigAuditMatch = path.match(/^\/api\/v3\/acq\/signals\/([^/]+)\/audit$/);
  if (sigAuditMatch && method === "POST") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_SIGNAL_AUDIT", error: "仅内部人员或独立空间所有者可审核需求信号" }, 403, cors);
    }
    const signalId = decodeURIComponent(sigAuditMatch[1]);
    const sig = await env.DB.prepare("SELECT * FROM demand_signals WHERE id = ? AND org_id = ?").bind(signalId, ctx.orgId).first();
    if (!sig) return json({ ok: false, code: "SIGNAL_NOT_FOUND", error: "需求信号不存在" }, 404, cors);

    const body = await parseJsonBody(request, 16384);
    const nextAudit = String(body.audit_status || "verified_valid").trim();
    if (!VALID_AUDIT_STATUSES.has(nextAudit)) {
      return json({ ok: false, code: "INVALID_AUDIT_STATUS", error: "非法的审核状态" }, 400, cors);
    }
    const nextReadiness = VALID_READINESS.has(body.fulfillment_readiness) ? body.fulfillment_readiness : sig.fulfillment_readiness;
    const auditReason = String(body.audit_reason || "").trim().slice(0, 300);
    const promoteTo = String(body.promote_to || "").trim(); // '' | 'dev_lead' | 'valid_inquiry'
    const now = nowIso();

    let linkedProjectId = String(body.linked_project_id || sig.linked_project_id || "").trim();
    if (linkedProjectId) {
      const prj = await env.DB.prepare("SELECT id FROM projects WHERE id = ? AND org_id = ?").bind(linkedProjectId, ctx.orgId).first();
      if (!prj) return json({ ok: false, code: "PROJECT_NOT_FOUND", error: "关联项目不属于当前组织空间" }, 404, cors);
    }

    let linkedInquiryId = sig.linked_inquiry_id || "";
    let createdAssignmentId = "";
    let duplicateDispatchPrevented = false;

    const stmts = [
      env.DB
        .prepare(
          `UPDATE demand_signals
           SET audit_status = ?, audit_reason = ?, fulfillment_readiness = ?, last_verified_at = ?, linked_project_id = ?, updated_at = ?
           WHERE id = ? AND org_id = ?`
        )
        .bind(nextAudit, auditReason, nextReadiness, now, linkedProjectId, now, signalId, ctx.orgId),
    ];

    if ((nextAudit === "verified_valid" || nextAudit === "approved") && (promoteTo === "dev_lead" || promoteTo === "valid_inquiry")) {
      // ACQ06: Check if same demand signal OR same (platform, external_id) already has an active dispatch!
      let dupAsg = await env.DB
        .prepare(
          `SELECT id FROM lead_assignments
           WHERE org_id = ? AND signal_id = ? AND assignment_status NOT IN ('rejected','reclaimed')
           LIMIT 1`
        )
        .bind(ctx.orgId, signalId)
        .first();
      if (!dupAsg && sig.external_id) {
        dupAsg = await env.DB
          .prepare(
            `SELECT a.id FROM lead_assignments a
             JOIN demand_signals s ON s.id = a.signal_id
             WHERE a.org_id = ? AND s.org_id = ? AND s.source_platform = ? AND s.external_id = ?
               AND a.assignment_status NOT IN ('rejected','reclaimed')
             LIMIT 1`
          )
          .bind(ctx.orgId, ctx.orgId, sig.source_platform, sig.external_id)
          .first();
      }

      if (dupAsg) {
        duplicateDispatchPrevented = true;
      } else {
        if (promoteTo === "valid_inquiry" && !linkedInquiryId) {
          linkedInquiryId = randomId("inq");
          const ymd = now.slice(0, 10).replace(/-/g, "");
          const inqNo = `FG-INQ-${ymd}-${randomHex(3).toUpperCase()}`;
          stmts.push(
            env.DB
              .prepare(
                `INSERT INTO inquiries (
                   id, org_id, inquiry_no, company_id, project_id, source_signal_id,
                   source_platform, acquisition_mode, country_en, product_line, summary,
                   contact_channel, referrer_employee_id, status, created_by, created_at, updated_at
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`
              )
              .bind(
                linkedInquiryId,
                ctx.orgId,
                inqNo,
                sig.linked_company_id || "",
                linkedProjectId,
                signalId,
                sig.source_platform,
                sig.acquisition_mode,
                sig.country_en,
                sig.product_line,
                sig.demand_summary,
                sig.contact_channel,
                sig.referrer_employee_id || "",
                auth.actor.id,
                now,
                now
              )
          );
          stmts.push(
            env.DB
              .prepare("UPDATE demand_signals SET linked_inquiry_id = ?, contact_result = 'converted_inquiry', updated_at = ? WHERE id = ? AND org_id = ?")
              .bind(linkedInquiryId, now, signalId, ctx.orgId)
          );
        }

        createdAssignmentId = randomId("asg");
        const opId = randomId("op");
        stmts.push(
          env.DB
            .prepare(
              `INSERT INTO lead_assignments (
                 id, org_id, company_id, project_id, inquiry_id, signal_id, lead_kind,
                 assignment_status, business_stage, source_contributor_id, assigned_by,
                 last_op_id, version, created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_dispatch', ?, ?, ?, ?, 1, ?, ?)`
            )
            .bind(
              createdAssignmentId,
              ctx.orgId,
              sig.linked_company_id || "",
              linkedProjectId,
              linkedInquiryId,
              signalId,
              promoteTo,
              promoteTo === "valid_inquiry" ? "inquired" : "to_contact",
              sig.referrer_employee_id || sig.created_by || "",
              auth.actor.id,
              opId,
              now,
              now
            )
        );
        stmts.push(
          env.DB
            .prepare(
              `INSERT INTO assignment_events (id, org_id, assignment_id, op_id, event_type, actor_id, reason, meta_json, created_at)
               VALUES (?, ?, ?, ?, 'created', ?, 'signal_audit_promoted', ?, ?)`
            )
            .bind(randomId("aev"), ctx.orgId, createdAssignmentId, opId, auth.actor.id, JSON.stringify({ signalId, promoteTo }), now)
        );
      }
    }

    await executeAtomicBatch(env.DB, stmts);
    await writeAuditLog(env.DB, auth.actor, "V3_SIGNAL_AUDITED", "demand_signal", signalId, `status=${nextAudit} promote=${promoteTo} dupPrevented=${duplicateDispatchPrevented}`);
    return json(
      {
        ok: true,
        signal_id: signalId,
        audit_status: nextAudit,
        fulfillment_readiness: nextReadiness,
        linked_inquiry_id: linkedInquiryId || null,
        created_assignment_id: createdAssignmentId || null,
        duplicateDispatchPrevented,
      },
      200,
      cors
    );
  }

  // ACQ07 / S03 / S05: Generate editable reply draft ONLY from approved catalog facts; NEVER counts as outreach!
  const sigDraftMatch = path.match(/^\/api\/v3\/acq\/signals\/([^/]+)\/draft$/);
  if (sigDraftMatch && method === "POST") {
    const signalId = decodeURIComponent(sigDraftMatch[1]);
    const sig = await env.DB.prepare("SELECT * FROM demand_signals WHERE id = ? AND org_id = ?").bind(signalId, ctx.orgId).first();
    if (!sig || !(await canActorAccessSignal(env.DB, ctx, auth.actor.id, sig))) {
      return json({ ok: false, code: "SIGNAL_NOT_FOUND", error: "需求信号不存在或无权访问" }, 404, cors);
    }

    const optState = await checkSignalOptOutState(env.DB, ctx, sig);
    const optOutBlocked = optState.blocked;
    const companyOptOutStatus = optState.companyOptOutStatus;

    const activeAssign = await env.DB
      .prepare("SELECT primary_assignee_id, assignment_status FROM lead_assignments WHERE org_id = ? AND signal_id = ? AND assignment_status IN ('pending_accept','accepted') LIMIT 1")
      .bind(ctx.orgId, signalId)
      .first();

    // Fetch ONLY approved, non-expired direct_supply catalog facts for this product line (NEW01 + ACQ07 + V31-05 + V22-Q07)
    const now = nowIso();
    let approvedCat = null;
    if (sig.product_line) {
      approvedCat = await env.DB
        .prepare(
          `SELECT *
           FROM product_catalog_approvals
           WHERE org_id = ? AND LOWER(category_key) = LOWER(?) AND supply_status = 'direct_supply'
             AND approved_at IS NOT NULL AND (review_due_at IS NULL OR review_due_at > ?)
           LIMIT 1`
        )
        .bind(ctx.orgId, sig.product_line, now)
        .first();
    }

    const body = await parseJsonBody(request, 8192);
    const missing = safeJsonParse(sig.missing_info_json, []);
    const rfqGuideUrl = `rfq.html?src=${encodeURIComponent(sig.source_platform)}&sig=${encodeURIComponent(sig.id)}${ctx.membership && ctx.membership.partner_ref_code ? `&ref=${encodeURIComponent(ctx.membership.partner_ref_code)}` : ""}`;

    const built = buildFactGroundedMultiLangDraft({
      signal: sig,
      approvedCat,
      langRaw: body.lang,
      channelStyleRaw: body.channel_style,
      rfqGuideUrl,
      optOutBlocked,
    });

    // Increment ONLY draft_count — NEVER manual_sent_count or contact_result!
    await env.DB
      .prepare("UPDATE demand_signals SET draft_count = draft_count + 1, updated_at = ? WHERE id = ? AND org_id = ?")
      .bind(now, signalId, ctx.orgId)
      .run();

    return json(
      {
        ok: true,
        signal_id: signalId,
        optOutBlocked,
        companyOptOutStatus,
        alreadyFollowedBy: activeAssign ? activeAssign.primary_assignee_id : null,
        lang: built.lang,
        channel_style: built.channel_style,
        approvedCatalogUsed: built.approvedCatalogUsed,
        verifiedFactsIncluded: built.verifiedFactsIncluded,
        excludedCerts: built.excludedCerts || [],
        pendingReviewCerts: built.pendingReviewCerts || [],
        factsStale: Boolean(built.factsStale),
        factGroundingNotice: built.factGroundingNotice,
        missingInfoChecklist: missing,
        draftText: built.draftText,
        rfqGuideUrl,
        notice: "草稿生成仅记录辅助次数，不计入人工触达；请由人工审核后在原平台或经允许渠道亲自发送，再登记「已人工发送」。",
      },
      200,
      cors
    );
  }

  // ACQ07 / ACQ09 / S03 / S05: Strict separation of copied vs manual_sent vs replied vs opted_out vs convert_inquiry
  const sigActionMatch = path.match(/^\/api\/v3\/acq\/signals\/([^/]+)\/contact-action$/);
  if (sigActionMatch && method === "POST") {
    const signalId = decodeURIComponent(sigActionMatch[1]);
    const sig = await env.DB.prepare("SELECT * FROM demand_signals WHERE id = ? AND org_id = ?").bind(signalId, ctx.orgId).first();
    if (!sig || !(await canActorAccessSignal(env.DB, ctx, auth.actor.id, sig))) {
      return json({ ok: false, code: "SIGNAL_NOT_FOUND", error: "需求信号不存在或无权访问" }, 404, cors);
    }

    const body = await parseJsonBody(request, 16384);
    const action = String(body.action || "").trim();
    const now = nowIso();

    if (action === "opted_out") {
      const stmts = [
        env.DB
          .prepare(
            `UPDATE demand_signals
             SET contact_result = 'opted_out',
                 opt_out_locked = 1,
                 opt_out_at = COALESCE(opt_out_at, ?),
                 next_action = '已拒绝联系，停止开发',
                 updated_at = ?
             WHERE id = ? AND org_id = ?`
          )
          .bind(now, now, signalId, ctx.orgId),
      ];
      if (sig.linked_company_id) {
        stmts.push(
          env.DB
            .prepare("UPDATE companies SET opt_out_status = 'all_blocked', derived_contact_status = 'stopped', updated_at = ? WHERE id = ? AND org_id = ?")
            .bind(now, sig.linked_company_id, ctx.orgId)
        );
      }
      await executeAtomicBatch(env.DB, stmts);
      await writeAuditLog(env.DB, auth.actor, "V3_SIGNAL_OPT_OUT", "demand_signal", signalId, `org=${ctx.orgId} locked=1`);
      return json({ ok: true, action: "opted_out", signal_id: signalId, contact_result: "opted_out", opt_out_locked: 1 }, 200, cors);
    }

    // S05: Hard monotonic opt-out lock — NEVER allow ANY ordinary action (replied, manual_sent, need_specs, waiting_reply, paused, invalid, convert_inquiry, copied) to overwrite or bypass opt_out_locked!
    const optState = await checkSignalOptOutState(env.DB, ctx, sig);
    if (optState.blocked) {
      return json(
        {
          ok: false,
          code: "OPT_OUT_BLOCKED",
          error: "该信号或关联企业已处于退订/合规阻断锁定状态，禁止任何普通状态覆盖或继续触达（仅可由主管提供再授权凭证走审计解锁流程）",
        },
        409,
        cors
      );
    }

    if (action === "copied" || action === "opened_source") {
      await env.DB
        .prepare("UPDATE demand_signals SET copy_count = copy_count + 1, updated_at = ? WHERE id = ? AND org_id = ?")
        .bind(now, signalId, ctx.orgId)
        .run();
      return json(
        {
          ok: true,
          action,
          signal_id: signalId,
          copy_count: Number(sig.copy_count || 0) + 1,
          manual_sent_count: Number(sig.manual_sent_count || 0),
          contact_result: sig.contact_result,
          countedAsOutreach: false,
        },
        200,
        cors
      );
    }

    if (action === "manual_sent") {
      await env.DB
        .prepare(
          `UPDATE demand_signals
           SET manual_sent_count = manual_sent_count + 1,
               manual_sent_at = COALESCE(manual_sent_at, ?),
               contact_result = 'manual_sent',
               next_action = ?,
               next_action_due_at = ?,
               updated_at = ?
           WHERE id = ? AND org_id = ?`
        )
        .bind(
          now,
          String(body.next_action || "等待买方回复并跟进规格确认").slice(0, 200),
          body.next_action_due_at || addDaysIso(2),
          now,
          signalId,
          ctx.orgId
        )
        .run();
      return json(
        {
          ok: true,
          action: "manual_sent",
          signal_id: signalId,
          manual_sent_count: Number(sig.manual_sent_count || 0) + 1,
          contact_result: "manual_sent",
          countedAsOutreach: true,
        },
        200,
        cors
      );
    }

    if (action === "replied") {
      await env.DB
        .prepare(
          `UPDATE demand_signals
           SET contact_result = 'active_dialogue',
               replied_at = COALESCE(replied_at, ?),
               next_action = ?,
               next_action_due_at = ?,
               updated_at = ?
           WHERE id = ? AND org_id = ?`
        )
        .bind(
          now,
          String(body.next_action || "引导买方确认详细规格或提交正式询价").slice(0, 200),
          body.next_action_due_at || addDaysIso(1),
          now,
          signalId,
          ctx.orgId
        )
        .run();
      return json({ ok: true, action: "replied", signal_id: signalId, contact_result: "active_dialogue" }, 200, cors);
    }

    if (["need_specs", "waiting_reply", "paused", "invalid"].includes(action)) {
      await env.DB
        .prepare("UPDATE demand_signals SET contact_result = ?, next_action = ?, next_action_due_at = ?, updated_at = ? WHERE id = ? AND org_id = ?")
        .bind(action, String(body.next_action || "").slice(0, 200), body.next_action_due_at || sig.next_action_due_at, now, signalId, ctx.orgId)
        .run();
      return json({ ok: true, action, signal_id: signalId, contact_result: action }, 200, cors);
    }

    if (action === "convert_inquiry") {
      if (sig.linked_inquiry_id) {
        return json({ ok: true, signal_id: signalId, inquiry_id: sig.linked_inquiry_id, alreadyConverted: true }, 200, cors);
      }
      const inqId = randomId("inq");
      const ymd = now.slice(0, 10).replace(/-/g, "");
      const inqNo = `FG-INQ-${ymd}-${randomHex(3).toUpperCase()}`;
      // A3: Atomic CAS claim on demand_signals.linked_inquiry_id = '' followed by conditional INSERT into inquiries!
      const batchRes = await executeAtomicBatch(env.DB, [
        env.DB
          .prepare(
            `UPDATE demand_signals
             SET linked_inquiry_id = ?, contact_result = 'converted_inquiry', updated_at = ?
             WHERE id = ? AND org_id = ? AND linked_inquiry_id = '' AND opt_out_locked = 0`
          )
          .bind(inqId, now, signalId, ctx.orgId),
        env.DB
          .prepare(
            `INSERT INTO inquiries (
               id, org_id, inquiry_no, company_id, project_id, source_signal_id,
               source_platform, acquisition_mode, country_en, product_line, summary,
               specs_json, contact_channel, referrer_employee_id, primary_owner_id,
               status, created_by, created_at, updated_at
             )
             SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?
             WHERE EXISTS (
               SELECT 1 FROM demand_signals WHERE id = ? AND org_id = ? AND linked_inquiry_id = ?
             )`
          )
          .bind(
            inqId,
            ctx.orgId,
            inqNo,
            sig.linked_company_id || "",
            sig.linked_project_id || "",
            signalId,
            sig.source_platform,
            sig.acquisition_mode,
            sig.country_en,
            sig.product_line,
            String(body.summary || sig.demand_summary),
            JSON.stringify(body.specs || {}),
            sig.contact_channel,
            sig.referrer_employee_id || "",
            auth.actor.id,
            auth.actor.id,
            now,
            now,
            signalId,
            ctx.orgId,
            inqId
          ),
      ]);
      const claimed = Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes) || 0);
      if (claimed !== 1) {
        const latestSig = await env.DB
          .prepare("SELECT linked_inquiry_id, opt_out_locked FROM demand_signals WHERE id = ? AND org_id = ?")
          .bind(signalId, ctx.orgId)
          .first();
        if (latestSig && Number(latestSig.opt_out_locked || 0) === 1) {
          return json(
            {
              ok: false,
              code: "OPT_OUT_BLOCKED",
              error: "该信号已被并发退订锁定，无法转为正式询盘",
            },
            409,
            cors
          );
        }
        if (latestSig && latestSig.linked_inquiry_id) {
          return json(
            { ok: true, signal_id: signalId, inquiry_id: latestSig.linked_inquiry_id, alreadyConverted: true },
            200,
            cors
          );
        }
        return json({ ok: false, code: "SIGNAL_CONVERSION_CONFLICT", error: "信号状态已并发变更，请刷新后重试" }, 409, cors);
      }
      // V21-P06: Seamless signal -> inquiry continuity for all open/historical support requests on this signal
      let linkedSupportCount = 0;
      if (await hasV6CollabSchema(env.DB)) {
        const existingReqs = await env.DB
          .prepare("SELECT id, status, assignee_id, version FROM support_requests WHERE org_id = ? AND signal_id = ? AND inquiry_id = ''")
          .bind(ctx.orgId, signalId)
          .all();
        const reqRows = existingReqs.results || [];
        if (reqRows.length) {
          const backfillStmts = [
            env.DB
              .prepare("UPDATE support_requests SET inquiry_id = ?, updated_at = ? WHERE org_id = ? AND signal_id = ? AND inquiry_id = ''")
              .bind(inqId, now, ctx.orgId, signalId),
          ];
          for (const sr of reqRows) {
            backfillStmts.push(
              env.DB
                .prepare(
                  `INSERT INTO support_request_events (
                     id, org_id, request_id, event_type, actor_id, from_status, to_status,
                     from_assignee_id, to_assignee_id, public_comment, internal_comment, version_after, created_at
                   ) VALUES (?, ?, ?, 'linked_inquiry', ?, ?, ?, ?, ?, ?, '', ?, ?)`
                )
                .bind(
                  randomId("sre"),
                  ctx.orgId,
                  sr.id,
                  auth.actor.id,
                  sr.status,
                  sr.status,
                  sr.assignee_id || "",
                  sr.assignee_id || "",
                  `关联信号已转为正式询盘 ${inqNo}`,
                  Number(sr.version || 1),
                  now
                )
            );
          }
          await executeAtomicBatch(env.DB, backfillStmts);
          linkedSupportCount = reqRows.length;
        }
      }
      return json(
        { ok: true, action: "convert_inquiry", signal_id: signalId, inquiry_id: inqId, inquiry_no: inqNo, linked_support_requests_count: linkedSupportCount },
        201,
        cors
      );
    }

    return json({ ok: false, code: "INVALID_CONTACT_ACTION", error: "不支持的联系动作类型" }, 400, cors);
  }

  // S05: Audited Manager/Owner Re-Consent Unlock (ONLY authorized path to lift opt_out_locked)
  const sigReconsentMatch = path.match(/^\/api\/v3\/acq\/signals\/([^/]+)\/reconsent$/);
  if (sigReconsentMatch && method === "POST") {
    if (!isManagerRole(ctx) && ctx.role !== "independent_user") {
      return json({ ok: false, code: "FORBIDDEN_RECONSENT", error: "仅主管/总负责人或独立空间所有者可登记客户再授权解锁" }, 403, cors);
    }
    const signalId = decodeURIComponent(sigReconsentMatch[1]);
    const sig = await env.DB.prepare("SELECT * FROM demand_signals WHERE id = ? AND org_id = ?").bind(signalId, ctx.orgId).first();
    if (!sig) return json({ ok: false, code: "SIGNAL_NOT_FOUND", error: "需求信号不存在" }, 404, cors);

    const body = await parseJsonBody(request, 8192);
    const reason = String(body.reason || "").trim();
    const evidence = String(body.consent_evidence || "").trim();
    if (reason.length < 5 || evidence.length < 5) {
      return json({ ok: false, code: "RECONSENT_EVIDENCE_REQUIRED", error: "解除退订锁定须同时提供解锁原因（reason）与客户重新授权凭证（consent_evidence，至少 5 字符）" }, 400, cors);
    }

    if (sig.linked_company_id) {
      const cmp = await env.DB
        .prepare("SELECT opt_out_status, compliance_status FROM companies WHERE id = ? AND org_id = ?")
        .bind(sig.linked_company_id, ctx.orgId)
        .first();
      if (cmp && (cmp.opt_out_status !== "none" || cmp.compliance_status === "blocked")) {
        return json({ ok: false, code: "COMPANY_OPT_OUT_ACTIVE", error: "关联企业主档仍处于退订/合规阻断状态，无法单独解锁该信号" }, 409, cors);
      }
    }

    const now = nowIso();
    await env.DB
      .prepare(
        `UPDATE demand_signals
         SET opt_out_locked = 0, contact_result = 'to_contact', next_action = '客户已重新授权，待人工复核跟进', updated_at = ?
         WHERE id = ? AND org_id = ?`
      )
      .bind(now, signalId, ctx.orgId)
      .run();
    await writeAuditLog(
      env.DB,
      auth.actor,
      "V3_SIGNAL_RECONSENT",
      "demand_signal",
      signalId,
      `org=${ctx.orgId} reason=${reason.slice(0, 120)} evidence=${evidence.slice(0, 160)}`
    );
    return json({ ok: true, signal_id: signalId, opt_out_locked: 0, contact_result: "to_contact" }, 200, cors);
  }

  // =========================================================================
  // 8. ACQ10 / N02 / N03 / N04 Source Comparison with Honest Denominators,
  //    Period-Accurate Effort/Spend Ledger (occurred_at), Per-Currency Isolation & Zero-Yield Tasks
  // =========================================================================
  if (path === "/api/v3/acq/source-comparison" && method === "GET") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_SOURCE_COMPARISON", error: "来源对比统计仅对授权主管/内部成员或独立空间所有者开放" }, 403, cors);
    }
    const fromDate = String(url.searchParams.get("from") || "").trim();
    const toDate = String(url.searchParams.get("to") || "").trim();
    const tzOffsetParam = url.searchParams.get("tz_offset_minutes");
    const countryFilter = String(url.searchParams.get("country") || "").trim().toLowerCase();
    const productFilter = String(url.searchParams.get("product_line") || "").trim().toLowerCase();

    const win = parseDateWindow(fromDate, toDate, tzOffsetParam);
    if (!win.ok) {
      return json({ ok: false, code: win.code || "INVALID_DATE_RANGE", error: win.error }, 400, cors);
    }
    const hasDateFilter = Boolean(fromDate || toDate);

    const [sigRes, taskRes, effRes] = await Promise.all([
      env.DB
        .prepare(
          `SELECT s.*, i.id AS inq_id, i.status AS inq_status, i.linked_quote_id AS inq_quote_id
           FROM demand_signals s
           LEFT JOIN inquiries i ON i.id = s.linked_inquiry_id AND i.org_id = s.org_id
           WHERE s.org_id = ?`
        )
        .bind(ctx.orgId)
        .all(),
      env.DB
        .prepare(
          `SELECT id, platform, acquisition_mode, title, country_scope, product_keywords,
                  hours_logged_tenths, actual_spend_minor, spend_currency, status, created_at, updated_at
           FROM discovery_tasks
           WHERE org_id = ?`
        )
        .bind(ctx.orgId)
        .all(),
      env.DB
        .prepare(
          `SELECT id, task_id, occurred_at, hours_delta_tenths, spend_delta_minor, spend_currency, entry_type, note
           FROM discovery_task_efforts
           WHERE org_id = ?
           ORDER BY occurred_at ASC, created_at ASC`
        )
        .bind(ctx.orgId)
        .all(),
    ]);

    const effortsByTask = new Map();
    for (const e of effRes.results || []) {
      if (!effortsByTask.has(e.task_id)) effortsByTask.set(e.task_id, []);
      effortsByTask.get(e.task_id).push(e);
    }

    // N03: Classify task against countryFilter AND productFilter (distinguishing direct_match, shared_unallocated, and excluded)
    const classifyTaskProduct = (t) => {
      if (!productFilter) return "direct_match";
      const rawKw = String(t.product_keywords || "").trim().toLowerCase();
      if (!rawKw || rawKw === "any" || rawKw === "all" || rawKw === "general") {
        // Generic cross-product task with no product restriction -> shared_unallocated (never silently allocated to a single product!)
        const titleLower = String(t.title || "").toLowerCase();
        const aliases = {
          valves: ["valve", "valves", "阀门"],
          pe_pipe: ["pe_pipe", "pe_pipes", "pe pipe", "hdpe", "pe100", "pipe", "管道"],
          pe_pipes: ["pe_pipe", "pe_pipes", "pe pipe", "hdpe", "pe100", "pipe", "管道"],
          cable: ["cable", "cables", "xlpe", "wire", "电缆"],
          cables: ["cable", "cables", "xlpe", "wire", "电缆"],
          steel_structure: ["steel", "steel_structure", "h-beam", "钢结构"],
        };
        const terms = aliases[productFilter] || [productFilter];
        if (terms.some((term) => titleLower.includes(term))) return "direct_match";
        return "shared_unallocated";
      }
      const hay = `${rawKw} ${String(t.title || "").toLowerCase()}`;
      if (hay.includes(productFilter)) return "direct_match";
      const aliases = {
        valves: ["valve", "valves", "阀门"],
        pe_pipe: ["pe_pipe", "pe_pipes", "pe pipe", "hdpe", "pe100", "pipe", "管道"],
        pe_pipes: ["pe_pipe", "pe_pipes", "pe pipe", "hdpe", "pe100", "pipe", "管道"],
        cable: ["cable", "cables", "xlpe", "wire", "电缆"],
        cables: ["cable", "cables", "xlpe", "wire", "电缆"],
        steel_structure: ["steel", "steel_structure", "h-beam", "钢结构"],
      };
      const terms = aliases[productFilter] || [productFilter];
      return terms.some((term) => hay.includes(term)) ? "direct_match" : "excluded";
    };

    const classifyTaskCountry = (t) => {
      if (!countryFilter) return "direct_match";
      const rawScope = String(t.country_scope || "ANY").trim().toLowerCase();
      if (!rawScope || rawScope === "any" || rawScope === "all" || rawScope === "global") {
        return "shared_unallocated";
      }
      const tokens = rawScope
        .split(/[,;/|]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      return tokens.includes(countryFilter) ? "direct_match" : "excluded";
    };

    const taskAgg = new Map();
    const sharedUnallocatedTasks = [];
    const unallocatedLegacyCumulativeTasks = [];

    for (const t of taskRes.results || []) {
      const countryClass = classifyTaskCountry(t);
      const productClass = classifyTaskProduct(t);
      if (countryClass === "excluded" || productClass === "excluded") continue;

      const isShared = countryClass === "shared_unallocated" || productClass === "shared_unallocated";
      const sharedReason =
        countryClass === "shared_unallocated" && productClass === "shared_unallocated"
          ? "shared_country_and_product"
          : countryClass === "shared_unallocated"
          ? "shared_country_any"
          : "shared_product_any";

      const allEffs = effortsByTask.get(t.id) || [];
      const hasLedger = allEffs.length > 0;
      const createdInWin = win.matches(t.created_at);

      // N03: Handle legacy unledgered task rows safely (never fabricate a date window for unledgered cumulative totals!)
      if (!hasLedger) {
        const legacyHours = Number(t.hours_logged_tenths || 0);
        const hasLegacySpend = t.actual_spend_minor !== null && t.actual_spend_minor !== undefined;
        const hasLegacyValues = legacyHours > 0 || hasLegacySpend;

        if (hasLegacyValues && hasDateFilter) {
          const legacyMap = new Map();
          if (hasLegacySpend && t.spend_currency) {
            legacyMap.set(String(t.spend_currency).toUpperCase(), BigInt(Math.trunc(Number(t.actual_spend_minor) || 0)));
          }
          const legSum = summarizeSpendMap(legacyMap);
          unallocatedLegacyCumulativeTasks.push({
            id: t.id,
            platform: t.platform,
            acquisition_mode: t.acquisition_mode,
            title: t.title,
            country_scope: t.country_scope || "ANY",
            cumulative_hours_tenths: legacyHours,
            cumulative_spend_by_currency: legSum.spendByCurrency,
            cumulative_spend_display: legSum.spendDisplay,
            reason: "legacy_cumulative_without_period_ledger",
          });
          continue;
        }
        // Pure zero-effort task created in window, OR all-time view of legacy task
        if (!createdInWin && hasDateFilter) continue;

        const legMap = new Map();
        if (hasLegacySpend && t.spend_currency) {
          legMap.set(String(t.spend_currency).toUpperCase(), BigInt(Math.trunc(Number(t.actual_spend_minor) || 0)));
        }
        const legSum = summarizeSpendMap(legMap);

        if (isShared) {
          sharedUnallocatedTasks.push({
            id: t.id,
            platform: t.platform,
            acquisition_mode: t.acquisition_mode,
            title: t.title,
            country_scope: t.country_scope || "ANY",
            product_keywords: t.product_keywords || "ANY",
            effort_scope: "shared_unallocated",
            shared_reason: sharedReason,
            hours_logged_tenths: legacyHours,
            period_hours_tenths: legacyHours,
            spend_by_currency: legSum.spendByCurrency,
            spend_display: legSum.spendDisplay,
            spend_status: legSum.spendStatus,
            spend: legSum.spendCurrency && legSum.spendCurrency !== "MULTI" ? legSum.spendByCurrency[legSum.spendCurrency] : null,
            cumulative_hours_tenths: legacyHours,
            cumulative_spend_display: legSum.spendDisplay,
          });
          continue;
        }

        const key = `${t.platform}::${t.acquisition_mode}`;
        if (!taskAgg.has(key)) {
          taskAgg.set(key, {
            platform: t.platform,
            acquisition_mode: t.acquisition_mode,
            task_count: 0,
            hours_logged_tenths: 0,
            spend_by_currency_big: new Map(),
            cum_hours_tenths: 0,
            cum_spend_by_currency_big: new Map(),
            earliest_at: t.created_at || null,
            latest_at: t.created_at || null,
          });
        }
        const g = taskAgg.get(key);
        g.task_count += 1;
        g.hours_logged_tenths += legacyHours;
        g.cum_hours_tenths += legacyHours;
        for (const [c, mBig] of legMap.entries()) {
          g.spend_by_currency_big.set(c, (g.spend_by_currency_big.get(c) || 0n) + mBig);
          g.cum_spend_by_currency_big.set(c, (g.cum_spend_by_currency_big.get(c) || 0n) + mBig);
        }
        if (t.created_at && (!g.earliest_at || t.created_at < g.earliest_at)) g.earliest_at = t.created_at;
        if (t.created_at && (!g.latest_at || t.created_at > g.latest_at)) g.latest_at = t.created_at;
        continue;
      }

      // Ledgered task: STRICTLY filter effort/spend entries by win.matches(e.occurred_at) — NEVER use updated_at!
      const periodEffs = allEffs.filter((e) => win.matches(e.occurred_at));
      if (periodEffs.length === 0 && !createdInWin) {
        // Task had neither creation nor any effort/spend entry inside the observation window -> excluded cleanly!
        continue;
      }

      const periodSum = summarizeEffortRows(periodEffs);
      const cumSum = summarizeEffortRows(allEffs);

      if (isShared) {
        sharedUnallocatedTasks.push({
          id: t.id,
          platform: t.platform,
          acquisition_mode: t.acquisition_mode,
          title: t.title,
          country_scope: t.country_scope || "ANY",
          product_keywords: t.product_keywords || "ANY",
          effort_scope: "shared_unallocated",
          shared_reason: sharedReason,
          hours_logged_tenths: periodSum.hoursTenths,
          period_hours_tenths: periodSum.hoursTenths,
          spend_by_currency: periodSum.spendByCurrency,
          spend_display: periodSum.spendDisplay,
          spend_status: periodSum.spendStatus,
          spend: periodSum.spendCurrency && periodSum.spendCurrency !== "MULTI" ? periodSum.spendByCurrency[periodSum.spendCurrency] : null,
          cumulative_hours_tenths: cumSum.hoursTenths,
          cumulative_spend_by_currency: cumSum.spendByCurrency,
          cumulative_spend_display: cumSum.spendDisplay,
        });
        continue;
      }

      const key = `${t.platform}::${t.acquisition_mode}`;
      if (!taskAgg.has(key)) {
        taskAgg.set(key, {
          platform: t.platform,
          acquisition_mode: t.acquisition_mode,
          task_count: 0,
          hours_logged_tenths: 0,
          spend_by_currency_big: new Map(),
          cum_hours_tenths: 0,
          cum_spend_by_currency_big: new Map(),
          earliest_at: null,
          latest_at: null,
        });
      }
      const g = taskAgg.get(key);
      g.task_count += 1;
      g.hours_logged_tenths += periodSum.hoursTenths;
      g.cum_hours_tenths += cumSum.hoursTenths;
      for (const [c, mBig] of periodSum.spendByCurBig.entries()) {
        g.spend_by_currency_big.set(c, (g.spend_by_currency_big.get(c) || 0n) + mBig);
      }
      for (const [c, mBig] of cumSum.spendByCurBig.entries()) {
        g.cum_spend_by_currency_big.set(c, (g.cum_spend_by_currency_big.get(c) || 0n) + mBig);
      }
      const timestamps = periodEffs.map((e) => e.occurred_at).concat(createdInWin && t.created_at ? [t.created_at] : []);
      for (const ts of timestamps) {
        if (!g.earliest_at || ts < g.earliest_at) g.earliest_at = ts;
        if (!g.latest_at || ts > g.latest_at) g.latest_at = ts;
      }
    }

    const round1Buckets = new Map();
    const futureCandidatesBuckets = new Map();

    const makeEmptyBucket = (platform, acqMode, earliestAt = null, latestAt = null) => ({
      source_platform: platform,
      acquisition_mode: acqMode,
      checked_candidates: 0,
      pending_verify_count: 0,
      verified_completed: 0,
      verified_valid: 0,
      drafts_generated: 0,
      copies_count: 0,
      manual_outreach_count: 0,
      replied_count: 0,
      inquiry_ids: new Set(),
      quoted_inquiry_ids: new Set(),
      earliest_at: earliestAt,
      latest_at: latestAt,
    });

    for (const s of sigRes.results || []) {
      if (!win.matches(s.discovered_at)) continue;
      if (countryFilter && String(s.country_en || "").toLowerCase() !== countryFilter) continue;
      if (productFilter && String(s.product_line || "").toLowerCase() !== productFilter) continue;

      const targetMap = s.source_platform === "youtube" ? futureCandidatesBuckets : round1Buckets;
      const key = `${s.source_platform}::${s.acquisition_mode}`;
      if (!targetMap.has(key)) {
        targetMap.set(key, makeEmptyBucket(s.source_platform, s.acquisition_mode, s.discovered_at, s.discovered_at));
      }
      const b = targetMap.get(key);
      b.checked_candidates += 1;
      if (!b.earliest_at || s.discovered_at < b.earliest_at) b.earliest_at = s.discovered_at;
      if (!b.latest_at || s.discovered_at > b.latest_at) b.latest_at = s.discovered_at;

      if (s.audit_status === "pending_verify") {
        b.pending_verify_count += 1;
      } else {
        b.verified_completed += 1;
        if (s.audit_status === "verified_valid" || s.audit_status === "approved") {
          b.verified_valid += 1;
        }
      }
      b.drafts_generated += Number(s.draft_count || 0);
      b.copies_count += Number(s.copy_count || 0);
      if (Number(s.manual_sent_count || 0) > 0) {
        b.manual_outreach_count += 1;
        if (s.replied_at) b.replied_count += 1;
      }
      if (s.inq_id) {
        b.inquiry_ids.add(s.inq_id);
        if (s.inq_status === "quoted") {
          b.quoted_inquiry_ids.add(s.inq_id);
        }
      }
    }

    // N03: Seed zero-yield discovery tasks (0 signals in window, task created or effort logged in window) so wasted effort is NEVER hidden!
    for (const [key, t] of taskAgg.entries()) {
      const targetMap = t.platform === "youtube" ? futureCandidatesBuckets : round1Buckets;
      if (!targetMap.has(key)) {
        targetMap.set(key, makeEmptyBucket(t.platform, t.acquisition_mode, t.earliest_at, t.latest_at));
      }
    }

    const finalizeBuckets = (map) =>
      Array.from(map.entries()).map(([key, b]) => {
        const t = taskAgg.get(key);
        const verifiedValidRatePct =
          b.verified_completed > 0 ? Math.round((b.verified_valid / b.verified_completed) * 10000) / 100 : null;
        const replyRatePct =
          b.manual_outreach_count > 0 ? Math.round((b.replied_count / b.manual_outreach_count) * 10000) / 100 : null;

        const periodSpend = summarizeSpendMap(t ? t.spend_by_currency_big : null);
        const cumSpend = t ? summarizeSpendMap(t.cum_spend_by_currency_big) : null;

        return {
          source_platform: b.source_platform,
          acquisition_mode: b.acquisition_mode,
          task_count: t ? t.task_count : 0,
          checked_candidates: b.checked_candidates,
          pending_verify_count: b.pending_verify_count,
          verified_completed: b.verified_completed,
          verified_valid: b.verified_valid,
          verified_valid_rate_pct: verifiedValidRatePct,
          drafts_generated: b.drafts_generated,
          copies_count: b.copies_count,
          manual_outreach_count: b.manual_outreach_count,
          replied_count: b.replied_count,
          reply_rate_pct: replyRatePct,
          inquiries_count: b.inquiry_ids.size,
          quoted_count: b.quoted_inquiry_ids.size,
          effort_period_basis: "ledger_occurred_at",
          hours_logged_tenths: t ? t.hours_logged_tenths : null,
          actual_spend_minor: periodSpend.actualSpendMinor,
          spend_currency: periodSpend.spendCurrency,
          spend_by_currency: periodSpend.spendByCurrency,
          spend_display: periodSpend.spendDisplay,
          spend_status: periodSpend.spendStatus,
          cumulative_reference: t
            ? {
                hours_logged_tenths: t.cum_hours_tenths,
                spend_by_currency: cumSpend.spendByCurrency,
                spend_display: cumSpend.spendDisplay,
                spend_status: cumSpend.spendStatus,
              }
            : null,
          zero_yield_task: b.checked_candidates === 0 && Boolean(t),
          sample_window: { earliest_at: b.earliest_at, latest_at: b.latest_at },
          small_sample_warning: b.checked_candidates < 20,
        };
      });

    // V3.1 Part 1A (V31-08): Optional per-watchlist honest lead/inquiry funnel (zero fabricated revenue/ROI!)
    let watchlistBreakdown = [];
    if (await hasV5SocialSchema(env.DB)) {
      const wlRowsRes = await env.DB
        .prepare("SELECT id, platform, handle_or_name, product_line, status FROM competitor_watchlists WHERE org_id = ? ORDER BY updated_at DESC LIMIT 200")
        .bind(ctx.orgId)
        .all();
      const wlMap = new Map();
      for (const w of wlRowsRes.results || []) {
        wlMap.set(w.id, {
          watchlist_id: w.id,
          platform: w.platform,
          handle_or_name: w.handle_or_name,
          product_line: w.product_line || "",
          status: w.status,
          checked_candidates: 0,
          pending_verify_count: 0,
          verified_completed: 0,
          verified_valid: 0,
          manual_outreach_count: 0,
          replied_count: 0,
          inquiry_ids: new Set(),
          quoted_inquiry_ids: new Set(),
        });
      }
      for (const s of sigRes.results || []) {
        if (!s.watchlist_id || !wlMap.has(s.watchlist_id)) continue;
        if (!win.matches(s.discovered_at)) continue;
        if (countryFilter && String(s.country_en || "").toLowerCase() !== countryFilter) continue;
        if (productFilter && String(s.product_line || "").toLowerCase() !== productFilter) continue;
        const wb = wlMap.get(s.watchlist_id);
        wb.checked_candidates += 1;
        if (s.audit_status === "pending_verify") {
          wb.pending_verify_count += 1;
        } else {
          wb.verified_completed += 1;
          if (s.audit_status === "verified_valid" || s.audit_status === "approved") wb.verified_valid += 1;
        }
        if (Number(s.manual_sent_count || 0) > 0) {
          wb.manual_outreach_count += 1;
          if (s.replied_at) wb.replied_count += 1;
        }
        if (s.inq_id) {
          wb.inquiry_ids.add(s.inq_id);
          if (s.inq_status === "quoted") wb.quoted_inquiry_ids.add(s.inq_id);
        }
      }
      watchlistBreakdown = Array.from(wlMap.values()).map((wb) => ({
        watchlist_id: wb.watchlist_id,
        platform: wb.platform,
        handle_or_name: wb.handle_or_name,
        product_line: wb.product_line,
        status: wb.status,
        checked_candidates: wb.checked_candidates,
        pending_verify_count: wb.pending_verify_count,
        verified_completed: wb.verified_completed,
        verified_valid: wb.verified_valid,
        verified_valid_rate_pct:
          wb.verified_completed > 0 ? Math.round((wb.verified_valid / wb.verified_completed) * 10000) / 100 : null,
        manual_outreach_count: wb.manual_outreach_count,
        replied_count: wb.replied_count,
        reply_rate_pct:
          wb.manual_outreach_count > 0 ? Math.round((wb.replied_count / wb.manual_outreach_count) * 10000) / 100 : null,
        inquiries_count: wb.inquiry_ids.size,
        quoted_count: wb.quoted_inquiry_ids.size,
        small_sample_warning: wb.checked_candidates < 20,
      }));
    }

    return json(
      {
        ok: true,
        orgId: ctx.orgId,
        round1Platforms: ["facebook", "instagram", "linkedin"],
        excludedFromRound1: ["youtube"],
        observationWindow: {
          from: win.fromRaw,
          to: win.toRaw,
          tz_offset_minutes: win.tzOffsetMinutes,
          start_iso_utc: win.startIsoUtc,
          end_iso_utc: win.endIsoUtc,
          end_exclusive: win.endExclusive,
        },
        appliedFilters: {
          country: countryFilter || null,
          product_line: productFilter || null,
        },
        effortAccountingMode: "period_ledger_occurred_at",
        revenueMetricsAvailable: false,
        revenueScopeNote: "当前仅统计线索核实、人工触达与询盘/报价漏斗；真实成交额与分佣 ROI 将于 Slice 2 接入。",
        groups: finalizeBuckets(round1Buckets),
        futureCandidates: finalizeBuckets(futureCandidatesBuckets),
        watchlistBreakdown,
        sharedUnallocatedTasks,
        unallocatedLegacyCumulativeTasks,
        denominatorDefinitions: {
          verified_valid_rate_pct: "verified_valid / verified_completed (pending_verify excluded from denominator and listed separately)",
          reply_rate_pct: "replied_count / manual_outreach_count (drafts & copies strictly excluded from manual_outreach_count)",
          spend_by_currency: "strictly grouped per ISO currency; different currencies are NEVER summed together; empty/null means unknown_not_recorded; explicit 0 with currency means recorded zero spend",
          tasks_scope: "period hours/spend aggregated strictly from discovery_task_efforts.occurred_at inside observationWindow (never from task updated_at); metadata-only edits never shift historical effort; zero-yield tasks and cross-country/product shared tasks are separated transparently",
        },
      },
      200,
      cors
    );
  }

  // =========================================================================
  // 9. Inquiries & Verified Quote Linkage (ENG06 / ACQ10 / S06)
  // =========================================================================
  if (path === "/api/v3/inquiries" && method === "GET") {
    let sql = "SELECT * FROM inquiries WHERE org_id = ?";
    const binds = [ctx.orgId];
    if (isPartnerRole(ctx)) {
      sql += " AND (referrer_employee_id = ? OR primary_owner_id = ? OR id IN (SELECT inquiry_id FROM lead_assignments WHERE org_id = ? AND primary_assignee_id = ? AND assignment_status IN ('pending_accept','accepted') AND inquiry_id != ''))";
      binds.push(auth.actor.id, auth.actor.id, ctx.orgId, auth.actor.id);
    }
    sql += " ORDER BY created_at DESC LIMIT 200";
    const res = await env.DB.prepare(sql).bind(...binds).all();
    return json({ ok: true, inquiries: res.results || [] }, 200, cors);
  }

  const inqQuoteMatch = path.match(/^\/api\/v3\/inquiries\/([^/]+)\/quote$/);
  if (inqQuoteMatch && method === "POST") {
    if (!isInternalRole(ctx) && ctx.role !== "independent_user") {
      return json({ ok: false, code: "FORBIDDEN_OFFICIAL_QUOTE", error: "正式报价由公司官方团队或独立空间所有者出具与关联" }, 403, cors);
    }
    const inquiryId = decodeURIComponent(inqQuoteMatch[1]);
    const inq = await env.DB.prepare("SELECT * FROM inquiries WHERE id = ? AND org_id = ?").bind(inquiryId, ctx.orgId).first();
    if (!inq) return json({ ok: false, code: "INQUIRY_NOT_FOUND", error: "询盘不存在" }, 404, cors);

    // S06: Check linked company compliance / opt-out before issuing quote
    if (inq.company_id) {
      const cmp = await env.DB
        .prepare("SELECT opt_out_status, compliance_status FROM companies WHERE id = ? AND org_id = ?")
        .bind(inq.company_id, ctx.orgId)
        .first();
      if (cmp && (cmp.compliance_status === "blocked" || cmp.opt_out_status !== "none")) {
        return json(
          { ok: false, code: "COMPLIANCE_OR_OPTOUT_BLOCKED", error: "关联客户处于合规阻断或退订状态，禁止出具报价" },
          403,
          cors
        );
      }
    }

    const body = await parseJsonBody(request, 32768);

    // S06: Strict quote_tier, currency, total_minor, incoterm validation
    const quoteTier = String(body.quote_tier || "official").trim().toLowerCase();
    if (!VALID_QUOTE_TIERS.has(quoteTier)) {
      return json({ ok: false, code: "INVALID_QUOTE_TIER", error: "quote_tier 仅支持 indicative / official / formal" }, 400, cors);
    }
    let currencySpec;
    try {
      currencySpec = getCurrencySpec(body.currency || "USD");
    } catch {
      return json({ ok: false, code: "INVALID_CURRENCY", error: `不支持的报价币种 ${String(body.currency || "")}（仅支持 USD/CNY/EUR/GBP/JPY/AED/SAR）` }, 400, cors);
    }
    let totalMinorBig;
    try {
      totalMinorBig = parseExactSafeIntBigInt(body.total_minor, "total_minor", { allowNegative: false });
      if (totalMinorBig <= 0n) {
        return json({ ok: false, code: "INVALID_TOTAL_MINOR", error: "报价总额 total_minor 必须为大于 0 的精确最小货币单位整数" }, 400, cors);
      }
    } catch (err) {
      return json({ ok: false, code: "INVALID_TOTAL_MINOR", error: `报价总额 total_minor 无效：${err.message}` }, 400, cors);
    }

    const incoterm = String(body.incoterm || "FOB").trim().toUpperCase();
    if (!VALID_INCOTERMS.has(incoterm)) {
      return json({ ok: false, code: "INVALID_INCOTERM", error: `不支持的贸易术语 incoterm：${incoterm}` }, 400, cors);
    }

    // S06: Physically whitelist customer-facing item fields (strip factoryRmb, supplierCost, marginPct, internalNote, etc.)
    const sanitizedItems = [];
    if (body.items !== undefined) {
      if (!Array.isArray(body.items)) {
        return json({ ok: false, code: "INVALID_QUOTE_ITEMS", error: "items 必须为数组" }, 400, cors);
      }
      for (let idx = 0; idx < Math.min(body.items.length, 100); idx++) {
        const it = body.items[idx];
        if (!it || typeof it !== "object" || Array.isArray(it)) {
          return json({ ok: false, code: "INVALID_QUOTE_ITEMS", error: `第 ${idx + 1} 行报价明细对象无效` }, 400, cors);
        }
        const cleanItem = {
          sku: String(it.sku || "").trim().slice(0, 64),
          description: String(it.description || it.name || "").trim().slice(0, 200),
          spec: String(it.spec || "").trim().slice(0, 160),
          unit: String(it.unit || "pcs").trim().slice(0, 24),
        };
        if (it.qty !== undefined && it.qty !== null && it.qty !== "") {
          const qn = Number(it.qty);
          if (!Number.isFinite(qn) || qn <= 0) {
            return json({ ok: false, code: "INVALID_QUOTE_ITEMS", error: `第 ${idx + 1} 行数量 qty 必须大于 0` }, 400, cors);
          }
          cleanItem.qty = qn;
        }
        if (it.unit_price_minor !== undefined && it.unit_price_minor !== null && it.unit_price_minor !== "") {
          try {
            cleanItem.unit_price_minor = Number(parseExactSafeIntBigInt(it.unit_price_minor, "unit_price_minor", { allowNegative: false }));
          } catch {
            return json({ ok: false, code: "INVALID_QUOTE_ITEMS", error: `第 ${idx + 1} 行单价 unit_price_minor 须为非负整数` }, 400, cors);
          }
        }
        if (it.subtotal_minor !== undefined && it.subtotal_minor !== null && it.subtotal_minor !== "") {
          try {
            cleanItem.subtotal_minor = Number(parseExactSafeIntBigInt(it.subtotal_minor, "subtotal_minor", { allowNegative: false }));
          } catch {
            return json({ ok: false, code: "INVALID_QUOTE_ITEMS", error: `第 ${idx + 1} 行小计 subtotal_minor 须为非负整数` }, 400, cors);
          }
        }
        sanitizedItems.push(cleanItem);
      }
    }

    // S06: Draft vs Confirmed Sent — default sent_confirmed = 0 unless manager/owner explicitly passes confirm_approved: true
    const wantConfirm = body.confirm_approved === true;
    if (wantConfirm && !isManagerRole(ctx) && ctx.role !== "independent_user") {
      return json({ ok: false, code: "FORBIDDEN_QUOTE_CONFIRM", error: "仅主管/总负责人或独立空间所有者可确认正式发出报价" }, 403, cors);
    }
    const sentConfirmed = wantConfirm ? 1 : 0;
    const nextInqStatus = sentConfirmed === 1 ? "quoted" : inq.status === "quoted" ? "quoted" : "rfq_in_progress";

    const now = nowIso();
    const quoteId = randomId("qt");
    const refNo = String(body.ref_no || `FG-QT-${now.slice(0, 10).replace(/-/g, "")}-${randomHex(2).toUpperCase()}`).trim().slice(0, 64);

    // Strictly customer-facing payload with ZERO internal cost/margin fields
    const publicPayload = {
      inquiry_id: inquiryId,
      inquiry_no: inq.inquiry_no,
      currency: currencySpec.code,
      total_minor: Number(totalMinorBig),
      formatted_total: formatMinor(totalMinorBig, currencySpec.code),
      incoterm,
      valid_until: String(body.valid_until || addDaysIso(14)).slice(0, 40),
      items: sanitizedItems,
    };

    const stmts = [
      env.DB
        .prepare(
          `INSERT INTO quote_records (quote_id, org_id, company_id, ref_no, quote_tier, profile_version, payload_json, sent_confirmed, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'v3', ?, ?, ?, ?, ?)`
        )
        .bind(quoteId, ctx.orgId, inq.company_id || "unlinked_inquiry_buyer", refNo, quoteTier, JSON.stringify(publicPayload), sentConfirmed, auth.actor.id, now, now),
      env.DB
        .prepare("UPDATE inquiries SET status = ?, linked_quote_id = ?, updated_at = ? WHERE id = ? AND org_id = ?")
        .bind(nextInqStatus, quoteId, now, inquiryId, ctx.orgId),
    ];
    await executeAtomicBatch(env.DB, stmts);
    await writeAuditLog(env.DB, auth.actor, "V3_INQUIRY_QUOTED", "inquiry", inquiryId, `quote=${quoteId} ref=${refNo} sent=${sentConfirmed}`);
    return json(
      {
        ok: true,
        inquiry_id: inquiryId,
        quote_id: quoteId,
        ref_no: refNo,
        status: nextInqStatus,
        sent_confirmed: sentConfirmed,
        quote_status: sentConfirmed === 1 ? "confirmed_sent" : "draft_pending_approval",
        payload: publicPayload,
      },
      201,
      cors
    );
  }

  // =========================================================================
  // 10. Lightweight Projects & Multi-Company Buyer Roles (UX03 + REV01 cross-org guard)
  // =========================================================================
  if (path === "/api/v3/projects" && method === "GET") {
    const res = isPartnerRole(ctx)
      ? await env.DB
          .prepare(
            `SELECT * FROM projects
             WHERE org_id = ?
               AND (created_by = ? OR primary_owner_id = ? OR id IN (
                 SELECT project_id FROM lead_assignments
                 WHERE org_id = ? AND primary_assignee_id = ? AND assignment_status IN ('pending_accept','accepted') AND project_id != ''
               ))
             ORDER BY updated_at DESC LIMIT 100`
          )
          .bind(ctx.orgId, auth.actor.id, auth.actor.id, ctx.orgId, auth.actor.id)
          .all()
      : await env.DB
          .prepare("SELECT * FROM projects WHERE org_id = ? ORDER BY updated_at DESC LIMIT 100")
          .bind(ctx.orgId)
          .all();
    const projIds = new Set((res.results || []).map((pr) => pr.id));
    const partsRes = await env.DB
      .prepare(
        `SELECT pp.*, c.canonical_name AS company_name
         FROM project_participants pp
         LEFT JOIN companies c ON c.id = pp.company_id AND c.org_id = pp.org_id
         WHERE pp.org_id = ?`
      )
      .bind(ctx.orgId)
      .all();
    const partsByProj = new Map();
    for (const p of partsRes.results || []) {
      if (!projIds.has(p.project_id)) continue;
      if (!partsByProj.has(p.project_id)) partsByProj.set(p.project_id, []);
      partsByProj.get(p.project_id).push(p);
    }
    return json(
      {
        ok: true,
        projects: (res.results || []).map((pr) => ({ ...pr, participants: partsByProj.get(pr.id) || [] })),
      },
      200,
      cors
    );
  }

  if (path === "/api/v3/projects" && method === "POST") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_PARTNER_PROJECT", error: "合作方角色无权创建内部项目空间" }, 403, cors);
    }
    const body = await parseJsonBody(request, 16384);
    const title = String(body.title || "").trim();
    if (!title) return json({ ok: false, code: "PROJECT_TITLE_REQUIRED", error: "请填写项目名称" }, 400, cors);
    const now = nowIso();
    const id = randomId("prj");
    const projectCode = String(body.project_code || `PRJ-${now.slice(0, 10).replace(/-/g, "")}-${randomHex(2).toUpperCase()}`).trim();
    const readiness = VALID_READINESS.has(body.fulfillment_readiness) ? body.fulfillment_readiness : "needs_confirmation";
    await env.DB
      .prepare(
        `INSERT INTO projects (id, org_id, project_code, title, country_en, product_line, fulfillment_readiness, status, primary_owner_id, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        ctx.orgId,
        projectCode,
        title.slice(0, 180),
        String(body.country_en || "").slice(0, 80),
        String(body.product_line || "").slice(0, 80),
        readiness,
        String(body.primary_owner_id || auth.actor.id).trim(),
        String(body.notes || "").slice(0, 1000),
        auth.actor.id,
        now,
        now
      )
      .run();
    return json({ ok: true, project: { id, org_id: ctx.orgId, project_code: projectCode, title, fulfillment_readiness: readiness } }, 201, cors);
  }

  const projPartMatch = path.match(/^\/api\/v3\/projects\/([^/]+)\/participants$/);
  if (projPartMatch && method === "POST") {
    if (isPartnerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_PARTNER_PROJECT", error: "合作方角色无权关联或查看项目其他企业角色" }, 403, cors);
    }
    const projectId = decodeURIComponent(projPartMatch[1]);
    const body = await parseJsonBody(request, 8192);
    const companyId = String(body.company_id || "").trim();
    const buyerRole = VALID_BUYER_ROLES.has(body.buyer_role) ? body.buyer_role : "unknown";

    // REV01 strict cross-org parent ID validation: BOTH project AND company MUST belong to ctx.orgId!
    const prj = await env.DB.prepare("SELECT id FROM projects WHERE id = ? AND org_id = ?").bind(projectId, ctx.orgId).first();
    if (!prj) return json({ ok: false, code: "RESOURCE_NOT_FOUND", error: "目标项目不存在" }, 404, cors);
    const cmp = await env.DB.prepare("SELECT id FROM companies WHERE id = ? AND org_id = ?").bind(companyId, ctx.orgId).first();
    if (!cmp) return json({ ok: false, code: "RESOURCE_NOT_FOUND", error: "关联企业不存在或无权跨组织绑定" }, 404, cors);

    const id = randomId("pp");
    const now = nowIso();
    await env.DB
      .prepare(
        `INSERT INTO project_participants (id, org_id, project_id, company_id, buyer_role, contact_name, contact_channel, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        ctx.orgId,
        projectId,
        companyId,
        buyerRole,
        String(body.contact_name || "").slice(0, 100),
        String(body.contact_channel || "").slice(0, 160),
        String(body.notes || "").slice(0, 500),
        now
      )
      .run();
    return json({ ok: true, participant: { id, org_id: ctx.orgId, project_id: projectId, company_id: companyId, buyer_role: buyerRole } }, 201, cors);
  }

  // =========================================================================
  // 11. 3-Tier Partner Deal Registration with Blind Dedupe & Protection Receipt (REV07/08, UX05)
  // =========================================================================
  if (path === "/api/v3/partner/deal-reg" && method === "POST") {
    const body = await parseJsonBody(request, 16384);
    const idemKey = String(request.headers.get("X-Idempotency-Key") || body.idem_key || "").trim();

    const idemRes = await runIdempotentOperation(env.DB, {
      orgId: ctx.orgId,
      actorId: auth.actor.id,
      scope: "v3_deal_reg_create",
      targetId: "",
      idemKey,
      requestBody: body,
      executor: async ({ idemKey: activeIdemKey }) => {
        if (activeIdemKey) {
          const existingByIdem = await env.DB
            .prepare("SELECT * FROM deal_registrations WHERE org_id = ? AND partner_employee_id = ? AND idem_key = ? LIMIT 1")
            .bind(ctx.orgId, auth.actor.id, activeIdemKey)
            .first();
          if (existingByIdem) {
            return {
              status: 201,
              body: {
                ok: true,
                registration: {
                  id: existingByIdem.id,
                  reg_no: existingByIdem.reg_no,
                  reg_tier: existingByIdem.reg_tier,
                  status: existingByIdem.status,
                  receipt_type: existingByIdem.receipt_type,
                  expectedFeedbackWindow: "1–2 个工作日内由内部主管完成盲查重与归属核验",
                  nextStep: "您无需重复提交；若需补充关系或项目证据，主管将在系统内给出明确补件提示。",
                },
              },
              commitStmts: [],
            };
          }
        }

        const regTier = String(body.reg_tier || "relationship_reg").trim();
        const companyName = String(body.company_name || "").trim();
        if (!VALID_REG_TIERS.has(regTier)) {
          return { status: 400, body: { ok: false, code: "INVALID_REG_TIER", error: "报备层级仅支持 relationship_reg / demand_reg / project_reg" } };
        }
        if (!companyName) {
          return { status: 400, body: { ok: false, code: "COMPANY_NAME_REQUIRED", error: "请填写报备客户企业名称" } };
        }
        if (regTier === "demand_reg" && !String(body.demand_evidence || "").trim()) {
          return { status: 400, body: { ok: false, code: "DEMAND_EVIDENCE_REQUIRED", error: "需求报备须提供需求证据说明" } };
        }
        if (regTier === "project_reg" && !String(body.project_title || "").trim()) {
          return { status: 400, body: { ok: false, code: "PROJECT_TITLE_REQUIRED", error: "项目报备须明确项目名称" } };
        }

        const normName = normalizeCompanyName(companyName);
        const dom = extractCleanDomain(body.website_domain || body.website || "");
        const websiteDomain = isPublicOrPlatformDomain(dom) ? "" : dom;
        const now = nowIso();
        const id = randomId("drg");
        const regNo = `FG-REG-${now.slice(0, 10).replace(/-/g, "")}-${randomHex(3).toUpperCase()}`;

        const insertStmt = env.DB
          .prepare(
            `INSERT INTO deal_registrations (
               id, org_id, reg_no, reg_tier, partner_employee_id, company_name, norm_name,
               country_en, website_domain, contact_channel, relationship_note, demand_evidence,
               project_title, status, receipt_type, idem_key, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_audit', 'intake_receipt', ?, ?, ?)`
          )
          .bind(
            id,
            ctx.orgId,
            regNo,
            regTier,
            auth.actor.id,
            companyName.slice(0, 160),
            normName,
            String(body.country_en || "").slice(0, 80),
            websiteDomain,
            String(body.contact_channel || "").slice(0, 160),
            String(body.relationship_note || "").slice(0, 500),
            String(body.demand_evidence || "").slice(0, 1000),
            String(body.project_title || "").slice(0, 180),
            activeIdemKey || "",
            now,
            now
          );

        // REV07 Blind Dedupe: ALWAYS return identical neutral receipt to partner — zero leakage of existing company/owner!
        return {
          status: 201,
          body: {
            ok: true,
            registration: {
              id,
              reg_no: regNo,
              reg_tier: regTier,
              status: "pending_audit",
              receipt_type: "intake_receipt",
              expectedFeedbackWindow: "1–2 个工作日内由内部主管完成盲查重与归属核验",
              nextStep: "您无需重复提交；若需补充关系或项目证据，主管将在系统内给出明确补件提示。",
            },
          },
          commitStmts: [insertStmt],
        };
      },
    });
    return json({ ...idemRes.body, replayed: Boolean(idemRes.replayed) }, idemRes.status, cors);
  }

  if (path === "/api/v3/partner/deal-reg" && method === "GET") {
    let rows = [];
    if (isManagerRole(ctx)) {
      const res = await env.DB
        .prepare("SELECT * FROM deal_registrations WHERE org_id = ? ORDER BY created_at DESC LIMIT 200")
        .bind(ctx.orgId)
        .all();
      // Manager receives internal duplicate collision hints for fair adjudication (REV07)
      rows = [];
      for (const r of res.results || []) {
        const hints = [];
        if (r.norm_name || r.website_domain) {
          const cmpHits = await env.DB
            .prepare(
              `SELECT id, canonical_name, primary_owner_id, source_contributor_id
               FROM companies
               WHERE org_id = ? AND deleted_at IS NULL AND (norm_name = ? OR (website_domain != '' AND website_domain = ?))
               LIMIT 5`
            )
            .bind(ctx.orgId, r.norm_name, r.website_domain || "__none__")
            .all();
          for (const c of cmpHits.results || []) {
            hints.push({ kind: "existing_company", company_id: c.id, canonical_name: c.canonical_name, primary_owner_id: c.primary_owner_id });
          }
        }
        rows.push({ ...r, duplicateHints: hints });
      }
    } else {
      // Partner sees ONLY their own registrations, with clear status & feedback (UX05) and ZERO other-partner leakage
      const res = await env.DB
        .prepare(
          `SELECT id, reg_no, reg_tier, company_name, country_en, project_title, status,
                  receipt_type, protection_cert_no, protection_starts_at, protection_expires_at,
                  canonical_sha256, review_note, created_at, updated_at
           FROM deal_registrations
           WHERE org_id = ? AND partner_employee_id = ?
           ORDER BY created_at DESC LIMIT 100`
        )
        .bind(ctx.orgId, auth.actor.id)
        .all();
      rows = res.results || [];
    }
    return json({ ok: true, registrations: rows }, 200, cors);
  }

  const regReviewMatch = path.match(/^\/api\/v3\/deal-reg\/([^/]+)\/review$/);
  if (regReviewMatch && method === "PATCH") {
    if (!isManagerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_DEAL_REG_REVIEW", error: "仅主管/总负责人可审批报备记录" }, 403, cors);
    }
    const regId = decodeURIComponent(regReviewMatch[1]);
    const reg = await env.DB.prepare("SELECT * FROM deal_registrations WHERE id = ? AND org_id = ?").bind(regId, ctx.orgId).first();
    if (!reg) return json({ ok: false, code: "DEAL_REG_NOT_FOUND", error: "报备记录不存在" }, 404, cors);

    const body = await parseJsonBody(request, 16384);
    const decision = String(body.decision || "").trim(); // 'approve' | 'need_more_info' | 'disputed' | 'rejected'
    const reviewNote = String(body.review_note || "").trim().slice(0, 500);
    const now = nowIso();

    let nextStatus = "pending_audit";
    let receiptType = "intake_receipt";
    let certNo = reg.protection_cert_no || "";
    let startsAt = reg.protection_starts_at || null;
    let expiresAt = reg.protection_expires_at || null;
    let scopeJson = reg.protection_scope_json || "{}";
    let canonicalSha = reg.canonical_sha256 || "";

    if (decision === "need_more_info" || decision === "disputed" || decision === "rejected") {
      nextStatus = decision;
    } else if (decision === "approve") {
      // REV08: If protectionDays is TBD (null), issue honest intake_receipt without fabricating binding protection days!
      const configuredDays = body.override_protection_days ?? ctx.orgSettings.protectionDays ?? null;
      const daysNum = configuredDays !== null && configuredDays !== "" ? Number(configuredDays) : null;
      if (daysNum && Number.isFinite(daysNum) && daysNum > 0) {
        nextStatus = "approved_protected";
        receiptType = "protection_record";
        certNo = `FG-CERT-${now.slice(0, 10).replace(/-/g, "")}-${randomHex(3).toUpperCase()}`;
        startsAt = now;
        expiresAt = addDaysIso(daysNum);
        const scopeObj = {
          reg_no: reg.reg_no,
          reg_tier: reg.reg_tier,
          company_name: reg.company_name,
          project_title: reg.project_title,
          partner_employee_id: reg.partner_employee_id,
          protection_days: daysNum,
          policy_version: String(body.policy_version || "v3-configured"),
          starts_at: startsAt,
          expires_at: expiresAt,
        };
        scopeJson = JSON.stringify(scopeObj);
        canonicalSha = await sha256Hex(scopeJson);
      } else {
        nextStatus = "approved_receipt";
        receiptType = "intake_receipt";
        const scopeObj = {
          reg_no: reg.reg_no,
          reg_tier: reg.reg_tier,
          company_name: reg.company_name,
          policy_notice: "protectionDays_TBD_intake_receipt_only",
          confirmed_at: now,
        };
        scopeJson = JSON.stringify(scopeObj);
        canonicalSha = await sha256Hex(scopeJson);
      }
    } else {
      return json({ ok: false, code: "INVALID_DECISION", error: "decision 仅支持 approve / need_more_info / disputed / rejected" }, 400, cors);
    }

    await env.DB
      .prepare(
        `UPDATE deal_registrations
         SET status = ?, receipt_type = ?, protection_cert_no = ?, protection_scope_json = ?,
             protection_starts_at = ?, protection_expires_at = ?, canonical_sha256 = ?,
             reviewed_by = ?, review_note = ?, updated_at = ?
         WHERE id = ? AND org_id = ?`
      )
      .bind(nextStatus, receiptType, certNo, scopeJson, startsAt, expiresAt, canonicalSha, auth.actor.id, reviewNote, now, regId, ctx.orgId)
      .run();

    await writeAuditLog(env.DB, auth.actor, "V3_DEAL_REG_REVIEWED", "deal_registration", regId, `status=${nextStatus} receipt=${receiptType}`);
    return json(
      {
        ok: true,
        id: regId,
        status: nextStatus,
        receipt_type: receiptType,
        protection_cert_no: certNo || null,
        protection_starts_at: startsAt,
        protection_expires_at: expiresAt,
        canonical_sha256: canonicalSha,
      },
      200,
      cors
    );
  }

  // =========================================================================
  // 12. ENG01 Atomic Dispatch (assign / accept / reject / reassign) & UX02 Today's Action Queue
  // =========================================================================
  if (path === "/api/v3/dispatch/assign" && method === "POST") {
    if (!isManagerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_DISPATCH", error: "仅主管/总负责人可执行派单分配" }, 403, cors);
    }
    const body = await parseJsonBody(request, 16384);
    const assignmentId = String(body.assignment_id || "").trim();
    const assigneeId = String(body.assignee_employee_id || "").trim();
    const idemKey = String(request.headers.get("X-Idempotency-Key") || body.idem_key || "").trim();

    if (!assignmentId || !assigneeId) {
      return json({ ok: false, code: "DISPATCH_FIELDS_REQUIRED", error: "assignment_id 与 assignee_employee_id 为必填项" }, 400, cors);
    }

    const idemRes = await runIdempotentOperation(env.DB, {
      orgId: ctx.orgId,
      actorId: auth.actor.id,
      scope: "v3_dispatch_assign",
      targetId: assignmentId,
      idemKey,
      requestBody: body,
      executor: async () => {
        const cur = await env.DB
          .prepare("SELECT * FROM lead_assignments WHERE id = ? AND org_id = ?")
          .bind(assignmentId, ctx.orgId)
          .first();
        if (!cur) return { status: 404, body: { ok: false, code: "ASSIGNMENT_NOT_FOUND", error: "派单任务不存在" } };
        if (!["pending_dispatch", "rejected", "reclaimed"].includes(cur.assignment_status)) {
          return { status: 409, body: { ok: false, code: "INVALID_ASSIGNMENT_STATE", error: `当前状态 ${cur.assignment_status} 不可直接派发，请使用转派接口` } };
        }

        // Verify target assignee is an active member of ctx.orgId (A4 / S02: blocks cross-org trial users & disabled memberships)
        const validAssignee = await isValidActiveOrgAssignee(env.DB, ctx.orgId, assigneeId);
        if (!validAssignee) {
          return { status: 400, body: { ok: false, code: "INVALID_ASSIGNEE", error: "目标接单人不是当前组织空间的有效在职成员" } };
        }

        const now = nowIso();
        const opId = randomId("op");
        const acceptHours = body.accept_hours !== undefined ? Number(body.accept_hours) : ctx.orgSettings.defaultAcceptHours;
        const firstContactHours = body.first_contact_hours !== undefined ? Number(body.first_contact_hours) : ctx.orgSettings.defaultFirstContactHours;
        const acceptDeadlineAt = acceptHours && Number(acceptHours) > 0 ? addSecondsIso(Number(acceptHours) * 3600) : null;
        const firstContactDeadlineAt = firstContactHours && Number(firstContactHours) > 0 ? addSecondsIso(Number(firstContactHours) * 3600) : null;
        const slaTimezone = String(body.sla_timezone || "Asia/Singapore").slice(0, 64);

        const stmts = [
          env.DB
            .prepare(
              `UPDATE lead_assignments
               SET assignment_status = 'pending_accept',
                   primary_assignee_id = ?,
                   assigned_by = ?,
                   accept_deadline_at = ?,
                   first_contact_deadline_at = ?,
                   sla_timezone = ?,
                   last_op_id = ?,
                   version = version + 1,
                   updated_at = ?
               WHERE id = ? AND org_id = ? AND assignment_status = ? AND version = ?`
            )
            .bind(assigneeId, auth.actor.id, acceptDeadlineAt, firstContactDeadlineAt, slaTimezone, opId, now, assignmentId, ctx.orgId, cur.assignment_status, cur.version),
          env.DB
            .prepare(
              `INSERT INTO assignment_events (id, org_id, assignment_id, op_id, event_type, actor_id, from_assignee_id, to_assignee_id, reason, meta_json, created_at)
               SELECT ?, ?, ?, ?, 'dispatched', ?, ?, ?, ?, ?, ?
               WHERE EXISTS (
                 SELECT 1 FROM lead_assignments WHERE id = ? AND org_id = ? AND last_op_id = ? AND assignment_status = 'pending_accept'
               )`
            )
            .bind(
              randomId("aev"),
              ctx.orgId,
              assignmentId,
              opId,
              auth.actor.id,
              cur.primary_assignee_id || "",
              assigneeId,
              String(body.reason || "supervisor_dispatched").slice(0, 200),
              JSON.stringify({ slaTimezone, acceptDeadlineAt }),
              now,
              assignmentId,
              ctx.orgId,
              opId
            ),
        ];

        const batchRes = await executeAtomicBatch(env.DB, stmts);
        const updated = Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes) || 0);
        const inserted = Number((batchRes[1] && batchRes[1].meta && batchRes[1].meta.changes) || 0);
        if (updated !== 1 || inserted !== 1) {
          return { status: 409, body: { ok: false, code: "ASSIGNMENT_CONFLICT", error: "派单状态已发生并发变更，请刷新后重试" } };
        }
        return {
          status: 200,
          body: {
            ok: true,
            assignment_id: assignmentId,
            assignment_status: "pending_accept",
            primary_assignee_id: assigneeId,
            op_id: opId,
            version: Number(cur.version) + 1,
          },
        };
      },
    });
    return json({ ...idemRes.body, replayed: Boolean(idemRes.replayed) }, idemRes.status, cors);
  }

  // ENG01 Atomic Accept (proves op_id conditional side-effect inside single DB.batch!)
  const acceptMatch = path.match(/^\/api\/v3\/dispatch\/([^/]+)\/accept$/);
  if (acceptMatch && method === "POST") {
    const assignmentId = decodeURIComponent(acceptMatch[1]);
    const body = await parseJsonBody(request, 8192);
    const idemKey = String(request.headers.get("X-Idempotency-Key") || body.idem_key || "").trim();

    const idemRes = await runIdempotentOperation(env.DB, {
      orgId: ctx.orgId,
      actorId: auth.actor.id,
      scope: "v3_dispatch_accept",
      targetId: assignmentId,
      idemKey,
      requestBody: body,
      executor: async () => {
        const cur = await env.DB
          .prepare("SELECT * FROM lead_assignments WHERE id = ? AND org_id = ?")
          .bind(assignmentId, ctx.orgId)
          .first();
        if (!cur) return { status: 404, body: { ok: false, code: "ASSIGNMENT_NOT_FOUND", error: "派单任务不存在" } };
        if (cur.primary_assignee_id !== auth.actor.id && !isManagerRole(ctx)) {
          return { status: 403, body: { ok: false, code: "NOT_ASSIGNEE", error: "仅指定接单人可确认接单" } };
        }
        if (cur.assignment_status !== "pending_accept") {
          return { status: 409, body: { ok: false, code: "ASSIGNMENT_ALREADY_HANDLED", error: `当前派单状态为 ${cur.assignment_status}，不可重复接单` } };
        }

        const expectedVersion = body.version !== undefined ? Number(body.version) : Number(cur.version);
        const now = nowIso();
        const opId = randomId("op");

        const stmts = [
          env.DB
            .prepare(
              `UPDATE lead_assignments
               SET assignment_status = 'accepted',
                   last_op_id = ?,
                   version = version + 1,
                   updated_at = ?
               WHERE id = ? AND org_id = ? AND assignment_status = 'pending_accept' AND version = ?`
            )
            .bind(opId, now, assignmentId, ctx.orgId, expectedVersion),
          env.DB
            .prepare(
              `INSERT INTO assignment_events (id, org_id, assignment_id, op_id, event_type, actor_id, from_assignee_id, to_assignee_id, reason, meta_json, created_at)
               SELECT ?, ?, ?, ?, 'accepted', ?, ?, ?, 'assignee_accepted', '{}', ?
               WHERE EXISTS (
                 SELECT 1 FROM lead_assignments
                 WHERE id = ? AND org_id = ? AND last_op_id = ? AND assignment_status = 'accepted'
               )`
            )
            .bind(
              randomId("aev"),
              ctx.orgId,
              assignmentId,
              opId,
              auth.actor.id,
              cur.primary_assignee_id,
              cur.primary_assignee_id,
              now,
              assignmentId,
              ctx.orgId,
              opId
            ),
        ];

        const batchRes = await executeAtomicBatch(env.DB, stmts);
        const updated = Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes) || 0);
        const inserted = Number((batchRes[1] && batchRes[1].meta && batchRes[1].meta.changes) || 0);
        if (updated !== 1 || inserted !== 1) {
          return { status: 409, body: { ok: false, code: "ASSIGNMENT_CONFLICT", error: "派单已被其他并发操作更新，未产生重复事件" } };
        }

        return {
          status: 200,
          body: {
            ok: true,
            assignment_id: assignmentId,
            assignment_status: "accepted",
            op_id: opId,
            version: expectedVersion + 1,
          },
        };
      },
    });
    return json({ ...idemRes.body, replayed: Boolean(idemRes.replayed) }, idemRes.status, cors);
  }

  // Atomic Reject
  const rejectMatch = path.match(/^\/api\/v3\/dispatch\/([^/]+)\/reject$/);
  if (rejectMatch && method === "POST") {
    const assignmentId = decodeURIComponent(rejectMatch[1]);
    const body = await parseJsonBody(request, 8192);
    const reason = String(body.reason || "").trim();
    if (!reason) return json({ ok: false, code: "REJECT_REASON_REQUIRED", error: "拒单须说明原因以便主管快速改派" }, 400, cors);

    const cur = await env.DB.prepare("SELECT * FROM lead_assignments WHERE id = ? AND org_id = ?").bind(assignmentId, ctx.orgId).first();
    if (!cur) return json({ ok: false, code: "ASSIGNMENT_NOT_FOUND", error: "派单任务不存在" }, 404, cors);
    if (cur.primary_assignee_id !== auth.actor.id && !isManagerRole(ctx)) {
      return json({ ok: false, code: "NOT_ASSIGNEE", error: "仅指定接单人或主管可拒单" }, 403, cors);
    }
    if (cur.assignment_status !== "pending_accept") {
      return json({ ok: false, code: "INVALID_ASSIGNMENT_STATE", error: `当前状态 ${cur.assignment_status} 不可拒单` }, 409, cors);
    }

    const now = nowIso();
    const opId = randomId("op");
    const batchRes = await executeAtomicBatch(env.DB, [
      env.DB
        .prepare(
          `UPDATE lead_assignments
           SET assignment_status = 'rejected', loss_reason = ?, last_op_id = ?, version = version + 1, updated_at = ?
           WHERE id = ? AND org_id = ? AND assignment_status = 'pending_accept' AND version = ?`
        )
        .bind(reason.slice(0, 300), opId, now, assignmentId, ctx.orgId, cur.version),
      env.DB
        .prepare(
          `INSERT INTO assignment_events (id, org_id, assignment_id, op_id, event_type, actor_id, from_assignee_id, to_assignee_id, reason, meta_json, created_at)
           SELECT ?, ?, ?, ?, 'rejected', ?, ?, '', ?, '{}', ?
           WHERE EXISTS (SELECT 1 FROM lead_assignments WHERE id = ? AND org_id = ? AND last_op_id = ? AND assignment_status = 'rejected')`
        )
        .bind(randomId("aev"), ctx.orgId, assignmentId, opId, auth.actor.id, cur.primary_assignee_id, reason.slice(0, 300), now, assignmentId, ctx.orgId, opId),
    ]);
    if (Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes) || 0) !== 1) {
      return json({ ok: false, code: "ASSIGNMENT_CONFLICT", error: "状态已变更，请刷新" }, 409, cors);
    }
    return json({ ok: true, assignment_id: assignmentId, assignment_status: "rejected", op_id: opId }, 200, cors);
  }

  // Atomic Reassign (ENG06 preserves full history in assignment_events)
  const reassignMatch = path.match(/^\/api\/v3\/dispatch\/([^/]+)\/reassign$/);
  if (reassignMatch && method === "POST") {
    if (!isManagerRole(ctx)) {
      return json({ ok: false, code: "FORBIDDEN_REASSIGN", error: "仅主管/总负责人可执行转派" }, 403, cors);
    }
    const assignmentId = decodeURIComponent(reassignMatch[1]);
    const body = await parseJsonBody(request, 8192);
    const toAssignee = String(body.to_assignee_id || "").trim();
    const reason = String(body.reason || "supervisor_reassigned").trim();
    if (!toAssignee) return json({ ok: false, code: "ASSIGNEE_REQUIRED", error: "请指定新接单人 to_assignee_id" }, 400, cors);

    const cur = await env.DB.prepare("SELECT * FROM lead_assignments WHERE id = ? AND org_id = ?").bind(assignmentId, ctx.orgId).first();
    if (!cur) return json({ ok: false, code: "ASSIGNMENT_NOT_FOUND", error: "派单任务不存在" }, 404, cors);

    const validReassignee = await isValidActiveOrgAssignee(env.DB, ctx.orgId, toAssignee);
    if (!validReassignee) {
      return json({ ok: false, code: "INVALID_ASSIGNEE", error: "目标接单人不是当前组织空间的有效在职成员" }, 400, cors);
    }

    const now = nowIso();
    const opId = randomId("op");
    const batchRes = await executeAtomicBatch(env.DB, [
      env.DB
        .prepare(
          `UPDATE lead_assignments
           SET assignment_status = 'pending_accept', primary_assignee_id = ?, assigned_by = ?, last_op_id = ?, version = version + 1, updated_at = ?
           WHERE id = ? AND org_id = ? AND version = ?`
        )
        .bind(toAssignee, auth.actor.id, opId, now, assignmentId, ctx.orgId, cur.version),
      env.DB
        .prepare(
          `INSERT INTO assignment_events (id, org_id, assignment_id, op_id, event_type, actor_id, from_assignee_id, to_assignee_id, reason, meta_json, created_at)
           SELECT ?, ?, ?, ?, 'reassigned', ?, ?, ?, ?, '{}', ?
           WHERE EXISTS (SELECT 1 FROM lead_assignments WHERE id = ? AND org_id = ? AND last_op_id = ?)`
        )
        .bind(randomId("aev"), ctx.orgId, assignmentId, opId, auth.actor.id, cur.primary_assignee_id || "", toAssignee, reason.slice(0, 300), now, assignmentId, ctx.orgId, opId),
    ]);
    if (Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes) || 0) !== 1) {
      return json({ ok: false, code: "ASSIGNMENT_CONFLICT", error: "并发冲突，请刷新重试" }, 409, cors);
    }
    return json({ ok: true, assignment_id: assignmentId, primary_assignee_id: toAssignee, assignment_status: "pending_accept", op_id: opId }, 200, cors);
  }

  // UX02 + V21-P06: Today's 5-Bucket Action Queue, Open Support Requests, Honest SLA Policy & WeChat Desensitized Copy Card
  if (path === "/api/v3/dispatch/my-todos" && method === "GET") {
    const scopeAll = isManagerRole(ctx) && url.searchParams.get("scope") === "all";
    const v6 = await hasV6CollabSchema(env.DB);
    let sql = `
      SELECT a.*,
             s.source_platform, s.acquisition_mode, s.country_en AS sig_country, s.product_line AS sig_product,
             s.demand_summary, s.contact_result, s.next_action, s.next_action_due_at,
             s.draft_count, s.copy_count, s.manual_sent_count, s.fulfillment_readiness,
             i.inquiry_no, i.status AS inquiry_status,
             p.title AS project_title,
             c.canonical_name AS company_name
      FROM lead_assignments a
      LEFT JOIN demand_signals s ON s.id = a.signal_id AND s.org_id = a.org_id
      LEFT JOIN inquiries i ON i.id = a.inquiry_id AND i.org_id = a.org_id
      LEFT JOIN projects p ON p.id = a.project_id AND p.org_id = a.org_id
      LEFT JOIN companies c ON c.id = a.company_id AND c.org_id = a.org_id
      WHERE a.org_id = ?
    `;
    const binds = [ctx.orgId];
    if (!scopeAll) {
      sql += " AND a.primary_assignee_id = ?";
      binds.push(auth.actor.id);
    }
    sql += " ORDER BY a.updated_at DESC LIMIT 100";
    const res = await env.DB.prepare(sql).bind(...binds).all();

    // Load open support requests map & actor support queue when V6 schema is present (V21-P06)
    const openSupportBySignal = new Map();
    const openSupportByInquiry = new Map();
    let mySupportRequests = [];
    if (v6) {
      const openSrRes = await env.DB
        .prepare(
          `SELECT * FROM support_requests
           WHERE org_id = ? AND status IN ('open', 'waiting_requester', 'reopened', 'answered')
           ORDER BY updated_at DESC LIMIT 200`
        )
        .bind(ctx.orgId)
        .all();
      const partnerMasked = isPartnerRole(ctx);
      for (const sr of openSrRes.results || []) {
        const isPendingInternal = sr.status === "open" || sr.status === "reopened" || sr.status === "waiting_requester";
        if (isPendingInternal) {
          if (sr.signal_id) openSupportBySignal.set(sr.signal_id, (openSupportBySignal.get(sr.signal_id) || 0) + 1);
          if (sr.inquiry_id) openSupportByInquiry.set(sr.inquiry_id, (openSupportByInquiry.get(sr.inquiry_id) || 0) + 1);
        }
        const relevantToActor =
          scopeAll || sr.requester_id === auth.actor.id || sr.assignee_id === auth.actor.id;
        if (relevantToActor) {
          mySupportRequests.push({
            ...sr,
            internal_note: partnerMasked ? "" : sr.internal_note,
          });
        }
      }
    }

    const rawPublicBase = String(
      (env && env.PUBLIC_APP_URL) ||
        (ctx.orgSettings && ctx.orgSettings.publicAppUrl) ||
        "https://jasunmr389-ship-it.github.io/friesgo-market/"
    ).trim();
    const publicBase = rawPublicBase.endsWith("/") ? rawPublicBase : `${rawPublicBase}/`;

    const bucketCounts = {
      to_contact: 0,
      waiting_buyer: 0,
      waiting_internal: 0,
      need_specs: 0,
      disputed: 0,
    };

    const items = (res.results || []).map((r) => {
      const openSrCnt =
        (r.signal_id ? openSupportBySignal.get(r.signal_id) || 0 : 0) +
        (r.inquiry_id ? openSupportByInquiry.get(r.inquiry_id) || 0 : 0);

      let legacyBucket = "to_first_contact";
      if (r.assignment_status === "pending_accept" || r.assignment_status === "pending_dispatch") {
        legacyBucket = "pending_accept_or_dispatch";
      } else if (r.inquiry_status === "need_specs" || r.contact_result === "need_specs") {
        legacyBucket = "need_specs";
      } else if (r.inquiry_status === "open" || r.inquiry_status === "rfq_in_progress") {
        legacyBucket = "waiting_internal_quote";
      } else if (r.contact_result === "manual_sent" || r.contact_result === "waiting_reply") {
        legacyBucket = "waiting_buyer_reply";
      }

      // V21-P06 5-bucket taxonomy: to_contact | waiting_buyer | waiting_internal | need_specs | disputed
      let v31Bucket = "to_contact";
      if (
        r.assignment_status === "disputed" ||
        r.business_stage === "disputed" ||
        String(r.loss_reason || "").toLowerCase().includes("dispute")
      ) {
        v31Bucket = "disputed";
      } else if (r.inquiry_status === "need_specs" || r.contact_result === "need_specs") {
        v31Bucket = "need_specs";
      } else if (openSrCnt > 0 || r.inquiry_status === "open" || r.inquiry_status === "rfq_in_progress") {
        v31Bucket = "waiting_internal";
      } else if (
        r.contact_result === "manual_sent" ||
        r.contact_result === "waiting_reply" ||
        r.contact_result === "active_dialogue"
      ) {
        v31Bucket = "waiting_buyer";
      }
      bucketCounts[v31Bucket] += 1;

      const deepLinkUrl = `${publicBase}index.html?v3_org=${encodeURIComponent(ctx.orgId)}&v3_todo=${encodeURIComponent(r.id)}#v3-todo=${encodeURIComponent(r.id)}`;

      // N08: Personal WeChat desensitized copy card with full clickable HTTPS deep link (zero customer phone/email/price/credentials!)
      const wechatSafeCard = [
        `【FriesGo 待办提醒】${r.inquiry_no || r.id}`,
        `国家/产品：${r.sig_country || "待核实"} | ${r.sig_product || "待确认品类"}`,
        `当前状态：${r.assignment_status} / ${r.contact_result || r.business_stage}`,
        `摘要(已脱敏)：${redactPii(String(r.demand_summary || r.project_title || "").slice(0, 120))}`,
        `下一步：${r.next_action || (r.assignment_status === "pending_accept" ? "请登录工作台确认接单" : "请按规范跟进并登记联系结果")}`,
        `直达链接：${deepLinkUrl}`,
      ].join("\n");

      return {
        ...r,
        action_bucket: legacyBucket,
        v31_bucket: v31Bucket,
        open_support_requests_count: openSrCnt,
        deepLinkUrl,
        wechatSafeCard,
      };
    });

    const evCountRow = await env.DB
      .prepare("SELECT event_type, COUNT(*) AS cnt FROM assignment_events WHERE org_id = ? GROUP BY event_type")
      .bind(ctx.orgId)
      .all();

    return json(
      {
        ok: true,
        orgId: ctx.orgId,
        todos: items,
        bucketCounts,
        mySupportRequests,
        slaPolicy: {
          configured: false,
          label: "未设定",
          note: "响应与跟进 SLA 阈值待业务最终确认后配置，当前严禁由工程代填或误报超时。",
        },
        assignmentEventStats: evCountRow.results || [],
      },
      200,
      cors
    );
  }

  // =========================================================================
  // 12b. V3.1 Phase 1 (V21-P06): One-to-Many Internal Collaboration Support Requests
  //      with Optimistic Version CAS, Append-Only Events, & Strict internal_note Isolation
  // =========================================================================
  if (path === "/api/v3/support-requests" && method === "GET") {
    if (!(await hasV6CollabSchema(env.DB))) {
      return json({ ok: false, code: "V6_SCHEMA_NOT_MIGRATED", error: "当前数据库尚未应用 0006_v3_1_collab_and_targets.sql 迁移" }, 503, cors);
    }
    const signalId = String(url.searchParams.get("signal_id") || "").trim();
    const inquiryId = String(url.searchParams.get("inquiry_id") || "").trim();
    const companyId = String(url.searchParams.get("company_id") || "").trim();
    const statusFilter = String(url.searchParams.get("status") || "").trim().toLowerCase();
    const assigneeFilter = String(url.searchParams.get("assignee_id") || "").trim();
    const mineOnly = url.searchParams.get("mine") === "1";
    const includeEvents = url.searchParams.get("include_events") === "1";
    const partnerMasked = isPartnerRole(ctx);

    let sql = "SELECT * FROM support_requests WHERE org_id = ?";
    const binds = [ctx.orgId];
    if (partnerMasked) {
      sql += ` AND (
        requester_id = ? OR assignee_id = ?
        OR (signal_id != '' AND signal_id IN (SELECT id FROM demand_signals WHERE org_id = ? AND (created_by = ? OR referrer_employee_id = ?)))
        OR (inquiry_id != '' AND inquiry_id IN (SELECT id FROM inquiries WHERE org_id = ? AND (created_by = ? OR referrer_employee_id = ? OR primary_owner_id = ?)))
      )`;
      binds.push(
        auth.actor.id,
        auth.actor.id,
        ctx.orgId,
        auth.actor.id,
        auth.actor.id,
        ctx.orgId,
        auth.actor.id,
        auth.actor.id,
        auth.actor.id
      );
    }
    if (signalId) {
      sql += " AND signal_id = ?";
      binds.push(signalId);
    }
    if (inquiryId) {
      sql += " AND inquiry_id = ?";
      binds.push(inquiryId);
    }
    if (companyId) {
      sql += " AND company_id = ?";
      binds.push(companyId);
    }
    if (statusFilter && ["open", "waiting_requester", "answered", "reopened", "closed", "cancelled"].includes(statusFilter)) {
      sql += " AND status = ?";
      binds.push(statusFilter);
    }
    if (assigneeFilter) {
      sql += " AND assignee_id = ?";
      binds.push(assigneeFilter);
    }
    if (mineOnly) {
      sql += " AND (requester_id = ? OR assignee_id = ?)";
      binds.push(auth.actor.id, auth.actor.id);
    }
    sql += " ORDER BY updated_at DESC, id DESC LIMIT 200";
    const res = await env.DB.prepare(sql).bind(...binds).all();
    const rows = res.results || [];

    const eventsByReq = new Map();
    if (includeEvents && rows.length) {
      const evRes = await env.DB
        .prepare("SELECT * FROM support_request_events WHERE org_id = ? ORDER BY created_at ASC, rowid ASC")
        .bind(ctx.orgId)
        .all();
      for (const ev of evRes.results || []) {
        if (!eventsByReq.has(ev.request_id)) eventsByReq.set(ev.request_id, []);
        eventsByReq.get(ev.request_id).push({
          ...ev,
          internal_comment: partnerMasked ? "" : ev.internal_comment,
        });
      }
    }

    const requests = rows.map((r) => ({
      ...r,
      internal_note: partnerMasked ? "" : r.internal_note,
      ...(includeEvents ? { events: eventsByReq.get(r.id) || [] } : {}),
    }));
    return json({ ok: true, support_requests: requests }, 200, cors);
  }

  if (path === "/api/v3/support-requests" && method === "POST") {
    if (!(await hasV6CollabSchema(env.DB))) {
      return json({ ok: false, code: "V6_SCHEMA_NOT_MIGRATED", error: "当前数据库尚未应用 0006_v3_1_collab_and_targets.sql 迁移" }, 503, cors);
    }
    const body = await parseJsonBody(request, 16384);
    const partnerMasked = isPartnerRole(ctx);
    const requestType = String(body.request_type || "tech_spec").trim().toLowerCase();
    if (!VALID_SUPPORT_REQ_TYPES.has(requestType)) {
      return json({ ok: false, code: "INVALID_REQUEST_TYPE", error: "不支持的支持请求类型" }, 400, cors);
    }
    const priority = String(body.priority || "normal").trim().toLowerCase();
    if (!VALID_SUPPORT_REQ_PRIORITIES.has(priority)) {
      return json({ ok: false, code: "INVALID_PRIORITY", error: "优先级仅支持 low / normal / high / urgent" }, 400, cors);
    }
    const title = neutralizeFormulaInjection(sanitizePureText(body.title || "", 160));
    if (title.length < 2) {
      return json({ ok: false, code: "TITLE_REQUIRED", error: "请填写支持请求标题（至少 2 个字符）" }, 400, cors);
    }
    const question = neutralizeFormulaInjection(sanitizePureText(body.question || "", 2000));
    const internalNote = partnerMasked ? "" : neutralizeFormulaInjection(sanitizePureText(body.internal_note || "", 2000));

    const signalId = String(body.signal_id || "").trim();
    let inquiryId = String(body.inquiry_id || "").trim();
    let companyId = String(body.company_id || "").trim();
    let projectId = String(body.project_id || "").trim();

    if (!signalId && !inquiryId && !companyId && !projectId) {
      return json({ ok: false, code: "ANCHOR_REQUIRED", error: "支持请求须关联至少一个业务对象（signal_id / inquiry_id / company_id / project_id）" }, 400, cors);
    }

    if (signalId) {
      const sig = await env.DB.prepare("SELECT * FROM demand_signals WHERE id = ? AND org_id = ?").bind(signalId, ctx.orgId).first();
      if (!sig || !(await canActorAccessSignal(env.DB, ctx, auth.actor.id, sig))) {
        return json({ ok: false, code: "SIGNAL_NOT_FOUND", error: "关联需求信号不存在或无权访问" }, 404, cors);
      }
      if (!inquiryId && sig.linked_inquiry_id) inquiryId = sig.linked_inquiry_id;
      if (!companyId && sig.linked_company_id) companyId = sig.linked_company_id;
      if (!projectId && sig.linked_project_id) projectId = sig.linked_project_id;
    }
    if (inquiryId) {
      const inq = await env.DB.prepare("SELECT * FROM inquiries WHERE id = ? AND org_id = ?").bind(inquiryId, ctx.orgId).first();
      if (!inq) {
        return json({ ok: false, code: "INQUIRY_NOT_FOUND", error: "关联询盘不存在" }, 404, cors);
      }
      if (partnerMasked && inq.created_by !== auth.actor.id && inq.referrer_employee_id !== auth.actor.id && inq.primary_owner_id !== auth.actor.id) {
        return json({ ok: false, code: "INQUIRY_NOT_FOUND", error: "关联询盘不存在或无权访问" }, 404, cors);
      }
      if (!companyId && inq.company_id) companyId = inq.company_id;
      if (!projectId && inq.project_id) projectId = inq.project_id;
    }
    if (partnerMasked && companyId && !(await canPartnerAccessEntity(env.DB, ctx, auth.actor.id, "company", companyId))) {
      return json({ ok: false, code: "COMPANY_NOT_FOUND", error: "关联企业不存在或无权访问" }, 404, cors);
    }
    if (partnerMasked && projectId && !(await canPartnerAccessEntity(env.DB, ctx, auth.actor.id, "project", projectId))) {
      return json({ ok: false, code: "PROJECT_NOT_FOUND", error: "关联项目不存在或无权访问" }, 404, cors);
    }

    const assigneeId = String(body.assignee_id || "").trim();
    if (assigneeId) {
      const validAssignee = await isValidActiveOrgAssignee(env.DB, ctx.orgId, assigneeId);
      if (!validAssignee) {
        return json({ ok: false, code: "INVALID_ASSIGNEE", error: "指定协同处理人不是当前组织空间的有效在职成员" }, 400, cors);
      }
    }

    const reqId = randomId("sreq");
    const evId = randomId("sre");
    const now = nowIso();
    await executeAtomicBatch(env.DB, [
      env.DB
        .prepare(
          `INSERT INTO support_requests (
             id, org_id, signal_id, inquiry_id, company_id, project_id,
             request_type, title, question, status, priority, requester_id, assignee_id,
             external_answer, internal_note, version, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, '', ?, 1, ?, ?)`
        )
        .bind(reqId, ctx.orgId, signalId, inquiryId, companyId, projectId, requestType, title, question, priority, auth.actor.id, assigneeId, internalNote, now, now),
      env.DB
        .prepare(
          `INSERT INTO support_request_events (
             id, org_id, request_id, event_type, actor_id, from_status, to_status,
             from_assignee_id, to_assignee_id, public_comment, internal_comment, version_after, created_at
           ) VALUES (?, ?, ?, 'created', ?, '', 'open', '', ?, ?, ?, 1, ?)`
        )
        .bind(evId, ctx.orgId, reqId, auth.actor.id, assigneeId, question.slice(0, 500), internalNote.slice(0, 500), now),
    ]);

    await writeAuditLog(env.DB, auth.actor, "V31_SUPPORT_REQUEST_CREATED", "support_request", reqId, `org=${ctx.orgId} type=${requestType} sig=${signalId} inq=${inquiryId}`);
    return json(
      {
        ok: true,
        support_request: {
          id: reqId,
          org_id: ctx.orgId,
          signal_id: signalId,
          inquiry_id: inquiryId,
          company_id: companyId,
          project_id: projectId,
          request_type: requestType,
          title,
          question,
          status: "open",
          priority,
          requester_id: auth.actor.id,
          assignee_id: assigneeId,
          external_answer: "",
          internal_note: partnerMasked ? "" : internalNote,
          version: 1,
          created_at: now,
          updated_at: now,
        },
      },
      201,
      cors
    );
  }

  const supportReqDetailMatch = path.match(/^\/api\/v3\/support-requests\/([^/]+)$/);
  if (supportReqDetailMatch && method === "GET") {
    if (!(await hasV6CollabSchema(env.DB))) {
      return json({ ok: false, code: "V6_SCHEMA_NOT_MIGRATED", error: "当前数据库尚未应用 0006 迁移" }, 503, cors);
    }
    const reqId = decodeURIComponent(supportReqDetailMatch[1]);
    const row = await env.DB.prepare("SELECT * FROM support_requests WHERE id = ? AND org_id = ?").bind(reqId, ctx.orgId).first();
    if (!row) return json({ ok: false, code: "SUPPORT_REQUEST_NOT_FOUND", error: "支持请求不存在" }, 404, cors);
    const partnerMasked = isPartnerRole(ctx);
    if (partnerMasked && row.requester_id !== auth.actor.id && row.assignee_id !== auth.actor.id) {
      let allowed = false;
      if (row.signal_id) {
        const sig = await env.DB.prepare("SELECT * FROM demand_signals WHERE id = ? AND org_id = ?").bind(row.signal_id, ctx.orgId).first();
        if (sig && (await canActorAccessSignal(env.DB, ctx, auth.actor.id, sig))) allowed = true;
      }
      if (!allowed) return json({ ok: false, code: "SUPPORT_REQUEST_NOT_FOUND", error: "支持请求不存在或无权访问" }, 404, cors);
    }
    const evRes = await env.DB
      .prepare("SELECT * FROM support_request_events WHERE org_id = ? AND request_id = ? ORDER BY created_at ASC, rowid ASC")
      .bind(ctx.orgId, reqId)
      .all();
    return json(
      {
        ok: true,
        support_request: { ...row, internal_note: partnerMasked ? "" : row.internal_note },
        events: (evRes.results || []).map((e) => ({
          ...e,
          internal_comment: partnerMasked ? "" : e.internal_comment,
        })),
      },
      200,
      cors
    );
  }

  if (supportReqDetailMatch && method === "PATCH") {
    if (!(await hasV6CollabSchema(env.DB))) {
      return json({ ok: false, code: "V6_SCHEMA_NOT_MIGRATED", error: "当前数据库尚未应用 0006 迁移" }, 503, cors);
    }
    const reqId = decodeURIComponent(supportReqDetailMatch[1]);
    const cur = await env.DB.prepare("SELECT * FROM support_requests WHERE id = ? AND org_id = ?").bind(reqId, ctx.orgId).first();
    if (!cur) return json({ ok: false, code: "SUPPORT_REQUEST_NOT_FOUND", error: "支持请求不存在" }, 404, cors);

    const partnerMasked = isPartnerRole(ctx);
    const isRequester = cur.requester_id === auth.actor.id;
    const isAssignee = cur.assignee_id === auth.actor.id;
    const canManage = isManagerRole(ctx) || ctx.role === "independent_user";
    if (partnerMasked && !isRequester && !isAssignee) {
      return json({ ok: false, code: "FORBIDDEN_SUPPORT_REQUEST", error: "无权操作该支持请求" }, 403, cors);
    }

    const body = await parseJsonBody(request, 16384);
    const curVersion = Number(cur.version || 1);
    if (body.expected_version !== undefined && body.expected_version !== null && body.expected_version !== "") {
      const expV = Number(body.expected_version);
      if (!Number.isInteger(expV) || expV !== curVersion) {
        return json(
          {
            ok: false,
            code: "SUPPORT_REQUEST_VERSION_CONFLICT",
            error: `支持请求并发版本冲突（预期 v${expV}，当前最新 v${curVersion}），请刷新后基于最新答复继续操作`,
            current_version: curVersion,
            latest: { ...cur, internal_note: partnerMasked ? "" : cur.internal_note },
          },
          409,
          cors
        );
      }
    }

    const action = String(body.action || "update").trim().toLowerCase();
    let nextStatus = cur.status;
    let nextAssignee = cur.assignee_id || "";
    let nextExternalAnswer = cur.external_answer || "";
    let nextInternalNote = cur.internal_note || "";
    let eventType = "updated";
    const now = nowIso();
    let answeredAt = cur.answered_at || null;
    let closedAt = cur.closed_at || null;
    const commentPublic = neutralizeFormulaInjection(sanitizePureText(body.comment || body.reason || "", 1000));
    const commentInternal = partnerMasked ? "" : neutralizeFormulaInjection(sanitizePureText(body.internal_comment || "", 1000));

    if (action === "answer") {
      if (partnerMasked) {
        return json({ ok: false, code: "FORBIDDEN_SUPPORT_ANSWER", error: "仅内部技术/业务成员或空间所有者可提交正式支持答复" }, 403, cors);
      }
      if (!["open", "waiting_requester", "reopened", "answered"].includes(cur.status)) {
        return json({ ok: false, code: "INVALID_STATE_TRANSITION", error: `当前状态 ${cur.status} 不允许直接答复，请先重开请求` }, 409, cors);
      }
      const ans = neutralizeFormulaInjection(sanitizePureText(body.external_answer || "", 3000));
      if (ans.length < 2) {
        return json({ ok: false, code: "ANSWER_REQUIRED", error: "请填写可供对外沟通使用的正式答复 external_answer（至少 2 个字符）" }, 400, cors);
      }
      nextExternalAnswer = ans;
      if (body.internal_note !== undefined) {
        nextInternalNote = neutralizeFormulaInjection(sanitizePureText(body.internal_note, 2000));
      }
      nextStatus = "answered";
      answeredAt = now;
      if (!nextAssignee) nextAssignee = auth.actor.id;
      eventType = "answered";
    } else if (action === "waiting_requester") {
      if (partnerMasked) {
        return json({ ok: false, code: "FORBIDDEN_SUPPORT_ACTION", error: "仅内部处理人可标记待发起人补充信息" }, 403, cors);
      }
      if (!["open", "reopened"].includes(cur.status)) {
        return json({ ok: false, code: "INVALID_STATE_TRANSITION", error: `当前状态 ${cur.status} 不可转为待补充` }, 409, cors);
      }
      nextStatus = "waiting_requester";
      eventType = "updated";
    } else if (action === "reassign") {
      if (!canManage && !isAssignee && !isInternalRole(ctx)) {
        return json({ ok: false, code: "FORBIDDEN_SUPPORT_REASSIGN", error: "无权转派该支持请求" }, 403, cors);
      }
      if (["closed", "cancelled"].includes(cur.status)) {
        return json({ ok: false, code: "INVALID_STATE_TRANSITION", error: "已关闭或已取消的请求不可转派，请先重开" }, 409, cors);
      }
      const targetAssignee = String(body.assignee_id || "").trim();
      if (!targetAssignee || !(await isValidActiveOrgAssignee(env.DB, ctx.orgId, targetAssignee))) {
        return json({ ok: false, code: "INVALID_ASSIGNEE", error: "目标处理人不是当前组织空间的有效在职成员" }, 400, cors);
      }
      nextAssignee = targetAssignee;
      eventType = "reassigned";
    } else if (action === "cancel") {
      if (!isRequester && !canManage) {
        return json({ ok: false, code: "FORBIDDEN_SUPPORT_CANCEL", error: "仅发起人或主管/空间所有者可取消支持请求" }, 403, cors);
      }
      if (["closed", "cancelled"].includes(cur.status)) {
        return json({ ok: false, code: "INVALID_STATE_TRANSITION", error: `当前状态 ${cur.status} 不可取消` }, 409, cors);
      }
      nextStatus = "cancelled";
      closedAt = now;
      eventType = "cancelled";
    } else if (action === "close") {
      if (!isRequester && !canManage) {
        return json({ ok: false, code: "FORBIDDEN_SUPPORT_CLOSE", error: "仅发起人或主管/空间所有者可关闭支持请求" }, 403, cors);
      }
      if (["closed", "cancelled"].includes(cur.status)) {
        return json({ ok: false, code: "INVALID_STATE_TRANSITION", error: `当前状态 ${cur.status} 无需重复关闭` }, 409, cors);
      }
      nextStatus = "closed";
      closedAt = now;
      eventType = "closed";
    } else if (action === "reopen") {
      if (!isRequester && !canManage) {
        return json({ ok: false, code: "FORBIDDEN_SUPPORT_REOPEN", error: "仅发起人或主管/空间所有者可重开支持请求" }, 403, cors);
      }
      if (!["answered", "closed", "cancelled"].includes(cur.status)) {
        return json({ ok: false, code: "INVALID_STATE_TRANSITION", error: `当前状态 ${cur.status} 不需要重开` }, 409, cors);
      }
      if (commentPublic.length < 3) {
        return json({ ok: false, code: "REOPEN_REASON_REQUIRED", error: "重开支持请求须填写至少 3 个字符的原因" }, 400, cors);
      }
      nextStatus = "reopened";
      closedAt = null;
      if (body.assignee_id) {
        const targetAssignee = String(body.assignee_id).trim();
        if (!(await isValidActiveOrgAssignee(env.DB, ctx.orgId, targetAssignee))) {
          return json({ ok: false, code: "INVALID_ASSIGNEE", error: "目标处理人无效" }, 400, cors);
        }
        nextAssignee = targetAssignee;
      }
      eventType = "reopened";
    } else if (action === "update") {
      if (!partnerMasked && body.internal_note !== undefined) {
        nextInternalNote = neutralizeFormulaInjection(sanitizePureText(body.internal_note, 2000));
      }
      if (body.external_answer !== undefined && !partnerMasked) {
        nextExternalAnswer = neutralizeFormulaInjection(sanitizePureText(body.external_answer, 3000));
      }
      eventType = "updated";
    } else {
      return json({ ok: false, code: "INVALID_SUPPORT_ACTION", error: "不支持的操作类型（支持 answer/waiting_requester/reassign/cancel/close/reopen/update）" }, 400, cors);
    }

    const nextVersion = curVersion + 1;
    const evId = randomId("sre");
    const batchRes = await executeAtomicBatch(env.DB, [
      env.DB
        .prepare(
          `UPDATE support_requests
           SET status = ?, assignee_id = ?, external_answer = ?, internal_note = ?,
               version = ?, answered_at = ?, closed_at = ?, updated_at = ?
           WHERE id = ? AND org_id = ? AND version = ?`
        )
        .bind(nextStatus, nextAssignee, nextExternalAnswer, nextInternalNote, nextVersion, answeredAt, closedAt, now, reqId, ctx.orgId, curVersion),
      env.DB
        .prepare(
          `INSERT INTO support_request_events (
             id, org_id, request_id, event_type, actor_id, from_status, to_status,
             from_assignee_id, to_assignee_id, public_comment, internal_comment, version_after, created_at
           )
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           WHERE EXISTS (
             SELECT 1 FROM support_requests WHERE id = ? AND org_id = ? AND version = ?
           )`
        )
        .bind(
          evId,
          ctx.orgId,
          reqId,
          eventType,
          auth.actor.id,
          cur.status,
          nextStatus,
          cur.assignee_id || "",
          nextAssignee,
          (commentPublic || (action === "answer" ? nextExternalAnswer.slice(0, 500) : "")).slice(0, 1000),
          (commentInternal || (!partnerMasked && body.internal_note !== undefined ? nextInternalNote.slice(0, 500) : "")).slice(0, 1000),
          nextVersion,
          now,
          reqId,
          ctx.orgId,
          nextVersion
        ),
    ]);

    if (Number((batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes) || 0) !== 1) {
      return json({ ok: false, code: "SUPPORT_REQUEST_VERSION_CONFLICT", error: "支持请求并发更新冲突，请刷新后重试" }, 409, cors);
    }

    await writeAuditLog(env.DB, auth.actor, `V31_SUPPORT_REQUEST_${eventType.toUpperCase()}`, "support_request", reqId, `org=${ctx.orgId} ${cur.status}->${nextStatus} v=${nextVersion}`);
    return json(
      {
        ok: true,
        support_request: {
          ...cur,
          status: nextStatus,
          assignee_id: nextAssignee,
          external_answer: nextExternalAnswer,
          internal_note: partnerMasked ? "" : nextInternalNote,
          version: nextVersion,
          answered_at: answeredAt,
          closed_at: closedAt,
          updated_at: now,
        },
        event_id: evId,
      },
      200,
      cors
    );
  }

  // =========================================================================
  // 13. ENG03 / S04 Auth-Proxied Sensitive Attachments (Zero Presigned URLs; Immediate 401 on Revoke; Partner Least-Privilege Visibility)
  // =========================================================================
  if (path === "/api/v3/attachments" && method === "POST") {
    const body = await parseJsonBody(request, 512 * 1024);
    const filename = String(body.filename || "evidence.txt").trim().slice(0, 120);
    const contentType = String(body.content_type || "text/plain; charset=utf-8").trim().slice(0, 80);
    const entityType = String(body.entity_type || "demand_signal").trim().slice(0, 40);
    const entityId = String(body.entity_id || "").trim().slice(0, 80);
    if (!VALID_ATTACH_ENTITY_TYPES.has(entityType)) {
      return json({ ok: false, code: "INVALID_ENTITY_TYPE", error: "不支持的附件关联业务类型" }, 400, cors);
    }
    let contentB64 = String(body.content_b64 || "").trim();
    if (!contentB64 && typeof body.content_text === "string") {
      contentB64 = bytesToBase64(new TextEncoder().encode(body.content_text));
    }
    if (!contentB64 || !entityId) {
      return json({ ok: false, code: "ATTACHMENT_INVALID", error: "缺少附件内容或关联 entity_id" }, 400, cors);
    }
    // S04: Partner can ONLY upload attachments to entities they own or are actively assigned to
    if (isPartnerRole(ctx)) {
      const canAttach = await canPartnerAccessEntity(env.DB, ctx, auth.actor.id, entityType, entityId);
      if (!canAttach) {
        return json({ ok: false, code: "RESOURCE_NOT_FOUND", error: "关联业务对象不存在或无权上传附件" }, 404, cors);
      }
    }
    const rawBytes = base64ToBytes(contentB64);
    if (rawBytes.length > 262144) {
      return json({ ok: false, code: "ATTACHMENT_TOO_LARGE", error: "首阶段单附件上限为 256 KB" }, 413, cors);
    }
    // S04: Default visibility is 'internal_only' for internal/owner uploads; partner uploads default 'org_authorized'
    const requestedVis = String(body.visibility || "").trim();
    const visibility = isPartnerRole(ctx)
      ? "org_authorized"
      : requestedVis === "org_authorized"
      ? "org_authorized"
      : "internal_only";

    const sha = await sha256Hex(contentB64);
    const id = randomId("att");
    const now = nowIso();
    const expiresAt = body.expires_days ? addDaysIso(Math.min(365, Math.max(1, Number(body.expires_days)))) : addDaysIso(90);

    await env.DB
      .prepare(
        `INSERT INTO attachments_meta (id, org_id, entity_type, entity_id, filename, content_type, size_bytes, sha256, content_b64, visibility, uploaded_by, expires_at, deleted_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
      )
      .bind(id, ctx.orgId, entityType, entityId, filename, contentType, rawBytes.length, sha, contentB64, visibility, auth.actor.id, expiresAt, now)
      .run();

    return json(
      {
        ok: true,
        attachment: {
          id,
          org_id: ctx.orgId,
          entity_type: entityType,
          entity_id: entityId,
          visibility,
          filename,
          content_type: contentType,
          size_bytes: rawBytes.length,
          sha256: sha,
          downloadPath: `/api/v3/attachments/${id}`,
          accessModel: "worker_auth_proxied_no_presigned_url",
        },
      },
      201,
      cors
    );
  }

  const attachGetMatch = path.match(/^\/api\/v3\/attachments\/([^/]+)$/);
  if (attachGetMatch && method === "GET") {
    const attachId = decodeURIComponent(attachGetMatch[1]);
    const row = await env.DB
      .prepare("SELECT * FROM attachments_meta WHERE id = ? AND org_id = ? AND deleted_at IS NULL")
      .bind(attachId, ctx.orgId)
      .first();
    if (!row || !(await canActorAccessAttachment(env.DB, ctx, auth.actor.id, row))) {
      return json({ ok: false, code: "ATTACHMENT_NOT_FOUND", error: "附件不存在或无权访问" }, 404, cors);
    }
    if (row.expires_at && row.expires_at <= nowIso()) {
      return json({ ok: false, code: "ATTACHMENT_EXPIRED", error: "附件已超过保存期限" }, 410, cors);
    }
    const bytes = base64ToBytes(row.content_b64 || "");
    return new Response(bytes, {
      status: 200,
      headers: {
        ...cors,
        "Content-Type": row.content_type || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${String(row.filename || "file").replace(/"/g, "")}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "X-Content-Type-Options": "nosniff",
        "X-FG-Access-Model": "worker-auth-proxied",
      },
    });
  }

  return null;
}
