// Formatos de coordenadas para dictar a un rescatista. Lógica pura, probada en Node.

/** Grados, minutos y segundos: 33°26'16.1"S 70°39'01.8"W
 *  Se usa W (no O) porque al dictar o leer, la O se confunde con un cero. */
export function toDMS(lat: number, lon: number): string {
  const f = (v: number, pos: string, neg: string) => {
    const a = Math.abs(v);
    let d = Math.floor(a);
    let m = Math.floor((a - d) * 60);
    let s = Math.round(((a - d) * 60 - m) * 600) / 10;
    if (s >= 60) { s = 0; m += 1; }
    if (m >= 60) { m = 0; d += 1; }
    return `${d}°${String(m).padStart(2, '0')}'${s.toFixed(1).padStart(4, '0')}"${v < 0 ? neg : pos}`;
  };
  return `${f(lat, 'N', 'S')} ${f(lon, 'E', 'W')}`;
}

export type UTM = { zone: number; band: string; easting: number; northing: number; hemisphere: 'N' | 'S' };

/** WGS84 → UTM (fórmulas de Krüger, precisión submétrica). */
export function toUTM(lat: number, lon: number): UTM {
  const a = 6378137;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const zone = Math.floor((lon + 180) / 6) + 1;
  const lon0 = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);
  const φ = lat * (Math.PI / 180);
  const λ = lon * (Math.PI / 180) - lon0;

  const n = f / (2 - f);
  const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const α = [
    n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3,
    (13 / 48) * n ** 2 - (3 / 5) * n ** 3,
    (61 / 240) * n ** 3,
  ];
  const e = Math.sqrt(f * (2 - f));
  const t = Math.sinh(Math.atanh(Math.sin(φ)) - e * Math.atanh(e * Math.sin(φ)));
  const ξp = Math.atan2(t, Math.cos(λ));
  const ηp = Math.atanh(Math.sin(λ) / Math.sqrt(1 + t * t));
  let ξ = ξp;
  let η = ηp;
  for (let j = 1; j <= 3; j++) {
    ξ += α[j - 1] * Math.sin(2 * j * ξp) * Math.cosh(2 * j * ηp);
    η += α[j - 1] * Math.cos(2 * j * ξp) * Math.sinh(2 * j * ηp);
  }
  const easting = 500000 + k0 * A * η;
  let northing = k0 * A * ξ;
  if (lat < 0) northing += 10000000;
  const bands = 'CDEFGHJKLMNPQRSTUVWX';
  const band = bands[Math.min(19, Math.max(0, Math.floor((lat + 80) / 8)))];
  return { zone, band, easting, northing, hemisphere: lat < 0 ? 'S' : 'N' };
}

export function fmtUTM(u: UTM): string {
  return `${u.zone}${u.band} ${Math.round(u.easting)} E ${Math.round(u.northing)} N`;
}

export const mapsLink = (lat: number, lon: number) => `https://maps.google.com/?q=${lat.toFixed(6)},${lon.toFixed(6)}`;
