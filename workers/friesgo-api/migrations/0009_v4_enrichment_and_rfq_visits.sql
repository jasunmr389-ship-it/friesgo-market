-- FriesGo Global V4.0 Phase 3: Contact Waterfall Enrichment Cache & Bot-Filtered Real-Human RFQ Visit Signals
-- Purely additive migration (0009); NEVER modifies 0001-0008.

CREATE TABLE IF NOT EXISTS contact_enrich_cache (
  cache_key TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  kind TEXT NOT NULL DEFAULT 'email_verify',
  status TEXT NOT NULL DEFAULT 'unknown',
  result_json TEXT NOT NULL DEFAULT '{}',
  checked_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_enrich_cache_org_kind
  ON contact_enrich_cache(org_id, kind, checked_at DESC);

CREATE TABLE IF NOT EXISTS rfq_visit_events (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  lead_ref TEXT NOT NULL,
  rep_id TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'en',
  prod_hint TEXT NOT NULL DEFAULT '',
  country_hint TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL DEFAULT 'dwell_10s',
  max_dwell_ms INTEGER NOT NULL DEFAULT 0,
  visit_count INTEGER NOT NULL DEFAULT 1,
  clicked_whatsapp INTEGER NOT NULL DEFAULT 0,
  submitted_rfq INTEGER NOT NULL DEFAULT 0,
  ua_hash TEXT NOT NULL DEFAULT '',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rfq_visits_org_lead
  ON rfq_visit_events(org_id, lead_ref);

CREATE INDEX IF NOT EXISTS idx_rfq_visits_org_last_seen
  ON rfq_visit_events(org_id, last_seen_at DESC);
