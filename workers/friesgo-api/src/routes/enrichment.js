// FriesGo Global V4.0 Phase 3: Contact Waterfall Enrichment, Live MX Email Verifier & RFQ Visit Signals API
// Endpoints:
//   - POST /api/enrichment/verify-email  : Syntax + Disposable guard + Real DNS-over-HTTPS MX verification (D1 cached)
//   - POST /api/enrichment/crawl-domain  : SSRF-safe public website homepage+/contact crawl for emails, phones & WhatsApp links
//   - GET  /api/enrichment/rfq-visits    : Bot-filtered real-human RFQ page visit & dwell signals (A-tier return radar)

import { requireLegacyMainInternal } from "../auth.js";
import { json, nowIso, parseJsonBody } from "../utils.js";

function safeStr(v, maxLen = 200) {
  return String(v == null ? "" : v).trim().slice(0, maxLen);
}

const EMAIL_RE = /^[a-zA-Z0-9._%+\-]{1,64}@[a-zA-Z0-9.\-]{1,253}\.[a-zA-Z]{2,16}$/;
const EMAIL_SCAN_RE = /[a-zA-Z0-9._%+\-]{1,64}@[a-zA-Z0-9.\-]{1,120}\.[a-zA-Z]{2,12}/g;
const WA_LINK_RE = /(?:wa\.me\/|api\.whatsapp\.com\/send\?[^"'\s<>]*phone=)\+?(\d{7,15})/gi;
const TEL_LINK_RE = /href=["']tel:([^"']{7,24})["']/gi;

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "yopmail.com",
  "trashmail.com", "sharklasers.com", "throwawaymail.com", "dispostable.com", "getnada.com",
  "fakeinbox.com", "mohmal.com", "temp-mail.org",
]);

const IGNORE_EMAIL_PREFIXES = new Set([
  "noreply", "no-reply", "donotreply", "mailer-daemon", "postmaster", "abuse", "webmaster", "privacy", "dmca",
]);

const IGNORE_EMAIL_EXT_RE = /\.(?:png|jpg|jpeg|gif|svg|webp|css|js|ico|woff|woff2|pdf)$/i;

export function isSafePublicCrawlHost(hostname) {
  const h = String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h.indexOf(".") < 0) return false;
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".localhost")) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) {
    const parts = h.split(".").map((n) => parseInt(n, 10));
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return false;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return false;
    if (parts[0] === 169 && parts[1] === 254) return false;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return false;
    if (parts[0] === 192 && parts[1] === 168) return false;
    if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return false;
    if (parts[0] >= 224) return false;
  }
  if (h.includes(":")) return false; // Block raw IPv6 literals to avoid link-local/loopback SSRF
  return true;
}

export async function verifyEmailMx(emailRaw, env, orgId = "org_friesgo_main") {
  const email = safeStr(emailRaw, 160).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return {
      ok: true,
      email,
      status: "invalid_syntax",
      deliverable: false,
      mxRecords: [],
      cached: false,
      reason: "邮箱格式不正确",
    };
  }
  const domain = email.split("@")[1];
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      ok: true,
      email,
      domain,
      status: "invalid_disposable",
      deliverable: false,
      mxRecords: [],
      cached: false,
      reason: "一次性临时邮箱域名，已拦截防退信",
    };
  }

  const cacheKey = `mx:${domain}`;
  const now = nowIso();
  try {
    const hit = await env.DB
      .prepare("SELECT status, result_json, checked_at, expires_at FROM contact_enrich_cache WHERE cache_key = ? AND expires_at > ?")
      .bind(cacheKey, now)
      .first();
    if (hit) {
      const parsed = JSON.parse(hit.result_json || "{}");
      return {
        ok: true,
        email,
        domain,
        status: hit.status,
        deliverable: hit.status === "valid",
        mxRecords: parsed.mxRecords || [],
        reason: parsed.reason || (hit.status === "valid" ? "MX 邮件服务器有效（缓存）" : "域名无有效 MX 记录（缓存）"),
        cached: true,
        checkedAt: hit.checked_at,
      };
    }
  } catch {
    // Cache table optional if migration 0009 not yet applied
  }

  const fetchImpl = typeof env._mockEnrichFetch === "function" ? env._mockEnrichFetch : fetch;
  let status = "unknown";
  let mxRecords = [];
  let reason = "";

  try {
    const dohUrl = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`;
    const res = await fetchImpl(dohUrl, {
      method: "GET",
      headers: { Accept: "application/dns-json" },
    });
    const data = await res.json().catch(() => ({}));
    const answers = Array.isArray(data.Answer) ? data.Answer : [];
    mxRecords = answers
      .filter((a) => Number(a && a.type) === 15 && a.data)
      .map((a) => String(a.data).trim())
      .slice(0, 5);
    if (mxRecords.length > 0) {
      status = "valid";
      reason = `查到 ${mxRecords.length} 条有效 MX 邮件服务器记录，可安全发信`;
    } else if (Number(data.Status) === 3 || Number(data.Status) === 0) {
      status = "invalid_no_mx";
      reason = "该域名未配置 MX 邮件服务器（发信必退，建议改用 WhatsApp 或重新找邮）";
    } else {
      status = "unknown";
      reason = "DNS 查询返回不确定状态，请人工核实";
    }
  } catch (err) {
    status = "unknown";
    reason = "DNS MX 查询超时或网络异常：" + String(err).slice(0, 80);
  }

  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  try {
    await env.DB
      .prepare(
        `INSERT OR REPLACE INTO contact_enrich_cache (cache_key, org_id, kind, status, result_json, checked_at, expires_at)
         VALUES (?, ?, 'email_verify', ?, ?, ?, ?)`
      )
      .bind(cacheKey, orgId, status, JSON.stringify({ mxRecords, reason }), now, expiresAt)
      .run();
  } catch {
    // Non-fatal if cache table missing
  }

  return {
    ok: true,
    email,
    domain,
    status,
    deliverable: status === "valid",
    mxRecords,
    reason,
    cached: false,
    checkedAt: now,
  };
}

function extractContactsFromHtml(htmlText) {
  const text = String(htmlText || "").slice(0, 200_000);
  const emailSet = new Set();
  const waSet = new Set();
  const phoneSet = new Set();

  let m;
  EMAIL_SCAN_RE.lastIndex = 0;
  while ((m = EMAIL_SCAN_RE.exec(text)) !== null) {
    const em = m[0].toLowerCase();
    if (IGNORE_EMAIL_EXT_RE.test(em)) continue;
    const prefix = em.split("@")[0];
    if (IGNORE_EMAIL_PREFIXES.has(prefix)) continue;
    if (em.endsWith("@example.com") || em.endsWith("@sentry.io") || em.endsWith("@wixpress.com")) continue;
    emailSet.add(em);
    if (emailSet.size >= 12) break;
  }

  WA_LINK_RE.lastIndex = 0;
  while ((m = WA_LINK_RE.exec(text)) !== null) {
    const digits = m[1].replace(/[^\d]/g, "");
    if (digits.length >= 8 && digits.length <= 15) waSet.add("+" + digits);
    if (waSet.size >= 6) break;
  }

  TEL_LINK_RE.lastIndex = 0;
  while ((m = TEL_LINK_RE.exec(text)) !== null) {
    const raw = m[1].replace(/%20/g, " ").trim();
    const digits = raw.replace(/[^\d]/g, "");
    if (digits.length >= 8 && digits.length <= 15) phoneSet.add(raw.startsWith("+") ? ("+" + digits) : digits);
    if (phoneSet.size >= 6) break;
  }

  return {
    emails: Array.from(emailSet),
    whatsapps: Array.from(waSet),
    phones: Array.from(phoneSet),
  };
}

export async function handleEnrichmentRoutes(request, env, cors, url) {
  const p = url.pathname;
  if (!p.startsWith("/api/enrichment/")) return null;

  const auth = await requireLegacyMainInternal(request, env, cors);
  if (!auth.ok) return auth.response;
  const orgId = safeStr(auth.orgId || auth.actor.org_id || "org_friesgo_main", 64) || "org_friesgo_main";

  // 1. POST /api/enrichment/verify-email
  if (p === "/api/enrichment/verify-email" && request.method === "POST") {
    const body = await parseJsonBody(request, 8192);
    const email = safeStr(body.email, 160);
    if (!email) return json({ ok: false, code: "MISSING_EMAIL", error: "请提供待验真的邮箱地址" }, 400, cors);
    const res = await verifyEmailMx(email, env, orgId);
    return json(res, 200, cors);
  }

  // 2. POST /api/enrichment/crawl-domain (SSRF-protected L1 public website email/WhatsApp extractor)
  if (p === "/api/enrichment/crawl-domain" && request.method === "POST") {
    const body = await parseJsonBody(request, 8192);
    let rawUrl = safeStr(body.url || body.domain, 300);
    if (!rawUrl) return json({ ok: false, code: "MISSING_URL", error: "请提供企业官网域名或网址" }, 400, cors);
    if (!/^https?:\/\//i.test(rawUrl)) rawUrl = "https://" + rawUrl;
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return json({ ok: false, code: "INVALID_URL", error: "官网网址格式无效" }, 400, cors);
    }
    if ((parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") || !isSafePublicCrawlHost(parsedUrl.hostname)) {
      return json({ ok: false, code: "SSRF_BLOCKED", error: "出于安全策略，禁止抓取内网/本地地址" }, 400, cors);
    }

    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");
    const cacheKey = `crawl:${host}`;
    const now = nowIso();
    const force = Boolean(body.force);
    if (!force) {
      try {
        const hit = await env.DB
          .prepare("SELECT status, result_json, checked_at FROM contact_enrich_cache WHERE cache_key = ? AND expires_at > ?")
          .bind(cacheKey, now)
          .first();
        if (hit) {
          const parsed = JSON.parse(hit.result_json || "{}");
          return json({ ok: true, domain: host, cached: true, checkedAt: hit.checked_at, ...parsed }, 200, cors);
        }
      } catch {
        // Optional cache
      }
    }

    const fetchImpl = typeof env._mockEnrichFetch === "function" ? env._mockEnrichFetch : fetch;
    async function fetchPublicHtmlSafe(startUrl, maxRedirects = 2) {
      let curUrl = startUrl;
      for (let hop = 0; hop <= maxRedirects; hop++) {
        const u = new URL(curUrl);
        if ((u.protocol !== "http:" && u.protocol !== "https:") || !isSafePublicCrawlHost(u.hostname)) {
          return null;
        }
        const res = await fetchImpl(curUrl, {
          method: "GET",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; FriesGoContactFinder/4.0)",
            Accept: "text/html,application/xhtml+xml",
          },
          redirect: "manual",
        });
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get("location");
          if (!loc || hop === maxRedirects) return null;
          curUrl = new URL(loc, curUrl).href;
          continue;
        }
        return res;
      }
      return null;
    }

    const targets = [parsedUrl.origin + "/", parsedUrl.origin + "/contact"];
    const mergedEmails = new Set();
    const mergedWa = new Set();
    const mergedPhones = new Set();
    let pagesFetched = 0;

    for (const target of targets) {
      try {
        const res = await fetchPublicHtmlSafe(target, 2);
        if (!res || !res.ok) continue;
        const ctype = String(res.headers.get("content-type") || "").toLowerCase();
        if (ctype && !ctype.includes("text/") && !ctype.includes("html") && !ctype.includes("xml")) continue;
        const text = await res.text();
        pagesFetched++;
        const ext = extractContactsFromHtml(text);
        ext.emails.forEach((x) => mergedEmails.add(x));
        ext.whatsapps.forEach((x) => mergedWa.add(x));
        ext.phones.forEach((x) => mergedPhones.add(x));
      } catch {
        // Ignore single subpage failure
      }
    }

    // Prioritize sales/info/export/procurement emails first
    const emailsArr = Array.from(mergedEmails).sort((a, b) => {
      const score = (e) => (/^(sales|export|info|procurement|purchasing|inquiry|contact|rfq)@/i.test(e) ? 0 : 1);
      return score(a) - score(b);
    });
    const waArr = Array.from(mergedWa);
    const phoneArr = Array.from(mergedPhones);

    // Run MX verify on top discovered email automatically
    let topEmailMx = null;
    if (emailsArr.length) {
      topEmailMx = await verifyEmailMx(emailsArr[0], env, orgId);
    }

    const resultPayload = {
      status: emailsArr.length || waArr.length || phoneArr.length ? "enriched" : "not_found",
      pagesFetched,
      emails: emailsArr.slice(0, 8),
      whatsapps: waArr.slice(0, 5),
      phones: phoneArr.slice(0, 5),
      topEmailMx,
    };

    const expiresAt = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
    try {
      await env.DB
        .prepare(
          `INSERT OR REPLACE INTO contact_enrich_cache (cache_key, org_id, kind, status, result_json, checked_at, expires_at)
           VALUES (?, ?, 'domain_crawl', ?, ?, ?, ?)`
        )
        .bind(cacheKey, orgId, resultPayload.status, JSON.stringify(resultPayload), now, expiresAt)
        .run();
    } catch {
      // Optional cache
    }

    return json({ ok: true, domain: host, cached: false, checkedAt: now, ...resultPayload }, 200, cors);
  }

  // 3. GET /api/enrichment/rfq-visits (A-tier real-human RFQ quote page visit signals)
  if (p === "/api/enrichment/rfq-visits" && request.method === "GET") {
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10) || 20));
    try {
      const res = await env.DB
        .prepare(
          `SELECT id, lead_ref, rep_id, lang, prod_hint, country_hint, event_type,
                  max_dwell_ms, visit_count, clicked_whatsapp, submitted_rfq, first_seen_at, last_seen_at
           FROM rfq_visit_events
           WHERE org_id = ?
           ORDER BY last_seen_at DESC
           LIMIT ?`
        )
        .bind(orgId, limit)
        .all();
      return json({ ok: true, visits: res.results || [] }, 200, cors);
    } catch {
      return json({ ok: true, visits: [], schemaNote: "0009 migration pending" }, 200, cors);
    }
  }

  return null;
}
