-- FriesGo Global V6.0: Unified Customer Pool Metadata, 5-Gate QC, 3-Class Peer Filter,
-- Programmatic Domain + Phone-Last9 Deduplication, S/A/B/C Grading & Plan-B Awakening Pool.
-- Designed as a 1:1 extension table (`company_pool_meta`) for zero-regression compatibility with V1..V11 schemas.

CREATE TABLE IF NOT EXISTS company_pool_meta (
  company_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  source_channel TEXT NOT NULL DEFAULT 'manual',
  source_ref_id TEXT NOT NULL DEFAULT '',
  product_line TEXT NOT NULL DEFAULT 'all',
  tier_grade TEXT NOT NULL DEFAULT 'B' CHECK(tier_grade IN ('S','A','B','C')),
  peer_class TEXT NOT NULL DEFAULT 'buyer' CHECK(peer_class IN ('buyer','direct_peer','potential_partner','suspect_peer')),
  import_capability TEXT NOT NULL DEFAULT 'unverified' CHECK(import_capability IN ('verified_importer','wholesale_chain','project_contractor','retail_single','unverified')),
  russia_reexport_risk TEXT NOT NULL DEFAULT 'clear' CHECK(russia_reexport_risk IN ('clear','suspect','blocked')),
  phone_last9 TEXT NOT NULL DEFAULT '',
  evidence_url TEXT NOT NULL DEFAULT '',
  plan_b_wake_at TEXT NOT NULL DEFAULT '',
  triage_reason TEXT NOT NULL DEFAULT '',
  triage_updated_by TEXT NOT NULL DEFAULT '',
  triage_updated_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cpm_org_tier ON company_pool_meta(org_id, tier_grade, peer_class);
CREATE INDEX IF NOT EXISTS idx_cpm_phone9 ON company_pool_meta(org_id, phone_last9);
CREATE INDEX IF NOT EXISTS idx_cpm_source_ref ON company_pool_meta(org_id, source_channel, source_ref_id);
CREATE INDEX IF NOT EXISTS idx_cpm_planb ON company_pool_meta(org_id, plan_b_wake_at);
