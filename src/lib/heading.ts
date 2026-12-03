// Flecha híbrida: rumbo GPS cuando te mueves, brújula cuando estás detenido.
// Lógica pura (sin React Native) para poder probarla en Node.
import { haversine, type Pt } from './geo';

export type HeadingSource = 'course' | 'compass' | 'stale';

export type HeadingState = {
  source: HeadingSource;
  bearing: number | null; // grados, 0 = norte verdadero, sentido horario
  coneDeg: number; // ancho del cono de incertidumbre (solo brújula)
  lowCompassAccuracy: boolean;
  slowSince: number | null; // para la histéresis
};

export const HEADING = {
  MIN_SPEED: 0.8, // m/s (caminar ≈ 1,2 m/s)
  MAX_ACC: 20, // m, precisión GPS mínima para confiar en el rumbo
  COURSE_WINDOW_M: 12, // distancia mínima para calcular el rumbo
  HYSTERESIS_MS: 5000, // tiempo lento antes de pasar a brújula
  STALE_MS: 10000, // sin datos → flecha gris
};

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
export const norm = (d: number) => ((d % 360) + 360) % 360;

export function bearing(a: Pt, b: Pt): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return norm(deg(Math.atan2(y, x)));
}

/** Diferencia angular con signo en (-180, 180]. */
export function angleDiff(a: number, b: number): number {
  const d = norm(b - a);
  return d > 180 ? d - 360 : d;
}

/** Suavizado exponencial circular (evita el salto 359° → 0°). */
export function smoothAngle(prev: number | null, next: number, alpha = 0.35): number {
  if (prev == null) return norm(next);
  return norm(prev + angleDiff(prev, next) * alpha);
}

/**
 * Rumbo de avance: desde el punto más reciente hacia atrás hasta acumular
 * COURSE_WINDOW_M metros. Así un punto ruidoso no gira la flecha.
 */
export function courseFrom(points: Pt[], windowM = HEADING.COURSE_WINDOW_M): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  for (let i = points.length - 2; i >= 0; i--) {
    if (haversine(points[i], last) >= windowM) return bearing(points[i], last);
  }
  return null;
}

/** Ancho del cono según la calibración que informa el sistema (0–3). */
export function coneFromAccuracy(level: number | null | undefined): number {
  switch (level) {
    case 3: return 30;
    case 2: return 55;
    case 1: return 80;
    default: return 100;
  }
}

/** Declinación magnética no se aplica aquí: usamos trueHeading del sistema. */
export function cardinal(d: number): string {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return names[Math.round(norm(d) / 45) % 8];
}

export const initialHeading = (): HeadingState => ({ source: 'stale', bearing: null, coneDeg: 100, lowCompassAccuracy: false, slowSince: null });

/**
 * Decide qué fuente usar en cada actualización.
 * - Rápido y con buena precisión → rumbo GPS (course).
 * - Lento durante más de HYSTERESIS_MS → brújula.
 * - Sin ubicación reciente → stale.
 */
export function nextHeading(
  prev: HeadingState,
  input: {
    now: number;
    lastFixAt: number | null;
    speed: number | null; // m/s
    accuracy: number | null; // m
    course: number | null;
    compass: number | null;
    compassAccuracy: number | null; // 0–3
  },
): HeadingState {
  const { now } = input;
  if (input.lastFixAt == null || now - input.lastFixAt > HEADING.STALE_MS) {
    return { ...prev, source: 'stale', slowSince: null };
  }
  const moving =
    (input.speed ?? 0) >= HEADING.MIN_SPEED && (input.accuracy ?? Infinity) <= HEADING.MAX_ACC && input.course != null;

  if (moving) {
    const b = prev.source === 'course' ? smoothAngle(prev.bearing, input.course!) : norm(input.course!);
    return { source: 'course', bearing: b, coneDeg: 0, lowCompassAccuracy: false, slowSince: null };
  }

  const slowSince = prev.slowSince ?? now;
  const stillCourse = prev.source === 'course' && now - slowSince < HEADING.HYSTERESIS_MS;
  if (stillCourse) return { ...prev, slowSince };

  if (input.compass == null) {
    // Sin lectura de brújula todavía: no es falta de calibración, no se pide el "8".
    return { source: 'compass', bearing: prev.bearing, coneDeg: 100, lowCompassAccuracy: false, slowSince };
  }
  const b = prev.source === 'compass' ? smoothAngle(prev.bearing, input.compass, 0.25) : norm(input.compass);
  return {
    source: 'compass',
    bearing: b,
    coneDeg: coneFromAccuracy(input.compassAccuracy),
    // Solo el nivel 0 ("no confiable", > 50° de error). Muchos Android informan 1 de forma
    // permanente aunque la brújula funcione bien, y el aviso aparecía todo el tiempo.
    lowCompassAccuracy: input.compassAccuracy === 0,
    slowSince,
  };
}
