-- FriesGo Global V3.1 Phase 0: Dedicated Isolated OPS_DB Schema (V21-P05, V22-Q01..Q06)
-- Physically isolated from business D1 (friesgo-pool-*) so business DB restores NEVER roll back sent morning briefs.
-- All release targets, editions, deliveries, token caches, and alert dedupe keys are scoped by (env, ops_generation).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ops_release_targets (
  release_seq INTEGER PRIMARY KEY AUTOINCREMENT,
  env TEXT NOT NULL,
  ops_generation TEXT NOT NULL DEFAULT 'gen1',
  commit_sha TEXT NOT NULL,
  source_committed_at TEXT NOT NULL,
  target_rank INTEGER NOT NULL DEFAULT 0,
  artifact_sha256 TEXT NOT NULL DEFAULT '',
  radar_content_sha256 TEXT NOT NULL DEFAULT '',
  radar_feed_sha256 TEXT NOT NULL DEFAULT '',
  radar_feed_js_sha256 TEXT NOT NULL DEFAULT '',
  index_html_sha256 TEXT NOT NULL DEFAULT '',
  workflow_name TEXT NOT NULL DEFAULT '',
  run_id TEXT NOT NULL DEFAULT '',
  run_attempt INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'registered'
    CHECK (status IN ('registered', 'verified_candidate', 'deployed_verified', 'failed', 'superseded')),
  superseded_by_seq INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deployed_at TEXT,
  UNIQUE(env, ops_generation, commit_sha)
);

CREATE INDEX IF NOT EXISTS idx_ops_releases_env_gen_rank
  ON ops_release_targets(env, ops_generation, status, target_rank DESC, source_committed_at DESC, release_seq DESC);

-- Composite PK (edition_id, edition_revision) preserves immutable historical revisions (V22-Q02).
CREATE TABLE IF NOT EXISTS ops_radar_editions (
  edition_id TEXT NOT NULL,
  edition_revision INTEGER NOT NULL DEFAULT 1,
  env TEXT NOT NULL,
  ops_generation TEXT NOT NULL DEFAULT 'gen1',
  business_date TEXT NOT NULL,
  slot TEXT NOT NULL DEFAULT 'morning_0725',
  release_seq INTEGER NOT NULL DEFAULT 0,
  commit_sha TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  radar_feed_sha256 TEXT NOT NULL DEFAULT '',
  radar_feed_js_sha256 TEXT NOT NULL DEFAULT '',
  index_html_sha256 TEXT NOT NULL DEFAULT '',
  frozen_payload_json TEXT NOT NULL,
  recipient_set_version TEXT NOT NULL DEFAULT '',
  recipient_set_hash TEXT NOT NULL DEFAULT '',
  recipient_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'prepared'
    CHECK (status IN ('prepared', 'published_verified', 'frozen_sending', 'sent_all_accepted', 'partial_failed', 'unknown_hold', 'aborted_cutoff', 'superseded')),
  resend_reason TEXT NOT NULL DEFAULT '',
  prepared_at TEXT NOT NULL,
  frozen_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (edition_id, edition_revision)
);

CREATE INDEX IF NOT EXISTS idx_ops_editions_env_date
  ON ops_radar_editions(env, ops_generation, business_date, slot, edition_revision DESC);

-- Frozen per-recipient delivery rows bound to exact (edition_id, edition_revision) with two-phase CAS leases (V22-Q02, V22-Q03).
CREATE TABLE IF NOT EXISTS ops_notify_deliveries (
  id TEXT PRIMARY KEY,
  edition_id TEXT NOT NULL,
  edition_revision INTEGER NOT NULL,
  env TEXT NOT NULL,
  ops_generation TEXT NOT NULL DEFAULT 'gen1',
  business_date TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'wechat_template',
  recipient_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'claimed', 'dispatching', 'accepted', 'failed', 'permanent_failed', 'unknown', 'suppressed_revoked')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  current_attempt_id TEXT NOT NULL DEFAULT '',
  lease_epoch INTEGER NOT NULL DEFAULT 0,
  lease_owner TEXT NOT NULL DEFAULT '',
  lease_expires_at TEXT,
  dispatch_started_at TEXT,
  next_retry_at TEXT,
  last_error_class TEXT NOT NULL DEFAULT ''
    CHECK (last_error_class IN ('', 'retryable_transient', 'permanent_rejected', 'config_error', 'unknown_ambiguous')),
  last_errcode INTEGER,
  last_error TEXT NOT NULL DEFAULT '',
  provider_msgid TEXT NOT NULL DEFAULT '',
  delivery_claim TEXT NOT NULL DEFAULT 'pending',
  reconciled_by TEXT NOT NULL DEFAULT '',
  reconciled_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(edition_id, edition_revision, channel, recipient_hash),
  FOREIGN KEY (edition_id, edition_revision) REFERENCES ops_radar_editions(edition_id, edition_revision)
);

CREATE INDEX IF NOT EXISTS idx_ops_deliveries_edition_status
  ON ops_notify_deliveries(edition_id, edition_revision, status, next_retry_at);

CREATE INDEX IF NOT EXISTS idx_ops_deliveries_lease
  ON ops_notify_deliveries(status, lease_expires_at);

-- Immutable append-only attempt audit trail.
CREATE TABLE IF NOT EXISTS ops_notify_attempts (
  attempt_id TEXT PRIMARY KEY,
  delivery_id TEXT NOT NULL,
  edition_id TEXT NOT NULL,
  edition_revision INTEGER NOT NULL,
  env TEXT NOT NULL,
  ops_generation TEXT NOT NULL DEFAULT 'gen1',
  lease_epoch INTEGER NOT NULL,
  lease_owner TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  outcome TEXT NOT NULL DEFAULT 'in_flight',
  error_class TEXT NOT NULL DEFAULT '',
  errcode INTEGER,
  errmsg TEXT NOT NULL DEFAULT '',
  provider_msgid TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (delivery_id) REFERENCES ops_notify_deliveries(id)
);

CREATE INDEX IF NOT EXISTS idx_ops_attempts_delivery
  ON ops_notify_attempts(delivery_id, started_at DESC);

-- Managed WeChat access_token cache & refresh lock (V22-Q04).
CREATE TABLE IF NOT EXISTS ops_wx_token_cache (
  cache_key TEXT PRIMARY KEY,
  access_token TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  refresh_lock_owner TEXT NOT NULL DEFAULT '',
  refresh_lock_until TEXT,
  updated_at TEXT NOT NULL
);

-- Alert deduplication ledger (R36).
CREATE TABLE IF NOT EXISTS ops_alert_dedupe (
  alert_key TEXT PRIMARY KEY,
  env TEXT NOT NULL,
  state_code TEXT NOT NULL,
  last_sent_at TEXT NOT NULL,
  send_count INTEGER NOT NULL DEFAULT 1,
  last_payload TEXT NOT NULL DEFAULT ''
);

-- Internal OPS API & Worker audit trail (V21-P02).
CREATE TABLE IF NOT EXISTS ops_audit_logs (
  id TEXT PRIMARY KEY,
  env TEXT NOT NULL,
  ops_generation TEXT NOT NULL DEFAULT 'gen1',
  actor TEXT NOT NULL,
  request_id TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ops_audit_env_created
  ON ops_audit_logs(env, created_at DESC);
