CREATE TABLE IF NOT EXISTS waitlist_signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  ip_hash TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed', 'deleted'))
);
CREATE INDEX IF NOT EXISTS idx_waitlist_ip_created ON waitlist_signups (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_waitlist_status_created ON waitlist_signups (status, created_at);
