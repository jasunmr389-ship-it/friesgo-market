-- FriesGo Global V3.1 Phase 1 (Migration 0006) — Strictly Additive Collaboration, Target Lists & Structured Fact Governance
-- IMPORTANT: NEVER modify 0001–0005 migrations!
-- Adds:
--   1. Multi-type target metadata on competitor_watchlists (R14: target_type, priority_reason, owner_employee_id)
--   2. Structured certs, fact freshness & optimistic lock version on product_catalog_approvals (V21-P07 / V22-Q07; preserves old verified_certs_json/approved_specs_json!)
--   3. One-to-many support_requests + append-only support_request_events with version CAS & internal_note isolation (V21-P06)
--   4. Insert-bounded pagination & perf indexes (V21-N02 / T24)

ALTER TABLE competitor_watchlists ADD COLUMN target_type TEXT NOT NULL DEFAULT 'competitor';
ALTER TABLE competitor_watchlists ADD COLUMN priority_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE competitor_watchlists ADD COLUMN owner_employee_id TEXT NOT NULL DEFAULT '';

ALTER TABLE product_catalog_approvals ADD COLUMN cert_details_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE product_catalog_approvals ADD COLUMN fact_freshness_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE product_catalog_approvals ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  signal_id TEXT NOT NULL DEFAULT '',
  inquiry_id TEXT NOT NULL DEFAULT '',
  company_id TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL DEFAULT '',
  request_type TEXT NOT NULL DEFAULT 'tech_spec'
    CHECK (request_type IN ('tech_spec', 'quotation', 'cert_compliance', 'sample', 'delivery', 'logistics', 'other')),
  title TEXT NOT NULL,
  question TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'waiting_requester', 'answered', 'reopened', 'closed', 'cancelled')),
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  requester_id TEXT NOT NULL,
  assignee_id TEXT NOT NULL DEFAULT '',
  external_answer TEXT NOT NULL DEFAULT '',
  internal_note TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  answered_at TEXT,
  closed_at TEXT
);

CREATE TABLE IF NOT EXISTS support_request_events (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  event_type TEXT NOT NULL
    CHECK (event_type IN ('created', 'answered', 'updated', 'reassigned', 'cancelled', 'reopened', 'closed', 'linked_inquiry')),
  actor_id TEXT NOT NULL,
  from_status TEXT NOT NULL DEFAULT '',
  to_status TEXT NOT NULL DEFAULT '',
  from_assignee_id TEXT NOT NULL DEFAULT '',
  to_assignee_id TEXT NOT NULL DEFAULT '',
  public_comment TEXT NOT NULL DEFAULT '',
  internal_comment TEXT NOT NULL DEFAULT '',
  version_after INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_demand_signals_org_created_id
  ON demand_signals (org_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_watchlists_org_created_id
  ON competitor_watchlists (org_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_watchlists_org_type
  ON competitor_watchlists (org_id, target_type, status);
CREATE INDEX IF NOT EXISTS idx_support_requests_org_status
  ON support_requests (org_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_requests_org_signal
  ON support_requests (org_id, signal_id);
CREATE INDEX IF NOT EXISTS idx_support_requests_org_inquiry
  ON support_requests (org_id, inquiry_id);
CREATE INDEX IF NOT EXISTS idx_support_requests_org_assignee
  ON support_requests (org_id, assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_support_request_events_req
  ON support_request_events (org_id, request_id, created_at ASC);
