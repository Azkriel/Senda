// Decodifica un archivo de rutas (bytes) a GPX/KML/GeoJSON/TCX ya leído. KMZ = ZIP con un KML adentro.
// Lógica pura (sin Expo), testeable en Node.
import { strFromU8, unzipSync } from 'fflate';
import { parseGeoFile, type ImportResult } from './gpx';

const isZip = (b: Uint8Array) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

export function parseGeoBytes(bytes: Uint8Array): ImportResult {
  if (isZip(bytes)) {
    const files = unzipSync(bytes, { filter: (f) => /\.(kml|gpx|geojson|json|tcx)$/i.test(f.name) && !f.name.startsWith('__MACOSX') });
    const names = Object.keys(files).sort((a, b) => Number(/doc\.kml$/i.test(b)) - Number(/doc\.kml$/i.test(a)));
    const out: ImportResult = { tracks: [], waypoints: [] };
    for (const n of names) {
      try {
        const r = parseGeoFile(strFromU8(files[n]));
        out.tracks.push(...r.tracks);
        out.waypoints.push(...r.waypoints);
      } catch {
        // archivos del zip que no son rutas
      }
    }
    if (!out.tracks.length && !out.waypoints.length) throw new Error('El KMZ/ZIP no tiene rutas reconocibles');
    return out;
  }
  // UTF-8 (también quita la marca BOM)
  return parseGeoFile(strFromU8(bytes).replace(/^﻿/, ''));
}

/** Links que se pueden pegar: archivo directo, Gaia GPS o Wikiloc. */
export function classifyLink(raw: string): { kind: 'file' | 'gaia' | 'wikiloc' | 'web'; url: string } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  if (/\.(gpx|kml|kmz|geojson|tcx)$/i.test(u.pathname)) return { kind: 'file', url: u.toString() };
  if (host.endsWith('gaiagps.com')) return { kind: 'gaia', url: u.toString() };
  if (host.endsWith('wikiloc.com')) return { kind: 'wikiloc', url: u.toString() };
  return { kind: 'web', url: u.toString() };
}

/** Busca en una página enlaces directos a archivos de rutas (GPX, KML, KMZ, GeoJSON, TCX). */
export function findFileLinks(html: string, base: string): string[] {
  const out = new Set<string>();
  const re = /(?:href|src|data-[\w-]+)\s*=\s*["']([^"']+?\.(?:gpx|kml|kmz|geojson|tcx)(?:\?[^"']*)?)["']|["'](https?:\/\/[^"'\s]+?\.(?:gpx|kml|kmz|geojson|tcx)(?:\?[^"'\s]*)?)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      out.add(new URL((m[1] ?? m[2]).replace(/&amp;/g, '&'), base).toString());
    } catch {
      // URL inválida
    }
  }
  return [...out].slice(0, 5);
}
