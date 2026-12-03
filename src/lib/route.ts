// Seguir una ruta: dónde estoy sobre ella, cuánto falta, perfil de elevación y
// alerta de fuera de ruta. Lógica pura, probada en Node.
import { elevationGain, haversine, type Pt } from './geo';

export type RouteIndex = {
  pts: Pt[];
  cum: number[]; // distancia acumulada en cada vértice (m)
  total: number;
};

export function indexRoute(pts: Pt[]): RouteIndex {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
  return { pts, cum, total: cum[cum.length - 1] ?? 0 };
}

// Proyección local equirectangular, con la misma esfera que haversine().
const M_PER_DEG = (6371008.8 * Math.PI) / 180;
function toXY(p: Pt, lat0: number): [number, number] {
  const k = Math.cos((lat0 * Math.PI) / 180);
  return [p.lon * M_PER_DEG * k, p.lat * M_PER_DEG];
}

export type RouteProgress = {
  along: number; // m recorridos sobre la ruta
  remaining: number; // m que faltan
  offRoute: number; // distancia perpendicular a la ruta (m)
  segment: number; // índice del segmento más cercano
  elevation: number | null; // altura interpolada en ese punto
  gainRemaining: number; // desnivel positivo que queda
};

/**
 * Busca el segmento más cercano. `hint` (último segmento conocido) prioriza la
 * zona actual para que en rutas de ida y vuelta no salte al otro tramo.
 */
export function progressOn(route: RouteIndex, p: Pt, hint: number | null = null): RouteProgress | null {
  const n = route.pts.length;
  if (n < 2) return null;
  const P = toXY(p, p.lat);
  let best = { d: Infinity, score: Infinity, seg: 0, t: 0 };
  const scan = (from: number, to: number) => {
    for (let i = Math.max(0, from); i < Math.min(n - 1, to); i++) {
      const A = toXY(route.pts[i], p.lat);
      const B = toXY(route.pts[i + 1], p.lat);
      const vx = B[0] - A[0], vy = B[1] - A[1];
      const L2 = vx * vx + vy * vy;
      const t = L2 ? Math.max(0, Math.min(1, ((P[0] - A[0]) * vx + (P[1] - A[1]) * vy) / L2)) : 0;
      const dx = A[0] + vx * t - P[0], dy = A[1] + vy * t - P[1];
      const d = Math.hypot(dx, dy);
      // Pequeña penalización por alejarse del último tramo conocido: en rutas de
      // ida y vuelta, ante un empate gana el tramo en que ya ibas.
      const score = d + (hint != null ? Math.abs(i - hint) * 0.2 : 0);
      if (score < best.score) best = { d, score, seg: i, t };
    }
  };
  if (hint != null) scan(hint - 30, hint + 60);
  if (hint == null || best.d > 60) scan(0, n - 1);

  const segLen = route.cum[best.seg + 1] - route.cum[best.seg];
  const along = route.cum[best.seg] + segLen * best.t;
  const a = route.pts[best.seg], b = route.pts[best.seg + 1];
  const elevation = a.ele != null && b.ele != null ? a.ele + (b.ele - a.ele) * best.t : a.ele ?? b.ele ?? null;
  const ahead = [{ ...a, ele: elevation }, ...route.pts.slice(best.seg + 1)];
  return {
    along,
    remaining: Math.max(0, route.total - along),
    offRoute: best.d,
    segment: best.seg,
    elevation,
    gainRemaining: elevationGain(ahead).gain,
  };
}

/** Perfil remuestreado en `bins` columnas (para dibujarlo como barras). */
export function profile(route: RouteIndex, bins = 48): { min: number; max: number; values: (number | null)[] } {
  const values: (number | null)[] = [];
  let j = 0;
  for (let k = 0; k < bins; k++) {
    const target = (route.total * k) / (bins - 1);
    while (j < route.cum.length - 2 && route.cum[j + 1] < target) j++;
    const a = route.pts[j], b = route.pts[j + 1] ?? a;
    const span = route.cum[j + 1] - route.cum[j] || 1;
    const t = Math.max(0, Math.min(1, (target - route.cum[j]) / span));
    values.push(a.ele != null && b.ele != null ? a.ele + (b.ele - a.ele) * t : a.ele ?? null);
  }
  const known = values.filter((v): v is number => v != null);
  return { min: known.length ? Math.min(...known) : 0, max: known.length ? Math.max(...known) : 1, values };
}

export const OFF_ROUTE_M = 40;
