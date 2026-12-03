// Plan de descarga sin conexión para una ruta: en vez de un rectángulo enorme que cubre
// todo el recorrido (que obligaría a bajar el zoom), se arma un "corredor" de rectángulos
// pequeños a lo largo del track, cada uno dentro del límite de tiles del proveedor.
// Lógica pura, testeable en Node.
import { countTiles, type Bounds } from './geo';
import type { Pt } from './geo';

const M_PER_DEG_LAT = 111_320;

/** Agranda un rectángulo `m` metros por lado. */
export function bufferBounds([w, s, e, n]: Bounds, m: number): Bounds {
  const dLat = m / M_PER_DEG_LAT;
  const midLat = ((s + n) / 2) * (Math.PI / 180);
  const dLon = m / (M_PER_DEG_LAT * Math.max(0.2, Math.cos(midLat)));
  return [w - dLon, s - dLat, e + dLon, n + dLat];
}

export type RoutePlan = { boxes: Bounds[]; tiles: number; maxZoom: number; truncated: boolean };

/**
 * Corta la ruta en tramos cuyo rectángulo (con `bufferM` de margen) no supere `cap` tiles
 * entre `minZoom` y `maxZoom`. Si la ruta necesitaría más de `maxPacks` tramos, baja un nivel
 * de zoom y vuelve a probar (hasta `minUsefulZoom`).
 */
export function planRouteCorridor(
  pts: Pt[],
  opts: { minZoom: number; maxZoom: number; cap: number; bufferM?: number; maxPacks?: number; minUsefulZoom?: number },
): RoutePlan | null {
  const { minZoom, cap, bufferM = 500, maxPacks = 12, minUsefulZoom = 13 } = opts;
  if (pts.length === 0) return null;
  // Reducir puntos: con un punto cada ~50 m alcanza para el corredor.
  const thin: Pt[] = [pts[0]];
  for (const p of pts) {
    const q = thin[thin.length - 1];
    if (Math.abs(p.lat - q.lat) + Math.abs(p.lon - q.lon) > 0.0004) thin.push(p);
  }
  if (thin[thin.length - 1] !== pts[pts.length - 1]) thin.push(pts[pts.length - 1]);

  for (let maxZoom = opts.maxZoom; maxZoom >= minUsefulZoom; maxZoom--) {
    const boxes: Bounds[] = [];
    let box: Bounds | null = null;
    let ok = true;
    for (const p of thin) {
      const next: Bounds = box ? [Math.min(box[0], p.lon), Math.min(box[1], p.lat), Math.max(box[2], p.lon), Math.max(box[3], p.lat)] : [p.lon, p.lat, p.lon, p.lat];
      if (box && countTiles(bufferBounds(next, bufferM), minZoom, maxZoom) > cap) {
        boxes.push(bufferBounds(box, bufferM));
        // El tramo siguiente empieza en el último punto del anterior (sin huecos).
        const last: Bounds = [box[2], box[3], box[2], box[3]];
        box = [Math.min(last[0], p.lon), Math.min(last[1], p.lat), Math.max(last[0], p.lon), Math.max(last[1], p.lat)];
        if (countTiles(bufferBounds(box, bufferM), minZoom, maxZoom) > cap) box = [p.lon, p.lat, p.lon, p.lat];
      } else box = next;
      if (boxes.length > maxPacks) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    if (box) boxes.push(bufferBounds(box, bufferM));
    if (boxes.length > maxPacks) continue;
    const tiles = boxes.reduce((a, b) => a + countTiles(b, minZoom, maxZoom), 0);
    return { boxes, tiles, maxZoom, truncated: maxZoom < opts.maxZoom };
  }
  return null;
}

/** Busca por nombre sin importar mayúsculas, tildes ni signos ("c° quinquilil" ~ "quinquilil"). */
export function normalizeName(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();
}
export function matchesName(name: string, query: string): boolean {
  const q = normalizeName(query);
  if (!q) return true;
  const n = normalizeName(name);
  return q.split(' ').every((w) => n.includes(w));
}
