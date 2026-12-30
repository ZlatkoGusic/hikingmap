-- ViaPeak — Initial Cloudflare D1 (SQLite) Schema (Phase 2, Step 7)
-- Idempotent migration compatible with PRAGMA foreign_keys = ON.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  google_sub TEXT UNIQUE,
  display_name TEXT,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'founding', 'pro')),
  plan_expires_at INTEGER,
  billing_provider TEXT CHECK (
    billing_provider IS NULL OR billing_provider IN ('polar', 'google_play', 'apple', 'manual')
  ),
  billing_customer_id TEXT,
  billing_subscription_id TEXT,
  entitlement_version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_otps (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  settings_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS markers (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  ele REAL,
  icon TEXT,
  note TEXT,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS tracks (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  format TEXT NOT NULL DEFAULT 'geojson' CHECK (format IN ('geojson', 'gpx')),
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  distance_m REAL,
  ascent_m REAL,
  duration_s INTEGER,
  started_at INTEGER,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS billing_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('polar', 'google_play', 'apple')),
  event_type TEXT NOT NULL,
  user_id TEXT,
  received_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email
  ON users(email);

CREATE INDEX IF NOT EXISTS idx_users_billing_customer
  ON users(billing_customer_id);

CREATE INDEX IF NOT EXISTS idx_auth_otps_email_exp
  ON auth_otps(email, expires_at);

CREATE INDEX IF NOT EXISTS idx_markers_user_updated
  ON markers(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_tracks_user_updated
  ON tracks(user_id, updated_at);
