-- FriesGo Global V4.0 Phase 2: Automated Social Media Harvest, T1/T2/T3 Scheduler, Budget Fuse & S-Tier Personal WeChat Push Ledger
-- Purely additive migration (0008); NEVER modifies 0001-0007.

CREATE TABLE IF NOT EXISTS social_harvest_leads (
  lead_uid TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  platform TEXT NOT NULL DEFAULT 'youtube',
  source_mode TEXT NOT NULL DEFAULT 'keyword_discovery',
  watchlist_handle TEXT NOT NULL DEFAULT '',
  country_en TEXT NOT NULL DEFAULT 'Global',
  country_cn TEXT NOT NULL DEFAULT '全球新兴市场',
  lang TEXT NOT NULL DEFAULT 'en',
  tier TEXT NOT NULL DEFAULT 'T1',
  product_category TEXT NOT NULL DEFAULT 'chemical_env',
  product_tags TEXT NOT NULL DEFAULT '',
  intent_grade TEXT NOT NULL DEFAULT 'B',
  intent_score INTEGER NOT NULL DEFAULT 50,
  author_name TEXT NOT NULL DEFAULT '',
  author_handle TEXT NOT NULL DEFAULT '',
  author_profile_url TEXT NOT NULL DEFAULT '',
  comment_text TEXT NOT NULL DEFAULT '',
  comment_zh TEXT NOT NULL DEFAULT '',
  post_title TEXT NOT NULL DEFAULT '',
  post_url TEXT NOT NULL DEFAULT '',
  published_at TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  contact_whatsapp TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_website TEXT NOT NULL DEFAULT '',
  has_contact INTEGER NOT NULL DEFAULT 0,
  suggested_reply TEXT NOT NULL DEFAULT '',
  feedback_status TEXT NOT NULL DEFAULT '',
  feedback_by TEXT NOT NULL DEFAULT '',
  feedback_at TEXT NOT NULL DEFAULT '',
  claimed_company_id TEXT,
  notified_s_tier INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  seen_count INTEGER NOT NULL DEFAULT 1,
  raw_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_sh_leads_org_grade_seen
  ON social_harvest_leads(org_id, intent_grade, first_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_sh_leads_org_plat_seen
  ON social_harvest_leads(org_id, platform, first_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_sh_leads_org_country_grade
  ON social_harvest_leads(org_id, country_en, intent_grade, first_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_sh_leads_org_contact
  ON social_harvest_leads(org_id, has_contact, intent_grade, first_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_sh_leads_org_feedback
  ON social_harvest_leads(org_id, feedback_status, platform);

CREATE TABLE IF NOT EXISTS social_harvest_config (
  org_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  t1_countries_json TEXT NOT NULL DEFAULT '[]',
  t2_countries_json TEXT NOT NULL DEFAULT '[]',
  enabled_platforms_json TEXT NOT NULL DEFAULT '["youtube","tiktok","facebook","instagram"]',
  monthly_apify_budget_usd REAL NOT NULL DEFAULT 15.0,
  daily_max_comments INTEGER NOT NULL DEFAULT 600,
  pushplus_s_tier_enabled INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS social_harvest_watchlists (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  platform TEXT NOT NULL DEFAULT 'youtube',
  handle_or_name TEXT NOT NULL,
  profile_url TEXT NOT NULL,
  country_hint TEXT NOT NULL DEFAULT '',
  product_category TEXT NOT NULL DEFAULT '',
  tier TEXT NOT NULL DEFAULT 'T1',
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT NOT NULL DEFAULT '',
  last_harvested_at TEXT NOT NULL DEFAULT '',
  total_leads_found INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sh_watchlists_org_plat_url
  ON social_harvest_watchlists(org_id, platform, LOWER(profile_url));

CREATE INDEX IF NOT EXISTS idx_sh_watchlists_org_status
  ON social_harvest_watchlists(org_id, status, tier);

CREATE TABLE IF NOT EXISTS social_harvest_runs (
  run_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  ym TEXT NOT NULL,
  trigger_source TEXT NOT NULL DEFAULT 'cron',
  tier_scope TEXT NOT NULL DEFAULT 'T1',
  platforms_json TEXT NOT NULL DEFAULT '[]',
  scanned_comments INTEGER NOT NULL DEFAULT 0,
  inserted_a INTEGER NOT NULL DEFAULT 0,
  inserted_b INTEGER NOT NULL DEFAULT 0,
  inserted_c INTEGER NOT NULL DEFAULT 0,
  skipped_dup INTEGER NOT NULL DEFAULT 0,
  skipped_opt_out INTEGER NOT NULL DEFAULT 0,
  s_tier_notified INTEGER NOT NULL DEFAULT 0,
  est_apify_usd REAL NOT NULL DEFAULT 0.0,
  budget_fused INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok',
  error_summary TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sh_runs_org_ym
  ON social_harvest_runs(org_id, ym, started_at DESC);
