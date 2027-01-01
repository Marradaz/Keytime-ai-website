CREATE TABLE IF NOT EXISTS referral_access_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email_hash TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_referral_access_email_created
ON referral_access_codes(email_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_referral_access_ip_created
ON referral_access_codes(ip_hash, created_at);

CREATE TABLE IF NOT EXISTS referral_access_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  signup_id INTEGER NOT NULL,
  email_hash TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY(signup_id) REFERENCES waitlist_signups(id)
);
CREATE INDEX IF NOT EXISTS idx_referral_sessions_token_expiry
ON referral_access_sessions(token_hash, expires_at);
