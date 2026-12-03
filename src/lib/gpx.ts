// Importación (GPX, KML, GeoJSON, TCX) y exportación (GPX 1.1). Lógica pura, testeable en Node.
// Cubre lo que exportan Gaia GPS (GPX, KML, GeoJSON) y Wikiloc (GPX, KML, TCX). KMZ se descomprime en files.ts.
import { XMLParser } from 'fast-xml-parser';
import type { Pt } from './geo';

export type ImportedTrack = { name: string; points: Pt[] };
export type ImportedWaypoint = { name: string; lat: number; lon: number; ele: number | null; notes: string | null; type: string | null };
export type ImportResult = { tracks: ImportedTrack[]; waypoints: ImportedWaypoint[] };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  isArray: (name) => ['Activity', 'Lap', 'Trackpoint', 'Course', 'CoursePoint', 'trk', 'trkseg', 'trkpt', 'wpt', 'rte', 'rtept', 'Placemark', 'Folder', 'Document', 'coordinates', 'LineString', 'Point', 'coord', 'when', 'Track'].includes(name),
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

export type GeoFormat = 'gpx' | 'kml' | 'tcx' | 'geojson';

export function detectFormat(text: string): GeoFormat | null {
  const head = text.replace(/^\uFEFF/, '').slice(0, 4000).toLowerCase();
  if (head.includes('<gpx')) return 'gpx';
  if (head.includes('<kml')) return 'kml';
  if (head.includes('<trainingcenterdatabase')) return 'tcx';
  if (/^\s*[{[]/.test(head) && /"type"\s*:\s*"(featurecollection|feature|linestring|multilinestring|point)"/.test(head)) return 'geojson';
  return null;
}

export function parseGeoFile(text: string): ImportResult {
  const fmt = detectFormat(text);
  if (fmt === 'gpx') return parseGpx(text);
  if (fmt === 'kml') return parseKml(text);
  if (fmt === 'tcx') return parseTcx(text);
  if (fmt === 'geojson') return parseGeoJson(text);
  throw new Error('Formato no reconocido (se aceptan GPX, KML, KMZ, GeoJSON y TCX)');
}

/** TCX (Garmin, Wikiloc): actividades (Lap/Track/Trackpoint) y recorridos (Course). */
export function parseTcx(text: string): ImportResult {
  const root = parser.parse(text).TrainingCenterDatabase;
  if (!root) throw new Error('TCX inválido');
  const toPt = (tp: Record<string, unknown>): Pt | null => {
    const pos = tp.Position as Record<string, unknown> | undefined;
    const lat = num(pos?.LatitudeDegrees), lon = num(pos?.LongitudeDegrees);
    if (lat == null || lon == null) return null;
    const t = txt(tp.Time);
    return { lat, lon, ele: num(tp.AltitudeMeters), ts: t ? Date.parse(t) || null : null };
  };
  const pts = (tracks: unknown) =>
    arr(tracks as Record<string, unknown>[]).flatMap((tr) => arr(tr.Trackpoint as Record<string, unknown>[]).map(toPt).filter((p): p is Pt => !!p));
  const tracks: ImportedTrack[] = [];
  const acts = root.Activities as Record<string, unknown> | undefined;
  arr(acts?.Activity as Record<string, unknown>[]).forEach((a, i) => {
    const points = arr(a.Lap as Record<string, unknown>[]).flatMap((lap) => pts(lap.Track));
    if (points.length) tracks.push({ name: txt(a.Notes) ?? txt(a.Id) ?? `Actividad ${i + 1}`, points });
  });
  const waypoints: ImportedWaypoint[] = [];
  const courses = root.Courses as Record<string, unknown> | undefined;
  arr(courses?.Course as Record<string, unknown>[]).forEach((c, i) => {
    const points = pts(c.Track);
    if (points.length) tracks.push({ name: txt(c.Name) ?? `Recorrido ${i + 1}`, points });
    for (const cp of arr(c.CoursePoint as Record<string, unknown>[])) {
      const p = toPt(cp);
      if (p) waypoints.push({ name: txt(cp.Name) ?? 'Punto', lat: p.lat, lon: p.lon, ele: p.ele ?? null, notes: txt(cp.Notes), type: txt(cp.PointType) });
    }
  });
  return { tracks, waypoints };
}

/** GeoJSON (Gaia exporta así tracks, rutas y waypoints): [lon, lat, ele?] por coordenada. */
export function parseGeoJson(text: string): ImportResult {
  const doc = JSON.parse(text.replace(/^\uFEFF/, ''));
  const feats: Record<string, unknown>[] =
    doc.type === 'FeatureCollection' ? arr(doc.features) : doc.type === 'Feature' ? [doc] : [{ type: 'Feature', geometry: doc, properties: {} }];
  const tracks: ImportedTrack[] = [];
  const waypoints: ImportedWaypoint[] = [];
  const toPt = (c: unknown): Pt | null => {
    if (!Array.isArray(c)) return null;
    const lon = num(c[0]), lat = num(c[1]);
    if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon, ele: num(c[2]), ts: null };
  };
  const line = (cs: unknown) => (Array.isArray(cs) ? cs.map(toPt).filter((p): p is Pt => !!p) : []);
  feats.forEach((f, i) => {
    const g = f.geometry as { type?: string; coordinates?: unknown; geometries?: unknown[] } | null;
    const props = (f.properties ?? {}) as Record<string, unknown>;
    const name = txt(props.title) ?? txt(props.name) ?? null;
    const notes = txt(props.notes) ?? txt(props.description) ?? txt(props.desc);
    const geoms = g?.type === 'GeometryCollection' ? arr(g.geometries as Record<string, unknown>[]) : g ? [g] : [];
    for (const gg of geoms as { type?: string; coordinates?: unknown }[]) {
      if (gg.type === 'LineString') {
        const points = line(gg.coordinates);
        if (points.length > 1) tracks.push({ name: name ?? `Track ${i + 1}`, points });
      } else if (gg.type === 'MultiLineString' && Array.isArray(gg.coordinates)) {
        const points = (gg.coordinates as unknown[]).flatMap(line);
        if (points.length > 1) tracks.push({ name: name ?? `Track ${i + 1}`, points });
      } else if (gg.type === 'Point') {
        const p = toPt(gg.coordinates);
        if (p) waypoints.push({ name: name ?? `Waypoint ${i + 1}`, lat: p.lat, lon: p.lon, ele: p.ele ?? null, notes, type: txt(props.icon) ?? txt(props.marker_type) ?? txt(props.type) });
      }
    }
  });
  if (!tracks.length && !waypoints.length) throw new Error('El GeoJSON no tiene líneas ni puntos');
  return { tracks, waypoints };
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
