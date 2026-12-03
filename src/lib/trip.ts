// Salidas: plan con hora de regreso, mensajes y estado. Lógica pura, probada en Node.
import { fmtUTM, mapsLink, toUTM } from './coords';
import { haversine } from './geo';
import { bearing, cardinal } from './heading';
import { fitSms, toGsm7 } from './sms';

export type Contact = { id: number; name: string; phone: string; email: string | null };

export type Trip = {
  id: string; // uuid local; también es el id en el servidor
  name: string;
  routeTrackId: number | null;
  startedAt: number;
  returnBy: number; // hora límite de regreso (ms)
  graceMin: number; // minutos de margen antes de alertar a los contactos
  contacts: Contact[];
  notes: string | null; // ruta, equipo, con quién va
  shareToken: string | null; // token del link público (si hay servidor)
  status: 'active' | 'closed';
  start?: { lat: number; lon: number } | null; // punto de partida (referencia para rescate)
  departAt?: number | null; // hora de salida planificada (si no es "ahora")
  remindBeforeMin?: number; // aviso local antes de la hora de regreso (0 = sin aviso). Por defecto 30.
};

export type TripPhase = 'on_time' | 'due_soon' | 'overdue' | 'alert';

/** Estado según la hora: a tiempo → falta poco (30 min) → atrasado → alerta a contactos. */
export function tripPhase(t: Pick<Trip, 'returnBy' | 'graceMin' | 'status'>, now: number): TripPhase {
  if (now < t.returnBy - 30 * 60_000) return 'on_time';
  if (now < t.returnBy) return 'due_soon';
  if (now < t.returnBy + t.graceMin * 60_000) return 'overdue';
  return 'alert';
}

export function fmtClock(ms: number): string {
  return new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
}
export function fmtDay(ms: number): string {
  return new Date(ms).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function fmtLeft(ms: number): string {
  const neg = ms < 0;
  const m = Math.round(Math.abs(ms) / 60_000);
  const s = m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
  return neg ? `atrasado ${s}` : `faltan ${s}`;
}

type Pos = { lat: number; lon: number; ele?: number | null; accuracy?: number | null; at?: number | null };

const posText = (p: Pos) =>
  [
    `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`,
    `UTM ${fmtUTM(toUTM(p.lat, p.lon))}`,
    p.ele != null ? `altura ${Math.round(p.ele)} m` : null,
    p.accuracy != null ? `precisión ±${Math.round(p.accuracy)} m` : null,
    p.at ? `a las ${fmtClock(p.at)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

/** SMS al salir: en alfabeto GSM-7 (sin tildes) para que use la menor cantidad de partes. */
export function startMessage(t: Trip, p: Pos | null, shareUrl: string | null): string {
  return toGsm7([
    t.departAt && t.departAt - Date.now() > 10 * 60_000 ? `Salgo a: ${t.name}, ${fmtDay(t.departAt)} ${fmtClock(t.departAt)}.` : `Salí a: ${t.name}.`,
    `Vuelvo a más tardar ${fmtDay(t.returnBy)} ${fmtClock(t.returnBy)}.`,
    t.notes ? `Detalle: ${t.notes}.` : null,
    p ? `Punto de partida: ${mapsLink(p.lat, p.lon)}` : null,
    shareUrl ? `Sígueme en vivo: ${shareUrl}` : null,
    `Si no aviso ${t.graceMin} min después de esa hora, llama al 136 (Socorro Andino) o al 133.`,
    '- Senda',
  ]
    .filter(Boolean)
    .join('\n'));
}

/** "2,1km NE del inicio": referencia que un rescatista entiende sin mapa. */
export function refFromStart(start: { lat: number; lon: number }, p: { lat: number; lon: number }): string | null {
  const d = haversine(start, p);
  if (d < 100) return 'en el inicio';
  const km = d < 10_000 ? (d / 1000).toFixed(1).replace('.', ',') : String(Math.round(d / 1000));
  return `${km}km ${cardinal(bearing(start, p))} del inicio`;
}

/**
 * SMS de emergencia: SIEMPRE 1 solo SMS (≤ 160 caracteres GSM-7).
 * Orden de prioridad: UTM y coordenadas (obligatorias) → altura/precisión/hora → batería →
 * referencia al inicio. Si no cabe, se omite lo menos importante.
 */
export function sosMessage(p: Pos, opts: { battery?: number | null; start?: { lat: number; lon: number } | null } = {}): string {
  const u = toUTM(p.lat, p.lon);
  const fix = [
    p.ele != null ? `Alt ${Math.round(p.ele)}m` : null,
    p.accuracy != null ? `+-${Math.round(p.accuracy)}m` : null,
    p.at ? fmtClock(p.at) : null,
  ].filter(Boolean).join(' ');
  return fitSms([
    { text: 'SOS montaña.', required: true },
    { text: `UTM ${u.zone}${u.band} ${Math.round(u.easting)}E ${Math.round(u.northing)}N.`, required: true },
    { text: `maps.google.com/?q=${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, required: true },
    { text: fix ? `${fix}.` : null },
    { text: opts.battery != null && opts.battery >= 0 ? `Bat ${Math.round(opts.battery * 100)}%.` : null },
    { text: opts.start ? refFromStart(opts.start, p) + '.' : null },
    { text: 'Llamar 136.', required: true }, // obligatoria: su posición no cambia la prioridad
  ]);
}

export function lowBatteryMessage(t: Trip, p: Pos | null, level: number): string {
  return toGsm7([
    `Batería baja (${Math.round(level * 100)} %) en "${t.name}".`,
    p ? `Última posición: ${posText(p)} ${mapsLink(p.lat, p.lon)}` : 'Sin posición reciente.',
    `Regreso previsto ${fmtClock(t.returnBy)}.`,
  ].join('\n'));
}

export function safeMessage(t: Trip): string {
  return toGsm7(`Llegué bien de "${t.name}". - Senda`);
}

/** Hora de regreso sugerida: ahora + horas de ruta, redondeada al cuarto de hora siguiente. */
export function suggestReturn(now: number, hours: number): number {
  const q = 15 * 60_000;
  return Math.ceil((now + hours * 3_600_000) / q) * q;
}

export function normalizePhone(raw: string): string | null {
  const d = raw.replace(/[^\d+]/g, '');
  if (/^\+\d{8,15}$/.test(d)) return d;
  if (/^9\d{8}$/.test(d)) return `+56${d}`; // celular chileno sin código
  if (/^569\d{8}$/.test(d)) return `+${d}`;
  return null;
}
