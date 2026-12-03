// Lectura de horas, fechas y minutos escritos a mano (sin opciones predefinidas).
// Acepta lo que alguien escribe con el teclado numérico del teléfono.

const pad = (n: number) => String(n).padStart(2, '0');

/** "18:30", "1830", "8:05", "805", "18.30", "18" → minutos desde medianoche. */
export function parseTime(s: string): { h: number; m: number } | null {
  const t = s.trim().replace(/[.,h ]/gi, ':');
  let h: number, m: number;
  const parts = t.split(':').filter(Boolean);
  if (parts.length === 2) {
    h = Number(parts[0]);
    m = Number(parts[1]);
  } else if (/^\d{1,4}$/.test(t)) {
    if (t.length <= 2) { h = Number(t); m = 0; }
    else { h = Number(t.slice(0, -2)); m = Number(t.slice(-2)); }
  } else return null;
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return { h, m };
}

/** "03-12-2026", "3/12/26", "3-12", "03122026" → fecha. Sin año = el año de `ref`. */
export function parseDate(s: string, ref = new Date()): { y: number; mo: number; d: number } | null {
  const t = s.trim();
  let d: number, mo: number, y: number;
  const parts = t.split(/[-/. ]+/).filter(Boolean);
  if (parts.length >= 2 && parts.length <= 3) {
    [d, mo] = [Number(parts[0]), Number(parts[1])];
    y = parts[2] ? Number(parts[2]) : ref.getFullYear();
  } else if (/^\d{4}$/.test(t)) { d = Number(t.slice(0, 2)); mo = Number(t.slice(2)); y = ref.getFullYear(); }
  else if (/^\d{6}$/.test(t)) { d = Number(t.slice(0, 2)); mo = Number(t.slice(2, 4)); y = Number(t.slice(4)); }
  else if (/^\d{8}$/.test(t)) { d = Number(t.slice(0, 2)); mo = Number(t.slice(2, 4)); y = Number(t.slice(4)); }
  else return null;
  if (y < 100) y += 2000;
  if (![d, mo, y].every(Number.isInteger) || mo < 1 || mo > 12 || d < 1 || y < 2000 || y > 2100) return null;
  const check = new Date(y, mo - 1, d);
  if (check.getMonth() !== mo - 1) return null; // 31-02 no existe
  return { y, mo, d };
}

/** Fecha + hora escritas → milisegundos (hora local del teléfono). */
export function toMs(date: string, time: string, ref = new Date()): number | null {
  const d = parseDate(date, ref);
  const t = parseTime(time);
  if (!d || !t) return null;
  return new Date(d.y, d.mo - 1, d.d, t.h, t.m, 0, 0).getTime();
}

export const fmtDateInput = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
};
export const fmtTimeInput = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** "45" → 45, "1:30" → 90, "2h" → 120, "1h15" → 75, "90 min" → 90. Máximo 24 h. */
export function parseMinutes(s: string): number | null {
  const t = s.trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  let m: number;
  let r: RegExpMatchArray | null;
  if ((r = t.match(/^(\d{1,2})[:h](\d{1,2})?(min|m)?$/))) m = Number(r[1]) * 60 + Number(r[2] ?? 0);
  else if ((r = t.match(/^(\d{1,4})(min|m)?$/))) m = Number(r[1]);
  else return null;
  return m <= 24 * 60 ? m : null;
}

export function fmtMinutes(m: number): string {
  if (m === 0) return '0 min';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
}
