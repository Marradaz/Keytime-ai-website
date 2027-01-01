ALTER TABLE waitlist_signups ADD COLUMN referral_code TEXT;
ALTER TABLE waitlist_signups ADD COLUMN referred_by TEXT;

UPDATE waitlist_signups
SET referral_code = 'KT-' || upper(hex(randomblob(5)))
WHERE referral_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_referral_code
ON waitlist_signups (referral_code);

CREATE INDEX IF NOT EXISTS idx_waitlist_referred_by
ON waitlist_signups (referred_by);

CREATE TABLE IF NOT EXISTS waitlist_referral_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referral_code TEXT NOT NULL,
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (referral_code) REFERENCES waitlist_signups(referral_code)
);

CREATE INDEX IF NOT EXISTS idx_referral_visits_code_created
ON waitlist_referral_visits (referral_code, created_at);
