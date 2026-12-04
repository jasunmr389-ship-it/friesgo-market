// FriesGo Global V2.1 M2-A Cloud API Worker Entrypoint
// Security: strict Origin allowlist, Bearer session auth on every private endpoint,
// Cache-Control: no-store on all responses, zero unauthenticated access to company data.

import { checkSystemMaintenanceGate, EXPECTED_SCHEMA_VERSION, handleAuthRoutes, probeSchemaHealth } from "./auth.js";
import { handleAdminRoutes } from "./routes/admin.js";
import { handleAutoSocialRoutes } from "./routes/auto_social.js";
import { handleCompanyRoutes } from "./routes/companies.js";
import { handleEnrichmentRoutes } from "./routes/enrichment.js";
import { handleEventRoutes } from "./routes/events.js";
import { handleEvolutionRoutes } from "./routes/evolution.js";
import { handleFeedbackRoutes } from "./routes/feedback.js";
import { handleGmapsRoutes } from "./routes/gmaps.js";
import { handleIntelWarehouseRoutes } from "./routes/intel_warehouse.js";
import { handleLockRoutes } from "./routes/locks.js";
import { handleMigrateRoutes } from "./routes/migrate.js";
import { handleOpsInternalRoutes } from "./routes/ops_internal.js";
import { handleOutreachRoiRoutes } from "./routes/outreach_roi.js";
import { handlePublicIntakeRoutes } from "./routes/public_intake.js";
import { handleV3WorkspaceRoutes } from "./routes/v3_workspace.js";
import { buildCorsHeaders, isOriginAllowed, json, nowIso } from "./utils.js";

export function isV3Slice1Enabled(env) {
  return String((env && env.V3_SLICE1_ENABLED) || "").trim() === "1";
}

export function isV31AiAssistEnabled(env) {
  return String((env && env.V31_AI_ASSIST_ENABLED) || "0").trim() === "1";
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const reqOrigin = request.headers.get("Origin") || "";
    const cors = buildCorsHeaders(request, env);
    const v3Enabled = isV3Slice1Enabled(env);
    const v31AiAssistEnabled = isV31AiAssistEnabled(env);

    // Reject disallowed browser Origins strictly with 403
    if (reqOrigin && !isOriginAllowed(reqOrigin, env)) {
      return json({ error: "来源域名不在安全白名单内 (403 Origin Denied)", code: "ORIGIN_DENIED" }, 403, cors);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    // Isolated Internal OPS routes (V21-P02 / V21-P05): backed strictly by OPS_DB, independent of business DB restores
    if (url.pathname.startsWith("/api/internal/ops/")) {
      return handleOpsInternalRoutes(request, env, cors, url);
    }

    // Internal Intel Warehouse daily auto-ingest route (protected by X-OPS-Service-Token)
    if (url.pathname === "/api/internal/intel/ingest") {
      return handleIntelWarehouseRoutes(request, env, cors, url);
    }

    // Internal V4.0 Auto Social Harvest routes (protected by X-OPS-Service-Token)
    if (url.pathname.startsWith("/api/internal/social-harvest/")) {
      return handleAutoSocialRoutes(request, env, cors, url);
    }

    // Internal V5.0 Self-Evolving Flywheel routes (protected by X-OPS-Service-Token)
    if (url.pathname.startsWith("/api/internal/social-evolution/")) {
      return handleEvolutionRoutes(request, env, cors, url);
    }

    // Internal V6.5 Company Chinese Profiling & Enrichment routes (protected by X-OPS-Service-Token)
    if (url.pathname.startsWith("/api/internal/companies/")) {
      return handleCompanyRoutes(request, env, cors, url);
    }

    // Public health endpoint (exposes zero secrets/private data; actively verifies DB schema & maintenance gate)
    if (url.pathname === "/api/health" && request.method === "GET") {
      const hasDb = Boolean(env && env.DB);
      const hasSecrets = Boolean(env && env.AUTH_PEPPER && env.TOTP_ENC_KEY);
      let bootstrapped = false;
      let schemaProbe = {
        schemaVersion: 0,
        expectedSchemaVersion: EXPECTED_SCHEMA_VERSION,
        schemaReady: false,
        missingSchema: hasDb ? ["schema_unprobed"] : ["database_binding"],
      };
      let gate = {
        allowed: false,
        frozen: true,
        readable: false,
        code: "SYSTEM_MAINTENANCE_STATE_UNAVAILABLE",
        latestJob: null,
      };

      if (hasDb) {
        schemaProbe = await probeSchemaHealth(env.DB, env);
        try {
          const row = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM employees").first();
          bootstrapped = Number((row && row.cnt) || 0) > 0;
        } catch {
          bootstrapped = false;
        }
        gate = await checkSystemMaintenanceGate(env.DB);
      }

      const ready = hasDb && hasSecrets && schemaProbe.schemaReady && gate.readable;
      const unreadyReasons = [];
      if (!hasDb) unreadyReasons.push("DATABASE_BINDING_MISSING");
      if (!hasSecrets) unreadyReasons.push("CORE_SECRETS_MISSING");
      if (!schemaProbe.schemaReady) unreadyReasons.push("SCHEMA_MIGRATION_INCOMPLETE");
      if (!gate.readable) unreadyReasons.push(gate.code || "SYSTEM_MAINTENANCE_STATE_UNAVAILABLE");

      return json(
        {
          ok: ready,
          service: "friesgo-api",
          version:
            schemaProbe.schemaVersion >= 12 && v3Enabled
              ? "v6.0"
              : schemaProbe.schemaVersion >= 11 && v3Enabled
                ? "v5.0"
                : schemaProbe.schemaVersion >= 8 && v3Enabled
                  ? "v4.0"
                  : schemaProbe.schemaVersion >= 7 && v3Enabled
                    ? "v3.2"
                    : schemaProbe.schemaVersion >= 6 && v3Enabled
                      ? "v3.1"
                      : schemaProbe.schemaVersion >= 4 && v3Enabled
                        ? "v3.0-slice1"
                        : "v2.1-m2a",
          v3Slice1Enabled: v3Enabled,
          v31AiAssistEnabled,
          opsDbBound: Boolean(env && env.OPS_DB),
          opsGeneration: String((env && env.OPS_GENERATION) || "gen1"),
          buildCommit: (env && env.BUILD_COMMIT) || "dev-local",
          schemaVersion: schemaProbe.schemaVersion,
          expectedSchemaVersion: schemaProbe.expectedSchemaVersion,
          schemaReady: schemaProbe.schemaReady,
          missingSchema: schemaProbe.missingSchema,
          maintenanceReadable: gate.readable,
          unreadyReasons,
          environment: (env && env.ENVIRONMENT) || "unknown",
          bootstrapped,
          restoreFrozen: !gate.allowed,
          maintenanceGateCode: gate.code || null,
          latestRestoreJob: gate.latestJob
            ? {
                job_id: gate.latestJob.job_id,
                status: gate.latestJob.status,
                started_at: gate.latestJob.started_at,
                finished_at: gate.latestJob.finished_at || null,
                verified_at: gate.latestJob.verified_at || null,
              }
            : null,
          timestamp: nowIso(),
        },
        ready ? 200 : 503,
        cors
      );
    }

    if (!env || !env.DB || !env.AUTH_PEPPER || !env.TOTP_ENC_KEY) {
      return json(
        { error: "服务端数据库或核心加密密钥未就绪 (503 Fail-Closed)", code: "SERVER_MISCONFIGURED" },
        503,
        cors
      );
    }

    // S07: Fail-closed feature flag gate for ALL V3 Slice-1 and public intake endpoints
    if (
      !v3Enabled &&
      (url.pathname === "/api/v3" ||
        url.pathname.startsWith("/api/v3/") ||
        url.pathname === "/api/public" ||
        url.pathname.startsWith("/api/public/"))
    ) {
      return json(
        {
          ok: false,
          code: "V3_FEATURE_DISABLED",
          error: "V3 Slice-1 功能开关未开启（当前环境已按安全策略暂停 /api/v3 与 /api/public 接口）",
        },
        503,
        cors
      );
    }

    try {
      const handlers = [
        ...(v3Enabled ? [handlePublicIntakeRoutes] : []),
        handleAuthRoutes,
        handleIntelWarehouseRoutes,
        handleAutoSocialRoutes,
        handleEvolutionRoutes,
        handleEnrichmentRoutes,
        handleOutreachRoiRoutes,
        ...(v3Enabled ? [handleV3WorkspaceRoutes] : []),
        handleAdminRoutes,
        handleCompanyRoutes,
        handleLockRoutes,
        handleEventRoutes,
        handleMigrateRoutes,
        handleFeedbackRoutes,
        handleGmapsRoutes,
      ];
      for (const h of handlers) {
        const res = await h(request, env, cors, url);
        if (res) return res;
      }
      return json({ error: "API 路径不存在", code: "NOT_FOUND" }, 404, cors);
    } catch (err) {
      const status = (err && err.status) || 500;
      const msg = status < 500 ? err.message : "服务端内部异常，请稍后重试";
      return json({ error: msg, code: status < 500 ? "BAD_REQUEST" : "INTERNAL_ERROR" }, status, cors);
    }
  },
};
