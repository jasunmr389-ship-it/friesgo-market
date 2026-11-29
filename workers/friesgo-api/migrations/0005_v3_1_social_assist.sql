-- FriesGo Global V3.1 (Part 1A) - Strictly Additive Social Media Assisted Workflow Schema
-- IMPORTANT: NEVER modify 0001-0004 (already applied in Staging & Production).
-- Adds:
--   1. competitor_watchlists: Org-isolated manual watchlist of peer/competitor accounts & pages
--   2. signal_import_batches: Persistent batch-import consistency & idempotency ledger (V31-06)
--   3. Additive columns on demand_signals: watchlist_id, content_fingerprint, observed_text, import_batch_id

CREATE TABLE IF NOT EXISTS competitor_watchlists (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  handle_or_name TEXT NOT NULL,
  profile_url TEXT NOT NULL DEFAULT '',
  product_line TEXT NOT NULL DEFAULT '',
  target_regions_json TEXT NOT NULL DEFAULT '[]',
  check_cadence_days INTEGER NOT NULL DEFAULT 3,
  last_checked_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_watchlists_org_plat_handle
  ON competitor_watchlists (org_id, platform, LOWER(handle_or_name));
CREATE INDEX IF NOT EXISTS idx_watchlists_org_status
  ON competitor_watchlists (org_id, status, updated_at);

CREATE TABLE IF NOT EXISTS signal_import_batches (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  idem_key TEXT NOT NULL DEFAULT '',
  request_sha256 TEXT NOT NULL,
  source_platform TEXT NOT NULL DEFAULT 'facebook',
  watchlist_id TEXT NOT NULL DEFAULT '',
  task_id TEXT NOT NULL DEFAULT '',
  total_count INTEGER NOT NULL DEFAULT 0,
  inserted_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  blocked_opt_out_count INTEGER NOT NULL DEFAULT 0,
  invalid_count INTEGER NOT NULL DEFAULT 0,
  collision_hint_count INTEGER NOT NULL DEFAULT 0,
  result_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_signal_import_batches_idem
  ON signal_import_batches (org_id, actor_id, idem_key)
  WHERE idem_key != '';
CREATE INDEX IF NOT EXISTS idx_signal_import_batches_org_created
  ON signal_import_batches (org_id, created_at);

ALTER TABLE demand_signals ADD COLUMN watchlist_id TEXT NOT NULL DEFAULT '';
ALTER TABLE demand_signals ADD COLUMN content_fingerprint TEXT NOT NULL DEFAULT '';
ALTER TABLE demand_signals ADD COLUMN observed_text TEXT NOT NULL DEFAULT '';
ALTER TABLE demand_signals ADD COLUMN import_batch_id TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_demand_signals_org_fingerprint
  ON demand_signals (org_id, source_platform, content_fingerprint);
CREATE INDEX IF NOT EXISTS idx_demand_signals_org_watchlist
  ON demand_signals (org_id, watchlist_id);
CREATE INDEX IF NOT EXISTS idx_demand_signals_org_batch
  ON demand_signals (org_id, import_batch_id);
