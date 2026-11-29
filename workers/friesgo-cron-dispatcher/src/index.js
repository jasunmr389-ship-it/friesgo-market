// FriesGo Global V3.1 (V31-01): Isolated Cloudflare Cron Dispatcher & Full-Chain Health Watchdog
// Responsibilities:
//   - Cron 1 (20 23 * * * UTC = 07:20 BJT): Triggers GitHub Actions `daily-radar.yml` via workflow_dispatch
//     using a scoped single-repo Fine-Grained PAT (Actions: Read & Write only).
//   - Cron 2 (0 0 * * * UTC = 08:00 BJT): Full-chain watchdog checking live `.build-manifest.json` AND
//     `data/radar_feed.json` (both `updatedDate` == today BJT AND per-source `sourcesStatus` health/degradation,
//     NEVER relying on date string alone!). If today's update is missing, attempts one catch-up dispatch and alerts.
//   - Honest boundaries: Does NOT claim guaranteed delivery SLA; logs exact UTC/BJT timestamps for 14-day empirical tracking.

function toBeijingDateStr(date = new Date()) {
  const bjt = new Date(date.getTime() + 8 * 3600 * 1000);
  return bjt.toISOString().slice(0, 10);
}

export async function dispatchDailyRadarWorkflow(env, { reason = "cron_0720_bjt", fetchImpl = fetch } = {}) {
  const repo = String((env && env.GITHUB_REPO) || "jasunmr389-ship-it/friesgo-market").trim();
  const workflowFile = String((env && env.WORKFLOW_FILE) || "daily-radar.yml").trim();
  const ref = String((env && env.TARGET_REF) || "main").trim();
  const token = String((env && env.GITHUB_ACTIONS_DISPATCH_TOKEN) || "").trim();
  const triggeredAtUtc = new Date().toISOString();

  if (!token) {
    return {
      ok: false,
      code: "DISPATCH_TOKEN_MISSING",
      reason,
      triggeredAtUtc,
      error: "GITHUB_ACTIONS_DISPATCH_TOKEN secret not configured",
    };
  }

  const url = `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`;
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "FriesGo-Cron-Dispatcher/3.1",
      },
      body: JSON.stringify({ ref, inputs: { skip_notify: false } }),
    });
    if (res.status === 204 || (res.status >= 200 && res.status < 300)) {
      return {
        ok: true,
        status: res.status,
        repo,
        workflowFile,
        ref,
        reason,
        triggeredAtUtc,
      };
    }
    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      code: "GITHUB_DISPATCH_REJECTED",
      status: res.status,
      reason,
      triggeredAtUtc,
      error: errText.slice(0, 240),
    };
  } catch (err) {
    return {
      ok: false,
      code: "GITHUB_DISPATCH_NETWORK_ERROR",
      reason,
      triggeredAtUtc,
      error: String((err && err.message) || err || "").slice(0, 240),
    };
  }
}

export async function runFullChainWatchdog(env, { now = new Date(), fetchImpl = fetch } = {}) {
  const siteBase = String((env && env.PUBLIC_SITE_URL) || "https://jasunmr389-ship-it.github.io/friesgo-market").replace(/\/+$/, "");
  const todayBjt = toBeijingDateStr(now);
  const checkedAtUtc = now.toISOString();

  const report = {
    checkedAtUtc,
    todayBjt,
    siteBase,
    manifestOk: false,
    feedOk: false,
    dateCurrent: false,
    hashMatchesManifest: false,
    degradedSources: [],
    catchupDispatched: false,
    alertSent: false,
    status: "unknown",
    errors: [],
  };

  let manifest = null;
  let feed = null;
  try {
    const mRes = await fetchImpl(`${siteBase}/.build-manifest.json?t=${Date.now()}`, {
      headers: { "Cache-Control": "no-cache" },
    });
    if (mRes.ok) {
      manifest = await mRes.json();
      report.manifestOk = Boolean(manifest && manifest.commitSha && manifest.radarContentSha256);
    } else {
      report.errors.push(`manifest HTTP ${mRes.status}`);
    }
  } catch (err) {
    report.errors.push(`manifest fetch error: ${String((err && err.message) || err)}`);
  }

  try {
    const fRes = await fetchImpl(`${siteBase}/data/radar_feed.json?t=${Date.now()}`, {
      headers: { "Cache-Control": "no-cache" },
    });
    if (fRes.ok) {
      feed = await fRes.json();
      report.feedOk = Boolean(feed && feed.updatedDate && feed.sourcesStatus);
    } else {
      report.errors.push(`radar_feed HTTP ${fRes.status}`);
    }
  } catch (err) {
    report.errors.push(`radar_feed fetch error: ${String((err && err.message) || err)}`);
  }

  if (feed) {
    report.dateCurrent = String(feed.updatedDate || "") === todayBjt;
    const srcMap = feed.sourcesStatus || {};
    for (const [k, v] of Object.entries(srcMap)) {
      if (!v || !v.ok || v.staleFallback) {
        report.degradedSources.push(k);
      }
    }
    if (manifest && manifest.radarContentSha256 && feed.contentSha256) {
      report.hashMatchesManifest = manifest.radarContentSha256 === feed.contentSha256;
    } else if (!manifest) {
      report.hashMatchesManifest = false;
    }
  }

  const healthyAllSources = report.feedOk && report.manifestOk && report.dateCurrent && report.hashMatchesManifest && report.degradedSources.length === 0;
  const degradedCurrent = report.feedOk && report.manifestOk && report.dateCurrent && report.hashMatchesManifest && report.degradedSources.length > 0;

  if (healthyAllSources) {
    report.status = "healthy";
    return report;
  }

  if (degradedCurrent) {
    report.status = "degraded_sources";
  } else {
    report.status = "stale_or_unverified";
    if (env && env.GITHUB_ACTIONS_DISPATCH_TOKEN) {
      const retry = await dispatchDailyRadarWorkflow(env, { reason: "watchdog_0800_catchup", fetchImpl });
      report.catchupDispatched = Boolean(retry.ok);
      if (!retry.ok) report.errors.push(`catchup dispatch failed: ${retry.error || retry.code}`);
    }
  }

  const alertUrl = String((env && (env.FEISHU_WEBHOOK || env.DINGTALK_WEBHOOK || env.WECOM_WEBHOOK)) || "").trim();
  if (alertUrl) {
    try {
      const text = `⚠️ FriesGo 08:00 商机链巡检异常 [${report.status}] date=${todayBjt} manifestOk=${report.manifestOk} dateCurrent=${report.dateCurrent} hashMatch=${report.hashMatchesManifest} degraded=${report.degradedSources.join(",") || "none"} catchup=${report.catchupDispatched}`;
      const body = env.FEISHU_WEBHOOK
        ? { msg_type: "text", content: { text } }
        : { msgtype: "text", text: { content: text } };
      const aRes = await fetchImpl(alertUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      report.alertSent = Boolean(aRes && aRes.ok);
    } catch (_) {}
  }

  return report;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return new Response(JSON.stringify({ ok: true, service: "friesgo-cron-dispatcher", version: "v3.1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ ok: false, error: "Not Found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  },

  async scheduled(event, env) {
    const cron = String((event && event.cron) || "");
    if (cron === "0 0 * * *") {
      const res = await runFullChainWatchdog(env);
      console.log("[WATCHDOG]", JSON.stringify(res));
      return res;
    }
    const res = await dispatchDailyRadarWorkflow(env, { reason: `cron:${cron || "default"}` });
    console.log("[DISPATCH]", JSON.stringify(res));
    return res;
  },
};
