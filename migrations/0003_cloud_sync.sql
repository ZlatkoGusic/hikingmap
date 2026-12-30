-- ViaPeak — Offline-First Cloud Sync Schema (Phase 2, Step 9 — hike-v179)
-- Applies cleanly on top of migrations/0001_init.sql and migrations/0002_auth_sessions.sql.
-- Never drops or recreates existing tables; uses only SQLite/D1-valid ALTER TABLE statements.
-- Timestamps are stored as Unix epoch milliseconds (INTEGER).

ALTER TABLE markers ADD COLUMN server_updated_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE markers ADD COLUMN meta_json TEXT;

ALTER TABLE tracks ADD COLUMN server_updated_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tracks ADD COLUMN content_hash TEXT;
ALTER TABLE tracks ADD COLUMN meta_json TEXT;

CREATE TABLE IF NOT EXISTS routes (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  size_bytes INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  distance_m REAL,
  ascent_m REAL,
  est_ms INTEGER,
  profile TEXT,
  meta_json TEXT,
  updated_at INTEGER NOT NULL,
  server_updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_markers_user_server_updated
  ON markers(user_id, server_updated_at);

CREATE INDEX IF NOT EXISTS idx_routes_user_server_updated
  ON routes(user_id, server_updated_at);

CREATE INDEX IF NOT EXISTS idx_tracks_user_server_updated
  ON tracks(user_id, server_updated_at);
