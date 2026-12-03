// Cálculos geográficos puros (sin dependencias de React Native) para poder testearlos en Node.

export type Pt = { lat: number; lon: number; ele?: number | null; ts?: number | null };
export type Bounds = [west: number, south: number, east: number, north: number];

const R = 6371008.8; // radio medio de la Tierra (m)
const rad = (d: number) => (d * Math.PI) / 180;

export function haversine(a: Pt, b: Pt): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function trackDistance(pts: Pt[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]);
  return d;
}

/**
 * Desnivel positivo/negativo con umbral de histéresis: la altitud GPS es ruidosa
 * y sumar cada subida de 1 m infla el resultado. Solo se acumula cuando el cambio
 * respecto del último punto de referencia supera `threshold` metros.
 */
export function elevationGain(pts: Pt[], threshold = 4): { gain: number; loss: number } {
  let gain = 0;
  let loss = 0;
  let ref: number | null = null;
  for (const p of pts) {
    if (p.ele == null || Number.isNaN(p.ele)) continue;
    if (ref == null) {
      ref = p.ele;
      continue;
    }
    const diff = p.ele - ref;
    if (diff >= threshold) {
      gain += diff;
      ref = p.ele;
    } else if (diff <= -threshold) {
      loss -= diff;
      ref = p.ele;
    }
  }
  return { gain, loss };
}

export function boundsOf(pts: Pt[]): Bounds | null {
  if (!pts.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of pts) {
    w = Math.min(w, p.lon); e = Math.max(e, p.lon);
    s = Math.min(s, p.lat); n = Math.max(n, p.lat);
  }
  return [w, s, e, n];
}

// --- Tiles (para estimar el tamaño de una descarga offline) ---
export function lonToTileX(lon: number, z: number) {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}
export function latToTileY(lat: number, z: number) {
  const l = rad(Math.max(-85.0511, Math.min(85.0511, lat)));
  return Math.floor(((1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2) * 2 ** z);
}
export function countTiles(b: Bounds, minZ: number, maxZ: number): number {
  let total = 0;
  for (let z = minZ; z <= maxZ; z++) {
    const x = Math.abs(lonToTileX(b[2], z) - lonToTileX(b[0], z)) + 1;
    const y = Math.abs(latToTileY(b[1], z) - latToTileY(b[3], z)) + 1;
    total += x * y;
  }
  return total;
}
/** Zoom máximo que cabe dentro de un límite de tiles (p. ej. 3.000 de OpenFreeMap). */
export function maxZoomWithin(b: Bounds, minZ: number, cap: number, hardMax = 16): number {
  let best = minZ - 1;
  for (let z = minZ; z <= hardMax; z++) {
    if (countTiles(b, minZ, z) <= cap) best = z;
    else break;
  }
  return best;
}

// --- Formato ---
export function fmtDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`;
}
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
export function fmtCoord(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}
