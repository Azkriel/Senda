// Importar GPX/KML desde el teléfono, exportar GPX y guardar fotos de waypoints.
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { addWaypoint, getPoints, getTrack, importTrack, listWaypoints } from './db';
import { guessCategory } from './categories';
import { parseGeoFile, toGpx } from './gpx';

export async function pickAndImport(): Promise<{ tracks: number; waypoints: number } | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/gpx+xml', 'application/vnd.google-earth.kml+xml', 'application/xml', 'text/xml', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (res.canceled) return null;
  let tracks = 0;
  let waypoints = 0;
  for (const asset of res.assets) {
    const text = await new File(asset.uri).text();
    const parsed = parseGeoFile(text);
    for (const t of parsed.tracks) {
      importTrack(t.name, t.points);
      tracks++;
    }
    for (const w of parsed.waypoints) {
      addWaypoint({ ...w, category: guessCategory(w.type) !== 'generic' ? guessCategory(w.type) : guessCategory(w.name) });
      waypoints++;
    }
  }
  return { tracks, waypoints };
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
