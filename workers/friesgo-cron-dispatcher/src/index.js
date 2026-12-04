// FriesGo Global V3.1 Phase 0 (Architecture A1 + A2: V21-N01, V21-P05, V22-Q02..Q06):
// Dedicated Cloudflare Cron Dispatcher, Direct Morning Brief Sender (OPS_DB), & 11-State Dual-Source Watchdog.
//
// Cron Schedule (UTC -> Beijing Time):
//   - `0 22 * * *`  (06:00 BJT): Trigger GitHub Actions `daily-radar.yml` (prepare-only: fetch -> CI gate -> Pages -> OPS_DB edition).
//   - `25 23 * * *` (07:25 BJT): Worker DIRECTLY reads frozen `OPS_DB` edition for today, verifies live Pages dual-source,
//                                and sends WeChat template messages using two-phase CAS & `MAX_BATCH_PER_RUN` batch cap.
//   - `35 23 * * *` (07:35 BJT): Resume remaining batch / transient retries OR emit deduped delay alert if edition still unfinished.
//   - `0 0 * * *`   (08:00 BJT): 11-state dual-source full-chain watchdog & reconciliation check (deduped via `ops_alert_dedupe`).
//
// Honest boundaries: Does NOT claim guaranteed SLA or free-tier headroom; logs exact UTC/BJT timestamps for Gate B/C2 empirical reporting.

import {
  ackDelivery,
  checkExternalKillSwitch,
  claimEligibleDeliveries,
  classifyWeChatError,
  freezeEditionAndRecipients,
  getManagedWeChatToken,
  invalidateWeChatTokenCache,
  markDeliveryDispatching,
  nowIso,
  randomOpsId,
  reclaimExpiredLeases,
  refreshEditionStatusFromDeliveries,
  resolveOpsScope,
  sha256Hex,
  shouldSendDedupedAlert,
  suppressRevokedDelivery,
  timingSafeEqualStr,
  toBeijingParts,
  verifyPublicDualSource,
  writeOpsAudit,
} from "../../shared/ops_ledger.js";

function parseOpenIdList(raw) {
  return Array.from(
    new Set(
      String(raw || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

/**
 * In Production, PUBLIC_SITE_URL points to external GitHub Pages and uses standard fetchImpl.
 * In Cloudflare Staging, same-account *.workers.dev fetches loop back unless routed via an
 * optional Service Binding (`env.PUBLIC_SITE_SERVICE`). Follows 301/302/307/308 asset redirects cleanly.
 */
function resolveSiteFetchImpl(env, siteBase, fallbackFetch = fetch) {
  if (!env || !env.PUBLIC_SITE_SERVICE || typeof env.PUBLIC_SITE_SERVICE.fetch !== "function" || fallbackFetch !== fetch) {
    return fallbackFetch;
  }
  const base = String(siteBase || "").replace(/\/+$/, "");
  return async (input, init) => {
    const reqUrl = typeof input === "string" ? input : input.url;
    if (!base || !reqUrl.startsWith(base)) {
      return fallbackFetch(input, init);
    }
    let currentUrl = reqUrl;
    for (let hop = 0; hop < 4; hop += 1) {
      const res = await env.PUBLIC_SITE_SERVICE.fetch(currentUrl, init);
      if (res && [301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get("location") || res.headers.get("Location");
        if (!loc) return res;
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      return res;
    }
    return env.PUBLIC_SITE_SERVICE.fetch(currentUrl, init);
  };
}

async function sendOpsAlert(env, { alertKey, stateCode, text, dedupeMinutes = 30, fetchImpl = fetch, nowMs = Date.now() }) {
  const alertUrl = String((env && (env.FEISHU_WEBHOOK || env.DINGTALK_WEBHOOK || env.WECOM_WEBHOOK)) || "").trim();
  const pushplusToken = String((env && env.PUSHPLUS_TOKEN) || "").trim();
  if (!alertUrl && !pushplusToken) return { sent: false, reason: "no_alert_webhook_configured" };

  const { envName } = resolveOpsScope(env);
  if (env && env.OPS_DB) {
    const gate = await shouldSendDedupedAlert(env.OPS_DB, {
      envName,
      alertKey,
      stateCode,
      dedupeMinutes,
      payloadText: text,
      nowMs,
    });
    if (!gate.shouldSend) {
      return { sent: false, deduped: true, reason: gate.reason };
    }
  }

  let anySent = false;
  let lastStatus = 0;
  const errors = [];

  if (alertUrl) {
    try {
      const body = env.FEISHU_WEBHOOK
        ? { msg_type: "text", content: { text } }
        : { msgtype: "text", text: { content: text } };
      const res = await fetchImpl(alertUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      lastStatus = res ? res.status : 0;
      if (res && res.ok) anySent = true;
    } catch (err) {
      errors.push(String((err && err.message) || err).slice(0, 120));
    }
  }

  if (pushplusToken) {
    try {
      const ppUrl = String((env && env.PUSHPLUS_API_URL) || "https://www.pushplus.plus/send").trim();
      const ppTopic = String((env && env.PUSHPLUS_TOPIC) || "").trim();
      const firstLine = String(text || "FriesGo 运维告警").split("\n")[0].slice(0, 80);
      const ppBody = {
        token: pushplusToken,
        title: firstLine,
        content: String(text || "").replace(/\n/g, "<br>"),
        template: "html",
      };
      if (ppTopic) ppBody.topic = ppTopic;
      const res = await fetchImpl(ppUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(ppBody),
      });
      lastStatus = res ? res.status : 0;
      const data = res ? await res.json().catch(() => null) : null;
      if (res && res.ok && (!data || data.code == null || Number(data.code) === 200)) {
        anySent = true;
      } else if (data && data.msg) {
        errors.push(`pushplus:${String(data.msg).slice(0, 120)}`);
      }
    } catch (err) {
      errors.push(String((err && err.message) || err).slice(0, 120));
    }
  }

  return errors.length && !anySent
    ? { sent: false, status: lastStatus, error: errors.join("; ").slice(0, 200) }
    : { sent: anySent, status: lastStatus };
}

export async function dispatchGithubWorkflow(env, { workflowFile, inputs = {}, reason = "cron_dispatch", fetchImpl = fetch } = {}) {
  const repo = String((env && env.GITHUB_REPO) || "jasunmr389-ship-it/friesgo-market").trim();
  const wf = String(workflowFile || (env && env.WORKFLOW_FILE) || "daily-radar.yml").trim();
  const ref = String((env && env.TARGET_REF) || "main").trim();
  const token = String((env && env.GITHUB_ACTIONS_DISPATCH_TOKEN) || "").trim();
  const triggeredAtUtc = nowIso();

  if (!token) {
    return {
      ok: false,
      code: "DISPATCH_TOKEN_MISSING",
      workflowFile: wf,
      reason,
      triggeredAtUtc,
      error: "GITHUB_ACTIONS_DISPATCH_TOKEN secret not configured",
    };
  }

  const url = `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(wf)}/dispatches`;
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "FriesGo-Cron-Dispatcher/6.0",
      },
      body: JSON.stringify({ ref, inputs }),
    });
    if (res.status === 204 || (res.status >= 200 && res.status < 300)) {
      return { ok: true, status: res.status, repo, workflowFile: wf, ref, reason, triggeredAtUtc };
    }
    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      code: "GITHUB_DISPATCH_REJECTED",
      status: res.status,
      workflowFile: wf,
      reason,
      triggeredAtUtc,
      error: errText.slice(0, 240),
    };
  } catch (err) {
    return {
      ok: false,
      code: "GITHUB_DISPATCH_NETWORK_ERROR",
      workflowFile: wf,
      reason,
      triggeredAtUtc,
      error: String((err && err.message) || err || "").slice(0, 240),
    };
  }
}

export async function dispatchDailyRadarWorkflow(env, { reason = "cron_0600_bjt_prepare", fetchImpl = fetch } = {}) {
  return dispatchGithubWorkflow(env, {
    workflowFile: String((env && env.WORKFLOW_FILE) || "daily-radar.yml").trim(),
    inputs: { prepare_only: true },
    reason,
    fetchImpl,
  });
}

/**
 * V21-N01 + V22-Q02..Q06: Worker Direct Morning Brief Sender backed by isolated OPS_DB.
 * - Enforces external kill-switch (`OPS_SEND_ENABLED === "1"`).
 * - Never falls back to yesterday's edition when today's edition is missing (`V22-Q05`).
 * - Enforces daily send cutoff (`SEND_CUTOFF_BJT`, default `09:00`).
 * - Verifies live public Pages dual-source (manifest + radar_feed.json + radar_feed.js + index.html) before sending.
 * - Freezes recipient set atomically on first send; subsequent ticks ONLY iterate frozen rows intersected with live allowlist/revocation.
 * - Enforces `MAX_BATCH_PER_RUN` (default 15) with resumable progress across ticks.
 * - Enforces strict `claimed -> dispatching` CAS (`changes === 1`) before ANY external WeChat POST.
 */
export async function runScheduledMorningSend(
  env,
  { now = new Date(), slot = "morning_0725", fetchImpl = fetch, leaseOwner = "", hooks = {}, ignoreCutoff = false, resendReason = "" } = {}
) {
  const nowMs = now.getTime();
  const bjt = toBeijingParts(now);
  const { envName, opsGeneration } = resolveOpsScope(env);
  const owner = leaseOwner || randomOpsId("wrk");
  const cutoffBjt = String((env && env.SEND_CUTOFF_BJT) || "09:00").trim();
  const maxBatch = Math.max(1, Math.min(50, Number((env && env.MAX_BATCH_PER_RUN) || 15)));
  const leaseSeconds = Math.max(15, Number((env && env.SEND_LEASE_SECONDS) || 45));
  const httpTimeoutMs = Math.max(500, Number((env && env.WX_HTTP_TIMEOUT_MS) || 8000));
  const siteBase = String((env && env.PUBLIC_SITE_URL) || "https://jasunmr389-ship-it.github.io/friesgo-market").replace(/\/+$/, "");

  const summary = {
    ok: false,
    stateCode: "unknown",
    envName,
    opsGeneration,
    businessDate: bjt.dateStr,
    bjtTime: bjt.hhmm,
    slot,
    leaseOwner: owner,
    editionId: null,
    editionRevision: null,
    maxBatchPerRun: maxBatch,
    reclaimed: { reclaimedClaimed: 0, escalatedToUnknown: 0 },
    batchAttempted: 0,
    batchCounts: { accepted: 0, failed: 0, permanent_failed: 0, unknown: 0, suppressed_revoked: 0, cas_aborted: 0 },
    editionCounts: null,
    remainingEligible: 0,
    alertSent: false,
    errors: [],
  };

  // Gate 0: External kill-switch independent of OPS_DB (V22-Q06)
  const ks = checkExternalKillSwitch(env);
  if (!ks.allowed) {
    summary.stateCode = "kill_switch_active";
    summary.errors.push(ks.reason);
    return summary;
  }

  if (!env || !env.OPS_DB) {
    summary.stateCode = "config_error";
    summary.errors.push("OPS_DB binding is missing");
    return summary;
  }
  const opsDb = env.OPS_DB;

  // Gate 1: Query strictly TODAY's edition in (env, ops_generation) — NEVER send yesterday's edition! (V22-Q05)
  const edition = await opsDb
    .prepare(
      `SELECT * FROM ops_radar_editions
       WHERE env = ? AND ops_generation = ? AND business_date = ? AND slot = ?
         AND status IN ('published_verified', 'frozen_sending', 'partial_failed', 'sent_all_accepted', 'unknown_hold', 'aborted_cutoff')
       ORDER BY edition_revision DESC
       LIMIT 1`
    )
    .bind(envName, opsGeneration, bjt.dateStr, slot)
    .first();

  if (!edition) {
    summary.stateCode = "edition_missing_today";
    summary.errors.push(`No published_verified edition for today ${bjt.dateStr} (${slot}); refusing to send yesterday's brief`);
    const al = await sendOpsAlert(env, {
      alertKey: `${envName}:${bjt.dateStr}:edition_missing_today:${slot}`,
      stateCode: "edition_missing_today",
      text: `⚠️ FriesGo 早报缺当日合格版次 [edition_missing_today] env=${envName} date=${bjt.dateStr} time=${bjt.hhmm}BJT（严禁静默发送昨日旧报）`,
      fetchImpl,
      nowMs,
    });
    summary.alertSent = Boolean(al.sent);
    return summary;
  }

  summary.editionId = edition.edition_id;
  summary.editionRevision = edition.edition_revision;

  if (edition.status === "sent_all_accepted") {
    summary.ok = true;
    summary.stateCode = "healthy";
    return summary;
  }

  if (edition.status === "aborted_cutoff" && !ignoreCutoff) {
    summary.stateCode = "aborted_cutoff";
    summary.errors.push("Edition already aborted after daily cutoff");
    return summary;
  }

  if (edition.status === "unknown_hold") {
    summary.stateCode = "unknown_hold";
    summary.errors.push("Edition held due to unresolved unknown delivery; manual reconciliation required");
    const al = await sendOpsAlert(env, {
      alertKey: `${envName}:${bjt.dateStr}:unknown_hold:${edition.edition_id}:r${edition.edition_revision}`,
      stateCode: "unknown_hold",
      text: `⚠️ FriesGo 早报存在未确认(unknown)投递已暂停自动重试 env=${envName} edition=${edition.edition_id}#r${edition.edition_revision}`,
      fetchImpl,
      nowMs,
    });
    summary.alertSent = Boolean(al.sent);
    return summary;
  }

  // Gate 2: Daily cutoff check (V22-Q03 / V22-Q05) — only bypassed via explicit authenticated manual resend
  if (bjt.hhmm > cutoffBjt && !ignoreCutoff) {
    await opsDb
      .prepare("UPDATE ops_radar_editions SET status = 'aborted_cutoff', updated_at = ? WHERE edition_id = ? AND edition_revision = ?")
      .bind(nowIso(nowMs), edition.edition_id, edition.edition_revision)
      .run();
    summary.stateCode = "aborted_cutoff";
    summary.errors.push(`Current time ${bjt.hhmm} BJT exceeds daily cutoff ${cutoffBjt} BJT; aborted late dispatch`);
    const al = await sendOpsAlert(env, {
      alertKey: `${envName}:${bjt.dateStr}:aborted_cutoff:${edition.edition_id}:r${edition.edition_revision}`,
      stateCode: "aborted_cutoff",
      text: `⚠️ FriesGo 早报超过当日截止点(${cutoffBjt} BJT)已中止补发 env=${envName} edition=${edition.edition_id}#r${edition.edition_revision}`,
      fetchImpl,
      nowMs,
    });
    summary.alertSent = Boolean(al.sent);
    return summary;
  }

  // Gate 3: Dual-source live public Pages verification BEFORE sending (V21-P01 / V22-Q02)
  const siteFetch = resolveSiteFetchImpl(env, siteBase, fetchImpl);
  const ver = await verifyPublicDualSource({
    publicUrl: siteBase,
    expectedCommitSha: edition.commit_sha,
    expectedContentSha256: edition.payload_sha256,
    expectedFeedFileSha256: edition.radar_feed_sha256 || "",
    expectedFeedJsSha256: edition.radar_feed_js_sha256 || "",
    expectedIndexHtmlSha256: edition.index_html_sha256 || "",
    fetchImpl: siteFetch,
  });
  if (!ver.ok) {
    summary.stateCode = "stale_or_unverified";
    summary.errors.push(...ver.errors);
    const al = await sendOpsAlert(env, {
      alertKey: `${envName}:${bjt.dateStr}:stale_or_unverified:${edition.edition_id}:r${edition.edition_revision}`,
      stateCode: "stale_or_unverified",
      text: `⚠️ FriesGo 早报公网双源核验未通过已拦截发送 env=${envName} edition=${edition.edition_id}#r${edition.edition_revision} err=${ver.errors.join("; ").slice(0, 240)}`,
      fetchImpl,
      nowMs,
    });
    summary.alertSent = Boolean(al.sent);
    return summary;
  }

  // Gate 4: Validate WeChat credentials & live recipient allowlist intersection (V22-Q02 / V22-Q04)
  const wxAppId = String((env && env.WX_APP_ID) || "").trim();
  const wxAppSecret = String((env && env.WX_APP_SECRET) || "").trim();
  const wxTemplateId = String((env && env.WX_TEMPLATE_ID) || "").trim();
  if (!wxAppId || !wxAppSecret || !wxTemplateId) {
    summary.stateCode = "config_error";
    summary.errors.push("WX_APP_ID / WX_APP_SECRET / WX_TEMPLATE_ID incomplete");
    const al = await sendOpsAlert(env, {
      alertKey: `${envName}:${bjt.dateStr}:config_error:wx_creds`,
      stateCode: "config_error",
      text: `⚠️ FriesGo Worker 早报发送配置缺失(WX_APP_ID/SECRET/TEMPLATE_ID) env=${envName}`,
      fetchImpl,
      nowMs,
    });
    summary.alertSent = Boolean(al.sent);
    return summary;
  }

  const rawAllowlist = parseOpenIdList(env.WX_OPENIDS);
  const revokedSet = new Set(parseOpenIdList(env.WX_REVOKED_OPENIDS));
  const activeOpenids = rawAllowlist.filter((o) => !revokedSet.has(o));
  const liveHashToOpenid = new Map();
  for (const oid of activeOpenids) {
    liveHashToOpenid.set(await sha256Hex(oid), oid);
  }

  // Atomically freeze edition & recipient set on first send (already-frozen revisions keep exact original member rows!)
  const freezeRes = await freezeEditionAndRecipients(opsDb, {
    editionId: edition.edition_id,
    editionRevision: edition.edition_revision,
    envName,
    opsGeneration,
    businessDate: edition.business_date,
    openids: activeOpenids,
    maxAttempts: Math.max(1, Number((env && env.MAX_DELIVERY_ATTEMPTS) || 3)),
  });
  if (!freezeRes.ok) {
    summary.stateCode = "config_error";
    summary.errors.push(freezeRes.error || freezeRes.code);
    return summary;
  }

  // Gate 5: Reclaim expired leases BEFORE claiming (expired dispatching -> unknown!)
  summary.reclaimed = await reclaimExpiredLeases(opsDb, {
    editionId: edition.edition_id,
    editionRevision: edition.edition_revision,
    now: nowIso(nowMs),
  });

  // Gate 6: Claim bounded batch (MAX_BATCH_PER_RUN, V22-Q05)
  const claimedRows = await claimEligibleDeliveries(opsDb, {
    editionId: edition.edition_id,
    editionRevision: edition.edition_revision,
    leaseOwner: owner,
    leaseSeconds,
    maxBatch,
    nowMs,
  });

  let frozenPayload = null;
  try {
    frozenPayload = JSON.parse(edition.frozen_payload_json);
  } catch {
    summary.stateCode = "config_error";
    summary.errors.push("Corrupt frozen_payload_json on edition");
    return summary;
  }

  let accessToken = "";
  const wxApiBase = String((env && env.WX_API_BASE) || "https://api.weixin.qq.com").replace(/\/+$/, "");
  let haltedForConfigError = false;

  if (claimedRows.length > 0) {
    const tok = await getManagedWeChatToken(opsDb, {
      envName,
      appId: wxAppId,
      appSecret: wxAppSecret,
      wxApiBase,
      owner,
      fetchImpl,
      nowMs,
    });
    if (!tok.ok) {
      summary.stateCode = "config_error";
      summary.errors.push(`WeChat token fetch failed: ${tok.errcode} ${tok.errmsg}`);
      // Release claimed rows cleanly back to pending (POST never started!)
      for (const row of claimedRows) {
        await opsDb
          .prepare(
            "UPDATE ops_notify_deliveries SET status = CASE WHEN attempt_count > 0 THEN 'failed' ELSE 'pending' END, lease_owner = '', current_attempt_id = '', lease_expires_at = NULL, updated_at = ? WHERE id = ? AND status = 'claimed' AND lease_owner = ?"
          )
          .bind(nowIso(nowMs), row.id, owner)
          .run();
      }
      const al = await sendOpsAlert(env, {
        alertKey: `${envName}:${bjt.dateStr}:config_error:wx_token`,
        stateCode: "config_error",
        text: `⚠️ FriesGo Worker 获取微信 Token 失败 env=${envName} err=${tok.errcode} ${tok.errmsg}`,
        fetchImpl,
        nowMs,
      });
      summary.alertSent = Boolean(al.sent);
      return summary;
    }
    accessToken = tok.accessToken;
  }

  for (const row of claimedRows) {
    if (haltedForConfigError) {
      // Release untouched claimed rows back to pending so config fix can resume cleanly
      await opsDb
        .prepare(
          "UPDATE ops_notify_deliveries SET status = CASE WHEN attempt_count > 0 THEN 'failed' ELSE 'pending' END, lease_owner = '', current_attempt_id = '', lease_expires_at = NULL, updated_at = ? WHERE id = ? AND status = 'claimed' AND lease_owner = ?"
        )
        .bind(nowIso(nowMs), row.id, owner)
        .run();
      continue;
    }

    // V22-Q02: Intersect frozen recipient row with LIVE allowlist/revocation set!
    const targetOpenid = liveHashToOpenid.get(row.recipient_hash);
    if (!targetOpenid) {
      await suppressRevokedDelivery(opsDb, {
        deliveryId: row.id,
        leaseOwner: owner,
        attemptId: row.attempt_id,
        leaseEpoch: row.lease_epoch,
        reason: "recipient_removed_or_revoked_from_live_allowlist",
        nowMs,
      });
      summary.batchCounts.suppressed_revoked += 1;
      continue;
    }

    // Optional deterministic test hook executed right BEFORE `claimed -> dispatching` CAS
    // (proves lease expiry / concurrent steal stops POST with 0 external HTTP calls!)
    if (hooks && typeof hooks.beforeDispatchCas === "function") {
      await hooks.beforeDispatchCas(row);
    }

    // V22-Q03: Mandatory strict CAS `claimed -> dispatching`; ONLY changes===1 may issue POST!
    const dispGate = await markDeliveryDispatching(opsDb, {
      deliveryId: row.id,
      editionId: edition.edition_id,
      editionRevision: edition.edition_revision,
      envName,
      opsGeneration,
      leaseOwner: owner,
      attemptId: row.attempt_id,
      leaseEpoch: row.lease_epoch,
      nowMs: typeof hooks.nowMs === "function" ? hooks.nowMs() : nowMs,
    });
    if (!dispGate.allowed) {
      summary.batchCounts.cas_aborted += 1;
      continue;
    }

    summary.batchAttempted += 1;
    const sendUrl = `${wxApiBase}/cgi-bin/message/template/send?access_token=${encodeURIComponent(accessToken)}`;
    const wxPayload = {
      touser: targetOpenid,
      template_id: wxTemplateId,
      url: frozenPayload.deepUrl,
      data: frozenPayload.templateData,
    };

    let outcome = null;
    let errcode = null;
    let errmsg = "";
    let providerMsgId = "";

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), httpTimeoutMs);
    try {
      const res = await fetchImpl(sendUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8", "User-Agent": "FriesGo-Cron-Dispatcher/3.1" },
        body: JSON.stringify(wxPayload),
        signal: ac.signal,
      });
      clearTimeout(timer);
      let bodyJson = null;
      try {
        bodyJson = await res.json();
      } catch (parseErr) {
        outcome = classifyWeChatError(null, res.status, true);
        errmsg = `ambiguous_json_parse_after_post: ${String((parseErr && parseErr.message) || parseErr)}`;
      }
      if (!outcome) {
        errcode = bodyJson && bodyJson.errcode != null ? Number(bodyJson.errcode) : res.ok ? 0 : res.status;
        errmsg = String((bodyJson && bodyJson.errmsg) || (res.ok ? "ok" : `HTTP ${res.status}`));
        providerMsgId = bodyJson && bodyJson.msgid != null ? String(bodyJson.msgid) : "";
        outcome = classifyWeChatError(errcode, res.status, false);
      }
    } catch (err) {
      clearTimeout(timer);
      // Ambiguous transport/timeout error AFTER `dispatching` started -> NEVER auto-retry; strictly `unknown`!
      outcome = classifyWeChatError(null, 0, true);
      errmsg = `timeout_or_network_ambiguous: ${String((err && err.message) || err)}`;
    }

    if (outcome.invalidateToken) {
      await invalidateWeChatTokenCache(opsDb, { envName, appId: wxAppId });
    }
    const backoffSeconds = Math.min(600, 60 * Math.pow(2, row.prior_attempts));
    await ackDelivery(opsDb, {
      deliveryId: row.id,
      leaseOwner: owner,
      attemptId: row.attempt_id,
      leaseEpoch: row.lease_epoch,
      status: outcome.status,
      errorClass: outcome.errorClass,
      errcode,
      errmsg,
      providerMsgId,
      retryDelaySeconds: backoffSeconds,
      nowMs,
    });
    summary.batchCounts[outcome.status] = (summary.batchCounts[outcome.status] || 0) + 1;

    if (outcome.haltBatch) {
      haltedForConfigError = true;
      summary.errors.push(`Config error errcode=${errcode}: ${errmsg}`);
    }
  }

  const refreshed = await refreshEditionStatusFromDeliveries(opsDb, {
    editionId: edition.edition_id,
    editionRevision: edition.edition_revision,
    nowMs,
  });
  summary.editionCounts = refreshed.counts;
  summary.remainingEligible = refreshed.counts.pending + refreshed.counts.claimed + refreshed.counts.dispatching;

  if (haltedForConfigError) {
    summary.stateCode = "config_error";
    summary.ok = false;
  } else if (refreshed.editionStatus === "sent_all_accepted") {
    summary.stateCode = "healthy";
    summary.ok = true;
  } else if (refreshed.editionStatus === "frozen_sending") {
    summary.stateCode = "send_in_progress";
    summary.ok = true;
  } else if (refreshed.editionStatus === "unknown_hold") {
    summary.stateCode = "unknown_hold";
    summary.ok = false;
  } else {
    summary.stateCode = "partial_failed";
    summary.ok = false;
  }

  await writeOpsAudit(opsDb, {
    envName,
    opsGeneration,
    actor: `worker:${owner}`,
    action: "morning_send.tick",
    targetType: "radar_edition",
    targetId: `${edition.edition_id}#r${edition.edition_revision}`,
    detail: {
      stateCode: summary.stateCode,
      batchAttempted: summary.batchAttempted,
      batchCounts: summary.batchCounts,
      editionCounts: summary.editionCounts,
    },
  });

  if (!summary.ok) {
    const al = await sendOpsAlert(env, {
      alertKey: `${envName}:${bjt.dateStr}:${summary.stateCode}:${edition.edition_id}:r${edition.edition_revision}`,
      stateCode: summary.stateCode,
      text: `⚠️ FriesGo 早报发送异常 [${summary.stateCode}] env=${envName} edition=${edition.edition_id}#r${edition.edition_revision} counts=${JSON.stringify(summary.editionCounts)}`,
      fetchImpl,
      nowMs,
    });
    summary.alertSent = Boolean(al.sent);
  }

  return summary;
}

/**
 * 11-state dual-source full-chain watchdog (R36 + V21-P01 + V22-Q05/Q06).
 */
export async function runFullChainWatchdog(env, { now = new Date(), slot = "morning_0725", fetchImpl = fetch } = {}) {
  const nowMs = now.getTime();
  const bjt = toBeijingParts(now);
  const { envName, opsGeneration } = resolveOpsScope(env);
  const siteBase = String((env && env.PUBLIC_SITE_URL) || "https://jasunmr389-ship-it.github.io/friesgo-market").replace(/\/+$/, "");

  const report = {
    checkedAtUtc: nowIso(nowMs),
    todayBjt: bjt.dateStr,
    bjtTime: bjt.hhmm,
    envName,
    opsGeneration,
    siteBase,
    manifestOk: false,
    feedOk: false,
    dualSourceOk: false,
    dateCurrent: false,
    hashMatchesManifest: false,
    degradedSources: [],
    editionStatus: null,
    editionCounts: null,
    killSwitchAllowed: checkExternalKillSwitch(env).allowed,
    catchupDispatched: false,
    alertSent: false,
    alertDeduped: false,
    status: "unknown",
    errors: [],
  };

  const siteFetch = resolveSiteFetchImpl(env, siteBase, fetchImpl);
  const ver = await verifyPublicDualSource({ publicUrl: siteBase, fetchImpl: siteFetch });
  report.dualSourceOk = ver.ok;
  report.manifestOk = Boolean(ver.manifest && ver.manifest.commitSha && ver.manifest.radarContentSha256);
  report.feedOk = Boolean(ver.feed && ver.feed.updatedDate && ver.feed.sourcesStatus);
  if (ver.errors.length) report.errors.push(...ver.errors);

  if (ver.feed) {
    report.dateCurrent = String(ver.feed.updatedDate || "") === bjt.dateStr;
    for (const [k, v] of Object.entries(ver.feed.sourcesStatus || {})) {
      if (!v || !v.ok || v.staleFallback) {
        report.degradedSources.push(k);
      }
    }
    if (ver.manifest && ver.manifest.radarContentSha256 && ver.observed.radarContentSha256) {
      report.hashMatchesManifest = ver.manifest.radarContentSha256 === ver.observed.radarContentSha256;
    }
  }

  // Inspect OPS_DB edition state if OPS_DB is bound
  let edition = null;
  if (env && env.OPS_DB) {
    edition = await env.OPS_DB.prepare(
      `SELECT * FROM ops_radar_editions
       WHERE env = ? AND ops_generation = ? AND business_date = ? AND slot = ?
       ORDER BY edition_revision DESC LIMIT 1`
    )
      .bind(envName, opsGeneration, bjt.dateStr, slot)
      .first();
    if (edition) {
      report.editionStatus = edition.status;
      const cRes = await env.OPS_DB.prepare(
        "SELECT status, COUNT(*) AS cnt FROM ops_notify_deliveries WHERE edition_id = ? AND edition_revision = ? GROUP BY status"
      )
        .bind(edition.edition_id, edition.edition_revision)
        .all();
      const counts = {};
      for (const r of (cRes && cRes.results) || []) counts[r.status] = Number(r.cnt || 0);
      report.editionCounts = counts;
    }
  }

  // Classify into the 11 deterministic watchdog states
  if (!report.dualSourceOk || !report.feedOk || !report.manifestOk || !report.dateCurrent || !report.hashMatchesManifest) {
    report.status = "stale_or_unverified";
    if (env && env.GITHUB_ACTIONS_DISPATCH_TOKEN) {
      const retry = await dispatchDailyRadarWorkflow(env, { reason: "watchdog_catchup_prepare", fetchImpl });
      report.catchupDispatched = Boolean(retry.ok);
      if (!retry.ok) report.errors.push(`catchup dispatch failed: ${retry.error || retry.code}`);
    }
  } else if (env && env.OPS_DB && !report.killSwitchAllowed) {
    report.status = "kill_switch_active";
  } else if (env && env.OPS_DB && !edition) {
    report.status = "edition_missing_today";
  } else if (edition && edition.status === "unknown_hold") {
    report.status = "unknown_hold";
  } else if (edition && edition.status === "aborted_cutoff") {
    report.status = "aborted_cutoff";
  } else if (edition && edition.status === "partial_failed") {
    report.status = "partial_failed";
  } else if (edition && edition.status === "frozen_sending") {
    report.status = bjt.hhmm >= "07:35" ? "send_delayed" : "send_in_progress";
  } else if (edition && edition.status === "published_verified" && bjt.hhmm >= "07:35") {
    report.status = "send_delayed";
  } else if (report.degradedSources.length > 0) {
    report.status = "degraded_sources";
  } else {
    report.status = "healthy";
  }

  if (report.status === "healthy") {
    return report;
  }

  const alertRes = await sendOpsAlert(env, {
    alertKey: `${envName}:${bjt.dateStr}:watchdog:${report.status}`,
    stateCode: report.status,
    text: `⚠️ FriesGo 商机与早报全链巡检 [${report.status}] env=${envName} date=${bjt.dateStr} time=${bjt.hhmm}BJT dualSourceOk=${report.dualSourceOk} dateCurrent=${report.dateCurrent} degraded=${report.degradedSources.join(",") || "none"} edition=${report.editionStatus || "none"} catchup=${report.catchupDispatched}`,
    fetchImpl,
    nowMs,
  });
  report.alertSent = Boolean(alertRes.sent);
  report.alertDeduped = Boolean(alertRes.deduped);
  return report;
}

function jsonResp(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function authenticateDispatcherOps(request, env) {
  if (!env || !env.OPS_SERVICE_TOKEN) {
    return {
      ok: false,
      res: jsonResp(
        {
          ok: false,
          code: "OPS_DISPATCHER_UNCONFIGURED",
          error: "OPS_SERVICE_TOKEN secret is not configured (fail-closed)",
        },
        503
      ),
    };
  }
  const authHeader = String(request.headers.get("Authorization") || "").trim();
  if (authHeader) {
    return {
      ok: false,
      res: jsonResp(
        {
          ok: false,
          code: "USER_BEARER_FORBIDDEN_ON_INTERNAL_OPS",
          error: "Internal OPS endpoints do not accept Authorization headers; use X-OPS-Service-Token",
        },
        403
      ),
    };
  }
  const provided = String(request.headers.get("X-OPS-Service-Token") || "").trim();
  const primaryMatch = timingSafeEqualStr(provided, env.OPS_SERVICE_TOKEN);
  const prevMatch = env.OPS_SERVICE_TOKEN_PREV ? timingSafeEqualStr(provided, env.OPS_SERVICE_TOKEN_PREV) : false;
  if (!primaryMatch && !prevMatch) {
    return {
      ok: false,
      res: jsonResp({ ok: false, code: "OPS_SERVICE_AUTH_FAILED", error: "Invalid or missing X-OPS-Service-Token" }, 401),
    };
  }
  const { envName, opsGeneration } = resolveOpsScope(env);
  const reqEnv = String(request.headers.get("X-OPS-Env") || "").trim();
  if (!reqEnv || reqEnv !== envName) {
    return {
      ok: false,
      res: jsonResp(
        {
          ok: false,
          code: "OPS_ENV_MISMATCH",
          error: `X-OPS-Env '${reqEnv || "(empty)"}' does not match Worker ENVIRONMENT '${envName}'`,
        },
        403
      ),
    };
  }
  const requestId = String(request.headers.get("X-Request-Id") || "").trim();
  if (requestId.length < 6 || requestId.length > 128) {
    return {
      ok: false,
      res: jsonResp(
        { ok: false, code: "OPS_REQUEST_ID_REQUIRED", error: "X-Request-Id header (6..128 chars) is required" },
        400
      ),
    };
  }
  return { ok: true, envName, opsGeneration, requestId };
}

/**
 * Zero-message-sent WeChat API egress & IP-whitelist probe (Gate B / Runbook).
 * Never sends any template message and NEVER returns access_token or secrets.
 */
export async function probeWeChatEgress(env, { fetchImpl = fetch } = {}) {
  const t0 = Date.now();
  const wxApiBase = String((env && env.WX_API_BASE) || "https://api.weixin.qq.com").replace(/\/+$/, "");
  const wxAppId = String((env && env.WX_APP_ID) || "").trim();
  const wxAppSecret = String((env && env.WX_APP_SECRET) || "").trim();
  const credentialsConfigured = Boolean(wxAppId && wxAppSecret);
  const probeAppId = credentialsConfigured ? wxAppId : "wx_probe_unconfigured_0000";
  const probeSecret = credentialsConfigured ? wxAppSecret : "00000000000000000000000000000000";
  const url = `${wxApiBase}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(probeAppId)}&secret=${encodeURIComponent(probeSecret)}`;

  try {
    const res = await fetchImpl(url, {
      method: "GET",
      headers: { "User-Agent": "FriesGo-Cron-Dispatcher/3.1" },
    });
    const latencyMs = Date.now() - t0;
    const data = await res.json().catch(() => ({}));
    const tokenAcquired = Boolean(data && typeof data.access_token === "string" && data.access_token.length > 0);
    const wxErrcode = tokenAcquired ? 0 : data && data.errcode != null ? Number(data.errcode) : res.status;
    const wxErrmsg = tokenAcquired ? "ok" : String((data && data.errmsg) || `HTTP ${res.status}`).slice(0, 240);
    const ipMatch = wxErrmsg.match(/\b(?:invalid ip|ip)\s+([0-9a-fA-F:.]{7,45})/i);
    return {
      ok: true,
      credentialsConfigured,
      httpStatus: res.status,
      wxErrcode,
      wxErrmsg,
      tokenAcquired,
      ipWhitelistBlocked40164: wxErrcode === 40164,
      extractedEgressIp: ipMatch ? ipMatch[1] : null,
      latencyMs,
      zeroMessagesSent: true,
    };
  } catch (err) {
    return {
      ok: false,
      credentialsConfigured,
      httpStatus: 0,
      wxErrcode: -1,
      wxErrmsg: String((err && err.message) || err).slice(0, 240),
      tokenAcquired: false,
      ipWhitelistBlocked40164: false,
      extractedEgressIp: null,
      latencyMs: Date.now() - t0,
      zeroMessagesSent: true,
    };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      const ks = checkExternalKillSwitch(env);
      return jsonResp({
        ok: true,
        service: "friesgo-cron-dispatcher",
        version: "v3.1-phase0",
        environment: ks.envName,
        opsGeneration: ks.opsGeneration,
        opsDbBound: Boolean(env && env.OPS_DB),
        opsServiceAuthConfigured: Boolean(env && env.OPS_SERVICE_TOKEN),
        wxCredentialsConfigured: Boolean(env && env.WX_APP_ID && env.WX_APP_SECRET && env.WX_TEMPLATE_ID),
        opsAlertChannelConfigured: Boolean(env && (env.PUSHPLUS_TOKEN || env.FEISHU_WEBHOOK || env.DINGTALK_WEBHOOK || env.WECOM_WEBHOOK)),
        sendKillSwitchActive: !ks.allowed,
      });
    }

    if (url.pathname.startsWith("/internal/ops/")) {
      const auth = authenticateDispatcherOps(request, env);
      if (!auth.ok) return auth.res;

      try {
        if (url.pathname === "/internal/ops/run-watchdog" && request.method === "POST") {
          const wd = await runFullChainWatchdog(env);
          if (env && env.OPS_DB) {
            try {
              await writeOpsAudit(env.OPS_DB, {
                envName: auth.envName,
                opsGeneration: auth.opsGeneration,
                actor: "ops_service",
                action: "dispatcher.run_watchdog",
                targetType: "watchdog",
                targetId: wd.todayBjt,
                requestId: auth.requestId,
                detail: { status: wd.status, dualSourceOk: wd.dualSourceOk, editionStatus: wd.editionStatus },
              });
            } catch {}
          }
          return jsonResp({ ok: true, requestId: auth.requestId, watchdog: wd }, 200);
        }

        if (url.pathname === "/internal/ops/run-morning-send" && request.method === "POST") {
          let reqBody = {};
          try {
            reqBody = (await request.json()) || {};
          } catch {}
          const ignoreCutoff = Boolean(reqBody && reqBody.ignoreCutoff);
          const resendReason = String((reqBody && reqBody.resendReason) || "").trim().slice(0, 120);
          const res = await runScheduledMorningSend(env, { ignoreCutoff, resendReason });
          if (env && env.OPS_DB) {
            try {
              await writeOpsAudit(env.OPS_DB, {
                envName: auth.envName,
                opsGeneration: auth.opsGeneration,
                actor: "ops_service",
                action: "dispatcher.run_morning_send",
                targetType: "radar_edition",
                targetId: res.editionId ? `${res.editionId}#r${res.editionRevision}` : res.businessDate,
                requestId: auth.requestId,
                detail: { stateCode: res.stateCode, batchAttempted: res.batchAttempted, ignoreCutoff, resendReason },
              });
            } catch {}
          }
          return jsonResp({ ok: true, requestId: auth.requestId, send: res }, 200);
        }

        if (url.pathname === "/internal/ops/probe-wechat-egress" && request.method === "POST") {
          const probe = await probeWeChatEgress(env);
          if (env && env.OPS_DB) {
            try {
              await writeOpsAudit(env.OPS_DB, {
                envName: auth.envName,
                opsGeneration: auth.opsGeneration,
                actor: "ops_service",
                action: "dispatcher.probe_wechat_egress",
                targetType: "wechat_egress",
                targetId: auth.envName,
                requestId: auth.requestId,
                detail: {
                  credentialsConfigured: probe.credentialsConfigured,
                  wxErrcode: probe.wxErrcode,
                  ipWhitelistBlocked40164: probe.ipWhitelistBlocked40164,
                  extractedEgressIp: probe.extractedEgressIp,
                },
              });
            } catch {}
          }
          return jsonResp({ ok: true, requestId: auth.requestId, probe }, 200);
        }

        return jsonResp({ ok: false, error: "Not Found" }, 404);
      } catch (err) {
        const msg = String((err && err.message) || err || "Internal error").slice(0, 320);
        const isD1Limit = /free tier daily|row write limit|D1_ERROR/i.test(msg);
        return jsonResp(
          {
            ok: false,
            code: isD1Limit ? "OPS_DB_QUOTA_OR_D1_ERROR" : "OPS_DISPATCHER_RUNTIME_ERROR",
            requestId: auth.requestId,
            error: msg,
          },
          500
        );
      }
    }

    return jsonResp({ ok: false, error: "Not Found" }, 404);
  },

  async scheduled(event, env) {
    const cron = String((event && event.cron) || "");
    const schedMs = event && event.scheduledTime ? Number(event.scheduledTime) : Date.now();
    const utcMin = new Date(Number.isFinite(schedMs) ? schedMs : Date.now()).getUTCMinutes();

    if (cron === "0 22 * * *" || (cron === "0,30 22 * * *" && utcMin < 15)) {
      // 06:00 BJT: trigger GitHub Actions prepare-only workflow
      const res = await dispatchDailyRadarWorkflow(env, { reason: "cron_0600_bjt_prepare" });
      console.log("[PREPARE_DISPATCH]", JSON.stringify(res));
      return res;
    }
    if (cron === "30 22 * * *" || (cron === "0,30 22 * * *" && utcMin >= 15)) {
      // V6.0 (06:30 BJT): Early self-heal — if 06:00 prepare failed/lagged, dispatch catchup 65 min early instead of waiting until 07:35!
      const bjt = toBeijingParts(new Date());
      const { envName, opsGeneration } = resolveOpsScope(env);
      let readyEdition = null;
      if (env && env.OPS_DB) {
        readyEdition = await env.OPS_DB.prepare(
          `SELECT edition_id, status FROM ops_radar_editions
           WHERE env = ? AND ops_generation = ? AND business_date = ? AND slot = 'morning_0725'
           ORDER BY edition_revision DESC LIMIT 1`
        )
          .bind(envName, opsGeneration, bjt.dateStr)
          .first()
          .catch(() => null);
      }
      if (!readyEdition) {
        const retry = await dispatchDailyRadarWorkflow(env, { reason: "cron_0630_bjt_early_self_heal" });
        console.log("[EARLY_SELF_HEAL_0630]", JSON.stringify(retry));
        return retry;
      }
      console.log("[EARLY_SELF_HEAL_0630_OK]", JSON.stringify(readyEdition));
      return { ok: true, alreadyPrepared: true, edition: readyEdition };
    }
    if (cron === "25 23 * * *" || (cron === "25,35,50 23 * * *" && utcMin < 30)) {
      // 07:25 BJT: Worker direct morning brief send from frozen OPS_DB edition
      const res = await runScheduledMorningSend(env);
      console.log("[MORNING_SEND_0725]", JSON.stringify(res));
      return res;
    }
    if (cron === "35 23 * * *" || (cron === "25,35,50 23 * * *" && utcMin >= 30 && utcMin < 45)) {
      // 07:35 BJT: resume remaining batches/retries, then run watchdog if still delayed
      const sendRes = await runScheduledMorningSend(env);
      console.log("[MORNING_RESUME_0735]", JSON.stringify(sendRes));
      if (!sendRes.ok || sendRes.stateCode === "send_in_progress") {
        const wd = await runFullChainWatchdog(env);
        console.log("[WATCHDOG_0735]", JSON.stringify(wd));
        return { sendRes, watchdog: wd };
      }
      return sendRes;
    }
    if (cron === "50 23 * * *" || (cron === "25,35,50 23 * * *" && utcMin >= 45)) {
      // V6.0 (07:50 BJT): Dedicated catchup send tick so 07:35-triggered catchup editions (finishing ~07:41) ALWAYS deliver before 08:00!
      const sendRes = await runScheduledMorningSend(env);
      console.log("[MORNING_CATCHUP_SEND_0750]", JSON.stringify(sendRes));
      return sendRes;
    }
    if (cron === "0 0 * * *") {
      // V6.0 (08:00 BJT): If today's edition is ready (published_verified / frozen_sending) and before cutoff, auto-deliver FIRST before watchdog!
      let autoSendRes = null;
      if (env && env.OPS_DB) {
        const bjt = toBeijingParts(new Date());
        const { envName, opsGeneration } = resolveOpsScope(env);
        const ed = await env.OPS_DB.prepare(
          `SELECT status FROM ops_radar_editions
           WHERE env = ? AND ops_generation = ? AND business_date = ? AND slot = 'morning_0725'
           ORDER BY edition_revision DESC LIMIT 1`
        )
          .bind(envName, opsGeneration, bjt.dateStr)
          .first()
          .catch(() => null);
        if (ed && (ed.status === "published_verified" || ed.status === "frozen_sending" || ed.status === "partial_failed")) {
          autoSendRes = await runScheduledMorningSend(env);
          console.log("[MORNING_AUTO_SEND_0800]", JSON.stringify(autoSendRes));
        }
      }
      const res = await runFullChainWatchdog(env);
      console.log("[WATCHDOG_0800]", JSON.stringify(res));
      return autoSendRes ? { autoSendRes, watchdog: res } : res;
    }
    if (cron === "15 */6 * * *") {
      // V6.0: Cloudflare-scheduled social harvest (02:15 / 08:15 / 14:15 / 20:15 BJT) — never skipped by GitHub schedule queue!
      const res = await dispatchGithubWorkflow(env, {
        workflowFile: "social-auto-harvest.yml",
        inputs: { tier: "T1", max_age_days: "7" },
        reason: "cron_6h_social_harvest",
      });
      console.log("[SOCIAL_HARVEST_DISPATCH]", JSON.stringify(res));
      return res;
    }
    const res = await runFullChainWatchdog(env);
    console.log("[WATCHDOG_DEFAULT]", JSON.stringify(res));
    return res;
  },
};
