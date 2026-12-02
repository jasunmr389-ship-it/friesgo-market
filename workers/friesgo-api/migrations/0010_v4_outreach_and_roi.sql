-- FriesGo Global V4.0 Phase 4: Optional Secondary-Domain HTTP Outreach Ledger & Multi-Channel ROI Tracking
-- Purely additive migration (0010); NEVER modifies 0001-0009.

CREATE TABLE IF NOT EXISTS outreach_sends (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL DEFAULT 'org_friesgo_main',
  sender_user_id TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'resend',
  provider_msg_id TEXT NOT NULL DEFAULT '',
  from_email TEXT NOT NULL DEFAULT '',
  from_domain TEXT NOT NULL DEFAULT '',
  to_email TEXT NOT NULL,
  to_domain TEXT NOT NULL DEFAULT '',
  country_en TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'en',
  product_category TEXT NOT NULL DEFAULT '',
  lead_ref TEXT NOT NULL DEFAULT '',
  company_name TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'sent',
  open_count INTEGER NOT NULL DEFAULT 0,
  click_count INTEGER NOT NULL DEFAULT 0,
  bounce_reason TEXT NOT NULL DEFAULT '',
  sent_ymd TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  last_event_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_outreach_sends_org_ymd
  ON outreach_sends(org_id, sent_ymd, provider);

CREATE INDEX IF NOT EXISTS idx_outreach_sends_provider_msg
  ON outreach_sends(provider, provider_msg_id);

CREATE INDEX IF NOT EXISTS idx_outreach_sends_org_to_status
  ON outreach_sends(org_id, LOWER(to_email), status);

CREATE INDEX IF NOT EXISTS idx_outreach_sends_org_lang_country
  ON outreach_sends(org_id, lang, country_en, sent_at DESC);
