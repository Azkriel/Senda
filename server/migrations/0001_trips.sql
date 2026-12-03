-- Salidas de Senda (Cloudflare D1, SQLite). Fechas en texto ISO 8601 UTC (toISOString),
-- así se comparan bien como texto. Solo el Worker lee y escribe.
CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  notes TEXT,
  return_by TEXT NOT NULL,
  grace_min INTEGER NOT NULL DEFAULT 60 CHECK (grace_min BETWEEN 0 AND 1440),
  contacts TEXT NOT NULL DEFAULT '[]',
  share_token TEXT NOT NULL UNIQUE,
  owner_secret_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  started_at TEXT NOT NULL,
  closed_at TEXT,
  alerted_at TEXT,
  battery_alerted_at TEXT,
  share_base TEXT, -- origen del Worker al crear la salida, para armar el link desde el cron
  last_lat REAL, last_lon REAL, last_ele REAL, last_acc REAL, last_at TEXT, last_battery REAL
);
CREATE INDEX IF NOT EXISTS trips_overdue_idx ON trips (status, alerted_at, return_by);

CREATE TABLE IF NOT EXISTS trip_positions (
  trip_id TEXT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS trip_positions_trip_idx ON trip_positions (trip_id, at);
