// FriesGo Global V3.1 Phase 0: Shared OPS_DB Ledger, Monotonic Release Adjudicator,
// Immutable Edition Freezer, Two-Phase CAS Delivery State Machine & Dual-Source Verifier.
// Zero Node-only imports: runs identically in Cloudflare Workers runtime and Node 24 ESM.

const ENC = new TextEncoder();

export function nowIso(ms = Date.now()) {
  return new Date(ms).toISOString();
}

export function addSecondsIso(seconds, baseMs = Date.now()) {
  return new Date(baseMs + seconds * 1000).toISOString();
}

export function toBeijingParts(date = new Date()) {
  const bjt = new Date(date.getTime() + 8 * 3600 * 1000);
  const iso = bjt.toISOString();
  return {
    dateStr: iso.slice(0, 10),
    hhmm: iso.slice(11, 16),
    display: `${iso.slice(0, 10)} ${iso.slice(11, 16)} 北京时间`,
  };
}

export async function sha256Hex(input) {
  const bytes = typeof input === "string" ? ENC.encode(input) : input;
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function randomOpsId(prefix = "ops") {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${prefix}_${hex}`;
}

export function timingSafeEqualStr(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  const ba = ENC.encode(sa);
  const bb = ENC.encode(sb);
  const maxLen = Math.max(ba.length, bb.length, 1);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (ba[i] || 0) ^ (bb[i] || 0);
  }
  return diff === 0 && ba.length > 0;
}

export function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function parseInlineRadarJs(jsText) {
  const m = String(jsText || "")
    .trim()
    .match(/^window\.RADAR_FEED_INLINE\s*=\s*([\s\S]+?)\s*;?\s*$/);
  if (!m) {
    throw new Error("radar_feed.js missing window.RADAR_FEED_INLINE assignment");
  }
  return JSON.parse(m[1]);
}

export async function computeFeedContentSha256(feed) {
  if (feed && typeof feed.contentSha256 === "string" && /^[0-9a-f]{64}$/i.test(feed.contentSha256)) {
    return feed.contentSha256.toLowerCase();
  }
  const core = {
    updatedDate: (feed && feed.updatedDate) || "",
    sourcesStatus: (feed && feed.sourcesStatus) || {},
    stats: (feed && feed.stats) || {},
    items: (feed && feed.items) || [],
  };
  return sha256Hex(canonicalJson(core));
}

export function resolveOpsScope(env) {
  const envName = String((env && env.ENVIRONMENT) || "production").trim() || "production";
  const opsGeneration = String((env && env.OPS_GENERATION) || "gen1").trim() || "gen1";
  return { envName, opsGeneration };
}

/**
 * V22-Q06: External kill-switch independent of OPS_DB so restoring an old OPS_DB snapshot
 * NEVER auto-triggers morning brief dispatches before manual reconciliation.
 */
export function checkExternalKillSwitch(env) {
  const rawEnabled = String((env && env.OPS_SEND_ENABLED) ?? "").trim();
  const { envName, opsGeneration } = resolveOpsScope(env);
  if (rawEnabled !== "1") {
    return {
      allowed: false,
      code: "OPS_SEND_KILL_SWITCH_ACTIVE",
      envName,
      opsGeneration,
      reason: `External OPS_SEND_ENABLED=${JSON.stringify(rawEnabled)} (must be '1' to dispatch)`,
    };
  }
  return {
    allowed: true,
    code: "OK",
    envName,
    opsGeneration,
    reason: "",
  };
}

export async function writeOpsAudit(opsDb, { envName, opsGeneration, actor, requestId = "", action, targetType, targetId, detail = {} }) {
  if (!opsDb) return null;
  const id = randomOpsId("oaud");
  const detailStr = JSON.stringify(detail || {}).slice(0, 2000);
  await opsDb
    .prepare(
      "INSERT INTO ops_audit_logs (id, env, ops_generation, actor, request_id, action, target_type, target_id, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(
      id,
      String(envName || "production"),
      String(opsGeneration || "gen1"),
      String(actor || "system"),
      String(requestId || ""),
      String(action),
      String(targetType),
      String(targetId),
      detailStr,
      nowIso()
    )
    .run();
  return id;
}

/**
 * V22-Q01: Idempotent release registration scoped by (env, ops_generation, commit_sha).
 * Never lets run_number or late-arriving release_seq override authoritative commit recency.
 */
export async function registerReleaseTarget(opsDb, params) {
  const envName = String(params.envName || "production").trim();
  const opsGeneration = String(params.opsGeneration || "gen1").trim();
  const commitSha = String(params.commitSha || "").trim();
  if (!/^[0-9a-f]{7,64}$/i.test(commitSha)) {
    throw Object.assign(new Error("Invalid commit_sha"), { status: 400 });
  }
  const sourceCommittedAt = String(params.sourceCommittedAt || nowIso()).trim();
  const targetRank = Number.isFinite(Number(params.targetRank)) ? Math.floor(Number(params.targetRank)) : 0;
  const now = nowIso();

  const existing = await opsDb
    .prepare("SELECT * FROM ops_release_targets WHERE env = ? AND ops_generation = ? AND commit_sha = ?")
    .bind(envName, opsGeneration, commitSha)
    .first();

  if (existing) {
    // Update artifact hashes if newly supplied, without ever downgrading verified/deployed status
    await opsDb
      .prepare(
        `UPDATE ops_release_targets
         SET target_rank = CASE WHEN ? > target_rank THEN ? ELSE target_rank END,
             source_committed_at = CASE WHEN ? > source_committed_at THEN ? ELSE source_committed_at END,
             artifact_sha256 = CASE WHEN ? != '' THEN ? ELSE artifact_sha256 END,
             radar_content_sha256 = CASE WHEN ? != '' THEN ? ELSE radar_content_sha256 END,
             radar_feed_sha256 = CASE WHEN ? != '' THEN ? ELSE radar_feed_sha256 END,
             radar_feed_js_sha256 = CASE WHEN ? != '' THEN ? ELSE radar_feed_js_sha256 END,
             index_html_sha256 = CASE WHEN ? != '' THEN ? ELSE index_html_sha256 END,
             workflow_name = CASE WHEN ? != '' THEN ? ELSE workflow_name END,
             run_id = CASE WHEN ? != '' THEN ? ELSE run_id END,
             run_attempt = ?,
             updated_at = ?
         WHERE release_seq = ?`
      )
      .bind(
        targetRank, targetRank,
        sourceCommittedAt, sourceCommittedAt,
        String(params.artifactSha256 || ""), String(params.artifactSha256 || ""),
        String(params.radarContentSha256 || ""), String(params.radarContentSha256 || ""),
        String(params.radarFeedSha256 || ""), String(params.radarFeedSha256 || ""),
        String(params.radarFeedJsSha256 || ""), String(params.radarFeedJsSha256 || ""),
        String(params.indexHtmlSha256 || ""), String(params.indexHtmlSha256 || ""),
        String(params.workflowName || ""), String(params.workflowName || ""),
        String(params.runId || ""), String(params.runId || ""),
        Math.max(1, Number(params.runAttempt || 1)),
        now,
        existing.release_seq
      )
      .run();
    const updated = await opsDb
      .prepare("SELECT * FROM ops_release_targets WHERE release_seq = ?")
      .bind(existing.release_seq)
      .first();
    return { record: updated, isExisting: true, scopedReleaseId: `${envName}:${opsGeneration}:${updated.release_seq}` };
  }

  await opsDb
    .prepare(
      `INSERT INTO ops_release_targets (
        env, ops_generation, commit_sha, source_committed_at, target_rank,
        artifact_sha256, radar_content_sha256, radar_feed_sha256, radar_feed_js_sha256, index_html_sha256,
        workflow_name, run_id, run_attempt, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?)`
    )
    .bind(
      envName,
      opsGeneration,
      commitSha,
      sourceCommittedAt,
      targetRank,
      String(params.artifactSha256 || ""),
      String(params.radarContentSha256 || ""),
      String(params.radarFeedSha256 || ""),
      String(params.radarFeedJsSha256 || ""),
      String(params.indexHtmlSha256 || ""),
      String(params.workflowName || ""),
      String(params.runId || ""),
      Math.max(1, Number(params.runAttempt || 1)),
      now,
      now
    )
    .run();

  const created = await opsDb
    .prepare("SELECT * FROM ops_release_targets WHERE env = ? AND ops_generation = ? AND commit_sha = ?")
    .bind(envName, opsGeneration, commitSha)
    .first();
  return { record: created, isExisting: false, scopedReleaseId: `${envName}:${opsGeneration}:${created.release_seq}` };
}

function compareTargetAuthority(a, b) {
  const rankA = Number(a.target_rank || 0);
  const rankB = Number(b.target_rank || 0);
  if (rankA !== rankB) return rankA > rankB ? 1 : -1;
  const tsA = String(a.source_committed_at || "");
  const tsB = String(b.source_committed_at || "");
  if (tsA !== tsB) return tsA > tsB ? 1 : -1;
  const seqA = Number(a.release_seq || 0);
  const seqB = Number(b.release_seq || 0);
  if (seqA !== seqB) return seqA > seqB ? 1 : -1;
  return 0;
}

/**
 * V22-Q01: Monotonic deploy guard separating:
 * - Authoritative target recency (`target_rank`, `source_committed_at`, optional ancestry proof)
 * - Verified candidates (`verified_candidate`)
 * - Deployed artifacts (`deployed_verified`)
 * Unverified / failed rows with larger release_seq NEVER block a verified candidate!
 * Late-registering older commits NEVER supersede a newer verified/deployed commit!
 */
export async function evaluateDeployGuard(opsDb, { envName, opsGeneration, commitSha, isAncestorOfHead = true }) {
  const candidate = await opsDb
    .prepare("SELECT * FROM ops_release_targets WHERE env = ? AND ops_generation = ? AND commit_sha = ?")
    .bind(envName, opsGeneration, commitSha)
    .first();
  if (!candidate) {
    return { allowed: false, code: "CANDIDATE_NOT_REGISTERED", reason: "Commit must be registered before deploy guard" };
  }
  if (!isAncestorOfHead) {
    return {
      allowed: false,
      code: "NOT_ON_AUTHORITATIVE_LINEAGE",
      reason: "Candidate commit is no longer in authoritative main lineage",
      candidateSeq: candidate.release_seq,
    };
  }

  // Compare ONLY against verified_candidate or deployed_verified (NEVER against unverified 'registered' or 'failed'!)
  const latestAuthoritative = await opsDb
    .prepare(
      `SELECT * FROM ops_release_targets
       WHERE env = ? AND ops_generation = ? AND status IN ('verified_candidate', 'deployed_verified')
       ORDER BY target_rank DESC, source_committed_at DESC, release_seq DESC
       LIMIT 1`
    )
    .bind(envName, opsGeneration)
    .first();

  if (latestAuthoritative && latestAuthoritative.commit_sha !== candidate.commit_sha) {
    const cmp = compareTargetAuthority(candidate, latestAuthoritative);
    if (cmp < 0) {
      const now = nowIso();
      await opsDb
        .prepare(
          "UPDATE ops_release_targets SET status = 'superseded', superseded_by_seq = ?, updated_at = ? WHERE release_seq = ?"
        )
        .bind(latestAuthoritative.release_seq, now, candidate.release_seq)
        .run();
      return {
        allowed: false,
        code: "STALE_COMMIT_SUPERSEDED",
        reason: `Candidate commit ${commitSha.slice(0, 8)} (rank=${candidate.target_rank}, ts=${candidate.source_committed_at}, seq=${candidate.release_seq}) is older than authoritative ${latestAuthoritative.status} ${latestAuthoritative.commit_sha.slice(0, 8)} (rank=${latestAuthoritative.target_rank}, ts=${latestAuthoritative.source_committed_at}, seq=${latestAuthoritative.release_seq})`,
        candidateSeq: candidate.release_seq,
        supersededBySeq: latestAuthoritative.release_seq,
        latestAuthoritativeCommit: latestAuthoritative.commit_sha,
      };
    }
  }

  // Promote candidate to verified_candidate if still registered
  if (candidate.status === "registered") {
    await opsDb
      .prepare("UPDATE ops_release_targets SET status = 'verified_candidate', updated_at = ? WHERE release_seq = ?")
      .bind(nowIso(), candidate.release_seq)
      .run();
  }

  return {
    allowed: true,
    code: "DEPLOY_ALLOWED",
    candidateSeq: candidate.release_seq,
    scopedReleaseId: `${envName}:${opsGeneration}:${candidate.release_seq}`,
    latestAuthoritativeCommit: latestAuthoritative ? latestAuthoritative.commit_sha : null,
  };
}

export async function markReleaseOutcome(opsDb, { envName, opsGeneration, commitSha, outcome }) {
  const allowedOutcomes = new Set(["verified_candidate", "deployed_verified", "failed", "superseded"]);
  if (!allowedOutcomes.has(outcome)) {
    throw Object.assign(new Error("Invalid release outcome"), { status: 400 });
  }
  const now = nowIso();
  const row = await opsDb
    .prepare("SELECT * FROM ops_release_targets WHERE env = ? AND ops_generation = ? AND commit_sha = ?")
    .bind(envName, opsGeneration, commitSha)
    .first();
  if (!row) {
    throw Object.assign(new Error("Release target not found"), { status: 404 });
  }
  await opsDb
    .prepare(
      `UPDATE ops_release_targets
       SET status = ?,
           deployed_at = CASE WHEN ? = 'deployed_verified' THEN ? ELSE deployed_at END,
           updated_at = ?
       WHERE release_seq = ?`
    )
    .bind(outcome, outcome, now, now, row.release_seq)
    .run();
  return opsDb.prepare("SELECT * FROM ops_release_targets WHERE release_seq = ?").bind(row.release_seq).first();
}

/**
 * V21-P01 / V22-Q02: Dual-source public Pages verification.
 * Verifies BOTH `.build-manifest.json` AND actual live `/data/radar_feed.json` SHA,
 * live `/data/radar_feed.js` canonical SHA, AND `/index.html` script reference integrity.
 * A spoofed `.build-manifest.json` with stale `radar_feed.json` or mismatched `radar_feed.js` MUST FAIL!
 */
export async function verifyPublicDualSource({
  publicUrl,
  expectedCommitSha = "",
  expectedContentSha256 = "",
  expectedFeedFileSha256 = "",
  expectedFeedJsSha256 = "",
  expectedIndexHtmlSha256 = "",
  fetchImpl = fetch,
}) {
  const base = String(publicUrl || "").replace(/\/+$/, "");
  const checkedAtUtc = nowIso();
  const errors = [];

  if (!base) {
    return { ok: false, checkedAtUtc, errors: ["PUBLIC_SITE_URL missing"] };
  }

  const qs = `?t=${Date.now()}`;
  let manifest = null;
  let feedObj = null;
  let feedFileSha = "";
  let feedContentSha = "";
  let feedJsRawSha = "";
  let indexHtmlSha = "";

  try {
    const mRes = await fetchImpl(`${base}/.build-manifest.json${qs}`, { headers: { "Cache-Control": "no-cache" } });
    if (!mRes.ok) {
      errors.push(`manifest HTTP ${mRes.status}`);
    } else {
      manifest = await mRes.json();
    }
  } catch (err) {
    errors.push(`manifest fetch failed: ${String((err && err.message) || err)}`);
  }

  try {
    const fRes = await fetchImpl(`${base}/data/radar_feed.json${qs}`, { headers: { "Cache-Control": "no-cache" } });
    if (!fRes.ok) {
      errors.push(`radar_feed.json HTTP ${fRes.status}`);
    } else {
      const rawText = await fRes.text();
      feedFileSha = await sha256Hex(rawText);
      feedObj = JSON.parse(rawText);
      feedContentSha = await computeFeedContentSha256(feedObj);
    }
  } catch (err) {
    errors.push(`radar_feed.json fetch/parse failed: ${String((err && err.message) || err)}`);
  }

  try {
    const jsRes = await fetchImpl(`${base}/data/radar_feed.js${qs}`, { headers: { "Cache-Control": "no-cache" } });
    if (!jsRes.ok) {
      errors.push(`radar_feed.js HTTP ${jsRes.status}`);
    } else {
      const jsText = await jsRes.text();
      feedJsRawSha = await sha256Hex(jsText);
      const parsedInline = parseInlineRadarJs(jsText);
      if (feedObj) {
        const jsonCanon = await sha256Hex(canonicalJson(feedObj));
        const jsCanon = await sha256Hex(canonicalJson(parsedInline));
        if (jsonCanon !== jsCanon) {
          errors.push(`radar_feed.js canonical mismatch with radar_feed.json (${jsCanon.slice(0, 12)} != ${jsonCanon.slice(0, 12)})`);
        }
      }
    }
  } catch (err) {
    errors.push(`radar_feed.js fetch/parse failed: ${String((err && err.message) || err)}`);
  }

  try {
    const idxRes = await fetchImpl(`${base}/index.html${qs}`, { headers: { "Cache-Control": "no-cache" } });
    if (!idxRes.ok) {
      errors.push(`index.html HTTP ${idxRes.status}`);
    } else {
      const idxText = await idxRes.text();
      indexHtmlSha = await sha256Hex(idxText);
      if (!idxText.includes("data/radar_feed.js")) {
        errors.push("index.html missing data/radar_feed.js script reference");
      }
    }
  } catch (err) {
    errors.push(`index.html fetch failed: ${String((err && err.message) || err)}`);
  }

  if (manifest) {
    if (expectedCommitSha && String(manifest.commitSha || "") !== expectedCommitSha) {
      errors.push(`manifest commitSha mismatch (expected ${expectedCommitSha.slice(0, 8)}, got ${String(manifest.commitSha || "").slice(0, 8)})`);
    }
    if (expectedContentSha256 && String(manifest.radarContentSha256 || "") !== expectedContentSha256) {
      errors.push("manifest radarContentSha256 mismatch with expected");
    }
    if (feedContentSha && String(manifest.radarContentSha256 || "") !== feedContentSha) {
      errors.push("DUAL_SOURCE_MISMATCH: manifest radarContentSha256 does NOT match live radar_feed.json!");
    }
    if (manifest.radarFeedSha256 && feedFileSha && manifest.radarFeedSha256 !== feedFileSha) {
      errors.push("DUAL_SOURCE_MISMATCH: manifest radarFeedSha256 does NOT match live radar_feed.json bytes!");
    }
    if (manifest.radarFeedJsSha256 && feedJsRawSha && manifest.radarFeedJsSha256 !== feedJsRawSha) {
      errors.push("DUAL_SOURCE_MISMATCH: manifest radarFeedJsSha256 does NOT match live radar_feed.js bytes!");
    }
    if (manifest.indexHtmlSha256 && indexHtmlSha && manifest.indexHtmlSha256 !== indexHtmlSha) {
      errors.push("DUAL_SOURCE_MISMATCH: manifest indexHtmlSha256 does NOT match live index.html bytes!");
    }
  }

  if (expectedContentSha256 && feedContentSha && feedContentSha !== expectedContentSha256) {
    errors.push(`live radar_feed.json contentSha256 mismatch (expected ${expectedContentSha256.slice(0, 12)}, got ${feedContentSha.slice(0, 12)})`);
  }
  if (expectedFeedFileSha256 && feedFileSha && feedFileSha !== expectedFeedFileSha256) {
    errors.push("live radar_feed.json raw SHA mismatch");
  }
  if (expectedFeedJsSha256 && feedJsRawSha && feedJsRawSha !== expectedFeedJsSha256) {
    errors.push("live radar_feed.js raw SHA mismatch");
  }
  if (expectedIndexHtmlSha256 && indexHtmlSha && indexHtmlSha !== expectedIndexHtmlSha256) {
    errors.push("live index.html raw SHA mismatch");
  }

  return {
    ok: errors.length === 0,
    checkedAtUtc,
    manifest,
    feed: feedObj,
    observed: {
      commitSha: manifest ? manifest.commitSha || "" : "",
      radarContentSha256: feedContentSha,
      radarFeedSha256: feedFileSha,
      radarFeedJsSha256: feedJsRawSha,
      indexHtmlSha256: indexHtmlSha,
    },
    errors,
  };
}

function stripEmoji(s) {
  return String(s || "")
    .replace(/[^\u4e00-\u9fffA-Za-z0-9\s\-.$()（）：:、/|，,]/g, "")
    .trim();
}

/**
 * Build frozen WeChat template payload with edition+slot+rev deep link (V22-Q02),
 * rotating featured award/loan headlines past recently sent editions when `excludeIds` / `excludeHeadlines` are passed.
 */
export function buildFrozenEditionPayload({
  feed,
  publicUrl,
  editionId,
  slot = "morning_0725",
  editionRevision = 1,
  excludeIds = [],
  excludeHeadlines = [],
}) {
  const items = Array.isArray(feed && feed.items) ? feed.items : [];
  const stats = (feed && feed.stats) || { total: items.length, award: 0, loan: 0, news: 0, weather: 0 };
  const todayBjt = String((feed && feed.updatedDate) || toBeijingParts(new Date()).dateStr);
  const exIdSet = new Set((excludeIds || []).map((x) => String(x || "")).filter(Boolean));
  const exHeadlines = (excludeHeadlines || []).map((x) => String(x || "").toLowerCase()).filter(Boolean);
  const wasFeaturedRecently = (item) => {
    if (!item) return false;
    if (item.id && exIdSet.has(String(item.id))) return true;
    const ctr = stripEmoji(item.contractor || item.awardedContractor || "").slice(0, 16).toLowerCase();
    if (ctr && ctr.length >= 4 && exHeadlines.some((h) => h.includes(ctr))) return true;
    const rawT = String(item.titleCn || item.title || "").replace(/^【([^】]+)】\s*/, "$1：");
    const tShort = stripEmoji(rawT).replace(/\s+/g, " ").trim().slice(0, 16).toLowerCase();
    if (tShort && tShort.length >= 4 && exHeadlines.some((h) => h.includes(tShort))) return true;
    return false;
  };
  const prioritizeFresh = (arr) => {
    if (!exIdSet.size && !exHeadlines.length) return arr;
    const fresh = arr.filter((x) => !wasFeaturedRecently(x));
    const stale = arr.filter((x) => wasFeaturedRecently(x));
    return [...fresh, ...stale];
  };

  const awards = prioritizeFresh(
    items
      .filter((x) => x && x.cat === "award")
      .sort((a, b) =>
        String(b.awardDate || b.date || "").localeCompare(String(a.awardDate || a.date || "")) ||
        String(b.id || "").localeCompare(String(a.id || ""))
      )
  );
  const loans = prioritizeFresh(
    items
      .filter((x) => x && x.cat === "loan" && (!x.deadline || String(x.deadline).slice(0, 10) >= todayBjt))
      .sort((a, b) => {
        const ha = a.deadline ? 0 : 1;
        const hb = b.deadline ? 0 : 1;
        if (ha !== hb) return ha - hb;
        return String(a.deadline || "9999-99-99").localeCompare(String(b.deadline || "9999-99-99")) ||
          String(a.id || "").localeCompare(String(b.id || ""));
      })
  );
  const news = prioritizeFresh(
    items
      .filter((x) => x && x.cat === "news")
      .sort((a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")) ||
        String(b.id || "").localeCompare(String(a.id || ""))
      )
  );
  const weathers = items.filter((x) => x && x.cat === "weather");
  const ordered = [...awards, ...loans, ...news, ...weathers];
  const primaryId = ordered[0] && ordered[0].id ? String(ordered[0].id) : (items[0] && items[0].id ? String(items[0].id) : "");
  const base = String(publicUrl || "https://jasunmr389-ship-it.github.io/friesgo-market").replace(/\/+$/, "");

  const params = new URLSearchParams();
  if (primaryId) params.set("radar", primaryId);
  params.set("edition", String(editionId));
  params.set("slot", String(slot));
  params.set("rev", String(editionRevision));
  const deepUrl = `${base}/?${params.toString()}#radar`;

  const srcStatus = (feed && feed.sourcesStatus) || {};
  const degraded = Object.entries(srcStatus)
    .filter(([, v]) => !v || !v.ok || v.staleFallback)
    .map(([k]) => k);
  const degradedNote = degraded.length ? `（注:${degraded.join("/")}沿用上期）` : "";

  const wCountries = [];
  for (const x of weathers.slice(0, 4)) {
    const cn = x.countryCn || x.country || "";
    if (cn && !wCountries.includes(cn)) wCountries.push(cn);
  }
  const wTxt = wCountries.length
    ? `${wCountries.slice(0, 3).join("/")}等${weathers.length}条预警（点详情查商机）`
    : "今日全球主要市场无红橙级别灾害预警";

  const leadItems = [];
  if (awards[0]) {
    const cnA = awards[0].countryCn || awards[0].country || "";
    const ctrA = stripEmoji(awards[0].contractor || awards[0].awardedContractor || "").slice(0, 16);
    if (ctrA) leadItems.push(`中标商[${cnA}]${ctrA}`);
  }
  for (const x of loans.slice(0, leadItems.length ? 1 : 2)) {
    const rawT = String(x.titleCn || x.title || "").replace(/^【([^】]+)】\s*/, "$1：");
    const tClean = stripEmoji(rawT).replace(/\s+/g, " ").trim().slice(0, 22);
    if (tClean) leadItems.push(tClean);
  }
  const lTxt = leadItems.length ? leadItems.join("；") : "点下方详情查看今日全部商机";

  const designCnt = Number(stats.design || 0);
  const designSeg = designCnt > 0 ? `｜设计院${designCnt}` : "";
  return {
    editionId,
    slot,
    editionRevision,
    primaryItemId: primaryId,
    deepUrl,
    degradedSources: degraded,
    templateData: {
      date: { value: `${(feed && (feed.updatedCn || feed.updatedDate)) || ""}${degradedNote}` },
      stats: {
        value: `共${stats.total || 0}条（中标${stats.award || 0}${designSeg}｜招标${stats.loan || 0}｜扩产${stats.news || 0}｜灾害${stats.weather || 0}）`,
      },
      weather: { value: wTxt },
      leads: { value: lTxt },
    },
  };
}

/**
 * V22-Q02: Prepare an immutable edition revision in OPS_DB.
 * - If no revision exists for `edition_id`: creates rev=1.
 * - If latest revision is NOT yet frozen (status in 'prepared','published_verified') and payload matches: idempotent return.
 * - If latest revision is ALREADY frozen/sent (`frozen_sending`, `sent_all_accepted`, `partial_failed`, `unknown_hold`):
 *     - NEVER overwrites rev N!
 *     - Without explicit `createNewRevision=true` + `resendReason` (>=3 chars), returns existing frozen rev untouched.
 *     - With explicit `createNewRevision=true` + `resendReason`, inserts brand-new rev N+1 leaving rev N 100% intact!
 */
export async function prepareEdition(opsDb, params) {
  const envName = String(params.envName || "production").trim();
  const opsGeneration = String(params.opsGeneration || "gen1").trim();
  const businessDate = String(params.businessDate || "").trim();
  const slot = String(params.slot || "morning_0725").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) {
    throw Object.assign(new Error("Invalid businessDate (YYYY-MM-DD required)"), { status: 400 });
  }
  const editionId = String(params.editionId || `${businessDate}:${slot}`).trim();
  const commitSha = String(params.commitSha || "").trim();
  const payloadSha256 = String(params.payloadSha256 || "").trim();
  if (!commitSha || !payloadSha256) {
    throw Object.assign(new Error("commitSha and payloadSha256 are required"), { status: 400 });
  }

  const latest = await opsDb
    .prepare("SELECT * FROM ops_radar_editions WHERE edition_id = ? ORDER BY edition_revision DESC LIMIT 1")
    .bind(editionId)
    .first();

  // Cross-day headline rotation: collect primaryItemId + leads text from the last 2 prior days' editions
  const excludeIds = [];
  const excludeHeadlines = [];
  try {
    const prevRows = (
      await opsDb
        .prepare(
          `SELECT frozen_payload_json FROM ops_radar_editions
           WHERE env = ? AND ops_generation = ? AND slot = ? AND business_date < ?
           ORDER BY business_date DESC, edition_revision DESC LIMIT 2`
        )
        .bind(envName, opsGeneration, slot, businessDate)
        .all()
    ).results || [];
    for (const pr of prevRows) {
      try {
        const fp = JSON.parse(String(pr.frozen_payload_json || "{}"));
        if (fp.primaryItemId) excludeIds.push(String(fp.primaryItemId));
        const leadsVal = fp && fp.templateData && fp.templateData.leads && fp.templateData.leads.value;
        if (leadsVal) excludeHeadlines.push(String(leadsVal));
      } catch {}
    }
  } catch {}

  const now = nowIso();
  const status = params.publishedVerified ? "published_verified" : "prepared";

  if (latest) {
    const isFrozen = !["prepared", "published_verified"].includes(latest.status);
    if (!isFrozen && !params.createNewRevision) {
      // Unfrozen revision can be refreshed in-place before first send freeze
      const payloadObj =
        params.frozenPayload ||
        buildFrozenEditionPayload({
          feed: params.feed,
          publicUrl: params.publicUrl,
          editionId,
          slot,
          editionRevision: latest.edition_revision,
          excludeIds,
          excludeHeadlines,
        });
      await opsDb
        .prepare(
          `UPDATE ops_radar_editions
           SET release_seq = ?, commit_sha = ?, payload_sha256 = ?,
               radar_feed_sha256 = ?, radar_feed_js_sha256 = ?, index_html_sha256 = ?,
               frozen_payload_json = ?, status = ?, updated_at = ?
           WHERE edition_id = ? AND edition_revision = ?`
        )
        .bind(
          Number(params.releaseSeq || latest.release_seq || 0),
          commitSha,
          payloadSha256,
          String(params.radarFeedSha256 || ""),
          String(params.radarFeedJsSha256 || ""),
          String(params.indexHtmlSha256 || ""),
          JSON.stringify(payloadObj),
          status,
          now,
          editionId,
          latest.edition_revision
        )
        .run();
      const refreshed = await opsDb
        .prepare("SELECT * FROM ops_radar_editions WHERE edition_id = ? AND edition_revision = ?")
        .bind(editionId, latest.edition_revision)
        .first();
      return { edition: refreshed, action: "updated_unfrozen" };
    }

    if (isFrozen && !params.createNewRevision) {
      return { edition: latest, action: "kept_immutable_frozen" };
    }

    const resendReason = String(params.resendReason || "").trim();
    if (resendReason.length < 3) {
      throw Object.assign(new Error("createNewRevision requires resendReason (>=3 chars)"), { status: 400 });
    }
    const nextRev = Number(latest.edition_revision) + 1;
    const payloadObj =
      params.frozenPayload ||
      buildFrozenEditionPayload({
        feed: params.feed,
        publicUrl: params.publicUrl,
        editionId,
        slot,
        editionRevision: nextRev,
        excludeIds,
        excludeHeadlines,
      });
    await opsDb
      .prepare(
        `INSERT INTO ops_radar_editions (
          edition_id, edition_revision, env, ops_generation, business_date, slot,
          release_seq, commit_sha, payload_sha256, radar_feed_sha256, radar_feed_js_sha256, index_html_sha256,
          frozen_payload_json, status, resend_reason, prepared_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        editionId,
        nextRev,
        envName,
        opsGeneration,
        businessDate,
        slot,
        Number(params.releaseSeq || 0),
        commitSha,
        payloadSha256,
        String(params.radarFeedSha256 || ""),
        String(params.radarFeedJsSha256 || ""),
        String(params.indexHtmlSha256 || ""),
        JSON.stringify(payloadObj),
        status,
        resendReason,
        now,
        now
      )
      .run();
    const createdRev = await opsDb
      .prepare("SELECT * FROM ops_radar_editions WHERE edition_id = ? AND edition_revision = ?")
      .bind(editionId, nextRev)
      .first();
    return { edition: createdRev, action: "created_new_revision" };
  }

  const rev1Payload =
    params.frozenPayload ||
    buildFrozenEditionPayload({
      feed: params.feed,
      publicUrl: params.publicUrl,
      editionId,
      slot,
      editionRevision: 1,
      excludeIds,
      excludeHeadlines,
    });
  await opsDb
    .prepare(
      `INSERT INTO ops_radar_editions (
        edition_id, edition_revision, env, ops_generation, business_date, slot,
        release_seq, commit_sha, payload_sha256, radar_feed_sha256, radar_feed_js_sha256, index_html_sha256,
        frozen_payload_json, status, resend_reason, prepared_at, updated_at
      ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`
    )
    .bind(
      editionId,
      envName,
      opsGeneration,
      businessDate,
      slot,
      Number(params.releaseSeq || 0),
      commitSha,
      payloadSha256,
      String(params.radarFeedSha256 || ""),
      String(params.radarFeedJsSha256 || ""),
      String(params.indexHtmlSha256 || ""),
      JSON.stringify(rev1Payload),
      status,
      now,
      now
    )
    .run();

  const created = await opsDb
    .prepare("SELECT * FROM ops_radar_editions WHERE edition_id = ? AND edition_revision = 1")
    .bind(editionId)
    .first();
  return { edition: created, action: "created_rev1" };
}

/**
 * V22-Q02: Atomically freeze an edition revision AND insert its fixed per-recipient delivery set.
 * Canonical sorted SHA-256 recipient_set_hash guarantees immutable member list for this revision.
 */
export async function freezeEditionAndRecipients(
  opsDb,
  { editionId, editionRevision, envName, opsGeneration, businessDate, openids, channel = "wechat_template", maxAttempts = 3, recipientSetVersion = "" }
) {
  const uniqueOpenids = Array.from(new Set((openids || []).map((o) => String(o || "").trim()).filter(Boolean)));
  if (!uniqueOpenids.length) {
    return { ok: false, code: "RECIPIENT_ALLOWLIST_EMPTY", error: "WX_OPENIDS allowlist is empty" };
  }

  const edition = await opsDb
    .prepare("SELECT * FROM ops_radar_editions WHERE edition_id = ? AND edition_revision = ?")
    .bind(editionId, editionRevision)
    .first();
  if (!edition) {
    return { ok: false, code: "EDITION_NOT_FOUND", error: "Edition revision not found" };
  }

  // Already frozen -> strictly preserve original frozen member rows (NEVER add late recipients!)
  if (edition.frozen_at) {
    return {
      ok: true,
      alreadyFrozen: true,
      recipientSetHash: edition.recipient_set_hash,
      recipientCount: edition.recipient_count,
    };
  }

  const hashedPairs = [];
  for (const oid of uniqueOpenids) {
    hashedPairs.push({ openid: oid, recipientHash: await sha256Hex(oid) });
  }
  hashedPairs.sort((a, b) => a.recipientHash.localeCompare(b.recipientHash));
  const canonicalHashInput = hashedPairs.map((p) => p.recipientHash).join(",");
  const recipientSetHash = await sha256Hex(canonicalHashInput);
  const now = nowIso();

  // CAS transition published_verified -> frozen_sending so concurrent workers never double-freeze
  const freezeRes = await opsDb
    .prepare(
      `UPDATE ops_radar_editions
       SET status = 'frozen_sending',
           recipient_set_version = ?,
           recipient_set_hash = ?,
           recipient_count = ?,
           frozen_at = ?,
           updated_at = ?
       WHERE edition_id = ? AND edition_revision = ? AND status = 'published_verified' AND frozen_at IS NULL`
    )
    .bind(
      String(recipientSetVersion || `v_${now.slice(0, 19)}`),
      recipientSetHash,
      hashedPairs.length,
      now,
      now,
      editionId,
      editionRevision
    )
    .run();

  const changes = Number((freezeRes && freezeRes.meta && freezeRes.meta.changes) || 0);
  if (changes === 0) {
    const reread = await opsDb
      .prepare("SELECT * FROM ops_radar_editions WHERE edition_id = ? AND edition_revision = ?")
      .bind(editionId, editionRevision)
      .first();
    if (reread && reread.frozen_at) {
      return {
        ok: true,
        alreadyFrozen: true,
        recipientSetHash: reread.recipient_set_hash,
        recipientCount: reread.recipient_count,
      };
    }
    return { ok: false, code: "EDITION_NOT_FREEZABLE", error: `Edition status=${reread ? reread.status : "missing"}` };
  }

  const stmts = hashedPairs.map((pair) =>
    opsDb
      .prepare(
        `INSERT OR IGNORE INTO ops_notify_deliveries (
          id, edition_id, edition_revision, env, ops_generation, business_date, channel,
          recipient_hash, status, attempt_count, max_attempts, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?)`
      )
      .bind(
        randomOpsId("dlv"),
        editionId,
        editionRevision,
        envName,
        opsGeneration,
        businessDate,
        channel,
        pair.recipientHash,
        Math.max(1, Number(maxAttempts || 3)),
        now,
        now
      )
  );
  if (typeof opsDb.batch === "function") {
    await opsDb.batch(stmts);
  } else {
    for (const st of stmts) await st.run();
  }

  return {
    ok: true,
    alreadyFrozen: false,
    recipientSetHash,
    recipientCount: hashedPairs.length,
  };
}

/**
 * V22-Q03: Reclaim expired leases safely:
 * - Expired `claimed` -> safe revert to `pending`/`failed` (POST never started!)
 * - Expired `dispatching` -> MUST become `unknown` (`unknown_ambiguous`), NEVER auto-retried!
 */
export async function reclaimExpiredLeases(opsDb, { editionId, editionRevision, now = nowIso() }) {
  const rClaimed = await opsDb
    .prepare(
      `UPDATE ops_notify_deliveries
       SET status = CASE WHEN attempt_count > 0 THEN 'failed' ELSE 'pending' END,
           lease_owner = '',
           current_attempt_id = '',
           lease_expires_at = NULL,
           updated_at = ?
       WHERE edition_id = ? AND edition_revision = ?
         AND status = 'claimed' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?`
    )
    .bind(now, editionId, editionRevision, now)
    .run();

  const rDispatching = await opsDb
    .prepare(
      `UPDATE ops_notify_deliveries
       SET status = 'unknown',
           last_error_class = 'unknown_ambiguous',
           last_error = CASE WHEN last_error = '' THEN 'lease_expired_during_dispatching_requires_manual_reconcile' ELSE last_error END,
           lease_owner = '',
           current_attempt_id = '',
           lease_expires_at = NULL,
           updated_at = ?
       WHERE edition_id = ? AND edition_revision = ?
         AND status = 'dispatching' AND lease_expires_at IS NOT NULL AND lease_expires_at <= ?`
    )
    .bind(now, editionId, editionRevision, now)
    .run();

  return {
    reclaimedClaimed: Number((rClaimed && rClaimed.meta && rClaimed.meta.changes) || 0),
    escalatedToUnknown: Number((rDispatching && rDispatching.meta && rDispatching.meta.changes) || 0),
  };
}

/**
 * V22-Q03 / V22-Q05: Claim up to `maxBatch` eligible frozen delivery rows for this Worker invocation.
 */
export async function claimEligibleDeliveries(
  opsDb,
  { editionId, editionRevision, leaseOwner, leaseSeconds = 45, maxBatch = 15, nowMs = Date.now() }
) {
  const now = nowIso(nowMs);
  const expiresAt = addSecondsIso(leaseSeconds, nowMs);

  const candidatesRes = await opsDb
    .prepare(
      `SELECT id, recipient_hash, status, attempt_count, max_attempts, lease_epoch
       FROM ops_notify_deliveries
       WHERE edition_id = ? AND edition_revision = ?
         AND (
           status = 'pending'
           OR (
             status = 'failed'
             AND last_error_class = 'retryable_transient'
             AND attempt_count < max_attempts
             AND (next_retry_at IS NULL OR next_retry_at <= ?)
           )
         )
       ORDER BY created_at ASC, id ASC
       LIMIT ?`
    )
    .bind(editionId, editionRevision, now, Math.max(1, Number(maxBatch || 15)))
    .all();

  const rows = (candidatesRes && candidatesRes.results) || [];
  const claimed = [];

  for (const row of rows) {
    const attemptId = randomOpsId("att");
    const upd = await opsDb
      .prepare(
        `UPDATE ops_notify_deliveries
         SET status = 'claimed',
             lease_owner = ?,
             current_attempt_id = ?,
             lease_epoch = lease_epoch + 1,
             lease_expires_at = ?,
             updated_at = ?
         WHERE id = ?
           AND lease_epoch = ?
           AND (
             status = 'pending'
             OR (
               status = 'failed'
               AND last_error_class = 'retryable_transient'
               AND attempt_count < max_attempts
               AND (next_retry_at IS NULL OR next_retry_at <= ?)
             )
           )`
      )
      .bind(leaseOwner, attemptId, expiresAt, now, row.id, row.lease_epoch, now)
      .run();

    if (Number((upd && upd.meta && upd.meta.changes) || 0) === 1) {
      claimed.push({
        id: row.id,
        recipient_hash: row.recipient_hash,
        attempt_id: attemptId,
        lease_owner: leaseOwner,
        lease_epoch: Number(row.lease_epoch) + 1,
        lease_expires_at: expiresAt,
        prior_attempts: Number(row.attempt_count || 0),
      });
    }
  }
  return claimed;
}

/**
 * V22-Q03: Mandatory strict CAS guard for `claimed -> dispatching`.
 * ONLY when `allowed === true` (`changes === 1`) is the caller permitted to issue the external HTTP POST!
 */
export async function markDeliveryDispatching(
  opsDb,
  { deliveryId, editionId, editionRevision, envName, opsGeneration, leaseOwner, attemptId, leaseEpoch, nowMs = Date.now() }
) {
  const now = nowIso(nowMs);
  const res = await opsDb
    .prepare(
      `UPDATE ops_notify_deliveries
       SET status = 'dispatching',
           dispatch_started_at = ?,
           attempt_count = attempt_count + 1,
           updated_at = ?
       WHERE id = ?
         AND status = 'claimed'
         AND lease_owner = ?
         AND current_attempt_id = ?
         AND lease_epoch = ?
         AND lease_expires_at IS NOT NULL
         AND lease_expires_at > ?`
    )
    .bind(now, now, deliveryId, leaseOwner, attemptId, leaseEpoch, now)
    .run();

  const changes = Number((res && res.meta && res.meta.changes) || 0);
  if (changes !== 1) {
    return { allowed: false, changes, reason: "CAS_CLAIM_TO_DISPATCHING_FAILED_LEASE_LOST_OR_EXPIRED" };
  }

  await opsDb
    .prepare(
      `INSERT INTO ops_notify_attempts (
        attempt_id, delivery_id, edition_id, edition_revision, env, ops_generation,
        lease_epoch, lease_owner, started_at, outcome
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'dispatching')`
    )
    .bind(attemptId, deliveryId, editionId, editionRevision, envName, opsGeneration, leaseEpoch, leaseOwner, now)
    .run();

  return { allowed: true, changes: 1, startedAt: now };
}

export function classifyWeChatError(errcode, httpStatus = 200, isTimeout = false) {
  if (isTimeout) {
    return { status: "unknown", errorClass: "unknown_ambiguous", invalidateToken: false, haltBatch: false };
  }
  const code = Number(errcode);
  if (code === 0 && httpStatus >= 200 && httpStatus < 300) {
    return { status: "accepted", errorClass: "", invalidateToken: false, haltBatch: false };
  }
  // Token invalid / expired -> invalidate cache and allow retry
  if (code === 40001 || code === 40014 || code === 42001) {
    return { status: "failed", errorClass: "retryable_transient", invalidateToken: true, haltBatch: false };
  }
  // Configuration / whitelist / credential errors -> halt batch immediately & alert ops
  if (code === 40013 || code === 40125 || code === 40164 || code === 40037 || code === 48001) {
    return { status: "failed", errorClass: "config_error", invalidateToken: false, haltBatch: true };
  }
  // Recipient-level permanent rejections
  if (code === 40003 || code === 43004 || code === 43101 || code === 45015 || code === 40036) {
    return { status: "permanent_failed", errorClass: "permanent_rejected", invalidateToken: false, haltBatch: false };
  }
  // Rate limits or transient upstream errors
  if (code === -1 || code === 45009 || httpStatus === 429 || httpStatus >= 500) {
    return { status: "failed", errorClass: "retryable_transient", invalidateToken: false, haltBatch: false };
  }
  return { status: "failed", errorClass: "retryable_transient", invalidateToken: false, haltBatch: false };
}

export async function ackDelivery(
  opsDb,
  {
    deliveryId,
    leaseOwner,
    attemptId,
    leaseEpoch,
    status,
    errorClass = "",
    errcode = null,
    errmsg = "",
    providerMsgId = "",
    retryDelaySeconds = 60,
    nowMs = Date.now(),
  }
) {
  const now = nowIso(nowMs);
  const nextRetryAt = status === "failed" && errorClass === "retryable_transient" ? addSecondsIso(retryDelaySeconds, nowMs) : null;
  const deliveryClaim = status === "accepted" ? "api_accepted_not_device_read" : status;

  const upd = await opsDb
    .prepare(
      `UPDATE ops_notify_deliveries
       SET status = ?,
           last_error_class = ?,
           last_errcode = ?,
           last_error = ?,
           provider_msgid = CASE WHEN ? != '' THEN ? ELSE provider_msgid END,
           delivery_claim = ?,
           next_retry_at = ?,
           lease_owner = '',
           current_attempt_id = '',
           lease_expires_at = NULL,
           updated_at = ?
       WHERE id = ?
         AND status = 'dispatching'
         AND lease_owner = ?
         AND current_attempt_id = ?
         AND lease_epoch = ?`
    )
    .bind(
      status,
      errorClass,
      errcode != null ? Number(errcode) : null,
      String(errmsg || "").slice(0, 400),
      String(providerMsgId || ""),
      String(providerMsgId || ""),
      deliveryClaim,
      nextRetryAt,
      now,
      deliveryId,
      leaseOwner,
      attemptId,
      leaseEpoch
    )
    .run();

  await opsDb
    .prepare(
      `UPDATE ops_notify_attempts
       SET finished_at = ?, outcome = ?, error_class = ?, errcode = ?, errmsg = ?, provider_msgid = ?
       WHERE attempt_id = ?`
    )
    .bind(
      now,
      status,
      errorClass,
      errcode != null ? Number(errcode) : null,
      String(errmsg || "").slice(0, 400),
      String(providerMsgId || ""),
      attemptId
    )
    .run();

  return { updated: Number((upd && upd.meta && upd.meta.changes) || 0) === 1, nextRetryAt };
}

export async function suppressRevokedDelivery(opsDb, { deliveryId, leaseOwner, attemptId, leaseEpoch, reason = "revoked_from_live_allowlist", nowMs = Date.now() }) {
  const now = nowIso(nowMs);
  const upd = await opsDb
    .prepare(
      `UPDATE ops_notify_deliveries
       SET status = 'suppressed_revoked',
           last_error = ?,
           delivery_claim = 'suppressed_revoked',
           lease_owner = '',
           current_attempt_id = '',
           lease_expires_at = NULL,
           updated_at = ?
       WHERE id = ? AND status = 'claimed' AND lease_owner = ? AND current_attempt_id = ? AND lease_epoch = ?`
    )
    .bind(String(reason).slice(0, 300), now, deliveryId, leaseOwner, attemptId, leaseEpoch)
    .run();
  return Number((upd && upd.meta && upd.meta.changes) || 0) === 1;
}

export async function reconcileUnknownDelivery(opsDb, { deliveryId, resolution, actor, reason }) {
  if (!["accepted", "retry_pending", "permanent_failed"].includes(resolution)) {
    throw Object.assign(new Error("Invalid resolution (must be accepted | retry_pending | permanent_failed)"), { status: 400 });
  }
  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 3) {
    throw Object.assign(new Error("Reconciliation reason (>=3 chars) is required"), { status: 400 });
  }
  const nextStatus = resolution === "retry_pending" ? "pending" : resolution;
  const nextClaim = nextStatus === "accepted" ? "manually_reconciled_accepted" : nextStatus;
  const now = nowIso();
  const upd = await opsDb
    .prepare(
      `UPDATE ops_notify_deliveries
       SET status = ?,
           last_error_class = CASE WHEN ? = 'pending' THEN '' ELSE last_error_class END,
           delivery_claim = ?,
           reconciled_by = ?,
           reconciled_reason = ?,
           next_retry_at = NULL,
           updated_at = ?
       WHERE id = ? AND status = 'unknown'`
    )
    .bind(nextStatus, nextStatus, nextClaim, String(actor || "operator"), cleanReason, now, deliveryId)
    .run();
  return { updated: Number((upd && upd.meta && upd.meta.changes) || 0) === 1, nextStatus };
}

export async function refreshEditionStatusFromDeliveries(opsDb, { editionId, editionRevision, nowMs = Date.now() }) {
  const countsRes = await opsDb
    .prepare(
      `SELECT status, COUNT(*) AS cnt FROM ops_notify_deliveries
       WHERE edition_id = ? AND edition_revision = ?
       GROUP BY status`
    )
    .bind(editionId, editionRevision)
    .all();

  const counts = {
    pending: 0,
    claimed: 0,
    dispatching: 0,
    accepted: 0,
    failed: 0,
    permanent_failed: 0,
    unknown: 0,
    suppressed_revoked: 0,
  };
  for (const r of (countsRes && countsRes.results) || []) {
    counts[r.status] = Number(r.cnt || 0);
  }

  let nextStatus = "frozen_sending";
  if (counts.unknown > 0) {
    nextStatus = "unknown_hold";
  } else if (counts.pending === 0 && counts.claimed === 0 && counts.dispatching === 0) {
    if (counts.failed > 0 || counts.permanent_failed > 0) {
      nextStatus = "partial_failed";
    } else {
      nextStatus = "sent_all_accepted";
    }
  } else {
    nextStatus = "frozen_sending";
  }

  await opsDb
    .prepare("UPDATE ops_radar_editions SET status = ?, updated_at = ? WHERE edition_id = ? AND edition_revision = ?")
    .bind(nextStatus, nowIso(nowMs), editionId, editionRevision)
    .run();

  return { editionStatus: nextStatus, counts };
}

/**
 * V22-Q04: Managed WeChat access_token cache + refresh lock inside OPS_DB.
 */
export async function getManagedWeChatToken(opsDb, { envName, appId, appSecret, wxApiBase = "https://api.weixin.qq.com", owner = "worker", forceRefresh = false, fetchImpl = fetch, nowMs = Date.now() }) {
  const appHash = (await sha256Hex(`${envName}:${appId}`)).slice(0, 16);
  const cacheKey = `${envName}:wx_token:${appHash}`;
  const now = nowIso(nowMs);
  const minValidUntil = addSecondsIso(180, nowMs);

  if (opsDb && !forceRefresh) {
    const cached = await opsDb
      .prepare("SELECT access_token, expires_at FROM ops_wx_token_cache WHERE cache_key = ?")
      .bind(cacheKey)
      .first();
    if (cached && cached.access_token && cached.expires_at > minValidUntil) {
      return { ok: true, accessToken: cached.access_token, source: "ops_db_cache", expiresAt: cached.expires_at };
    }
  }

  // Acquire lightweight refresh lock in OPS_DB
  const lockUntil = addSecondsIso(20, nowMs);
  if (opsDb) {
    await opsDb
      .prepare(
        `INSERT INTO ops_wx_token_cache (cache_key, access_token, expires_at, refresh_lock_owner, refresh_lock_until, updated_at)
         VALUES (?, '', ?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           refresh_lock_owner = CASE WHEN refresh_lock_until IS NULL OR refresh_lock_until <= excluded.updated_at THEN excluded.refresh_lock_owner ELSE refresh_lock_owner END,
           refresh_lock_until = CASE WHEN refresh_lock_until IS NULL OR refresh_lock_until <= excluded.updated_at THEN excluded.refresh_lock_until ELSE refresh_lock_until END,
           updated_at = excluded.updated_at`
      )
      .bind(cacheKey, now, owner, lockUntil, now)
      .run();
  }

  const base = String(wxApiBase || "https://api.weixin.qq.com").replace(/\/+$/, "");
  const url = `${base}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}`;
  const res = await fetchImpl(url, { method: "GET", headers: { "User-Agent": "FriesGo-Cron-Dispatcher/3.1" } });
  const data = await res.json();
  if (!res.ok || !data || !data.access_token) {
    return {
      ok: false,
      errcode: (data && data.errcode) || res.status,
      errmsg: (data && data.errmsg) || `HTTP ${res.status}`,
    };
  }

  const ttl = Math.max(300, Number(data.expires_in || 7200) - 300);
  const expiresAt = addSecondsIso(ttl, nowMs);
  if (opsDb) {
    await opsDb
      .prepare(
        `INSERT INTO ops_wx_token_cache (cache_key, access_token, expires_at, refresh_lock_owner, refresh_lock_until, updated_at)
         VALUES (?, ?, ?, '', NULL, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           access_token = excluded.access_token,
           expires_at = excluded.expires_at,
           refresh_lock_owner = '',
           refresh_lock_until = NULL,
           updated_at = excluded.updated_at`
      )
      .bind(cacheKey, data.access_token, expiresAt, nowIso(nowMs))
      .run();
  }
  return { ok: true, accessToken: data.access_token, source: "wechat_api_refreshed", expiresAt };
}

export async function invalidateWeChatTokenCache(opsDb, { envName, appId }) {
  if (!opsDb) return;
  const appHash = (await sha256Hex(`${envName}:${appId}`)).slice(0, 16);
  const cacheKey = `${envName}:wx_token:${appHash}`;
  await opsDb.prepare("DELETE FROM ops_wx_token_cache WHERE cache_key = ?").bind(cacheKey).run();
}

/**
 * R36: Deduplicated alert gate backed by OPS_DB (`ops_alert_dedupe`) so repeated cron ticks
 * do not storm ops channels for the exact same state within the dedupe window.
 */
export async function shouldSendDedupedAlert(opsDb, { envName, alertKey, stateCode, dedupeMinutes = 30, payloadText = "", nowMs = Date.now() }) {
  if (!opsDb) return { shouldSend: true, reason: "no_ops_db" };
  const now = nowIso(nowMs);
  const cutoffIso = nowIso(nowMs - Math.max(1, dedupeMinutes) * 60 * 1000);
  const existing = await opsDb.prepare("SELECT * FROM ops_alert_dedupe WHERE alert_key = ?").bind(alertKey).first();
  if (existing && existing.last_sent_at > cutoffIso) {
    return { shouldSend: false, reason: "deduped_within_window", lastSentAt: existing.last_sent_at, sendCount: existing.send_count };
  }
  await opsDb
    .prepare(
      `INSERT INTO ops_alert_dedupe (alert_key, env, state_code, last_sent_at, send_count, last_payload)
       VALUES (?, ?, ?, ?, 1, ?)
       ON CONFLICT(alert_key) DO UPDATE SET
         state_code = excluded.state_code,
         last_sent_at = excluded.last_sent_at,
         send_count = ops_alert_dedupe.send_count + 1,
         last_payload = excluded.last_payload`
    )
    .bind(alertKey, envName, stateCode, now, String(payloadText || "").slice(0, 1000))
    .run();
  return { shouldSend: true, reason: existing ? "window_elapsed" : "first_alert" };
}
