-- FriesGo Global V3.2 Step 1: Zero-Waste Permanent Global Opportunity & Buyer Intelligence Warehouse
-- Purely additive migration (0007); never modifies 0001-0006.
-- Stores every single automated radar/project/design/heating/disaster lead permanently with automatic
-- multi-dimensional classification (country, region, stage/category, industrial product tags, contact richness)
-- and cross-project buyer/contractor/design-institute aggregation (repeat-winner detection).

CREATE TABLE IF NOT EXISTS intel_archive_items (
  item_uid TEXT PRIMARY KEY,
  source_key TEXT NOT NULL DEFAULT 'radar',
  cat TEXT NOT NULL DEFAULT 'news',
  cat_label TEXT NOT NULL DEFAULT '',
  country_en TEXT NOT NULL DEFAULT 'Global',
  country_cn TEXT NOT NULL DEFAULT '全球新兴市场',
  region TEXT NOT NULL DEFAULT '全球',
  product_tags TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  title_cn TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  buyer_name TEXT NOT NULL DEFAULT '',
  buyer_key TEXT NOT NULL DEFAULT '',
  buyer_role TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  has_contact INTEGER NOT NULL DEFAULT 0,
  amount TEXT NOT NULL DEFAULT '',
  item_date TEXT NOT NULL DEFAULT '',
  deadline TEXT NOT NULL DEFAULT '',
  proc_group TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  products_cn TEXT NOT NULL DEFAULT '',
  angle_cn TEXT NOT NULL DEFAULT '',
  raw_json TEXT NOT NULL DEFAULT '{}',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  seen_count INTEGER NOT NULL DEFAULT 1,
  claimed_company_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_intel_archive_country_cat_date
  ON intel_archive_items(country_en, cat, item_date DESC);

CREATE INDEX IF NOT EXISTS idx_intel_archive_cat_date
  ON intel_archive_items(cat, item_date DESC);

CREATE INDEX IF NOT EXISTS idx_intel_archive_buyer_key
  ON intel_archive_items(buyer_key);

CREATE INDEX IF NOT EXISTS idx_intel_archive_has_contact_date
  ON intel_archive_items(has_contact, item_date DESC);

CREATE INDEX IF NOT EXISTS idx_intel_archive_last_seen
  ON intel_archive_items(last_seen_at DESC);

CREATE TABLE IF NOT EXISTS intel_buyers (
  buyer_key TEXT PRIMARY KEY,
  buyer_name TEXT NOT NULL,
  buyer_role TEXT NOT NULL DEFAULT 'project_owner',
  country_en TEXT NOT NULL DEFAULT 'Global',
  country_cn TEXT NOT NULL DEFAULT '全球新兴市场',
  region TEXT NOT NULL DEFAULT '全球',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  has_contact INTEGER NOT NULL DEFAULT 0,
  product_tags TEXT NOT NULL DEFAULT '',
  project_count INTEGER NOT NULL DEFAULT 1,
  award_count INTEGER NOT NULL DEFAULT 0,
  design_count INTEGER NOT NULL DEFAULT 0,
  latest_project_uid TEXT NOT NULL DEFAULT '',
  latest_project_date TEXT NOT NULL DEFAULT '',
  latest_project_title TEXT NOT NULL DEFAULT '',
  latest_amount TEXT NOT NULL DEFAULT '',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  claimed_company_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_intel_buyers_country_cnt
  ON intel_buyers(country_en, project_count DESC, latest_project_date DESC);

CREATE INDEX IF NOT EXISTS idx_intel_buyers_awards
  ON intel_buyers(award_count DESC, project_count DESC, latest_project_date DESC);

CREATE INDEX IF NOT EXISTS idx_intel_buyers_role
  ON intel_buyers(buyer_role, project_count DESC);

CREATE INDEX IF NOT EXISTS idx_intel_buyers_contact
  ON intel_buyers(has_contact, project_count DESC);
