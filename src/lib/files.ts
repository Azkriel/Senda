// Importar GPX/KML/KMZ/GeoJSON/TCX (archivo, "Abrir con" o link), exportar GPX y guardar fotos de waypoints.
import * as DocumentPicker from 'expo-document-picker';
import * as LegacyFS from 'expo-file-system/legacy';
import { strFromU8 } from 'fflate';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { addWaypoint, getPoints, getTrack, importTrack, listWaypoints } from './db';
import { guessCategory } from './categories';
import { toGpx, type ImportResult } from './gpx';
import { classifyLink, findFileLinks, parseGeoBytes } from './importdata';

export type ImportCount = { tracks: number; waypoints: number; names: string[] };

function save(parsed: ImportResult, acc: ImportCount) {
  for (const t of parsed.tracks) {
    importTrack(t.name, t.points);
    acc.tracks++;
    acc.names.push(t.name);
  }
  for (const w of parsed.waypoints) {
    const byType = guessCategory(w.type);
    addWaypoint({ ...w, category: byType !== 'generic' ? byType : guessCategory(w.name) });
    acc.waypoints++;
  }
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = globalThis.atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Lee un archivo por su URI (file:// o content:// de Android, p. ej. desde WhatsApp o Descargas). */
async function readBytes(uri: string): Promise<Uint8Array> {
  try {
    return b64ToBytes(await LegacyFS.readAsStringAsync(uri, { encoding: LegacyFS.EncodingType.Base64 }));
  } catch {
    return await new File(uri).bytes();
  }
}

export async function importFromUri(uri: string, acc: ImportCount = { tracks: 0, waypoints: 0, names: [] }): Promise<ImportCount> {
  save(parseGeoBytes(await readBytes(uri)), acc);
  return acc;
}

export async function pickAndImport(): Promise<ImportCount | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/gpx+xml', 'application/vnd.google-earth.kml+xml', 'application/vnd.google-earth.kmz', 'application/geo+json', 'application/json', 'application/vnd.garmin.tcx+xml', 'application/xml', 'text/xml', 'application/zip', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (res.canceled) return null;
  const acc: ImportCount = { tracks: 0, waypoints: 0, names: [] };
  for (const asset of res.assets) await importFromUri(asset.uri, acc);
  return acc;
}

async function fetchBytes(url: string): Promise<{ bytes: Uint8Array; type: string }> {
  const r = await fetch(url, { headers: { Accept: 'application/gpx+xml, application/vnd.google-earth.kml+xml, application/geo+json, text/html;q=0.5, */*;q=0.1' } });
  if (!r.ok) throw new Error(`El sitio respondió ${r.status}`);
  return { bytes: new Uint8Array(await r.arrayBuffer()), type: r.headers.get('content-type') ?? '' };
}

/**
 * Importa desde un link: archivo directo (.gpx, .kml…) o una página (Gaia GPS, Wikiloc u otra)
 * en la que se busca un enlace a un archivo. Si la página no lo trae, el error explica cómo exportarlo.
 */
export async function importFromLink(raw: string): Promise<ImportCount> {
  const link = classifyLink(raw);
  if (!link) throw new Error('Eso no parece un link (debe empezar con https://).');
  const howTo =
    link.kind === 'gaia'
      ? 'Gaia no entrega el archivo por este link. En Gaia abre el recorrido → Compartir → Exportar GPX, y elige Senda (o guárdalo y usa Importar).'
      : link.kind === 'wikiloc'
        ? 'Wikiloc pide iniciar sesión para descargar. En la página de la ruta toca Descargar → GPX y abre el archivo con Senda (o usa Importar).'
        : 'La página no tiene un archivo GPX, KML, KMZ, GeoJSON o TCX para descargar.';
  const acc: ImportCount = { tracks: 0, waypoints: 0, names: [] };
  let first: { bytes: Uint8Array; type: string };
  try {
    first = await fetchBytes(link.url);
  } catch (e) {
    throw new Error(`No se pudo abrir el link (${(e as Error).message}). ${howTo}`);
  }
  try {
    save(parseGeoBytes(first.bytes), acc);
    return acc;
  } catch {
    // no era un archivo: puede ser una página con un enlace al archivo
  }
  const html = strFromU8(first.bytes);
  for (const u of findFileLinks(html, link.url)) {
    try {
      save(parseGeoBytes((await fetchBytes(u)).bytes), acc);
      if (acc.tracks || acc.waypoints) return acc;
    } catch {
      // probar el siguiente
    }
  }
  throw new Error(howTo);
}

const safeName = (s: string) => s.replace(/[^\p{L}\p{N}_\- ]+/gu, '').trim().replace(/\s+/g, '_') || 'senda';

async function shareGpx(name: string, gpx: string) {
  const file = new File(Paths.cache, `${safeName(name)}.gpx`);
  if (file.exists) file.delete();
  file.create();
  file.write(gpx);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/gpx+xml', dialogTitle: 'Exportar GPX', UTI: 'com.topografix.gpx' });
}

export async function exportTrack(trackId: number) {
  const t = getTrack(trackId);
  if (!t) return;
  await shareGpx(t.name, toGpx({ tracks: [{ name: t.name, points: getPoints(trackId) }] }));
}

export async function exportAllWaypoints() {
  const wps = listWaypoints();
  await shareGpx('waypoints_senda', toGpx({ waypoints: wps }));
}

/** Copia la foto al directorio de la app (la caché del picker puede borrarse). */
export function persistPhoto(tempUri: string): string {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create();
  const src = new File(tempUri);
  const dest = new File(dir, `${Date.now()}_${src.name}`);
  src.copySync(dest);
  return dest.uri;
}
