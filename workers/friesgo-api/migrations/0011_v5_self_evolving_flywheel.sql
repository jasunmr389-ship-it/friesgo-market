-- FriesGo Global V5.0: Self-Evolving Social Interception Flywheel
-- Strictly additive migration (0011); NEVER modifies 0001-0010.
-- Tables:
--   1. social_seed_arms      : Dynamic Bandit-weighted YouTube/TikTok/FB-Ads queries & hashtags
--   2. social_negative_rules : Self-evolving noise shield (video title & comment block rules)
--   3. social_reply_variants : Native opening script A/B attribution & win-rate optimization
--   4. social_evolution_logs : Auditable weekly/per-run evolution ledger & CEO PushPlus report archive

CREATE TABLE IF NOT EXISTS social_seed_arms (
  arm_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  platform TEXT NOT NULL DEFAULT 'youtube',
  arm_type TEXT NOT NULL DEFAULT 'keyword',
  query_text TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en',
  country_hint TEXT NOT NULL DEFAULT 'Saudi Arabia',
  product_category TEXT NOT NULL DEFAULT 'valve_pipe',
  origin TEXT NOT NULL DEFAULT 'builtin',
  status TEXT NOT NULL DEFAULT 'active',
  runs_count INTEGER NOT NULL DEFAULT 0,
  fresh_comments INTEGER NOT NULL DEFAULT 0,
  ab_leads INTEGER NOT NULL DEFAULT 0,
  valid_leads INTEGER NOT NULL DEFAULT 0,
  claimed_leads INTEGER NOT NULL DEFAULT 0,
  noise_leads INTEGER NOT NULL DEFAULT 0,
  total_cost_usd REAL NOT NULL DEFAULT 0.0,
  bandit_score REAL NOT NULL DEFAULT 1.0,
  zero_yield_streak INTEGER NOT NULL DEFAULT 0,
  last_run_at TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sh_arms_org_plat_type_q
  ON social_seed_arms(org_id, platform, arm_type, LOWER(query_text));

CREATE INDEX IF NOT EXISTS idx_sh_arms_org_status_score
  ON social_seed_arms(org_id, platform, status, bandit_score DESC);

CREATE TABLE IF NOT EXISTS social_negative_rules (
  rule_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  scope TEXT NOT NULL DEFAULT 'both',
  pattern TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'ai_evolved',
  status TEXT NOT NULL DEFAULT 'active',
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sh_neg_org_scope_pat
  ON social_negative_rules(org_id, scope, LOWER(pattern));

CREATE INDEX IF NOT EXISTS idx_sh_neg_org_status
  ON social_negative_rules(org_id, status, hit_count DESC);

CREATE TABLE IF NOT EXISTS social_reply_variants (
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  lang TEXT NOT NULL DEFAULT 'en',
  variant_key TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  copy_clicks INTEGER NOT NULL DEFAULT 0,
  wa_clicks INTEGER NOT NULL DEFAULT 0,
  claimed_count INTEGER NOT NULL DEFAULT 0,
  replied_count INTEGER NOT NULL DEFAULT 0,
  win_score REAL NOT NULL DEFAULT 1.0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (org_id, lang, variant_key)
);

CREATE TABLE IF NOT EXISTS social_evolution_logs (
  evo_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  cycle_type TEXT NOT NULL DEFAULT 'weekly',
  promoted_json TEXT NOT NULL DEFAULT '[]',
  retired_json TEXT NOT NULL DEFAULT '[]',
  mutated_json TEXT NOT NULL DEFAULT '[]',
  discovered_watchlists_json TEXT NOT NULL DEFAULT '[]',
  negative_rules_added_json TEXT NOT NULL DEFAULT '[]',
  summary_md TEXT NOT NULL DEFAULT '',
  pushplus_sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sh_evo_org_created
  ON social_evolution_logs(org_id, created_at DESC);
