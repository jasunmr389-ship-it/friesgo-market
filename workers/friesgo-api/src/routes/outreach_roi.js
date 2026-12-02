// FriesGo Global V4.0 Phase 4:
//   - Optional Secondary-Domain HTTP Outreach (Resend / Brevo) with Primary-Domain Isolation,
//     Pre-Send MX Guard, Opt-Out & Prior-Bounce Suppression, Daily Warm-Up Cap & Webhook Tracking
//   - Multi-Channel x Language x Country x Competitor Watchlist ROI Analytics Dashboard
//
// Routes:
//   - GET  /api/outreach/status
//   - POST /api/outreach/send
//   - GET  /api/outreach/sends
//   - POST /api/webhooks/outreach   (fail-closed shared secret X-Outreach-Webhook-Secret)
//   - GET  /api/analytics/roi

import { checkSystemMaintenanceGate, requireLegacyMainInternal } from "../auth.js";
import { randomId, timingSafeEqualStr } from "../crypto.js";
import { json, nowIso, parseJsonBody } from "../utils.js";
import { verifyEmailMx } from "./enrichment.js";

function safeStr(v, maxLen = 200) {
  return String(v == null ? "" : v).trim().slice(0, maxLen);
}

function bjtYmd(date = new Date()) {
  const bjt = new Date(date.getTime() + 8 * 3600 * 1000);
  return bjt.toISOString().slice(0, 10);
}

function extractEmailAddress(raw) {
  const s = safeStr(raw, 200);
  const m = s.match(/<([^<>\s]+@[^<>\s]+)>/);
  return (m ? m[1] : s).trim().toLowerCase();
}

function extractDomain(emailOrRaw) {
  const em = extractEmailAddress(emailOrRaw);
  const idx = em.lastIndexOf("@");
  return idx > 0 ? em.slice(idx + 1).toLowerCase().replace(/^www\./, "") : "";
}

function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function textToSafeHtml(text) {
  const paras = String(text || "")
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px;line-height:1.6">${escHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222">${paras}</div>`;
}

function resolveOutreachProvider(env) {
  const resendKey = safeStr(env && env.RESEND_API_KEY, 200);
  const brevoKey = safeStr(env && env.BREVO_API_KEY, 200);
  const fromEmailRaw = safeStr(env && env.OUTREACH_FROM_EMAIL, 200);
  const fromEmail = extractEmailAddress(fromEmailRaw);
  const fromDomain = extractDomain(fromEmail);
  const dailyLimit = Math.max(1, Math.min(500, parseInt(String((env && env.OUTREACH_DAILY_LIMIT) || "50"), 10) || 50));
  const blockedPrimaryDomains = safeStr(env && env.OUTREACH_BLOCKED_PRIMARY_DOMAINS, 500)
    .split(/[,;\s]+/)
    .map((d) => d.trim().toLowerCase().replace(/^www\./, ""))
    .filter(Boolean);

  let provider = "";
  let apiKey = "";
  if (resendKey) {
    provider = "resend";
    apiKey = resendKey;
  } else if (brevoKey) {
    provider = "brevo";
    apiKey = brevoKey;
  }

  return {
    configured: Boolean(provider && fromEmail && fromDomain),
    provider,
    apiKey,
    fromEmailRaw: fromEmailRaw || fromEmail,
    fromEmail,
    fromDomain,
    dailyLimit,
    blockedPrimaryDomains,
  };
}

const STATUS_RANK = {
  sent: 1,
  delivered: 2,
  opened: 3,
  clicked: 4,
  bounced: 5,
  complained: 6,
};

function normalizeWebhookEvent(payload) {
  const p = payload && typeof payload === "object" ? payload : {};

  // Resend format: { type: "email.opened", data: { email_id: "...", to: ["..."], bounce: { message: "..." } } }
  const resendType = safeStr(p.type, 64).toLowerCase();
  if (resendType.startsWith("email.")) {
    const d = p.data && typeof p.data === "object" ? p.data : {};
    const msgId = safeStr(d.email_id || d.id, 160);
    const toRaw = Array.isArray(d.to) ? d.to[0] : d.to;
    const toEmail = extractEmailAddress(toRaw || "");
    const bounceReason = safeStr((d.bounce && (d.bounce.message || d.bounce.reason)) || d.reason || "", 240);
    const map = {
      "email.sent": "sent",
      "email.delivered": "delivered",
      "email.opened": "opened",
      "email.clicked": "clicked",
      "email.bounced": "bounced",
      "email.complained": "complained",
    };
    const event = map[resendType] || "";
    return event ? { provider: "resend", event, msgId, toEmail, bounceReason } : null;
  }

  // Brevo format: { event: "opened"|"unique_opened"|"delivered"|"click"|"hard_bounce"|"soft_bounce"|"spam", "message-id": "...", email: "...", reason: "..." }
  const brevoEvt = safeStr(p.event, 64).toLowerCase();
  if (brevoEvt) {
    const msgId = safeStr(p["message-id"] || p.message_id || p.messageId, 160);
    const toEmail = extractEmailAddress(p.email || "");
    const bounceReason = safeStr(p.reason || p.tag || "", 240);
    const map = {
      request: "sent",
      delivered: "delivered",
      opened: "opened",
      unique_opened: "opened",
      click: "clicked",
      hard_bounce: "bounced",
      soft_bounce: "bounced",
      invalid_email: "bounced",
      blocked: "bounced",
      spam: "complained",
      unsubscribed: "complained",
    };
    const event = map[brevoEvt] || "";
    return event ? { provider: "brevo", event, msgId, toEmail, bounceReason } : null;
  }

  return null;
}

async function isEmailOptedOut(db, orgId, emailLower) {
  try {
    const hit = await db
      .prepare(
        `SELECT cc.id
         FROM company_contacts cc
         JOIN companies c ON c.id = cc.company_id
         WHERE c.org_id = ?
           AND LOWER(cc.email) = LOWER(?)
           AND (c.opt_out_status != 'none' OR c.compliance_status = 'blocked' OR cc.opt_out_flag = 1)
         LIMIT 1`
      )
      .bind(orgId, emailLower)
      .first();
    return Boolean(hit);
  } catch {
    return false;
  }
}

async function getPriorBounceOrComplaint(db, orgId, emailLower) {
  try {
    const hit = await db
      .prepare(
        `SELECT status, bounce_reason, last_event_at
         FROM outreach_sends
         WHERE org_id = ? AND LOWER(to_email) = LOWER(?) AND status IN ('bounced', 'complained')
         ORDER BY last_event_at DESC
         LIMIT 1`
      )
      .bind(orgId, emailLower)
      .first();
    return hit || null;
  } catch {
    return null;
  }
}

export async function handleOutreachRoiRoutes(request, env, cors, url) {
  const p = url.pathname;
  if (!p.startsWith("/api/outreach/") && p !== "/api/webhooks/outreach" && p !== "/api/analytics/roi") {
    return null;
  }

  // 0. Public Provider Webhook: POST /api/webhooks/outreach (Fail-Closed shared secret)
  if (p === "/api/webhooks/outreach" && request.method === "POST") {
    const expectedSecret = safeStr(env && env.OUTREACH_WEBHOOK_SECRET, 200);
    if (!expectedSecret) {
      return json({ ok: false, code: "WEBHOOK_SECRET_NOT_CONFIGURED", error: "Webhook 密钥未配置（Fail-Closed）" }, 503, cors);
    }
    const provided = safeStr(
      request.headers.get("X-Outreach-Webhook-Secret") ||
        request.headers.get("X-Webhook-Secret") ||
        url.searchParams.get("secret") ||
        "",
      200
    );
    if (!provided || !timingSafeEqualStr(provided, expectedSecret)) {
      return json({ ok: false, code: "WEBHOOK_UNAUTHORIZED", error: "Webhook 签名校验失败" }, 401, cors);
    }

    const gate = await checkSystemMaintenanceGate(env.DB);
    if (!gate.allowed) {
      return json({ ok: false, code: gate.code || "SYSTEM_RESTORE_FROZEN", error: "系统维护冻结中" }, 503, cors);
    }

    const body = await parseJsonBody(request, 65536);
    const norm = normalizeWebhookEvent(body);
    if (!norm) {
      return json({ ok: true, ignored: true, reason: "unsupported_event_payload" }, 202, cors);
    }

    const now = nowIso();
    let row = null;
    try {
      if (norm.msgId) {
        row = await env.DB
          .prepare("SELECT id, status, open_count, click_count, bounce_reason FROM outreach_sends WHERE provider_msg_id = ? LIMIT 1")
          .bind(norm.msgId)
          .first();
      }
      if (!row && norm.toEmail) {
        row = await env.DB
          .prepare("SELECT id, status, open_count, click_count, bounce_reason FROM outreach_sends WHERE LOWER(to_email) = LOWER(?) ORDER BY sent_at DESC LIMIT 1")
          .bind(norm.toEmail)
          .first();
      }
      if (!row) {
        return json({ ok: true, matched: false, event: norm.event }, 202, cors);
      }

      const curRank = STATUS_RANK[row.status] || 0;
      const newRank = STATUS_RANK[norm.event] || 0;
      const nextStatus = newRank >= curRank ? norm.event : row.status;
      const nextOpens = Number(row.open_count || 0) + (norm.event === "opened" ? 1 : 0);
      const nextClicks = Number(row.click_count || 0) + (norm.event === "clicked" ? 1 : 0);
      const nextReason = norm.bounceReason || row.bounce_reason || "";

      await env.DB
        .prepare(
          `UPDATE outreach_sends
           SET status = ?, open_count = ?, click_count = ?, bounce_reason = ?, last_event_at = ?
           WHERE id = ?`
        )
        .bind(nextStatus, nextOpens, nextClicks, nextReason, now, row.id)
        .run();

      return json(
        { ok: true, matched: true, id: row.id, provider: norm.provider, event: norm.event, status: nextStatus, openCount: nextOpens, clickCount: nextClicks },
        200,
        cors
      );
    } catch {
      return json({ ok: true, matched: false, reason: "schema_not_ready" }, 202, cors);
    }
  }

  // All remaining routes require authenticated Legacy Main Internal actor
  const auth = await requireLegacyMainInternal(request, env, cors);
  if (!auth.ok) return auth.response;
  const orgId = safeStr(auth.orgId || auth.actor.org_id || "org_friesgo_main", 64) || "org_friesgo_main";
  const actorId = safeStr((auth.actor && (auth.actor.id || auth.actor.login_id)) || "", 64);

  // 1. GET /api/outreach/status
  if (p === "/api/outreach/status" && request.method === "GET") {
    const cfg = resolveOutreachProvider(env);
    const today = bjtYmd();
    let dailyUsed = 0;
    let schemaReady = true;
    try {
      const cntRow = await env.DB
        .prepare("SELECT COUNT(*) AS cnt FROM outreach_sends WHERE org_id = ? AND sent_ymd = ? AND provider != 'manual_copy'")
        .bind(orgId, today)
        .first();
      dailyUsed = Number((cntRow && cntRow.cnt) || 0);
    } catch {
      schemaReady = false;
    }
    const primaryBlocked = cfg.fromDomain && cfg.blockedPrimaryDomains.includes(cfg.fromDomain);
    return json(
      {
        ok: true,
        configured: cfg.configured && !primaryBlocked,
        provider: cfg.provider || "none",
        fromEmail: cfg.fromEmail || "",
        fromDomain: cfg.fromDomain || "",
        primaryDomainViolation: Boolean(primaryBlocked),
        blockedPrimaryDomains: cfg.blockedPrimaryDomains,
        dailyLimit: cfg.dailyLimit,
        dailyUsed,
        dailyRemaining: Math.max(0, cfg.dailyLimit - dailyUsed),
        todayBjt: today,
        schemaReady,
      },
      200,
      cors
    );
  }

  // 2. POST /api/outreach/send (Optional Secondary-Domain HTTP Email Send)
  if (p === "/api/outreach/send" && request.method === "POST") {
    const cfg = resolveOutreachProvider(env);
    if (!cfg.configured) {
      return json(
        {
          ok: false,
          code: "OUTREACH_PROVIDER_NOT_CONFIGURED",
          configured: false,
          error: "尚未配置副域名 HTTP 发信密钥（RESEND_API_KEY / BREVO_API_KEY 与 OUTREACH_FROM_EMAIL），请继续使用【复制邮件】通过企业邮箱发送",
        },
        503,
        cors
      );
    }
    if (cfg.blockedPrimaryDomains.includes(cfg.fromDomain)) {
      return json(
        {
          ok: false,
          code: "PRIMARY_DOMAIN_ISOLATION_BLOCKED",
          error: `安全红线拦截：发件域名 ${cfg.fromDomain} 属于受保护的主域名（OUTREACH_BLOCKED_PRIMARY_DOMAINS），禁止用于自动化开发信，请改用独立副域名！`,
        },
        403,
        cors
      );
    }

    const body = await parseJsonBody(request, 32768);
    const toEmail = extractEmailAddress(body.toEmail || body.to_email || "");
    const subject = safeStr(body.subject, 200);
    const bodyText = safeStr(body.bodyText || body.body_text || body.text, 12000);
    const countryEn = safeStr(body.country_en || body.countryEn || body.country, 80);
    const lang = safeStr(body.lang || "en", 16).toLowerCase() || "en";
    const productCategory = safeStr(body.productCategory || body.product_category || "", 64);
    const leadRef = safeStr(body.leadRef || body.lead_ref || "", 80);
    const companyName = safeStr(body.companyName || body.company_name || "", 120);
    const replyTo = extractEmailAddress(body.replyTo || body.reply_to || "");

    if (!toEmail || !toEmail.includes("@")) {
      return json({ ok: false, code: "INVALID_TO_EMAIL", error: "请提供有效的收件人邮箱" }, 400, cors);
    }
    if (subject.length < 2) {
      return json({ ok: false, code: "INVALID_SUBJECT", error: "邮件主题不能为空" }, 400, cors);
    }
    if (bodyText.length < 10) {
      return json({ ok: false, code: "INVALID_BODY", error: "邮件正文过短（至少 10 个字符）" }, 400, cors);
    }

    // Red Line #5: Opt-out suppression check
    if (await isEmailOptedOut(env.DB, orgId, toEmail)) {
      return json(
        { ok: false, code: "OPT_OUT_BLOCKED", error: "该收件人在退订/合规屏蔽名单中，系统已强制拦截发送" },
        403,
        cors
      );
    }

    // Automatic prior bounce/complaint protection
    const priorBad = await getPriorBounceOrComplaint(env.DB, orgId, toEmail);
    if (priorBad) {
      return json(
        {
          ok: false,
          code: "PRIOR_BOUNCE_OR_COMPLAINT",
          error: `该邮箱历史上已触发过 ${priorBad.status === "complained" ? "垃圾邮件投诉" : "硬退信"}（${priorBad.bounce_reason || priorBad.status}），为保护副域名信誉已禁止重复发送`,
        },
        403,
        cors
      );
    }

    // Mandatory pre-send MX check (7-day D1 cached)
    const mxRes = await verifyEmailMx(toEmail, env, orgId);
    if (mxRes.status === "invalid_syntax" || mxRes.status === "invalid_disposable" || mxRes.status === "invalid_no_mx") {
      return json(
        {
          ok: false,
          code: "INVALID_RECIPIENT_MX",
          mxStatus: mxRes.status,
          error: `发前 MX 验真拦截：${mxRes.reason || mxRes.status}（避免硬退信损伤发件信誉）`,
        },
        422,
        cors
      );
    }

    // Daily send cap check (UTC+8)
    const today = bjtYmd();
    let dailyUsed = 0;
    try {
      const cntRow = await env.DB
        .prepare("SELECT COUNT(*) AS cnt FROM outreach_sends WHERE org_id = ? AND sent_ymd = ? AND provider != 'manual_copy'")
        .bind(orgId, today)
        .first();
      dailyUsed = Number((cntRow && cntRow.cnt) || 0);
    } catch {
      return json({ ok: false, code: "SCHEMA_0010_PENDING", error: "请先执行 D1 0010 迁移后再启用副域名直发" }, 503, cors);
    }
    if (dailyUsed >= cfg.dailyLimit) {
      return json(
        {
          ok: false,
          code: "DAILY_SEND_CAP_REACHED",
          dailyUsed,
          dailyLimit: cfg.dailyLimit,
          error: `今日副域名安全发信额度已满（${dailyUsed}/${cfg.dailyLimit} 封），请明日再发或改用 WhatsApp 跟进`,
        },
        429,
        cors
      );
    }

    const fetchImpl = typeof env._mockOutreachFetch === "function" ? env._mockOutreachFetch : fetch;
    const htmlBody = textToSafeHtml(bodyText);
    let providerMsgId = "";

    try {
      if (cfg.provider === "resend") {
        const resendPayload = {
          from: cfg.fromEmailRaw,
          to: [toEmail],
          subject,
          text: bodyText,
          html: htmlBody,
        };
        if (replyTo && replyTo.includes("@")) resendPayload.reply_to = replyTo;
        const resp = await fetchImpl("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(resendPayload),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          return json(
            { ok: false, code: "PROVIDER_SEND_FAILED", error: `Resend 发信失败 (${resp.status}): ${safeStr(data.message || data.error || "", 160)}` },
            502,
            cors
          );
        }
        providerMsgId = safeStr(data.id || "", 160);
      } else {
        const brevoPayload = {
          sender: { email: cfg.fromEmail, name: "FriesGo Global Export" },
          to: [{ email: toEmail, name: companyName || toEmail.split("@")[0] }],
          subject,
          textContent: bodyText,
          htmlContent: htmlBody,
        };
        if (replyTo && replyTo.includes("@")) brevoPayload.replyTo = { email: replyTo };
        const resp = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "api-key": cfg.apiKey,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(brevoPayload),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          return json(
            { ok: false, code: "PROVIDER_SEND_FAILED", error: `Brevo 发信失败 (${resp.status}): ${safeStr(data.message || data.code || "", 160)}` },
            502,
            cors
          );
        }
        providerMsgId = safeStr(data.messageId || data.id || "", 160);
      }
    } catch (err) {
      return json({ ok: false, code: "PROVIDER_NETWORK_ERROR", error: "邮件网关网络异常：" + String(err).slice(0, 120) }, 502, cors);
    }

    const sendId = randomId("osnd");
    const now = nowIso();
    const toDomain = extractDomain(toEmail);
    await env.DB
      .prepare(
        `INSERT INTO outreach_sends (
          id, org_id, sender_user_id, provider, provider_msg_id, from_email, from_domain,
          to_email, to_domain, country_en, lang, product_category, lead_ref, company_name,
          subject, status, open_count, click_count, bounce_reason, sent_ymd, sent_at, last_event_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', 0, 0, '', ?, ?, ?)`
      )
      .bind(
        sendId,
        orgId,
        actorId,
        cfg.provider,
        providerMsgId,
        cfg.fromEmail,
        cfg.fromDomain,
        toEmail,
        toDomain,
        countryEn,
        lang,
        productCategory,
        leadRef,
        companyName,
        subject,
        today,
        now,
        now
      )
      .run();

    return json(
      {
        ok: true,
        id: sendId,
        provider: cfg.provider,
        providerMsgId,
        fromEmail: cfg.fromEmail,
        toEmail,
        mxStatus: mxRes.status,
        dailyUsed: dailyUsed + 1,
        dailyLimit: cfg.dailyLimit,
        sentAt: now,
      },
      201,
      cors
    );
  }

  // 3. GET /api/outreach/sends
  if (p === "/api/outreach/sends" && request.method === "GET") {
    const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10) || 20));
    try {
      const res = await env.DB
        .prepare(
          `SELECT id, provider, from_email, to_email, country_en, lang, company_name, subject,
                  status, open_count, click_count, bounce_reason, sent_ymd, sent_at, last_event_at
           FROM outreach_sends
           WHERE org_id = ?
           ORDER BY sent_at DESC
           LIMIT ?`
        )
        .bind(orgId, limit)
        .all();
      return json({ ok: true, sends: res.results || [] }, 200, cors);
    } catch {
      return json({ ok: true, sends: [], schemaNote: "0010 migration pending" }, 200, cors);
    }
  }

  // 4. GET /api/analytics/roi (Multi-Channel x Language x Country x Competitor Watchlist ROI Feedback Dashboard)
  if (p === "/api/analytics/roi" && request.method === "GET") {
    const windowDays = Math.min(365, Math.max(7, parseInt(url.searchParams.get("days") || "30", 10) || 30));
    const sinceIso = new Date(Date.now() - windowDays * 24 * 3600 * 1000).toISOString();

    const platformMap = new Map();
    const langMap = new Map();
    const countryMap = new Map();
    const watchlistMap = new Map();

    const getLangBucket = (code) => {
      const k = safeStr(code || "en", 16).toLowerCase() || "en";
      if (!langMap.has(k)) {
        langMap.set(k, {
          lang: k,
          socialLeads: 0,
          gradeA: 0,
          useful: 0,
          noise: 0,
          rfqVisits: 0,
          rfqWaClicks: 0,
          rfqSubmitted: 0,
          outreachSent: 0,
          outreachOpened: 0,
          outreachBounced: 0,
        });
      }
      return langMap.get(k);
    };

    const getCountryBucket = (name) => {
      const k = safeStr(name || "Global", 80) || "Global";
      if (!countryMap.has(k)) {
        countryMap.set(k, {
          country: k,
          socialLeads: 0,
          gradeA: 0,
          claimed: 0,
          intelItems: 0,
          rfqVisits: 0,
          rfqSubmitted: 0,
        });
      }
      return countryMap.get(k);
    };

    const totals = {
      socialLeads: 0,
      gradeALeads: 0,
      withContact: 0,
      claimedLeads: 0,
      usefulCount: 0,
      noiseCount: 0,
      usefulRate: null,
      apifySpendUsd: 0,
      costPerGradeAUsd: null,
      rfqVisits: 0,
      rfqWaClicks: 0,
      rfqSubmitted: 0,
      outreachSent: 0,
      outreachDelivered: 0,
      outreachOpened: 0,
      outreachClicked: 0,
      outreachBounced: 0,
      outreachOpenRate: null,
      intelArchiveItems: 0,
    };

    // A. Social Harvest Leads (platform, language, country, watchlist)
    try {
      const shRes = await env.DB
        .prepare(
          `SELECT platform, lang, country_en, watchlist_handle, intent_grade, has_contact,
                  claimed_company_id, feedback_status
           FROM social_harvest_leads
           WHERE org_id = ? AND first_seen_at >= ?
           LIMIT 5000`
        )
        .bind(orgId, sinceIso)
        .all();
      for (const r of shRes.results || []) {
        const plat = safeStr(r.platform || "youtube", 32).toLowerCase() || "youtube";
        const isA = r.intent_grade === "A" ? 1 : 0;
        const hasC = Number(r.has_contact) === 1 ? 1 : 0;
        const isClaimed = r.claimed_company_id ? 1 : 0;
        const fbRaw = safeStr(r.feedback_status, 32).toLowerCase();
        const isUseful = fbRaw === "valid" || fbRaw === "useful" ? 1 : 0;
        const isNoise = fbRaw === "noise" || fbRaw.startsWith("noise_") ? 1 : 0;

        totals.socialLeads++;
        totals.gradeALeads += isA;
        totals.withContact += hasC;
        totals.claimedLeads += isClaimed;
        totals.usefulCount += isUseful;
        totals.noiseCount += isNoise;

        if (!platformMap.has(plat)) {
          platformMap.set(plat, { platform: plat, leads: 0, gradeA: 0, withContact: 0, claimed: 0, useful: 0, noise: 0 });
        }
        const pb = platformMap.get(plat);
        pb.leads++;
        pb.gradeA += isA;
        pb.withContact += hasC;
        pb.claimed += isClaimed;
        pb.useful += isUseful;
        pb.noise += isNoise;

        const lb = getLangBucket(r.lang);
        lb.socialLeads++;
        lb.gradeA += isA;
        lb.useful += isUseful;
        lb.noise += isNoise;

        const cb = getCountryBucket(r.country_en);
        cb.socialLeads++;
        cb.gradeA += isA;
        cb.claimed += isClaimed;

        const wl = safeStr(r.watchlist_handle, 120);
        if (wl) {
          const wKey = `${plat}:${wl.toLowerCase()}`;
          if (!watchlistMap.has(wKey)) {
            watchlistMap.set(wKey, { platform: plat, handle: wl, leads: 0, gradeA: 0, claimed: 0, useful: 0, noise: 0 });
          }
          const wb = watchlistMap.get(wKey);
          wb.leads++;
          wb.gradeA += isA;
          wb.claimed += isClaimed;
          wb.useful += isUseful;
          wb.noise += isNoise;
        }
      }
    } catch {
      // Optional if 0008 not applied
    }

    // B. Apify Spend from social_harvest_runs
    try {
      const spendRow = await env.DB
        .prepare("SELECT COALESCE(SUM(est_apify_usd), 0) AS spend FROM social_harvest_runs WHERE org_id = ? AND started_at >= ?")
        .bind(orgId, sinceIso)
        .first();
      totals.apifySpendUsd = Math.round(Number((spendRow && spendRow.spend) || 0) * 100) / 100;
    } catch {
      // Optional
    }

    // C. Real-Human RFQ Visit Signals (0009)
    try {
      const rfqRes = await env.DB
        .prepare(
          `SELECT lang, country_hint, clicked_whatsapp, submitted_rfq
           FROM rfq_visit_events
           WHERE org_id = ? AND first_seen_at >= ?
           LIMIT 3000`
        )
        .bind(orgId, sinceIso)
        .all();
      for (const r of rfqRes.results || []) {
        const wa = Number(r.clicked_whatsapp) === 1 ? 1 : 0;
        const sub = Number(r.submitted_rfq) === 1 ? 1 : 0;
        totals.rfqVisits++;
        totals.rfqWaClicks += wa;
        totals.rfqSubmitted += sub;

        const lb = getLangBucket(r.lang);
        lb.rfqVisits++;
        lb.rfqWaClicks += wa;
        lb.rfqSubmitted += sub;

        if (r.country_hint) {
          const cb = getCountryBucket(r.country_hint);
          cb.rfqVisits++;
          cb.rfqSubmitted += sub;
        }
      }
    } catch {
      // Optional if 0009 not applied
    }

    // D. Optional Secondary-Domain Outreach Sends (0010)
    try {
      const outRes = await env.DB
        .prepare(
          `SELECT lang, country_en, status, open_count, click_count
           FROM outreach_sends
           WHERE org_id = ? AND sent_at >= ?
           LIMIT 5000`
        )
        .bind(orgId, sinceIso)
        .all();
      for (const r of outRes.results || []) {
        totals.outreachSent++;
        const st = safeStr(r.status, 24).toLowerCase();
        const opened = Number(r.open_count || 0) > 0 || st === "opened" || st === "clicked" ? 1 : 0;
        const clicked = Number(r.click_count || 0) > 0 || st === "clicked" ? 1 : 0;
        const bounced = st === "bounced" || st === "complained" ? 1 : 0;
        const delivered = !bounced && st !== "failed" ? 1 : 0;

        totals.outreachDelivered += delivered;
        totals.outreachOpened += opened;
        totals.outreachClicked += clicked;
        totals.outreachBounced += bounced;

        const lb = getLangBucket(r.lang);
        lb.outreachSent++;
        lb.outreachOpened += opened;
        lb.outreachBounced += bounced;
      }
    } catch {
      // Optional if 0010 not applied
    }

    // E. Permanent Intel Archive Items by Country (0007)
    try {
      const intelRes = await env.DB
        .prepare(
          `SELECT country_en, COUNT(*) AS cnt
           FROM intel_archive_items
           WHERE first_seen_at >= ?
           GROUP BY country_en
           ORDER BY cnt DESC
           LIMIT 40`
        )
        .bind(sinceIso)
        .all();
      for (const r of intelRes.results || []) {
        const cnt = Number(r.cnt || 0);
        totals.intelArchiveItems += cnt;
        if (r.country_en) {
          getCountryBucket(r.country_en).intelItems += cnt;
        }
      }
    } catch {
      // Optional
    }

    // Honest denominators: rate = null when denominator is 0
    const totalFb = totals.usefulCount + totals.noiseCount;
    totals.usefulRate = totalFb > 0 ? Math.round((totals.usefulCount / totalFb) * 1000) / 10 : null;
    totals.costPerGradeAUsd = totals.gradeALeads > 0 ? Math.round((totals.apifySpendUsd / totals.gradeALeads) * 100) / 100 : null;
    totals.outreachOpenRate = totals.outreachDelivered > 0 ? Math.round((totals.outreachOpened / totals.outreachDelivered) * 1000) / 10 : null;

    const byPlatform = Array.from(platformMap.values())
      .map((x) => {
        const fb = x.useful + x.noise;
        return {
          ...x,
          usefulRate: fb > 0 ? Math.round((x.useful / fb) * 1000) / 10 : null,
          claimRate: x.leads > 0 ? Math.round((x.claimed / x.leads) * 1000) / 10 : null,
        };
      })
      .sort((a, b) => b.gradeA - a.gradeA || b.leads - a.leads);

    const byLanguage = Array.from(langMap.values())
      .map((x) => {
        const fb = x.useful + x.noise;
        const deliv = Math.max(0, x.outreachSent - x.outreachBounced);
        return {
          ...x,
          usefulRate: fb > 0 ? Math.round((x.useful / fb) * 1000) / 10 : null,
          outreachOpenRate: deliv > 0 ? Math.round((x.outreachOpened / deliv) * 1000) / 10 : null,
        };
      })
      .sort((a, b) => (b.rfqSubmitted * 10 + b.gradeA * 3 + b.rfqVisits * 2 + b.socialLeads) - (a.rfqSubmitted * 10 + a.gradeA * 3 + a.rfqVisits * 2 + a.socialLeads))
      .slice(0, 15);

    const byCountry = Array.from(countryMap.values())
      .sort((a, b) => (b.rfqSubmitted * 10 + b.gradeA * 4 + b.rfqVisits * 2 + b.socialLeads + b.intelItems * 0.2) - (a.rfqSubmitted * 10 + a.gradeA * 4 + a.rfqVisits * 2 + a.socialLeads + a.intelItems * 0.2))
      .slice(0, 15);

    const byWatchlist = Array.from(watchlistMap.values())
      .map((x) => {
        const fb = x.useful + x.noise;
        return {
          ...x,
          usefulRate: fb > 0 ? Math.round((x.useful / fb) * 1000) / 10 : null,
        };
      })
      .sort((a, b) => b.gradeA - a.gradeA || b.leads - a.leads)
      .slice(0, 15);

    // Automated actionable optimization hints
    const recommendations = [];
    for (const wl of byWatchlist) {
      const fb = wl.useful + wl.noise;
      if (fb >= 3 && wl.noise / fb >= 0.6) {
        recommendations.push(`⚠️ 同行观察号 ${wl.handle}（${wl.platform}）噪音占比 ${Math.round((wl.noise / fb) * 100)}%，建议在「社媒全自动线索池」停用该账号以节省 Apify 额度。`);
      }
    }
    const topLang = byLanguage.find((l) => l.gradeA > 0 || l.rfqVisits > 0);
    if (topLang) {
      recommendations.push(`🔥 当前高转化语种：${topLang.lang.toUpperCase()}（A级线索 ${topLang.gradeA} 条 · 报价页真人回流 ${topLang.rfqVisits} 次 · 正式询盘 ${topLang.rfqSubmitted} 笔），建议优先加码该语种母语开发信与 WhatsApp 跟进。`);
    }
    if (totals.outreachSent >= 5 && totals.outreachBounced / totals.outreachSent >= 0.05) {
      recommendations.push(`🛡️ 近期退信率偏高（${Math.round((totals.outreachBounced / totals.outreachSent) * 100)}%），请务必在发信前点「✅ 发前验真邮箱 (MX)」过滤无效地址。`);
    }
    if (!recommendations.length) {
      recommendations.push("📌 持续在「🤖 社媒全自动线索池」标记 👍 有效 / 👎 噪音，并在开发信中附带母语报价页追踪链接，积累一周后此处将自动给出最出单的国家/语种加码建议。");
    }

    return json(
      {
        ok: true,
        windowDays,
        sinceIso,
        generatedAt: nowIso(),
        totals,
        byPlatform,
        byLanguage,
        byCountry,
        byWatchlist,
        recommendations,
      },
      200,
      cors
    );
  }

  return null;
}
