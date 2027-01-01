CREATE TABLE IF NOT EXISTS admin_access_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  otp_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_admin_access_created ON admin_access_codes(created_at, ip_hash);
CREATE TABLE IF NOT EXISTS admin_access_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_token_expiry ON admin_access_sessions(token_hash, expires_at);
