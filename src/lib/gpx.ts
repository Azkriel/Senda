// Importación (GPX, KML) y exportación (GPX 1.1). Lógica pura, testeable en Node.
import { XMLParser } from 'fast-xml-parser';
import type { Pt } from './geo';

export type ImportedTrack = { name: string; points: Pt[] };
export type ImportedWaypoint = { name: string; lat: number; lon: number; ele: number | null; notes: string | null; type: string | null };
export type ImportResult = { tracks: ImportedTrack[]; waypoints: ImportedWaypoint[] };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  isArray: (name) => ['trk', 'trkseg', 'trkpt', 'wpt', 'rte', 'rtept', 'Placemark', 'Folder', 'Document', 'coordinates', 'LineString', 'Point', 'coord', 'when', 'Track'].includes(name),
});

const arr = <T,>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : null;
};
const txt = (v: unknown): string | null => {
  if (v == null) return null;
  if (typeof v === 'object' && '#text' in (v as object)) return String((v as Record<string, unknown>)['#text']);
  const s = String(v).trim();
  return s || null;
};

export function detectFormat(text: string): 'gpx' | 'kml' | null {
  const head = text.slice(0, 2000).toLowerCase();
  if (head.includes('<gpx')) return 'gpx';
  if (head.includes('<kml')) return 'kml';
  return null;
}

export function parseGeoFile(text: string): ImportResult {
  const fmt = detectFormat(text);
  if (fmt === 'gpx') return parseGpx(text);
  if (fmt === 'kml') return parseKml(text);
  throw new Error('Formato no reconocido (se aceptan GPX y KML)');
}

export function parseGpx(text: string): ImportResult {
  const doc = parser.parse(text);
  const gpx = doc.gpx;
  if (!gpx) throw new Error('GPX inválido');
  const toPt = (p: Record<string, unknown>): Pt | null => {
    const lat = num(p['@lat']);
    const lon = num(p['@lon']);
    if (lat == null || lon == null) return null;
    const t = txt(p.time);
    return { lat, lon, ele: num(p.ele), ts: t ? Date.parse(t) || null : null };
  };
  const tracks: ImportedTrack[] = [];
  arr(gpx.trk).forEach((trk: Record<string, unknown>, i: number) => {
    const points = arr(trk.trkseg as unknown[]).flatMap((seg) =>
      arr((seg as Record<string, unknown>).trkpt as Record<string, unknown>[]).map(toPt).filter((p): p is Pt => !!p),
    );
    if (points.length) tracks.push({ name: txt(trk.name) ?? `Track ${i + 1}`, points });
  });
  // Las rutas (<rte>) se importan como tracks para la fase 1.
  arr(gpx.rte).forEach((rte: Record<string, unknown>, i: number) => {
    const points = arr(rte.rtept as Record<string, unknown>[]).map(toPt).filter((p): p is Pt => !!p);
    if (points.length) tracks.push({ name: txt(rte.name) ?? `Ruta ${i + 1}`, points });
  });
  const waypoints: ImportedWaypoint[] = arr(gpx.wpt)
    .map((w: Record<string, unknown>, i: number) => {
      const lat = num(w['@lat']);
      const lon = num(w['@lon']);
      if (lat == null || lon == null) return null;
      return { name: txt(w.name) ?? `Waypoint ${i + 1}`, lat, lon, ele: num(w.ele), notes: txt(w.desc) ?? txt(w.cmt), type: txt(w.type) ?? txt(w.sym) };
    })
    .filter((w): w is ImportedWaypoint => !!w);
  return { tracks, waypoints };
}

function parseKmlCoords(s: string): Pt[] {
  return s
    .trim()
    .split(/\s+/)
    .map((c) => c.split(',').map(Number))
    .filter((c) => c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]))
    .map(([lon, lat, ele]) => ({ lat, lon, ele: Number.isFinite(ele) ? ele : null }));
}

export function parseKml(text: string): ImportResult {
  const doc = parser.parse(text);
  const tracks: ImportedTrack[] = [];
  const waypoints: ImportedWaypoint[] = [];
  const visit = (node: Record<string, unknown>) => {
    if (!node || typeof node !== 'object') return;
    for (const pm of arr(node.Placemark as Record<string, unknown>[])) {
      const name = txt(pm.name) ?? 'Sin nombre';
      const notes = txt(pm.description);
      const geoms: Record<string, unknown>[] = [pm];
      const mg = pm.MultiGeometry as Record<string, unknown> | undefined;
      if (mg) geoms.push(mg);
      for (const g of geoms) {
        for (const ls of arr(g.LineString as Record<string, unknown>[])) {
          const pts = arr(ls.coordinates as unknown[]).flatMap((c) => parseKmlCoords(String(txt(c) ?? '')));
          if (pts.length) tracks.push({ name, points: pts });
        }
        for (const pt of arr(g.Point as Record<string, unknown>[])) {
          const [p] = arr(pt.coordinates as unknown[]).flatMap((c) => parseKmlCoords(String(txt(c) ?? '')));
          if (p) waypoints.push({ name, lat: p.lat, lon: p.lon, ele: p.ele ?? null, notes, type: null });
        }
        // gx:Track (Google Earth): <when> + <gx:coord> "lon lat ele"
        for (const tr of arr(g.Track as Record<string, unknown>[])) {
          const whens = arr(tr.when as unknown[]).map((w) => Date.parse(String(txt(w))) || null);
          const pts = arr(tr.coord as unknown[])
            .map((c, i): Pt | null => {
              const [lon, lat, ele] = String(txt(c) ?? '').trim().split(/\s+/).map(Number);
              return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, ele: Number.isFinite(ele) ? ele : null, ts: whens[i] ?? null } : null;
            })
            .filter((p): p is Pt => !!p);
          if (pts.length) tracks.push({ name, points: pts });
        }
      }
    }
    for (const k of ['Document', 'Folder']) arr(node[k] as Record<string, unknown>[]).forEach(visit);
  };
  const root = doc.kml;
  if (!root) throw new Error('KML inválido');
  visit(root);
  return { tracks, waypoints };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function toGpx(data: {
  tracks?: { name: string; points: Pt[] }[];
  waypoints?: { name: string; lat: number; lon: number; ele?: number | null; notes?: string | null; category?: string | null }[];
}): string {
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Senda" xmlns="http://www.topografix.com/GPX/1/1">',
  ];
  for (const w of data.waypoints ?? []) {
    out.push(`  <wpt lat="${w.lat}" lon="${w.lon}">`);
    if (w.ele != null) out.push(`    <ele>${w.ele.toFixed(1)}</ele>`);
    out.push(`    <name>${esc(w.name)}</name>`);
    if (w.notes) out.push(`    <desc>${esc(w.notes)}</desc>`);
    if (w.category && w.category !== 'generic') out.push(`    <type>${esc(w.category)}</type>`);
    out.push('  </wpt>');
  }
  for (const t of data.tracks ?? []) {
    out.push('  <trk>', `    <name>${esc(t.name)}</name>`, '    <trkseg>');
    for (const p of t.points) {
      const inner = [p.ele != null ? `<ele>${p.ele.toFixed(1)}</ele>` : '', p.ts ? `<time>${new Date(p.ts).toISOString()}</time>` : ''].join('');
      out.push(`      <trkpt lat="${p.lat}" lon="${p.lon}">${inner}</trkpt>`);
    }
    out.push('    </trkseg>', '  </trk>');
  }
  out.push('</gpx>');
  return out.join('\n');
}
