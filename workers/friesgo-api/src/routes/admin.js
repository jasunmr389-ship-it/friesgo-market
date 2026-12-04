// Super-Admin & Manager Governance Routes:
// Employee lifecycle (create/disable/enable/reset password/device session revocation),
// Audit logs, Full logical backup/restore, and Mandatory Post-Restore Security Re-Verification.

import {
  EXPECTED_SCHEMA_VERSION,
  checkRateLimit,
  clearRateLimit,
  parseQuotaCapStrict,
  probeSchemaHealth,
  recordLoginFailure,
  requireLegacyMainInternal,
  sanitizeEmployeePublic,
  verifyEmployeeTotpOrRecovery,
} from "../auth.js";
import { hashPassword, randomId, sha256Hex, validatePasswordStrength } from "../crypto.js";
import { addSecondsIso, dbHasColumn, json, monotonicCompliance, monotonicOptOut, nowIso, parseJsonBody, safeJsonParse, writeAuditLog } from "../utils.js";
import { recomputeCompanyDerivedState } from "./companies.js";

const BACKUP_TABLES = [
  "companies",
  "company_contacts",
  "company_product_interests",
  "raw_osm_pool",
  "source_evidences",
  "contact_events",
  "quote_records",
  "compliance_order_logs",
  "scrape_task_logs",
  "product_profiles",
  "feedback_items",
  "migration_batches",
];

const V4_SLICE1_BACKUP_TABLES = [
  "orgs",
  "org_memberships",
  "support_access_grants",
  "applications",
  "product_catalog_approvals",
  "projects",
  "project_participants",
  "discovery_tasks",
  "discovery_task_efforts",
  "demand_signals",
  "inquiries",
  "lead_assignments",
  "assignment_events",
  "deal_registrations",
  "attachments_meta",
];

const TABLE_COLUMNS = {
  companies: new Set(["id","canonical_name","norm_name","aliases_json","country_en","city","address","website","website_domain","industry_type","buyer_type","product_summary","pool_stage","parent_company_id","google_place_id","compliance_status","dd_json","opt_out_status","opt_out_meta_json","stage","next_follow_date","cadence_step","cadence_label","note","last_event_summary_json","derived_contact_status","version","merged_into_id","deleted_at","created_by","updated_by","schema_version","created_at","updated_at"]),
  company_contacts: new Set(["id","company_id","name","role","email","email_verify_level","phone_e164","whatsapp_ok","source_type","verified_at","opt_out_flag","deleted_at","schema_version","created_at","updated_at"]),
  company_product_interests: new Set(["id","company_id","profile_key","buyer_type","fit_score","evidence_score","intent_level","total_score","score_breakdown_json","demand_note","schema_version","created_at","updated_at"]),
  raw_osm_pool: new Set(["id","osm_ref","country_en","city","name","category","raw_tags_json","collected_by","collected_at","promoted_company_id","license_tag","schema_version","created_at","updated_at"]),
  source_evidences: new Set(["id","company_id","field_scope","source_type","source_url","license_class","verified_by","verified_at","schema_version","created_at"]),
  contact_events: new Set(["event_id","company_id","contact_id","employee_id","employee_name","channel","action_outcome","summary","next_action","next_follow_date","occurred_at","schema_version","created_at"]),
  quote_records: new Set(["quote_id","company_id","ref_no","quote_tier","profile_version","payload_json","sent_confirmed","created_by","schema_version","created_at","updated_at"]),
  compliance_order_logs: new Set(["log_id","order_ref","company_id","decision","checks_json","reviewer","saved_at","schema_version","created_at"]),
  scrape_task_logs: new Set(["id","country_en","city","radius_km","keyword","profile_key","engine","employee_id","raw_count","verified_count","created_at"]),
  product_profiles: new Set(["profile_key","version","config_json","updated_by","updated_at"]),
  feedback_items: new Set(["id","employee_id","employee_name","category","content","sanitized_context_json","status","admin_reply","created_at","updated_at"]),
  migration_batches: new Set(["batch_id","employee_id","employee_name","summary_json","created_at"]),
};

const V4_SLICE1_TABLE_COLUMNS = {
  orgs: new Set(["id","org_type","name","status","settings_json","created_at","updated_at"]),
  org_memberships: new Set(["id","employee_id","org_id","role","can_finance_settle","partner_ref_code","partner_approved_title","countries_json","languages_json","product_lines_json","lead_cap_inquiry","lead_cap_dev","status","approved_by","activated_at","created_at","updated_at"]),
  support_access_grants: new Set(["id","org_id","granted_by_employee_id","grantee_employee_id","scope","reason","expires_at","revoked_at","created_at"]),
  applications: new Set(["id","application_no","lookup_secret_hash","idem_key","app_type","partner_mode","applicant_name","country_tz","languages","contact_channel","contact_value","product_lines_json","summary_json","privacy_consent_at","marketing_opt_in","status","reviewer_id","review_note","quiz_passed_at","quiz_score","linked_employee_id","linked_membership_id","created_at","updated_at"]),
  product_catalog_approvals: new Set(["id","org_id","category_key","title_en","title_cn","supply_status","approved_specs_json","verified_certs_json","moq_note","tech_owner_name","catalog_version","approved_by","approved_at","review_due_at","updated_at"]),
  projects: new Set(["id","org_id","project_code","title","country_en","product_line","fulfillment_readiness","status","primary_owner_id","notes","created_by","created_at","updated_at"]),
  project_participants: new Set(["id","org_id","project_id","company_id","buyer_role","contact_name","contact_channel","notes","created_at"]),
  discovery_tasks: new Set(["id","org_id","platform","acquisition_mode","title","target_buyer_roles","product_keywords","intent_keywords","exclude_keywords","language","country_scope","owner_employee_id","review_window_days","candidate_cap","hours_logged_tenths","actual_spend_minor","spend_currency","effort_version","last_effort_op_id","status","created_by","created_at","updated_at"]),
  discovery_task_efforts: new Set(["id","org_id","task_id","occurred_at","hours_delta_tenths","spend_delta_minor","spend_currency","entry_type","note","created_by","created_at"]),
  demand_signals: new Set(["id","org_id","task_id","source_platform","acquisition_mode","signal_tier","source_url","external_id","published_at","discovered_at","last_verified_at","language","country_en","product_line","fulfillment_readiness","company_name","buyer_role","contact_name","contact_channel","demand_summary","usage_license_scope","ai_inferred_fields_json","judgment_tags_json","missing_info_json","audit_status","audit_reason","contact_result","opt_out_locked","opt_out_at","idem_key","draft_count","copy_count","manual_sent_count","manual_sent_at","replied_at","next_action","next_action_due_at","referrer_employee_id","linked_company_id","linked_project_id","linked_inquiry_id","created_by","created_at","updated_at"]),
  inquiries: new Set(["id","org_id","inquiry_no","company_id","project_id","source_signal_id","source_platform","acquisition_mode","country_en","product_line","summary","specs_json","contact_channel","contact_value","referrer_employee_id","primary_owner_id","status","loss_reason","exit_stage","linked_quote_id","created_by","created_at","updated_at"]),
  lead_assignments: new Set(["id","org_id","company_id","project_id","inquiry_id","signal_id","lead_kind","assignment_status","business_stage","primary_assignee_id","collaborators_json","source_contributor_id","assigned_by","accept_deadline_at","first_contact_deadline_at","sla_timezone","sla_paused_reason","loss_reason","last_op_id","version","created_at","updated_at"]),
  assignment_events: new Set(["id","org_id","assignment_id","op_id","event_type","actor_id","from_assignee_id","to_assignee_id","reason","meta_json","created_at"]),
  deal_registrations: new Set(["id","org_id","reg_no","reg_tier","partner_employee_id","company_name","norm_name","country_en","website_domain","contact_channel","relationship_note","demand_evidence","project_title","status","linked_company_id","linked_project_id","receipt_type","protection_cert_no","protection_scope_json","protection_starts_at","protection_expires_at","canonical_sha256","idem_key","reviewed_by","review_note","created_at","updated_at"]),
  attachments_meta: new Set(["id","org_id","entity_type","entity_id","filename","content_type","size_bytes","sha256","content_b64","visibility","uploaded_by","expires_at","deleted_at","created_at"]),
};

const TABLE_RULES = {
  companies: {
    pk: "id",
    required: ["id", "canonical_name", "norm_name", "country_en", "created_at", "updated_at"],
    enums: {
      pool_stage: new Set(["raw_pending", "verified_pool", "active"]),
      compliance_status: new Set(["unchecked", "review", "approved", "blocked"]),
      opt_out_status: new Set(["none", "marketing_blocked", "all_blocked"]),
      derived_contact_status: new Set(["uncontacted", "preparing", "contacted_no_reply", "following_up", "inquired", "quoted", "stopped"]),
    },
  },
  company_contacts: {
    pk: "id",
    required: ["id", "company_id", "created_at", "updated_at"],
    fkCompany: true,
    enums: {
      email_verify_level: new Set(["guessed", "mx_ok", "verified"]),
    },
  },
  company_product_interests: {
    pk: "id",
    required: ["id", "company_id", "profile_key", "created_at", "updated_at"],
    fkCompany: true,
  },
  raw_osm_pool: {
    pk: "id",
    required: ["id", "osm_ref", "country_en", "name", "collected_by", "collected_at", "created_at", "updated_at"],
  },
  source_evidences: {
    pk: "id",
    required: ["id", "company_id", "source_type", "verified_at", "created_at"],
    fkCompany: true,
    enums: {
      source_type: new Set(["website", "worldbank", "customs_csv", "expo", "manual", "osm", "migration"]),
    },
  },
  contact_events: {
    pk: "event_id",
    required: ["event_id", "company_id", "employee_id", "employee_name", "channel", "action_outcome", "occurred_at", "created_at"],
    fkCompany: true,
  },
  quote_records: {
    pk: "quote_id",
    required: ["quote_id", "company_id", "created_at", "updated_at"],
    fkCompany: true,
  },
  compliance_order_logs: {
    pk: "log_id",
    required: ["log_id", "company_id", "saved_at", "created_at"],
    fkCompany: true,
  },
  scrape_task_logs: {
    pk: "id",
    required: ["id", "country_en", "employee_id", "created_at"],
  },
  product_profiles: {
    pk: "profile_key",
    required: ["profile_key", "config_json", "updated_at"],
  },
  feedback_items: {
    pk: "id",
    required: ["id", "employee_id", "employee_name", "category", "content", "created_at", "updated_at"],
    enums: {
      status: new Set(["open", "planned", "shipped", "declined"]),
    },
  },
  migration_batches: {
    pk: "batch_id",
    required: ["batch_id", "employee_id", "employee_name", "created_at"],
  },
};

const V4_SLICE1_TABLE_RULES = {
  orgs: { pk: "id", required: ["id", "org_type", "name", "created_at", "updated_at"] },
  org_memberships: { pk: "id", required: ["id", "employee_id", "org_id", "role", "created_at", "updated_at"] },
  support_access_grants: { pk: "id", required: ["id", "org_id", "granted_by_employee_id", "grantee_employee_id", "expires_at", "created_at"] },
  applications: { pk: "id", required: ["id", "application_no", "lookup_secret_hash", "idem_key", "app_type", "applicant_name", "contact_channel", "contact_value", "privacy_consent_at", "created_at", "updated_at"] },
  product_catalog_approvals: { pk: "id", required: ["id", "org_id", "category_key", "title_en", "title_cn", "updated_at"] },
  projects: { pk: "id", required: ["id", "org_id", "project_code", "title", "created_at", "updated_at"] },
  project_participants: { pk: "id", required: ["id", "org_id", "project_id", "company_id", "created_at"] },
  discovery_tasks: { pk: "id", required: ["id", "org_id", "platform", "acquisition_mode", "title", "created_at", "updated_at"] },
  discovery_task_efforts: { pk: "id", required: ["id", "org_id", "task_id", "occurred_at", "created_at"] },
  demand_signals: { pk: "id", required: ["id", "org_id", "source_platform", "acquisition_mode", "discovered_at", "demand_summary", "created_at", "updated_at"] },
  inquiries: { pk: "id", required: ["id", "org_id", "inquiry_no", "summary", "created_at", "updated_at"] },
  lead_assignments: { pk: "id", required: ["id", "org_id", "created_at", "updated_at"] },
  assignment_events: { pk: "id", required: ["id", "org_id", "assignment_id", "op_id", "event_type", "actor_id", "created_at"] },
  deal_registrations: { pk: "id", required: ["id", "org_id", "reg_no", "reg_tier", "partner_employee_id", "company_name", "norm_name", "created_at", "updated_at"] },
  attachments_meta: { pk: "id", required: ["id", "org_id", "entity_type", "entity_id", "filename", "sha256", "uploaded_by", "created_at"] },
};

const V5_SOCIAL_1A_BACKUP_TABLES = [
  "competitor_watchlists",
  "signal_import_batches",
];

const V5_SOCIAL_1A_TABLE_COLUMNS = {
  competitor_watchlists: new Set([
    "id", "org_id", "platform", "handle_or_name", "profile_url", "product_line",
    "target_regions_json", "check_cadence_days", "last_checked_at", "status",
    "notes", "created_by", "created_at", "updated_at",
  ]),
  signal_import_batches: new Set([
    "id", "org_id", "actor_id", "idem_key", "request_sha256", "source_platform",
    "watchlist_id", "task_id", "total_count", "inserted_count", "duplicate_count",
    "blocked_opt_out_count", "invalid_count", "collision_hint_count", "result_json", "created_at",
  ]),
};

const V5_SOCIAL_1A_TABLE_RULES = {
  competitor_watchlists: { pk: "id", required: ["id", "org_id", "platform", "handle_or_name", "created_at", "updated_at"] },
  signal_import_batches: { pk: "id", required: ["id", "org_id", "actor_id", "request_sha256", "created_at"] },
};

const V6_COLLAB_BACKUP_TABLES = [
  "support_requests",
  "support_request_events",
];

const V6_COLLAB_TABLE_COLUMNS = {
  support_requests: new Set([
    "id", "org_id", "signal_id", "inquiry_id", "company_id", "project_id",
    "request_type", "title", "question", "status", "priority", "requester_id",
    "assignee_id", "external_answer", "internal_note", "version",
    "created_at", "updated_at", "answered_at", "closed_at",
  ]),
  support_request_events: new Set([
    "id", "org_id", "request_id", "event_type", "actor_id", "from_status", "to_status",
    "from_assignee_id", "to_assignee_id", "public_comment", "internal_comment",
    "version_after", "created_at",
  ]),
};

const V6_COLLAB_TABLE_RULES = {
  support_requests: { pk: "id", required: ["id", "org_id", "request_type", "title", "requester_id", "created_at", "updated_at"] },
  support_request_events: { pk: "id", required: ["id", "org_id", "request_id", "event_type", "actor_id", "created_at"] },
};

// V7–V12 Full Production Backup Coverage (P0-6: covers Intel Warehouse, Auto-Social, Enrichment/RFQ, Outreach ROI, Evolution & V6.0 Pool Meta)
const V7_TO_V12_BACKUP_TABLES = [
  "intel_archive_items",
  "intel_buyers",
  "social_harvest_leads",
  "social_harvest_config",
  "social_harvest_watchlists",
  "social_harvest_runs",
  "contact_enrich_cache",
  "rfq_visit_events",
  "outreach_sends",
  "social_seed_arms",
  "social_negative_rules",
  "social_reply_variants",
  "social_evolution_logs",
  "company_pool_meta",
];

const V7_TO_V12_TABLE_COLUMNS = {
  intel_archive_items: new Set([
    "item_uid","source_key","cat","cat_label","country_en","country_cn","region","product_tags",
    "title","title_cn","summary","buyer_name","buyer_key","buyer_role","contact_email","contact_phone",
    "has_contact","amount","item_date","deadline","proc_group","source_name","source_url",
    "products_cn","angle_cn","raw_json","first_seen_at","last_seen_at","seen_count","claimed_company_id",
  ]),
  intel_buyers: new Set([
    "buyer_key","buyer_name","buyer_role","country_en","country_cn","region","contact_email","contact_phone",
    "has_contact","product_tags","project_count","award_count","design_count","latest_project_uid",
    "latest_project_date","latest_project_title","latest_amount","first_seen_at","last_seen_at","claimed_company_id",
  ]),
  social_harvest_leads: new Set([
    "lead_uid","org_id","platform","source_mode","watchlist_handle","country_en","country_cn","lang","tier",
    "product_category","product_tags","intent_grade","intent_score","author_name","author_handle",
    "author_profile_url","comment_text","comment_zh","post_title","post_url","published_at",
    "contact_phone","contact_whatsapp","contact_email","contact_website","has_contact","suggested_reply",
    "feedback_status","feedback_by","feedback_at","claimed_company_id","notified_s_tier",
    "first_seen_at","last_seen_at","seen_count","raw_json",
  ]),
  social_harvest_config: new Set([
    "org_id","enabled","t1_countries_json","t2_countries_json","enabled_platforms_json",
    "monthly_apify_budget_usd","daily_max_comments","pushplus_s_tier_enabled","updated_by","updated_at",
  ]),
  social_harvest_watchlists: new Set([
    "id","org_id","platform","handle_or_name","profile_url","country_hint","product_category","tier",
    "status","notes","last_harvested_at","total_leads_found","created_by","created_at","updated_at",
  ]),
  social_harvest_runs: new Set([
    "run_id","org_id","ym","trigger_source","tier_scope","platforms_json","scanned_comments",
    "inserted_a","inserted_b","inserted_c","skipped_dup","skipped_opt_out","s_tier_notified",
    "est_apify_usd","budget_fused","status","error_summary","started_at","finished_at",
  ]),
  contact_enrich_cache: new Set([
    "cache_key","org_id","kind","status","result_json","checked_at","expires_at",
  ]),
  rfq_visit_events: new Set([
    "id","org_id","lead_ref","rep_id","lang","prod_hint","country_hint","event_type",
    "max_dwell_ms","visit_count","clicked_whatsapp","submitted_rfq","ua_hash","first_seen_at","last_seen_at",
  ]),
  outreach_sends: new Set([
    "id","org_id","sender_user_id","provider","provider_msg_id","from_email","from_domain",
    "to_email","to_domain","country_en","lang","product_category","lead_ref","company_name",
    "subject","status","open_count","click_count","bounce_reason","sent_ymd","sent_at","last_event_at",
  ]),
  social_seed_arms: new Set([
    "arm_id","org_id","platform","arm_type","query_text","lang","country_hint","product_category",
    "origin","status","runs_count","fresh_comments","ab_leads","valid_leads","claimed_leads",
    "noise_leads","total_cost_usd","bandit_score","zero_yield_streak","last_run_at",
    "created_by","created_at","updated_at",
  ]),
  social_negative_rules: new Set([
    "rule_id","org_id","scope","pattern","reason","origin","status","hit_count",
    "created_by","created_at","updated_at",
  ]),
  social_reply_variants: new Set([
    "org_id","lang","variant_key","impressions","copy_clicks","wa_clicks","claimed_count",
    "replied_count","win_score","updated_at",
  ]),
  social_evolution_logs: new Set([
    "evo_id","org_id","cycle_type","promoted_json","retired_json","mutated_json",
    "discovered_watchlists_json","negative_rules_added_json","summary_md","pushplus_sent","created_at",
  ]),
  company_pool_meta: new Set([
    "company_id","org_id","source_channel","source_ref_id","product_line","tier_grade",
    "peer_class","import_capability","russia_reexport_risk","phone_last9","evidence_url",
    "plan_b_wake_at","triage_reason","triage_updated_by","triage_updated_at","created_at","updated_at",
  ]),
};

const V7_TO_V12_TABLE_RULES = {
  intel_archive_items: { pk: "item_uid", required: ["item_uid", "first_seen_at", "last_seen_at"] },
  intel_buyers: { pk: "buyer_key", required: ["buyer_key", "buyer_name", "first_seen_at", "last_seen_at"] },
  social_harvest_leads: { pk: "lead_uid", required: ["lead_uid", "first_seen_at", "last_seen_at"] },
  social_harvest_config: { pk: "org_id", required: ["org_id", "updated_at"] },
  social_harvest_watchlists: { pk: "id", required: ["id", "handle_or_name", "profile_url", "created_at", "updated_at"] },
  social_harvest_runs: { pk: "run_id", required: ["run_id", "ym", "started_at", "finished_at"] },
  contact_enrich_cache: { pk: "cache_key", required: ["cache_key", "checked_at", "expires_at"] },
  rfq_visit_events: { pk: "id", required: ["id", "lead_ref", "first_seen_at", "last_seen_at"] },
  outreach_sends: { pk: "id", required: ["id", "to_email", "sent_ymd", "sent_at", "last_event_at"] },
  social_seed_arms: { pk: "arm_id", required: ["arm_id", "query_text", "created_at", "updated_at"] },
  social_negative_rules: { pk: "rule_id", required: ["rule_id", "pattern", "created_at", "updated_at"] },
  social_reply_variants: { pk: "variant_key", pkCols: ["org_id", "lang", "variant_key"], required: ["org_id", "lang", "variant_key", "updated_at"] },
  social_evolution_logs: { pk: "evo_id", required: ["evo_id", "created_at"] },
  company_pool_meta: { pk: "company_id", required: ["company_id", "created_at", "updated_at"], fkCompany: true },
};

function getRulePkCols(rule) {
  return Array.isArray(rule && rule.pkCols) && rule.pkCols.length ? rule.pkCols : [rule.pk];
}

function getRowPkTuple(row, rule) {
  return getRulePkCols(rule).map((c) => (row && row[c] !== undefined && row[c] !== null ? String(row[c]) : ""));
}

async function resolveBackupSpec(db, env) {
  const probe = await probeSchemaHealth(db, env);
  if (probe.schemaVersion < 4) {
    return {
      schemaVersion: EXPECTED_SCHEMA_VERSION,
      backupVersion: "v2.1-m2a-backup-3",
      tableList: BACKUP_TABLES,
      columnMap: TABLE_COLUMNS,
      ruleMap: TABLE_RULES,
    };
  }
  const colMap = {};
  for (const [k, s] of Object.entries(TABLE_COLUMNS)) colMap[k] = new Set(s);
  colMap.companies.add("org_id");
  colMap.companies.add("source_contributor_id");
  colMap.companies.add("primary_owner_id");
  colMap.company_contacts.add("org_id");
  colMap.contact_events.add("org_id");
  colMap.quote_records.add("org_id");
  colMap.compliance_order_logs.add("org_id");
  colMap.raw_osm_pool.add("org_id");
  for (const [k, s] of Object.entries(V4_SLICE1_TABLE_COLUMNS)) colMap[k] = new Set(s);

  if (probe.schemaVersion >= 5) {
    colMap.demand_signals.add("watchlist_id");
    colMap.demand_signals.add("content_fingerprint");
    colMap.demand_signals.add("observed_text");
    colMap.demand_signals.add("import_batch_id");
    for (const [k, s] of Object.entries(V5_SOCIAL_1A_TABLE_COLUMNS)) colMap[k] = new Set(s);
    if (probe.schemaVersion >= 6) {
      colMap.competitor_watchlists.add("target_type");
      colMap.competitor_watchlists.add("priority_reason");
      colMap.competitor_watchlists.add("owner_employee_id");
      colMap.product_catalog_approvals.add("cert_details_json");
      colMap.product_catalog_approvals.add("fact_freshness_json");
      colMap.product_catalog_approvals.add("version");
      for (const [k, s] of Object.entries(V6_COLLAB_TABLE_COLUMNS)) colMap[k] = new Set(s);
      const baseTables = [...BACKUP_TABLES, ...V4_SLICE1_BACKUP_TABLES, ...V5_SOCIAL_1A_BACKUP_TABLES, ...V6_COLLAB_BACKUP_TABLES];
      const baseRules = { ...TABLE_RULES, ...V4_SLICE1_TABLE_RULES, ...V5_SOCIAL_1A_TABLE_RULES, ...V6_COLLAB_TABLE_RULES };
      if (probe.schemaVersion === 6) {
        return {
          schemaVersion: 6,
          backupVersion: "v3.1-collab-backup-6",
          tableList: baseTables,
          columnMap: colMap,
          ruleMap: baseRules,
        };
      }
      const presentRes = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      const presentSet = new Set((presentRes.results || []).map((r) => String(r.name || "")));
      const extraTables = [];
      for (const tbl of V7_TO_V12_BACKUP_TABLES) {
        if (!presentSet.has(tbl)) continue;
        extraTables.push(tbl);
        const allowCols = V7_TO_V12_TABLE_COLUMNS[tbl];
        try {
          const infoRes = await db.prepare(`PRAGMA table_info(${tbl})`).all();
          const liveCols = new Set((infoRes.results || []).map((c) => String(c.name || "")).filter((c) => allowCols.has(c)));
          colMap[tbl] = liveCols.size ? liveCols : new Set(allowCols);
        } catch {
          colMap[tbl] = new Set(allowCols);
        }
        baseRules[tbl] = V7_TO_V12_TABLE_RULES[tbl];
      }
      return {
        schemaVersion: probe.schemaVersion,
        backupVersion: `v6.0-full-backup-${probe.schemaVersion}`,
        tableList: [...baseTables, ...extraTables],
        columnMap: colMap,
        ruleMap: baseRules,
      };
    }
    return {
      schemaVersion: 5,
      backupVersion: "v3.1-social-1a-backup-5",
      tableList: [...BACKUP_TABLES, ...V4_SLICE1_BACKUP_TABLES, ...V5_SOCIAL_1A_BACKUP_TABLES],
      columnMap: colMap,
      ruleMap: { ...TABLE_RULES, ...V4_SLICE1_TABLE_RULES, ...V5_SOCIAL_1A_TABLE_RULES },
    };
  }

  return {
    schemaVersion: 4,
    backupVersion: "v3.0-slice1-backup-4",
    tableList: [...BACKUP_TABLES, ...V4_SLICE1_BACKUP_TABLES],
    columnMap: colMap,
    ruleMap: { ...TABLE_RULES, ...V4_SLICE1_TABLE_RULES },
  };
}

function canonicalizeTablesForDigest(tables, spec) {
  const out = {};
  for (const tbl of spec.tableList) {
    const allowedCols = spec.columnMap[tbl];
    const rows = Array.isArray(tables[tbl]) ? tables[tbl] : [];
    out[tbl] = rows.map((raw) => {
      const clean = {};
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const keys = Object.keys(raw)
          .filter((k) => allowedCols.has(k))
          .sort();
        for (const k of keys) {
          clean[k] = raw[k] === undefined ? null : raw[k];
        }
      }
      return clean;
    });
  }
  return out;
}

async function computeSnapshotSha256(tables, spec) {
  const canonical = canonicalizeTablesForDigest(tables, spec);
  return sha256Hex(JSON.stringify(canonical));
}

async function validateRestorePayload(tables, db, expectedCountsArg, spec) {
  const errors = [];
  const expectedCounts = {};
  const incomingCompanyIds = new Set();
  const childCompanyRefs = [];

  for (const tbl of spec.tableList) {
    if (tables[tbl] !== undefined && !Array.isArray(tables[tbl])) {
      errors.push(`${tbl}: 必须为数组`);
      continue;
    }
    const rows = Array.isArray(tables[tbl]) ? tables[tbl] : [];
    expectedCounts[tbl] = rows.length;
    if (expectedCountsArg && typeof expectedCountsArg === "object" && expectedCountsArg[tbl] !== undefined) {
      if (Number(expectedCountsArg[tbl]) !== rows.length) {
        errors.push(`${tbl}: 声明数量 (${expectedCountsArg[tbl]}) 与实际行数 (${rows.length}) 不符`);
      }
    }

    const rule = spec.ruleMap[tbl];
    const seenPks = new Set();
    for (let idx = 0; idx < rows.length; idx++) {
      const row = rows[idx];
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        errors.push(`${tbl}[${idx}]: 必须为有效记录对象`);
        if (errors.length >= 20) break;
        continue;
      }
      for (const reqCol of rule.required) {
        const v = row[reqCol];
        if (v === undefined || v === null || (typeof v === "string" && !v.trim())) {
          errors.push(`${tbl}[${idx}]: 缺少必填字段 ${reqCol}`);
          if (errors.length >= 20) break;
        }
      }
      const pkCols = getRulePkCols(rule);
      const pkTuple = getRowPkTuple(row, rule);
      if (pkTuple.every((v) => v.trim())) {
        const pkStr = pkTuple.join("\u001f");
        if (seenPks.has(pkStr)) {
          errors.push(`${tbl}[${idx}]: 主键 ${pkCols.join("+")}=${pkTuple.join("/")} 在快照内重复`);
        } else {
          seenPks.add(pkStr);
        }
        if (tbl === "companies") incomingCompanyIds.add(pkTuple[0]);
      }
      if (rule.enums) {
        for (const [col, allowedSet] of Object.entries(rule.enums)) {
          if (row[col] !== undefined && row[col] !== null && row[col] !== "" && !allowedSet.has(String(row[col]))) {
            errors.push(`${tbl}[${idx}]: 字段 ${col} 值非法 (${row[col]})`);
          }
        }
      }
      if (rule.fkCompany && row.company_id && String(row.company_id).trim() && String(row.company_id) !== "unlinked_inquiry_buyer") {
        childCompanyRefs.push({ tbl, idx, companyId: String(row.company_id) });
      }
      if (errors.length >= 20) break;
    }
    if (errors.length >= 20) break;
  }

  if (errors.length) {
    return { ok: false, code: "RESTORE_PAYLOAD_INVALID", errors, expectedCounts };
  }

  // Referential integrity pre-check: child rows must reference a company_id present in payload OR already in DB
  const missingCompanyRefs = [...new Set(childCompanyRefs.map((r) => r.companyId).filter((cid) => !incomingCompanyIds.has(cid)))];
  if (missingCompanyRefs.length) {
    const existingSet = new Set();
    for (let i = 0; i < missingCompanyRefs.length; i += 100) {
      const chunk = missingCompanyRefs.slice(i, i + 100);
      const ph = chunk.map(() => "?").join(", ");
      const res = await db.prepare(`SELECT id FROM companies WHERE id IN (${ph})`).bind(...chunk).all();
      for (const r of res.results || []) {
        if (r && r.id) existingSet.add(String(r.id));
      }
    }
    const orphans = childCompanyRefs.filter((r) => !incomingCompanyIds.has(r.companyId) && !existingSet.has(r.companyId));
    if (orphans.length) {
      return {
        ok: false,
        code: "RESTORE_ORPHAN_REFERENCE",
        errors: orphans.slice(0, 20).map((o) => `${o.tbl}[${o.idx}]: 引用了不存在的企业 company_id=${o.companyId}`),
        expectedCounts,
      };
    }
  }

  return { ok: true, expectedCounts };
}

async function setRestoreFreeze(db, frozen, meta = {}) {
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO system_maintenance_state (state_key, state_value, meta_json, updated_at)
       VALUES ('restore_freeze', ?, ?, ?)
       ON CONFLICT(state_key) DO UPDATE SET state_value = excluded.state_value, meta_json = excluded.meta_json, updated_at = excluded.updated_at`
    )
    .bind(frozen ? "1" : "0", JSON.stringify(meta), now)
    .run();
}

async function hasOrgMembershipTables(db) {
  try {
    const r = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'org_memberships'").first();
    return Boolean(r && r.name === "org_memberships");
  } catch {
    return false;
  }
}

async function isMainOrgManagedEmployee(db, targetId) {
  if (!(await hasOrgMembershipTables(db))) return true;
  const mems = (await db.prepare("SELECT org_id, role FROM org_memberships WHERE employee_id = ?").bind(targetId).all()).results || [];
  if (!mems.length) return true;
  if (mems.some((m) => m.role === "independent_user")) return false;
  return mems.some((m) => m.org_id === "org_friesgo_main");
}

function stableActionPayloadString(body) {
  const clone = { ...(body && typeof body === "object" ? body : {}) };
  delete clone.totp_code;
  delete clone.admin_totp;
  const sortVal = (v) => {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(sortVal).join(",") + "]";
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + sortVal(v[k])).join(",") + "}";
  };
  return sortVal(clone);
}

async function enforceSuperAdminTotp(env, actor, body, cors, reqMeta = {}) {
  const rlKey = `admin_totp|${actor.id}`;
  const rl = await checkRateLimit(env.DB, rlKey);
  if (rl.blocked) {
    return json(
      {
        error: `高危管理 2FA 连续校验失败过多，已临时锁定，请 ${rl.retryAfterSec} 秒后再试`,
        code: "ADMIN_TOTP_RATE_LIMITED",
        retryAfterSec: rl.retryAfterSec,
      },
      429,
      { ...cors, "Retry-After": String(rl.retryAfterSec) }
    );
  }

  const code = body && (body.totp_code || body.admin_totp);
  const check = await verifyEmployeeTotpOrRecovery(env.DB, actor, code, env);
  if (!check.ok) {
    await recordLoginFailure(env.DB, rlKey, 5, 900);
    return json({ error: "高危管理操作必须校验总负责人 2FA 动态码：" + check.error, code: "ADMIN_TOTP_REQUIRED" }, 403, cors);
  }
  await clearRateLimit(env.DB, rlKey);

  // Per-(actor, step, action+payload) replay protection: prevents exact admin request replay while allowing multi-step ops
  if (check.method === "totp" && check.step) {
    const fingerprint = await sha256Hex(`${reqMeta.method || ""}|${reqMeta.path || ""}|${stableActionPayloadString(body)}`);
    const replayKey = `admin_totp_replay|${actor.id}|${check.step}|${fingerprint.slice(0, 24)}`;
    const now = nowIso();
    const existing = await env.DB.prepare("SELECT locked_until FROM login_rate_limits WHERE bucket_key = ?").bind(replayKey).first();
    if (existing && existing.locked_until && existing.locked_until > now) {
      return json(
        { error: "同一管理操作不允许在同一 30 秒 2FA 周期内重复提交", code: "ADMIN_TOTP_REPLAYED" },
        403,
        cors
      );
    }
    await env.DB
      .prepare(
        `INSERT INTO login_rate_limits (bucket_key, fail_count, locked_until, updated_at)
         VALUES (?, 1, ?, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET fail_count = 1, locked_until = excluded.locked_until, updated_at = excluded.updated_at`
      )
      .bind(replayKey, addSecondsIso(120), now)
      .run();
  }
  return null;
}

export async function handleAdminRoutes(request, env, cors, url) {
  const path = url.pathname;
  const method = request.method;

  // 1. List members (strictly scoped to main org; excludes independent_trial/independent_user accounts)
  if (path === "/api/admin/employees" && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin", "manager"] });
    if (!auth.ok) return auth.response;
    const hasOrgMems = await hasOrgMembershipTables(env.DB);
    const mainEmpWhere = hasOrgMems
      ? `WHERE NOT EXISTS (SELECT 1 FROM org_memberships m WHERE m.employee_id = e.id AND m.role = 'independent_user')
           AND (NOT EXISTS (SELECT 1 FROM org_memberships m WHERE m.employee_id = e.id)
                OR EXISTS (SELECT 1 FROM org_memberships m WHERE m.employee_id = e.id AND m.org_id = 'org_friesgo_main'))`
      : "";
    const rows = await env.DB
      .prepare(
        `SELECT e.id, e.login_id, e.display_name, e.role, e.status, e.totp_enabled, e.must_reset_pwd,
                e.gmaps_monthly_cap, e.created_at, e.updated_at, e.disabled_at,
                (SELECT COUNT(*) FROM sessions s WHERE s.employee_id = e.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
         FROM employees e
         ${mainEmpWhere}
         ORDER BY CASE e.role WHEN 'super_admin' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, e.created_at ASC`
      )
      .bind(nowIso())
      .all();
    return json({ ok: true, employees: rows.results || [] }, 200, cors);
  }

  // 2. Create member (super_admin + TOTP)
  if (path === "/api/admin/employees" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"] });
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 16384);
    const totpErr = await enforceSuperAdminTotp(env, auth.actor, body, cors, { method, path });
    if (totpErr) return totpErr;

    const loginId = String(body.login_id || "").trim().toLowerCase();
    const displayName = String(body.display_name || "").trim();
    const role = body.role === "manager" ? "manager" : "staff";
    const password = String(body.password || "");
    const capParsed = parseQuotaCapStrict(body.gmaps_monthly_cap, 250);
    if (!capParsed.ok) return json({ error: capParsed.error }, 400, cors);
    const gmapsCap = capParsed.value;

    if (!/^[a-z0-9._-]{3,32}$/.test(loginId)) {
      return json({ error: "登录名须为 3–32 位小写字母、数字、点或下划线" }, 400, cors);
    }
    if (!displayName || displayName.length > 40) {
      return json({ error: "请填写 1–40 字的成员显示姓名" }, 400, cors);
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.ok) return json({ error: pwCheck.error }, 400, cors);

    const dup = await env.DB.prepare("SELECT id FROM employees WHERE login_id = ?").bind(loginId).first();
    if (dup) return json({ error: "该登录名已存在，请更换" }, 409, cors);

    const hashed = await hashPassword(password, env.AUTH_PEPPER);
    const id = randomId("emp");
    const now = nowIso();
    await env.DB
      .prepare(
        `INSERT INTO employees (id, login_id, display_name, role, status, pwd_hash, pwd_salt, pwd_iter, totp_secret_enc, totp_enabled, recovery_codes_hash_json, must_reset_pwd, gmaps_monthly_cap, schema_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'active', ?, ?, ?, '', 0, '[]', 1, ?, 1, ?, ?)`
      )
      .bind(id, loginId, displayName, role, hashed.hashHex, hashed.saltHex, hashed.iterations, gmapsCap, now, now)
      .run();

    await writeAuditLog(env.DB, auth.actor, "CREATE_EMPLOYEE", "employee", id, `login_id=${loginId}, role=${role}, cap=${gmapsCap}`);
    const created = await env.DB.prepare("SELECT * FROM employees WHERE id = ?").bind(id).first();
    return json({ ok: true, employee: sanitizeEmployeePublic(created) }, 201, cors);
  }

  // 2b. Batch create members (super_admin + single TOTP 2FA verification for up to 20 members)
  if (path === "/api/admin/employees/batch" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"] });
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 65536);
    const totpErr = await enforceSuperAdminTotp(env, auth.actor, body, cors, { method, path });
    if (totpErr) return totpErr;

    const rawList = Array.isArray(body.employees) ? body.employees : [];
    if (!rawList.length) {
      return json({ error: "请至少填写 1 位成员信息" }, 400, cors);
    }
    if (rawList.length > 20) {
      return json({ error: "单次批量最多开通 20 位成员账号" }, 400, cors);
    }

    const prepared = [];
    const seenLogin = new Set();
    const errors = [];
    for (let i = 0; i < rawList.length; i++) {
      const row = rawList[i] || {};
      const rowNo = i + 1;
      const loginId = String(row.login_id || "").trim().toLowerCase();
      const displayName = String(row.display_name || "").trim();
      const role = row.role === "manager" ? "manager" : "staff";
      const password = String(row.password || "");
      const capParsed = parseQuotaCapStrict(row.gmaps_monthly_cap, 250);
      if (!capParsed.ok) {
        errors.push(`第 ${rowNo} 行：${capParsed.error}`);
        continue;
      }
      const gmapsCap = capParsed.value;

      if (!/^[a-z0-9._-]{3,32}$/.test(loginId)) {
        errors.push(`第 ${rowNo} 行：登录名须为 3–32 位小写字母、数字、点或下划线`);
        continue;
      }
      if (seenLogin.has(loginId)) {
        errors.push(`第 ${rowNo} 行：登录名「${loginId}」在本次列表中重复`);
        continue;
      }
      seenLogin.add(loginId);
      if (!displayName || displayName.length > 40) {
        errors.push(`第 ${rowNo} 行：请填写 1–40 字的成员显示姓名`);
        continue;
      }
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.ok) {
        errors.push(`第 ${rowNo} 行（${displayName}）：${pwCheck.error}`);
        continue;
      }
      const dup = await env.DB.prepare("SELECT id FROM employees WHERE login_id = ?").bind(loginId).first();
      if (dup) {
        errors.push(`第 ${rowNo} 行：登录名「${loginId}」已存在`);
        continue;
      }
      prepared.push({ loginId, displayName, role, password, gmapsCap });
    }

    if (errors.length) {
      return json({ error: errors.join("；"), errors }, 400, cors);
    }

    const now = nowIso();
    const pendingRows = [];
    for (const item of prepared) {
      const hashed = await hashPassword(item.password, env.AUTH_PEPPER);
      const id = randomId("emp");
      pendingRows.push({
        id,
        stmt: env.DB
          .prepare(
            `INSERT INTO employees (id, login_id, display_name, role, status, pwd_hash, pwd_salt, pwd_iter, totp_secret_enc, totp_enabled, recovery_codes_hash_json, must_reset_pwd, gmaps_monthly_cap, schema_version, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'active', ?, ?, ?, '', 0, '[]', 1, ?, 1, ?, ?)`
          )
          .bind(id, item.loginId, item.displayName, item.role, hashed.hashHex, hashed.saltHex, hashed.iterations, item.gmapsCap, now, now),
      });
    }
    if (typeof env.DB.batch === "function") {
      await env.DB.batch(pendingRows.map((p) => p.stmt));
    } else {
      for (const p of pendingRows) await p.stmt.run();
    }
    const createdList = [];
    for (const p of pendingRows) {
      const created = await env.DB.prepare("SELECT * FROM employees WHERE id = ?").bind(p.id).first();
      createdList.push(sanitizeEmployeePublic(created));
    }

    await writeAuditLog(
      env.DB,
      auth.actor,
      "BATCH_CREATE_EMPLOYEES",
      "employee",
      "batch",
      `count=${createdList.length}, logins=${createdList.map((e) => e.login_id).join(",")}`
    );
    return json({ ok: true, count: createdList.length, employees: createdList }, 201, cors);
  }

  // 3. Update member (disable / enable / reset password / change role / change quota cap)
  const empMatch = path.match(/^\/api\/admin\/employees\/([^/]+)$/);
  if (empMatch && method === "PATCH") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"] });
    if (!auth.ok) return auth.response;
    const targetId = decodeURIComponent(empMatch[1]);
    const body = await parseJsonBody(request, 16384);
    const totpErr = await enforceSuperAdminTotp(env, auth.actor, body, cors, { method, path });
    if (totpErr) return totpErr;

    const target = await env.DB.prepare("SELECT * FROM employees WHERE id = ?").bind(targetId).first();
    if (!target || !(await isMainOrgManagedEmployee(env.DB, targetId))) {
      return json({ error: "成员账号不存在", code: "EMPLOYEE_NOT_FOUND" }, 404, cors);
    }
    if (target.id === auth.actor.id && body.status === "disabled") {
      return json({ error: "不能停用当前登录的总负责人账号" }, 400, cors);
    }

    const now = nowIso();
    const diffs = [];
    let newStatus = target.status;
    let disabledAt = target.disabled_at;
    if (body.status === "disabled" || body.status === "active") {
      newStatus = body.status;
      disabledAt = newStatus === "disabled" ? now : null;
      diffs.push(`status:${target.status}->${newStatus}`);
    }

    let newRole = target.role;
    if (target.role !== "super_admin" && (body.role === "manager" || body.role === "staff")) {
      newRole = body.role;
      if (newRole !== target.role) diffs.push(`role:${target.role}->${newRole}`);
    }

    let newName = target.display_name;
    if (typeof body.display_name === "string" && body.display_name.trim()) {
      newName = body.display_name.trim().slice(0, 40);
      if (newName !== target.display_name) diffs.push(`name:${target.display_name}->${newName}`);
    }

    // D07: Preserve exact existing cap including 0! NEVER use `target.gmaps_monthly_cap || 250`!
    const existingCap = target.gmaps_monthly_cap === undefined || target.gmaps_monthly_cap === null
      ? 250
      : Number(target.gmaps_monthly_cap);
    let newCap = existingCap;
    if (body.gmaps_monthly_cap !== undefined && body.gmaps_monthly_cap !== null && body.gmaps_monthly_cap !== "") {
      const capParsed = parseQuotaCapStrict(body.gmaps_monthly_cap, existingCap);
      if (!capParsed.ok) return json({ error: capParsed.error }, 400, cors);
      newCap = capParsed.value;
      if (newCap !== existingCap) diffs.push(`gmaps_cap:${existingCap}->${newCap}`);
    }

    let pwdHash = target.pwd_hash;
    let pwdSalt = target.pwd_salt;
    let pwdIter = target.pwd_iter;
    let mustReset = target.must_reset_pwd;
    let revokeAll = newStatus === "disabled";

    if (typeof body.reset_password === "string" && body.reset_password.length > 0) {
      const pwCheck = validatePasswordStrength(body.reset_password);
      if (!pwCheck.ok) return json({ error: pwCheck.error }, 400, cors);
      const hashed = await hashPassword(body.reset_password, env.AUTH_PEPPER);
      pwdHash = hashed.hashHex;
      pwdSalt = hashed.saltHex;
      pwdIter = hashed.iterations;
      mustReset = 1;
      revokeAll = true;
      diffs.push("password_reset+sessions_revoked");
    }

    await env.DB
      .prepare(
        `UPDATE employees
         SET display_name = ?, role = ?, status = ?, pwd_hash = ?, pwd_salt = ?, pwd_iter = ?,
             must_reset_pwd = ?, gmaps_monthly_cap = ?, disabled_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(newName, newRole, newStatus, pwdHash, pwdSalt, pwdIter, mustReset, newCap, disabledAt, now, targetId)
      .run();

    if (revokeAll) {
      await env.DB
        .prepare("UPDATE sessions SET revoked_at = ? WHERE employee_id = ? AND revoked_at IS NULL")
        .bind(now, targetId)
        .run();
      // Also release any active short-term contact locks held by disabled employee
      if (newStatus === "disabled") {
        await env.DB.prepare("DELETE FROM contact_locks WHERE employee_id = ?").bind(targetId).run();
      }
    }

    await writeAuditLog(env.DB, auth.actor, "UPDATE_EMPLOYEE", "employee", targetId, diffs.join("; ") || "no_change");
    const updated = await env.DB.prepare("SELECT * FROM employees WHERE id = ?").bind(targetId).first();
    return json({ ok: true, employee: sanitizeEmployeePublic(updated), sessionsRevoked: revokeAll }, 200, cors);
  }

  // 4. List or revoke employee device sessions (super_admin + TOTP)
  const empSesMatch = path.match(/^\/api\/admin\/employees\/([^/]+)\/sessions$/);
  if (empSesMatch && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"] });
    if (!auth.ok) return auth.response;
    const targetId = decodeURIComponent(empSesMatch[1]);
    if (!(await isMainOrgManagedEmployee(env.DB, targetId))) {
      return json({ error: "成员账号不存在", code: "EMPLOYEE_NOT_FOUND" }, 404, cors);
    }
    const rows = await env.DB
      .prepare(
        "SELECT session_id, device_label, ua_fingerprint, expires_at, revoked_at, last_seen_at, created_at FROM sessions WHERE employee_id = ? ORDER BY created_at DESC LIMIT 30"
      )
      .bind(targetId)
      .all();
    return json({ ok: true, sessions: rows.results || [] }, 200, cors);
  }

  const empRevMatch = path.match(/^\/api\/admin\/employees\/([^/]+)\/revoke-sessions$/);
  if (empRevMatch && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"] });
    if (!auth.ok) return auth.response;
    const targetId = decodeURIComponent(empRevMatch[1]);
    const body = await parseJsonBody(request, 8192);
    const totpErr = await enforceSuperAdminTotp(env, auth.actor, body, cors, { method, path });
    if (totpErr) return totpErr;
    if (!(await isMainOrgManagedEmployee(env.DB, targetId))) {
      return json({ error: "成员账号不存在", code: "EMPLOYEE_NOT_FOUND" }, 404, cors);
    }

    const now = nowIso();
    const singleSid = String(body.session_id || "").trim();
    if (singleSid) {
      await env.DB
        .prepare("UPDATE sessions SET revoked_at = ? WHERE session_id = ? AND employee_id = ?")
        .bind(now, singleSid, targetId)
        .run();
      await writeAuditLog(env.DB, auth.actor, "REVOKE_EMPLOYEE_SESSION", "session", singleSid, `employee_id=${targetId}`);
    } else {
      await env.DB
        .prepare("UPDATE sessions SET revoked_at = ? WHERE employee_id = ? AND revoked_at IS NULL")
        .bind(now, targetId)
        .run();
      await writeAuditLog(env.DB, auth.actor, "REVOKE_ALL_EMPLOYEE_SESSIONS", "employee", targetId, "all active devices revoked");
    }
    return json({ ok: true }, 200, cors);
  }

  // 5. Audit logs (main-org scoped when V4+ org tables exist; never leak independent_trial audit trails)
  if (path === "/api/admin/audit-logs" && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin", "manager"], allowDuringRestoreFreeze: true });
    if (!auth.ok) return auth.response;
    const limit = Math.min(100, Math.max(10, parseInt(url.searchParams.get("limit") || "50", 10) || 50));
    const hasOrgMems = await hasOrgMembershipTables(env.DB);
    const rows = hasOrgMems
      ? await env.DB
          .prepare(
            `SELECT id, actor_id, actor_name, action, target_type, target_id, diff_summary, created_at
             FROM audit_logs
             WHERE COALESCE(diff_summary, '') NOT LIKE '%org=org_ind_%'
               AND actor_id NOT IN (SELECT employee_id FROM org_memberships WHERE role = 'independent_user')
             ORDER BY created_at DESC LIMIT ?`
          )
          .bind(limit)
          .all()
      : await env.DB
          .prepare("SELECT id, actor_id, actor_name, action, target_type, target_id, diff_summary, created_at FROM audit_logs ORDER BY created_at DESC LIMIT ?")
          .bind(limit)
          .all();
    return json({ ok: true, logs: rows.results || [] }, 200, cors);
  }

  // 6. Export logical company backup snapshot (super_admin + TOTP; excludes password hashes, TOTP secrets & independent_trial tenant rows)
  if (path === "/api/admin/export-backup" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"], allowDuringRestoreFreeze: true });
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 8192);
    const totpErr = await enforceSuperAdminTotp(env, auth.actor, body, cors, { method, path });
    if (totpErr) return totpErr;

    const spec = await resolveBackupSpec(env.DB, env);
    const hasOrgMems = await hasOrgMembershipTables(env.DB);
    const tables = {};
    const counts = {};
    for (const tbl of spec.tableList) {
      let stmt;
      if (hasOrgMems) {
        if (tbl === "orgs") {
          stmt = env.DB.prepare("SELECT * FROM orgs WHERE id = 'org_friesgo_main'");
        } else if (await dbHasColumn(env.DB, tbl, "org_id")) {
          stmt = env.DB.prepare(`SELECT * FROM ${tbl} WHERE org_id = 'org_friesgo_main'`);
        } else if (await dbHasColumn(env.DB, tbl, "company_id")) {
          stmt = env.DB.prepare(
            `SELECT * FROM ${tbl} WHERE company_id = '' OR company_id = 'unlinked_inquiry_buyer' OR company_id IN (SELECT id FROM companies WHERE org_id = 'org_friesgo_main')`
          );
        } else if (await dbHasColumn(env.DB, tbl, "employee_id")) {
          stmt = env.DB.prepare(
            `SELECT * FROM ${tbl} WHERE employee_id NOT IN (SELECT employee_id FROM org_memberships WHERE role = 'independent_user')`
          );
        } else {
          stmt = env.DB.prepare(`SELECT * FROM ${tbl}`);
        }
      } else {
        stmt = env.DB.prepare(`SELECT * FROM ${tbl}`);
      }
      const r = await stmt.all();
      tables[tbl] = r.results || [];
      counts[tbl] = tables[tbl].length;
    }
    const snapshotSha256 = await computeSnapshotSha256(tables, spec);
    const empSnap = hasOrgMems
      ? await env.DB
          .prepare(
            `SELECT id, login_id, display_name, role, status, totp_enabled, disabled_at
             FROM employees
             WHERE id NOT IN (SELECT employee_id FROM org_memberships WHERE role = 'independent_user')`
          )
          .all()
      : await env.DB
          .prepare("SELECT id, login_id, display_name, role, status, totp_enabled, disabled_at FROM employees")
          .all();
    await writeAuditLog(env.DB, auth.actor, "EXPORT_BACKUP", "database", "d1", JSON.stringify({ counts, snapshotSha256 }));
    return json(
      {
        ok: true,
        backupVersion: spec.backupVersion,
        schemaVersion: spec.schemaVersion,
        exportedAt: nowIso(),
        snapshotSha256,
        counts,
        employeesMeta: empSnap.results || [],
        tables,
      },
      200,
      cors
    );
  }

  // 7. Restore logical backup snapshot (D05/S02/R04: full pre-validation, persistent restore_jobs, atomic batch rollback, monotonic opt-out protection, per-ID reconciliation)
  if (path === "/api/admin/restore-backup" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"], allowDuringRestoreFreeze: true });
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 5 * 1024 * 1024);
    const totpErr = await enforceSuperAdminTotp(env, auth.actor, body, cors, { method, path });
    if (totpErr) return totpErr;
    if (body.confirmPhrase !== "RESTORE_CONFIRM") {
      return json({ error: "缺少明确恢复确认短语 RESTORE_CONFIRM", code: "CONFIRM_PHRASE_REQUIRED" }, 400, cors);
    }

    const tables = body.tables;
    if (!tables || typeof tables !== "object" || Array.isArray(tables)) {
      return json({ error: "无效备份数据格式（缺少 tables 对象）", code: "RESTORE_PAYLOAD_INVALID" }, 400, cors);
    }

    const spec = await resolveBackupSpec(env.DB, env);
    const hasOrgMems = await hasOrgMembershipTables(env.DB);
    if (hasOrgMems) {
      if (Array.isArray(tables.orgs) && tables.orgs.some((o) => o && o.id && o.id !== "org_friesgo_main")) {
        return json({ ok: false, code: "RESTORE_CROSS_ORG_FORBIDDEN", error: "主空间恢复禁止包含非主组织空间记录" }, 400, cors);
      }
      for (const tbl of spec.tableList) {
        const rows = Array.isArray(tables[tbl]) ? tables[tbl] : [];
        if (rows.some((r) => r && typeof r === "object" && r.org_id && r.org_id !== "org_friesgo_main")) {
          return json({ ok: false, code: "RESTORE_CROSS_ORG_FORBIDDEN", error: `表 ${tbl} 包含跨组织空间数据，拒绝恢复` }, 400, cors);
        }
      }
    }

    // Step 0: Full schema, required-column, enum, count, digest & referential pre-validation BEFORE mutating any row!
    const validation = await validateRestorePayload(tables, env.DB, body.counts, spec);
    if (!validation.ok) {
      await writeAuditLog(
        env.DB,
        auth.actor,
        "RESTORE_BACKUP_REJECTED",
        "database",
        "d1",
        JSON.stringify({ code: validation.code, errors: validation.errors.slice(0, 10) })
      );
      return json(
        {
          ok: false,
          code: validation.code,
          error: `备份快照预检未通过（未改动任何业务数据）：${validation.errors[0]}`,
          validationErrors: validation.errors,
        },
        400,
        cors
      );
    }

    const snapshotSha256 = await computeSnapshotSha256(tables, spec);
    if (body.snapshotSha256 && String(body.snapshotSha256).trim() !== snapshotSha256) {
      return json(
        {
          ok: false,
          code: "RESTORE_DIGEST_MISMATCH",
          error: "备份快照摘要（SHA-256）校验不一致，拒绝执行恢复（未改动任何业务数据）",
          expectedSha256: body.snapshotSha256,
          actualSha256: snapshotSha256,
        },
        400,
        cors
      );
    }

    const jobId = randomId("rst");
    const startedAt = nowIso();

    // Step 1: IMMEDIATELY persist restore_freeze = 1 and create persistent restore_jobs row (status = 'in_progress')
    await setRestoreFreeze(env.DB, true, {
      job_id: jobId,
      status: "in_progress",
      snapshot_sha256: snapshotSha256,
      actor: auth.actor.display_name,
      startedAt,
    });
    await env.DB
      .prepare(
        `INSERT INTO restore_jobs (job_id, status, actor_id, actor_name, snapshot_sha256, expected_counts_json, actual_counts_json, preserved_protections_json, error_message, started_at)
         VALUES (?, 'in_progress', ?, ?, ?, ?, '{}', '[]', '', ?)`
      )
      .bind(jobId, auth.actor.id, auth.actor.display_name, snapshotSha256, JSON.stringify(validation.expectedCounts), startedAt)
      .run();

    // Step 2: Snapshot latest safety-critical monotonic protections BEFORE applying older snapshot
    const preProtectRows = await env.DB
      .prepare("SELECT id, opt_out_status, opt_out_meta_json, compliance_status, derived_contact_status FROM companies WHERE opt_out_status != 'none' OR compliance_status = 'blocked'")
      .all();
    const protectMap = new Map();
    for (const pr of preProtectRows.results || []) {
      protectMap.set(pr.id, pr);
    }

    const writeOps = []; // { tbl, pkCol, pkVal, sql, vals }
    const expectedIdsByTable = {};
    const preservedProtections = [];

    for (const tbl of spec.tableList) {
      const allowedCols = spec.columnMap[tbl];
      const rule = spec.ruleMap[tbl];
      const pkCols = getRulePkCols(rule);
      const rows = Array.isArray(tables[tbl]) ? tables[tbl] : [];
      expectedIdsByTable[tbl] = [];

      for (const rawRow of rows) {
        const row = { ...rawRow };
        // Monotonic non-downgrade protection on companies during stale snapshot restore!
        if (tbl === "companies" && row.id && protectMap.has(row.id)) {
          const prev = protectMap.get(row.id);
          const mergedOpt = monotonicOptOut(prev.opt_out_status, row.opt_out_status);
          const mergedComp = monotonicCompliance(prev.compliance_status, row.compliance_status, false);
          if (mergedOpt !== row.opt_out_status || mergedComp !== row.compliance_status) {
            row.opt_out_status = mergedOpt;
            if (prev.opt_out_meta_json && prev.opt_out_meta_json !== "{}") {
              row.opt_out_meta_json = prev.opt_out_meta_json;
            }
            row.compliance_status = mergedComp;
            if (mergedOpt !== "none" || mergedComp === "blocked") {
              row.derived_contact_status = "stopped";
            }
            preservedProtections.push({ id: row.id, opt_out_status: mergedOpt, compliance_status: mergedComp });
          }
        }
        const cols = Object.keys(row).filter((c) => allowedCols && allowedCols.has(c));
        if (!cols.length) continue;
        const placeholders = cols.map(() => "?").join(", ");
        const vals = cols.map((c) => (row[c] === undefined ? null : row[c]));
        const pkTuple = getRowPkTuple(row, rule);
        writeOps.push({
          tbl,
          pkCols,
          pkTuple,
          sql: `INSERT OR REPLACE INTO ${tbl} (${cols.join(", ")}) VALUES (${placeholders})`,
          vals,
        });
        expectedIdsByTable[tbl].push(pkCols.length === 1 ? pkTuple[0] : pkTuple);
      }
    }

    // Step 3: Atomic batch write (D1/SQLite implicit transaction) OR compensating rollback fallback if adapter lacks .batch()
    let usedAtomicBatch = false;
    let rolledBack = false;
    const preFallbackSnapshots = []; // { tbl, pkCols, pkTuple, prevRow }

    try {
      if (hasOrgMems && (await dbHasColumn(env.DB, "companies", "org_id"))) {
        await env.DB.prepare("DELETE FROM contact_locks WHERE company_id IN (SELECT id FROM companies WHERE org_id = 'org_friesgo_main')").run();
      } else {
        await env.DB.prepare("DELETE FROM contact_locks").run();
      }

      if (writeOps.length > 0) {
        if (typeof env.DB.batch === "function") {
          usedAtomicBatch = true;
          const stmts = writeOps.map((op) => env.DB.prepare(op.sql).bind(...op.vals));
          await env.DB.batch(stmts);
        } else {
          // Sequential fallback: capture pre-images so mid-restore SQL error can roll back every already-mutated row
          for (const op of writeOps) {
            const wherePk = op.pkCols.map((c) => `${c} = ?`).join(" AND ");
            const prevRow = await env.DB
              .prepare(`SELECT * FROM ${op.tbl} WHERE ${wherePk}`)
              .bind(...op.pkTuple)
              .first();
            preFallbackSnapshots.push({ tbl: op.tbl, pkCols: op.pkCols, pkTuple: op.pkTuple, prevRow: prevRow || null });
            await env.DB.prepare(op.sql).bind(...op.vals).run();
          }
        }
      }

      // Step 4: Mandatory per-ID & monotonic-protection post-write reconciliation before marking job 'completed'
      const actualCounts = {};
      const reconcileErrors = [];
      for (const tbl of spec.tableList) {
        const ids = expectedIdsByTable[tbl] || [];
        const pkCols = getRulePkCols(spec.ruleMap[tbl]);
        let found = 0;
        if (pkCols.length === 1) {
          const pkCol = pkCols[0];
          for (let i = 0; i < ids.length; i += 100) {
            const chunk = ids.slice(i, i + 100);
            const ph = chunk.map(() => "?").join(", ");
            const r = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl} WHERE ${pkCol} IN (${ph})`).bind(...chunk).first();
            found += Number((r && r.cnt) || 0);
          }
        } else {
          const wherePk = pkCols.map((c) => `${c} = ?`).join(" AND ");
          for (const tup of ids) {
            const r = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl} WHERE ${wherePk}`).bind(...tup).first();
            found += Number((r && r.cnt) || 0) > 0 ? 1 : 0;
          }
        }
        actualCounts[tbl] = found;
        if (found !== ids.length) {
          reconcileErrors.push(`${tbl}: 预期 ${ids.length} 条，实测对账仅 ${found} 条`);
        }
      }
      for (const p of preservedProtections) {
        const rowNow = await env.DB
          .prepare("SELECT opt_out_status, compliance_status FROM companies WHERE id = ?")
          .bind(p.id)
          .first();
        if (!rowNow || rowNow.opt_out_status !== p.opt_out_status || rowNow.compliance_status !== p.compliance_status) {
          reconcileErrors.push(`companies[${p.id}]: 单调退订/阻断保护对账失败`);
        }
      }
      if (reconcileErrors.length) {
        throw new Error("对账不一致：" + reconcileErrors.join("；"));
      }

      const finishedAt = nowIso();
      await env.DB
        .prepare(
          `UPDATE restore_jobs
           SET status = 'completed', actual_counts_json = ?, preserved_protections_json = ?, finished_at = ?
           WHERE job_id = ?`
        )
        .bind(JSON.stringify(actualCounts), JSON.stringify(preservedProtections), finishedAt, jobId)
        .run();

      await setRestoreFreeze(env.DB, true, {
        job_id: jobId,
        status: "completed",
        snapshot_sha256: snapshotSha256,
        expectedCounts: validation.expectedCounts,
        actualCounts,
        actor: auth.actor.display_name,
        startedAt,
        finishedAt,
      });

      await writeAuditLog(
        env.DB,
        auth.actor,
        "RESTORE_BACKUP",
        "restore_job",
        jobId,
        JSON.stringify({ snapshotSha256, restoredCounts: actualCounts, preservedProtectionCount: preservedProtections.length, atomicBatch: usedAtomicBatch })
      );

      return json(
        {
          ok: true,
          jobId,
          snapshotSha256,
          atomicBatch: usedAtomicBatch,
          reconciled: true,
          restoreFrozen: true,
          restoredCounts: actualCounts,
          preservedProtections,
          nextStep: "恢复与逐 ID 对账已完成，系统已自动进入业务冻结状态（503 SYSTEM_RESTORE_FROZEN），须立即执行「恢复后安全重核验」以复核权限、退订与会话并解除冻结！",
        },
        200,
        cors
      );
    } catch (err) {
      const errMsg = String((err && err.message) || err || "Restore execution failed").slice(0, 400);
      if (usedAtomicBatch) {
        // D1/SQLite batch transaction rolls back automatically on statement failure
        rolledBack = true;
      } else if (preFallbackSnapshots.length) {
        // Compensating rollback in reverse order for non-batch adapters
        let allRestored = true;
        for (let i = preFallbackSnapshots.length - 1; i >= 0; i--) {
          const snap = preFallbackSnapshots[i];
          try {
            if (!snap.prevRow) {
              const wherePk = snap.pkCols.map((c) => `${c} = ?`).join(" AND ");
              await env.DB.prepare(`DELETE FROM ${snap.tbl} WHERE ${wherePk}`).bind(...snap.pkTuple).run();
            } else {
              const allowedCols = spec.columnMap[snap.tbl];
              const cols = Object.keys(snap.prevRow).filter((c) => allowedCols && allowedCols.has(c));
              const ph = cols.map(() => "?").join(", ");
              const vals = cols.map((c) => (snap.prevRow[c] === undefined ? null : snap.prevRow[c]));
              await env.DB
                .prepare(`INSERT OR REPLACE INTO ${snap.tbl} (${cols.join(", ")}) VALUES (${ph})`)
                .bind(...vals)
                .run();
            }
          } catch {
            allRestored = false;
          }
        }
        rolledBack = allRestored;
      }

      const failedAt = nowIso();
      await env.DB
        .prepare("UPDATE restore_jobs SET status = 'failed', error_message = ?, finished_at = ? WHERE job_id = ?")
        .bind(errMsg, failedAt, jobId)
        .run();
      await setRestoreFreeze(env.DB, true, {
        job_id: jobId,
        status: "failed",
        snapshot_sha256: snapshotSha256,
        error: errMsg,
        rolledBack,
        failedAt,
      });
      await writeAuditLog(
        env.DB,
        auth.actor,
        "RESTORE_BACKUP_FAILED",
        "restore_job",
        jobId,
        JSON.stringify({ error: errMsg, rolledBack, atomicBatch: usedAtomicBatch })
      );

      return json(
        {
          ok: false,
          code: "RESTORE_FAILED_FROZEN",
          jobId,
          restoreFrozen: true,
          rolledBack,
          error: `备份恢复中途失败（已保持系统安全冻结，严禁常规重核验解冻）：${errMsg}`,
        },
        500,
        cors
      );
    }
  }

  // 8. Mandatory Post-Restore Security Re-Verification Gate (D05/R04: refuses to unfreeze after failed/incomplete restore job!)
  if (path === "/api/admin/post-restore-verify" && method === "POST") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"], allowDuringRestoreFreeze: true });
    if (!auth.ok) return auth.response;
    const body = await parseJsonBody(request, 8192);
    const totpErr = await enforceSuperAdminTotp(env, auth.actor, body, cors, { method, path });
    if (totpErr) return totpErr;

    // R04 HARD GATE: verify latest restore job & freeze metadata before allowing unfreeze!
    const latestJob = await env.DB
      .prepare(
        `SELECT job_id, status, snapshot_sha256, expected_counts_json, actual_counts_json, error_message, started_at, finished_at
         FROM restore_jobs
         ORDER BY started_at DESC, rowid DESC
         LIMIT 1`
      )
      .first();
    const freezeRow = await env.DB
      .prepare("SELECT state_value, meta_json FROM system_maintenance_state WHERE state_key = 'restore_freeze'")
      .first();
    const freezeMeta = safeJsonParse(freezeRow && freezeRow.meta_json, {});

    if (latestJob && latestJob.status !== "completed") {
      await writeAuditLog(
        env.DB,
        auth.actor,
        "POST_RESTORE_VERIFY_BLOCKED",
        "restore_job",
        latestJob.job_id,
        JSON.stringify({ status: latestJob.status, error: latestJob.error_message })
      );
      return json(
        {
          ok: false,
          code: "RESTORE_JOB_NOT_COMPLETED",
          restoreFrozen: true,
          jobId: latestJob.job_id,
          jobStatus: latestJob.status,
          error: `最近一次恢复作业（${latestJob.job_id}）状态为「${latestJob.status}」，严禁通过常规重核验解冻！请先重新导入完整有效备份或执行经核验的回滚快照，待恢复对账成功后再重核验解冻。`,
        },
        409,
        cors
      );
    }

    if (freezeMeta && (freezeMeta.status === "failed" || freezeMeta.status === "in_progress")) {
      return json(
        {
          ok: false,
          code: "RESTORE_JOB_NOT_COMPLETED",
          restoreFrozen: true,
          error: "当前恢复冻结标记仍处于失败/未完成状态，严禁常规重核验解冻！请先完成有效恢复或回滚作业。",
        },
        409,
        cors
      );
    }

    if (body.expectedJobId && (!latestJob || latestJob.job_id !== String(body.expectedJobId).trim())) {
      return json(
        {
          ok: false,
          code: "RESTORE_JOB_MISMATCH",
          restoreFrozen: true,
          error: "指定的恢复作业 ID 与数据库最新已完成作业不匹配，拒绝解冻",
        },
        409,
        cors
      );
    }
    if (body.expectedSnapshotSha256 && (!latestJob || latestJob.snapshot_sha256 !== String(body.expectedSnapshotSha256).trim())) {
      return json(
        {
          ok: false,
          code: "RESTORE_SNAPSHOT_MISMATCH",
          restoreFrozen: true,
          error: "指定的快照 SHA-256 与最新已完成恢复作业不匹配，拒绝解冻",
        },
        409,
        cors
      );
    }

    // Re-check row counts against completed restore job expectations before lifting freeze
    const countReconcile = {};
    if (latestJob && latestJob.status === "completed") {
      const spec = await resolveBackupSpec(env.DB, env);
      const expectedCounts = safeJsonParse(latestJob.expected_counts_json, {});
      for (const tbl of spec.tableList) {
        const exp = Number(expectedCounts[tbl] || 0);
        if (exp > 0) {
          const cur = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`).first();
          const actual = Number((cur && cur.cnt) || 0);
          countReconcile[tbl] = { expectedMin: exp, actual };
          if (actual < exp) {
            return json(
              {
                ok: false,
                code: "RESTORE_COUNT_RECONCILE_FAILED",
                restoreFrozen: true,
                error: `表 ${tbl} 当前行数（${actual}）低于已恢复预期（${exp}），拒绝解冻`,
              },
              409,
              cors
            );
          }
        }
      }
    }

    const now = nowIso();
    let revokedSessionsCount = 0;
    if (body.revokeOtherSessions !== false) {
      const res = await env.DB
        .prepare("UPDATE sessions SET revoked_at = ? WHERE session_id != ? AND revoked_at IS NULL")
        .bind(now, auth.sessionId)
        .run();
      revokedSessionsCount = Number((res && res.meta && res.meta.changes) || 0);
    }
    // Always revoke sessions of disabled members and clear all stale locks
    await env.DB
      .prepare("UPDATE sessions SET revoked_at = ? WHERE employee_id IN (SELECT id FROM employees WHERE status != 'active') AND revoked_at IS NULL")
      .bind(now)
      .run();
    await env.DB.prepare("DELETE FROM contact_locks WHERE expires_at <= ?").bind(now).run();

    // Reconcile any companies that have persisted unsubscribed/rejected events or opt-out flags so projection matches events 100%
    const suspectIds = await env.DB
      .prepare(
        `SELECT DISTINCT company_id AS id FROM contact_events WHERE action_outcome IN ('unsubscribed', 'rejected')
         UNION
         SELECT id FROM companies WHERE opt_out_status != 'none' OR compliance_status = 'blocked'`
      )
      .all();
    for (const r of suspectIds.results || []) {
      if (r && r.id) await recomputeCompanyDerivedState(env.DB, r.id);
    }

    const empStats = await env.DB
      .prepare("SELECT status, COUNT(*) AS cnt FROM employees GROUP BY status")
      .all();
    const disabledMemberIds = await env.DB
      .prepare("SELECT id, login_id FROM employees WHERE status = 'disabled' LIMIT 30")
      .all();
    const protectedSample = await env.DB
      .prepare("SELECT id, canonical_name, opt_out_status, compliance_status, derived_contact_status FROM companies WHERE opt_out_status != 'none' OR compliance_status = 'blocked' LIMIT 30")
      .all();
    const optOutStats = await env.DB
      .prepare("SELECT COUNT(*) AS cnt FROM companies WHERE opt_out_status != 'none'")
      .first();
    const blockedStats = await env.DB
      .prepare("SELECT COUNT(*) AS cnt FROM companies WHERE compliance_status = 'blocked'")
      .first();
    const totalCompanies = await env.DB
      .prepare("SELECT COUNT(*) AS cnt FROM companies WHERE deleted_at IS NULL AND merged_into_id IS NULL")
      .first();
    const totalEvents = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM contact_events").first();
    const totalQuotes = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM quote_records").first();
    const totalCompliance = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM compliance_order_logs").first();

    if (latestJob) {
      await env.DB
        .prepare("UPDATE restore_jobs SET verified_at = ?, verified_by = ? WHERE job_id = ?")
        .bind(now, auth.actor.display_name, latestJob.job_id)
        .run();
    }

    // Lift restore maintenance freeze ONLY after job completion gate, revocations & reconciliations succeed!
    await setRestoreFreeze(env.DB, false, {
      job_id: latestJob ? latestJob.job_id : null,
      status: "verified",
      verifiedBy: auth.actor.display_name,
      verifiedAt: now,
    });

    const report = {
      verifiedAt: now,
      jobId: latestJob ? latestJob.job_id : null,
      snapshotSha256: latestJob ? latestJob.snapshot_sha256 : null,
      restoreFreezeCleared: true,
      countReconcile,
      revokedOtherSessions: revokedSessionsCount,
      employeesByStatus: empStats.results || [],
      disabledMemberIds: (disabledMemberIds.results || []).map((e) => e.login_id),
      activeCompanies: Number((totalCompanies && totalCompanies.cnt) || 0),
      totalContactEvents: Number((totalEvents && totalEvents.cnt) || 0),
      totalQuotes: Number((totalQuotes && totalQuotes.cnt) || 0),
      totalComplianceLogs: Number((totalCompliance && totalCompliance.cnt) || 0),
      optOutProtectedCount: Number((optOutStats && optOutStats.cnt) || 0),
      complianceBlockedCount: Number((blockedStats && blockedStats.cnt) || 0),
      protectedSampleIds: (protectedSample.results || []).map((c) => ({
        id: c.id,
        opt_out_status: c.opt_out_status,
        compliance_status: c.compliance_status,
        derived_contact_status: c.derived_contact_status,
      })),
    };
    await writeAuditLog(env.DB, auth.actor, "POST_RESTORE_SECURITY_VERIFY", "database", "d1", JSON.stringify(report));
    return json({ ok: true, report }, 200, cors);
  }

  // 9. Restore Jobs Ledger (super_admin, readable even while frozen)
  if (path === "/api/admin/restore-jobs" && method === "GET") {
    const auth = await requireLegacyMainInternal(request, env, cors, { roles: ["super_admin"], allowDuringRestoreFreeze: true });
    if (!auth.ok) return auth.response;
    const rows = await env.DB
      .prepare(
        `SELECT job_id, status, actor_name, snapshot_sha256, expected_counts_json, actual_counts_json, error_message, started_at, finished_at, verified_at, verified_by
         FROM restore_jobs
         ORDER BY started_at DESC, rowid DESC
         LIMIT 20`
      )
      .all();
    return json({ ok: true, jobs: rows.results || [] }, 200, cors);
  }

  return null;
}
