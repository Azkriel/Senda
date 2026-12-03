// Perfil de elevación con pendiente real, consulta al deslizar y mini dibujo del recorrido.
// Lógica pura, probada en Node (tests/profile.test.ts).
import type { Pt } from './geo';
import type { RouteIndex } from './route';

export type GradeClass = 'easy' | 'moderate' | 'steep' | 'extreme';
/** Pendiente absoluta (subiendo o bajando): <10 % fácil, 10–20 % moderada, 20–30 % fuerte, >30 % muy fuerte. */
export function gradeClass(grade: number): GradeClass {
  const g = Math.abs(grade);
  return g < 0.1 ? 'easy' : g < 0.2 ? 'moderate' : g < 0.3 ? 'steep' : 'extreme';
}
export const GRADE_LABEL: Record<GradeClass, string> = { easy: '< 10 %', moderate: '10–20 %', steep: '20–30 %', extreme: '> 30 %' };

export type ProfilePoint = { d: number; ele: number };
export type ProfileSeg = { d0: number; d1: number; e0: number; e1: number; grade: number; cls: GradeClass };
export type Profile = { pts: ProfilePoint[]; segs: ProfileSeg[]; total: number; min: number; max: number };

/**
 * Remuestrea la ruta cada `step` metros (mínimo 30 m, para que el ruido del GPS no invente
 * pendientes) y calcula la pendiente de cada tramo. Devuelve null si no hay alturas.
 */
export function buildProfile(route: RouteIndex, targetPoints = 120): Profile | null {
  const { pts, cum, total } = route;
  if (pts.length < 2 || total <= 0 || pts.every((p) => p.ele == null)) return null;
  // Rellenar alturas faltantes con la última conocida
  let last = pts.find((p) => p.ele != null)!.ele!;
  const raw = pts.map((p) => (p.ele != null ? (last = p.ele) : last));

  // 1) Remuestrear a intervalos parejos y finos.
  const fine = Math.max(5, total / 4000);
  const grid: number[] = [];
  let j = 0;
  for (let i = 0; ; i++) {
    const d = Math.min(i * fine, total);
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const span = cum[j + 1] - cum[j] || 1;
    const t = Math.max(0, Math.min(1, (d - cum[j]) / span));
    grid.push(raw[j] + (raw[j + 1] - raw[j]) * t);
    if (d >= total) break;
  }
  // 2) Suavizar ±50 m: la altitud del GPS oscila varios metros y, sin esto, tramos cortos
  //    mostrarían pendientes de 20–30 % que no existen.
  const smooth = movingAverage(grid, Math.max(1, Math.round(50 / fine)));
  // 3) Bajar a tramos de al menos 30 m para el dibujo y la pendiente.
  const every = Math.max(1, Math.round(Math.max(30, total / targetPoints) / fine));
  const out: ProfilePoint[] = [];
  for (let i = 0; i < smooth.length; i += every) out.push({ d: Math.min(i * fine, total), ele: smooth[i] });
  if (out[out.length - 1].d < total) out.push({ d: total, ele: smooth[smooth.length - 1] });
  // El último tramo puede quedar corto: se une al anterior para que mida al menos 30 m.
  if (out.length >= 3 && out[out.length - 1].d - out[out.length - 2].d < 30) out.splice(out.length - 2, 1);

  const segs: ProfileSeg[] = [];
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i];
    const grade = b.d > a.d ? (b.ele - a.ele) / (b.d - a.d) : 0;
    segs.push({ d0: a.d, d1: b.d, e0: a.ele, e1: b.ele, grade, cls: gradeClass(grade) });
  }
  const es = out.map((p) => p.ele);
  return { pts: out, segs, total, min: Math.min(...es), max: Math.max(...es) };
}

/** Promedio móvil centrado de ±k muestras. Cerca de los bordes la ventana se achica pero
 *  sigue centrada: así no aplana la pendiente al inicio ni al final del recorrido. */
export function movingAverage(v: number[], k: number): number[] {
  const pre = [0];
  for (const x of v) pre.push(pre[pre.length - 1] + x);
  return v.map((_, i) => {
    const w = Math.min(k, i, v.length - 1 - i);
    return (pre[i + w + 1] - pre[i - w]) / (2 * w + 1);
  });
}

/** Distancia, altura y pendiente en una fracción del recorrido (0–1), para el dedo sobre el perfil. */
export function sampleAt(p: Profile, frac: number): { d: number; ele: number; grade: number } {
  const d = Math.max(0, Math.min(1, frac)) * p.total;
  const s = p.segs.find((x) => d <= x.d1) ?? p.segs[p.segs.length - 1];
  const t = s.d1 > s.d0 ? (d - s.d0) / (s.d1 - s.d0) : 0;
  return { d, ele: s.e0 + (s.e1 - s.e0) * t, grade: s.grade };
}

/** Une tramos consecutivos de la misma clase (menos elementos SVG que dibujar). */
export function runs(p: Profile): { cls: GradeClass; from: number; to: number }[] {
  const out: { cls: GradeClass; from: number; to: number }[] = [];
  p.segs.forEach((s, i) => {
    const lastRun = out[out.length - 1];
    if (lastRun && lastRun.cls === s.cls) lastRun.to = i + 1;
    else out.push({ cls: s.cls, from: i, to: i + 1 });
  });
  return out;
}

/**
 * Tiempo estimado con la regla de Naismith (5 km/h + 1 h por cada 600 m de subida).
 * Es una referencia general, no un tiempo garantizado: el terreno, la carga y el clima cambian todo.
 */
export function naismithHours(distM: number, gainM: number): number {
  return distM / 5000 + gainM / 600;
}

export function fmtHours(h: number): string {
  const m = Math.round(h * 60 / 5) * 5;
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** Trazo SVG del recorrido visto desde arriba, encajado en w×h (para la lista de Guardados). */
export function sparkPath(pts: Pt[], w: number, h: number, pad = 3, maxPts = 80): string {
  if (pts.length < 2) return '';
  const step = Math.max(1, Math.floor(pts.length / maxPts));
  const sample = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  const k = Math.cos((sample[0].lat * Math.PI) / 180);
  const xs = sample.map((p) => p.lon * k);
  const ys = sample.map((p) => -p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((w - 2 * pad) / (x1 - x0 || 1e-9), (h - 2 * pad) / (y1 - y0 || 1e-9));
  const ox = (w - (x1 - x0) * s) / 2, oy = (h - (y1 - y0) * s) / 2;
  return sample.map((_, i) => `${i ? 'L' : 'M'}${(ox + (xs[i] - x0) * s).toFixed(1)} ${(oy + (ys[i] - y0) * s).toFixed(1)}`).join(' ');
}
