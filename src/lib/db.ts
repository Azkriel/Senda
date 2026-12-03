import * as SQLite from 'expo-sqlite';
import type { Pt } from './geo';
import { trackDistance, elevationGain } from './geo';

export const db = SQLite.openDatabaseSync('senda.db');

db.execSync(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  activity TEXT NOT NULL DEFAULT 'hiking',
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  distance_m REAL NOT NULL DEFAULT 0,
  gain_m REAL NOT NULL DEFAULT 0,
  loss_m REAL NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'recorded'
);
CREATE TABLE IF NOT EXISTS track_points (
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  ts INTEGER,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  ele REAL,
  acc REAL,
  PRIMARY KEY (track_id, seq)
);
CREATE TABLE IF NOT EXISTS waypoints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  ele REAL,
  notes TEXT,
  photo_uri TEXT,
  created_at INTEGER NOT NULL,
  visible INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT
);
PRAGMA foreign_keys = ON;
`);

// Migraciones simples: columnas nuevas en bases ya creadas.
const hasCol = (table: string, col: string) => db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`).some((c) => c.name === col);
if (!hasCol('waypoints', 'category')) db.execSync(`ALTER TABLE waypoints ADD COLUMN category TEXT NOT NULL DEFAULT 'generic'`);

export type Track = {
  id: number; name: string; activity: string; started_at: number; ended_at: number | null;
  distance_m: number; gain_m: number; loss_m: number; visible: number; source: string;
};
export type Waypoint = {
  id: number; name: string; lat: number; lon: number; ele: number | null;
  notes: string | null; photo_uri: string | null; created_at: number; visible: number; category: string;
};

// --- kv ---
export function kvGet(k: string): string | null {
  return db.getFirstSync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k)?.v ?? null;
}
export function kvSet(k: string, v: string | null) {
  if (v == null) db.runSync('DELETE FROM kv WHERE k = ?', k);
  else db.runSync('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, v);
}

// --- tracks ---
export function createTrack(name: string, startedAt: number, source = 'recorded'): number {
  return db.runSync('INSERT INTO tracks (name, started_at, source) VALUES (?, ?, ?)', name, startedAt, source).lastInsertRowId;
}

export function appendPoints(trackId: number, pts: (Pt & { acc?: number | null })[]) {
  if (!pts.length) return;
  db.withTransactionSync(() => {
    let seq = db.getFirstSync<{ m: number | null }>('SELECT MAX(seq) AS m FROM track_points WHERE track_id = ?', trackId)?.m ?? -1;
    for (const p of pts) {
      seq += 1;
      db.runSync('INSERT INTO track_points (track_id, seq, ts, lat, lon, ele, acc) VALUES (?, ?, ?, ?, ?, ?, ?)',
        trackId, seq, p.ts ?? null, p.lat, p.lon, p.ele ?? null, p.acc ?? null);
    }
  });
}

export function getPoints(trackId: number): Pt[] {
  return db.getAllSync<Pt>('SELECT lat, lon, ele, ts FROM track_points WHERE track_id = ? ORDER BY seq', trackId);
}

export function recomputeStats(trackId: number) {
  const pts = getPoints(trackId);
  const { gain, loss } = elevationGain(pts);
  db.runSync('UPDATE tracks SET distance_m = ?, gain_m = ?, loss_m = ? WHERE id = ?', trackDistance(pts), gain, loss, trackId);
}

export function finishTrack(trackId: number, endedAt: number) {
  recomputeStats(trackId);
  db.runSync('UPDATE tracks SET ended_at = ? WHERE id = ?', endedAt, trackId);
}

export function listTracks(): Track[] {
  return db.getAllSync<Track>('SELECT * FROM tracks ORDER BY started_at DESC');
}
export function getTrack(id: number): Track | null {
  return db.getFirstSync<Track>('SELECT * FROM tracks WHERE id = ?', id);
}
export function renameTrack(id: number, name: string) {
  db.runSync('UPDATE tracks SET name = ? WHERE id = ?', name, id);
}
export function setTrackVisible(id: number, visible: boolean) {
  db.runSync('UPDATE tracks SET visible = ? WHERE id = ?', visible ? 1 : 0, id);
}
export function deleteTrack(id: number) {
  db.runSync('DELETE FROM track_points WHERE track_id = ?', id);
  db.runSync('DELETE FROM tracks WHERE id = ?', id);
}

export function importTrack(name: string, pts: Pt[]): number {
  const id = createTrack(name, pts.find((p) => p.ts)?.ts ?? Date.now(), 'imported');
  appendPoints(id, pts);
  const last = [...pts].reverse().find((p) => p.ts)?.ts ?? null;
  finishTrack(id, last ?? Date.now());
  return id;
}

// --- waypoints ---
export function addWaypoint(w: { name: string; lat: number; lon: number; ele?: number | null; notes?: string | null; photo_uri?: string | null; category?: string | null }): number {
  return db.runSync('INSERT INTO waypoints (name, lat, lon, ele, notes, photo_uri, created_at, category) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    w.name, w.lat, w.lon, w.ele ?? null, w.notes ?? null, w.photo_uri ?? null, Date.now(), w.category ?? 'generic').lastInsertRowId;
}
export function listWaypoints(): Waypoint[] {
  return db.getAllSync<Waypoint>('SELECT * FROM waypoints ORDER BY created_at DESC');
}
export function updateWaypoint(id: number, f: { name?: string; notes?: string | null; photo_uri?: string | null; category?: string | null }) {
  const cur = db.getFirstSync<Waypoint>('SELECT * FROM waypoints WHERE id = ?', id);
  if (!cur) return;
  db.runSync('UPDATE waypoints SET name = ?, notes = ?, photo_uri = ?, category = ? WHERE id = ?',
    f.name ?? cur.name, f.notes !== undefined ? f.notes : cur.notes, f.photo_uri !== undefined ? f.photo_uri : cur.photo_uri, f.category ?? cur.category ?? 'generic', id);
}
export function setWaypointVisible(id: number, visible: boolean) {
  db.runSync('UPDATE waypoints SET visible = ? WHERE id = ?', visible ? 1 : 0, id);
}
export function deleteWaypoint(id: number) {
  db.runSync('DELETE FROM waypoints WHERE id = ?', id);
}

// --- contactos de emergencia ---
export type ContactRow = { id: number; name: string; phone: string; email: string | null };
export function listContacts(): ContactRow[] {
  return db.getAllSync<ContactRow>('SELECT * FROM contacts ORDER BY name');
}
export function addContact(c: { name: string; phone: string; email?: string | null }): number {
  return db.runSync('INSERT INTO contacts (name, phone, email) VALUES (?, ?, ?)', c.name, c.phone, c.email ?? null).lastInsertRowId;
}
export function updateContact(id: number, c: { name: string; phone: string; email?: string | null }) {
  db.runSync('UPDATE contacts SET name = ?, phone = ?, email = ? WHERE id = ?', c.name, c.phone, c.email ?? null, id);
}
export function deleteContact(id: number) {
  db.runSync('DELETE FROM contacts WHERE id = ?', id);
}
