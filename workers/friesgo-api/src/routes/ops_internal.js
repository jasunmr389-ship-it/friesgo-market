// FriesGo Global V3.1 Phase 0: Isolated Internal OPS API (/api/internal/ops/*)
// Security (V21-P02 & V21-P05):
//   - Backed EXCLUSIVELY by isolated `env.OPS_DB` (never reads/writes business `env.DB`).
//   - Rejects user Bearer session tokens strictly with 403.
//   - Requires constant-time `X-OPS-Service-Token` (supports rotation via `OPS_SERVICE_TOKEN_PREV`),
//     matching `X-OPS-Env === env.ENVIRONMENT`, and traceable `X-Request-Id`.
//   - Audits every state mutation to `ops_audit_logs`.

import {
  checkExternalKillSwitch,
  evaluateDeployGuard,
  markReleaseOutcome,
  prepareEdition,
  reconcileUnknownDelivery,
  registerReleaseTarget,
  resolveOpsScope,
  timingSafeEqualStr,
  writeOpsAudit,
} from "../../../shared/ops_ledger.js";
import { json, parseJsonBody } from "../utils.js";

function authenticateInternalOps(request, env, cors) {
  if (!env || !env.OPS_DB || !env.OPS_SERVICE_TOKEN) {
    return {
      ok: false,
      res: json(
        {
          ok: false,
          code: "OPS_SUBSYSTEM_UNCONFIGURED",
          error: "OPS_DB binding or OPS_SERVICE_TOKEN secret is not configured (fail-closed)",
        },
        503,
        cors
      ),
    };
  }

  // Strictly refuse user Bearer tokens on internal ops endpoints (V21-P02)
  const authHeader = String(request.headers.get("Authorization") || "").trim();
  if (authHeader) {
    return {
      ok: false,
      res: json(
        {
          ok: false,
          code: "USER_BEARER_FORBIDDEN_ON_INTERNAL_OPS",
          error: "Internal OPS endpoints do not accept user Authorization headers; use X-OPS-Service-Token",
        },
        403,
        cors
      ),
    };
  }

  const providedToken = String(request.headers.get("X-OPS-Service-Token") || "").trim();
  const primaryMatch = timingSafeEqualStr(providedToken, env.OPS_SERVICE_TOKEN);
  const prevMatch = env.OPS_SERVICE_TOKEN_PREV ? timingSafeEqualStr(providedToken, env.OPS_SERVICE_TOKEN_PREV) : false;
  if (!primaryMatch && !prevMatch) {
    return {
      ok: false,
      res: json({ ok: false, code: "OPS_SERVICE_AUTH_FAILED", error: "Invalid or missing X-OPS-Service-Token" }, 401, cors),
    };
  }

  const { envName, opsGeneration } = resolveOpsScope(env);
  const reqEnv = String(request.headers.get("X-OPS-Env") || "").trim();
  if (!reqEnv || reqEnv !== envName) {
    return {
      ok: false,
      res: json(
        {
          ok: false,
          code: "OPS_ENV_MISMATCH",
          error: `X-OPS-Env '${reqEnv || "(empty)"}' does not match Worker ENVIRONMENT '${envName}'`,
        },
        403,
        cors
      ),
    };
  }

  const requestId = String(request.headers.get("X-Request-Id") || "").trim();
  if (requestId.length < 6 || requestId.length > 128) {
    return {
      ok: false,
      res: json(
        { ok: false, code: "OPS_REQUEST_ID_REQUIRED", error: "X-Request-Id header (6..128 chars) is required" },
        400,
        cors
      ),
    };
  }

  const actor = String(request.headers.get("X-OPS-Actor") || (prevMatch && !primaryMatch ? "ops-service-prev" : "ops-service")).trim().slice(0, 80);
  return { ok: true, envName, opsGeneration, requestId, actor };
}

export async function handleOpsInternalRoutes(request, env, cors, url) {
  if (!url.pathname.startsWith("/api/internal/ops/")) {
    return null;
  }

  const auth = authenticateInternalOps(request, env, cors);
  if (!auth.ok) return auth.res;

  const { envName, opsGeneration, requestId, actor } = auth;
  const opsDb = env.OPS_DB;

  try {
    // 1. Register release target (idempotent by env + ops_generation + commit_sha)
    if (url.pathname === "/api/internal/ops/releases/register" && request.method === "POST") {
      const body = await parseJsonBody(request);
      const out = await registerReleaseTarget(opsDb, {
        envName,
        opsGeneration,
        commitSha: body.commit_sha || body.commitSha,
        sourceCommittedAt: body.source_committed_at || body.sourceCommittedAt,
        targetRank: body.target_rank ?? body.targetRank ?? 0,
        artifactSha256: body.artifact_sha256 || body.artifactSha256 || "",
        radarContentSha256: body.radar_content_sha256 || body.radarContentSha256 || "",
        radarFeedSha256: body.radar_feed_sha256 || body.radarFeedSha256 || "",
        radarFeedJsSha256: body.radar_feed_js_sha256 || body.radarFeedJsSha256 || "",
        indexHtmlSha256: body.index_html_sha256 || body.indexHtmlSha256 || "",
        workflowName: body.workflow_name || body.workflowName || "",
        runId: body.run_id || body.runId || "",
        runAttempt: body.run_attempt || body.runAttempt || 1,
      });
      await writeOpsAudit(opsDb, {
        envName,
        opsGeneration,
        actor,
        requestId,
        action: "release.register",
        targetType: "release_target",
        targetId: out.scopedReleaseId,
        detail: { commitSha: out.record.commit_sha, targetRank: out.record.target_rank, isExisting: out.isExisting },
      });
      return json({ ok: true, ...out }, 200, cors);
    }

    // 2. Evaluate monotonic deploy guard (V22-Q01)
    if (url.pathname === "/api/internal/ops/releases/deploy-guard" && request.method === "POST") {
      const body = await parseJsonBody(request);
      const commitSha = String(body.commit_sha || body.commitSha || "").trim();
      const isAncestorOfHead = body.is_ancestor_of_head !== false && body.isAncestorOfHead !== false;
      const decision = await evaluateDeployGuard(opsDb, { envName, opsGeneration, commitSha, isAncestorOfHead });
      await writeOpsAudit(opsDb, {
        envName,
        opsGeneration,
        actor,
        requestId,
        action: decision.allowed ? "release.deploy_guard_allow" : "release.deploy_guard_block",
        targetType: "release_target",
        targetId: commitSha,
        detail: decision,
      });
      return json({ ok: decision.allowed, ...decision }, decision.allowed ? 200 : 409, cors);
    }

    // 3. Mark release outcome (verified_candidate / deployed_verified / failed / superseded)
    if (url.pathname === "/api/internal/ops/releases/mark" && request.method === "POST") {
      const body = await parseJsonBody(request);
      const commitSha = String(body.commit_sha || body.commitSha || "").trim();
      const outcome = String(body.outcome || "").trim();
      const record = await markReleaseOutcome(opsDb, { envName, opsGeneration, commitSha, outcome });
      await writeOpsAudit(opsDb, {
        envName,
        opsGeneration,
        actor,
        requestId,
        action: "release.mark",
        targetType: "release_target",
        targetId: `${envName}:${opsGeneration}:${record.release_seq}`,
        detail: { commitSha, outcome },
      });
      return json({ ok: true, record }, 200, cors);
    }

    // 4. Prepare or register verified morning brief edition (immutable revisions, V22-Q02)
    if (url.pathname === "/api/internal/ops/editions/prepare" && request.method === "POST") {
      const body = await parseJsonBody(request);
      const out = await prepareEdition(opsDb, {
        envName,
        opsGeneration,
        businessDate: body.business_date || body.businessDate,
        slot: body.slot || "morning_0725",
        editionId: body.edition_id || body.editionId,
        releaseSeq: body.release_seq ?? body.releaseSeq ?? 0,
        commitSha: body.commit_sha || body.commitSha,
        payloadSha256: body.payload_sha256 || body.payloadSha256,
        radarFeedSha256: body.radar_feed_sha256 || body.radarFeedSha256 || "",
        radarFeedJsSha256: body.radar_feed_js_sha256 || body.radarFeedJsSha256 || "",
        indexHtmlSha256: body.index_html_sha256 || body.indexHtmlSha256 || "",
        feed: body.feed || null,
        frozenPayload: body.frozen_payload || body.frozenPayload || null,
        publicUrl: body.public_url || body.publicUrl || env.PUBLIC_SITE_URL || "",
        publishedVerified: Boolean(body.published_verified ?? body.publishedVerified ?? true),
        createNewRevision: Boolean(body.create_new_revision ?? body.createNewRevision ?? false),
        resendReason: body.resend_reason || body.resendReason || "",
      });
      await writeOpsAudit(opsDb, {
        envName,
        opsGeneration,
        actor,
        requestId,
        action: `edition.${out.action}`,
        targetType: "radar_edition",
        targetId: `${out.edition.edition_id}#r${out.edition.edition_revision}`,
        detail: { status: out.edition.status, commitSha: out.edition.commit_sha, payloadSha256: out.edition.payload_sha256 },
      });
      return json({ ok: true, ...out }, 200, cors);
    }

    // 5. Inspect edition & per-recipient delivery status (read-only; hashes only, zero plaintext OpenIDs)
    if (url.pathname === "/api/internal/ops/editions/status" && request.method === "GET") {
      const businessDate = String(url.searchParams.get("business_date") || "").trim();
      const editionId = String(url.searchParams.get("edition_id") || "").trim();
      const killSwitch = checkExternalKillSwitch(env);
      let editions = [];
      if (editionId) {
        const res = await opsDb
          .prepare(
            "SELECT * FROM ops_radar_editions WHERE env = ? AND ops_generation = ? AND edition_id = ? ORDER BY edition_revision DESC"
          )
          .bind(envName, opsGeneration, editionId)
          .all();
        editions = (res && res.results) || [];
      } else if (businessDate) {
        const res = await opsDb
          .prepare(
            "SELECT * FROM ops_radar_editions WHERE env = ? AND ops_generation = ? AND business_date = ? ORDER BY slot ASC, edition_revision DESC"
          )
          .bind(envName, opsGeneration, businessDate)
          .all();
        editions = (res && res.results) || [];
      } else {
        const res = await opsDb
          .prepare(
            "SELECT * FROM ops_radar_editions WHERE env = ? AND ops_generation = ? ORDER BY business_date DESC, edition_revision DESC LIMIT 10"
          )
          .bind(envName, opsGeneration)
          .all();
        editions = (res && res.results) || [];
      }

      const deliveriesByEdition = {};
      for (const ed of editions) {
        const dRes = await opsDb
          .prepare(
            `SELECT id, recipient_hash, status, attempt_count, max_attempts, last_error_class, last_errcode, last_error, provider_msgid, delivery_claim, next_retry_at, updated_at
             FROM ops_notify_deliveries
             WHERE edition_id = ? AND edition_revision = ?
             ORDER BY created_at ASC`
          )
          .bind(ed.edition_id, ed.edition_revision)
          .all();
        deliveriesByEdition[`${ed.edition_id}#r${ed.edition_revision}`] = (dRes && dRes.results) || [];
      }

      return json({ ok: true, envName, opsGeneration, killSwitch, editions, deliveriesByEdition }, 200, cors);
    }

    // 6. Explicit manual reconciliation for `unknown` deliveries (V22-Q03 & V22-Q06)
    if (url.pathname === "/api/internal/ops/editions/reconcile-unknown" && request.method === "POST") {
      const body = await parseJsonBody(request);
      const deliveryId = String(body.delivery_id || body.deliveryId || "").trim();
      const resolution = String(body.resolution || "").trim();
      const reason = String(body.reason || "").trim();
      const out = await reconcileUnknownDelivery(opsDb, { deliveryId, resolution, actor, reason });
      if (!out.updated) {
        return json(
          { ok: false, code: "DELIVERY_NOT_IN_UNKNOWN_STATE", error: "Delivery not found or not in unknown state" },
          409,
          cors
        );
      }
      await writeOpsAudit(opsDb, {
        envName,
        opsGeneration,
        actor,
        requestId,
        action: "delivery.reconcile_unknown",
        targetType: "notify_delivery",
        targetId: deliveryId,
        detail: { resolution, nextStatus: out.nextStatus, reason },
      });
      return json({ ok: true, deliveryId, ...out }, 200, cors);
    }

    return json({ ok: false, code: "OPS_ROUTE_NOT_FOUND", error: "Internal OPS route not found" }, 404, cors);
  } catch (err) {
    const status = (err && err.status) || 500;
    return json(
      { ok: false, code: status < 500 ? "OPS_BAD_REQUEST" : "OPS_INTERNAL_ERROR", error: String((err && err.message) || "OPS internal error") },
      status,
      cors
    );
  }
}
