import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGeoFile, toGpx } from '../src/lib/gpx';
import { countTiles, elevationGain, haversine, maxZoomWithin, trackDistance } from '../src/lib/geo';

const GPX = `<?xml version="1.0"?>
<gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1">
 <wpt lat="-33.40" lon="-70.30"><ele>2400</ele><name>Refugio &amp; vega</name><desc>agua</desc></wpt>
 <trk><name>Cerro</name><trkseg>
  <trkpt lat="-33.4000" lon="-70.3000"><ele>2000</ele><time>2026-01-01T10:00:00Z</time></trkpt>
  <trkpt lat="-33.4010" lon="-70.3000"><ele>2002</ele></trkpt>
  <trkpt lat="-33.4020" lon="-70.3000"><ele>2010</ele></trkpt>
 </trkseg><trkseg><trkpt lat="-33.4030" lon="-70.3000"><ele>2005</ele></trkpt></trkseg></trk>
 <rte><name>Plan</name><rtept lat="-33.5" lon="-70.5"/><rtept lat="-33.6" lon="-70.6"/></rte>
</gpx>`;

const KML = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><Folder>
<Placemark><name>Ruta</name><LineString><coordinates>-70.1,-33.1,1000 -70.2,-33.2,1100</coordinates></LineString></Placemark>
<Placemark><name>Cumbre</name><Point><coordinates>-70.3,-33.3,3000</coordinates></Point></Placemark>
<Placemark><name>GX</name><gx:Track><when>2026-01-01T10:00:00Z</when><when>2026-01-01T10:01:00Z</when><gx:coord>-70.1 -33.1 900</gx:coord><gx:coord>-70.11 -33.11 905</gx:coord></gx:Track></Placemark>
</Folder></Document></kml>`;

test('GPX: tracks multisegmento, rutas y waypoints', () => {
  const r = parseGeoFile(GPX);
  assert.equal(r.tracks.length, 2);
  assert.equal(r.tracks[0].name, 'Cerro');
  assert.equal(r.tracks[0].points.length, 4);
  assert.equal(r.tracks[0].points[0].ts, Date.parse('2026-01-01T10:00:00Z'));
  assert.equal(r.waypoints[0].name, 'Refugio & vega');
  assert.equal(r.waypoints[0].ele, 2400);
});

test('KML: LineString, Point y gx:Track', () => {
  const r = parseGeoFile(KML);
  assert.deepEqual(r.tracks.map((t) => t.name), ['Ruta', 'GX']);
  assert.equal(r.tracks[0].points[1].ele, 1100);
  assert.equal(r.tracks[1].points[1].ts, Date.parse('2026-01-01T10:01:00Z'));
  assert.equal(r.waypoints[0].name, 'Cumbre');
  assert.equal(r.waypoints[0].lat, -33.3);
});

test('exportar e importar GPX es simétrico', () => {
  const r = parseGeoFile(GPX);
  const back = parseGeoFile(toGpx({ tracks: r.tracks, waypoints: r.waypoints }));
  assert.equal(back.tracks[0].points.length, r.tracks[0].points.length);
  assert.equal(back.waypoints[0].name, 'Refugio & vega');
  assert.equal(back.tracks[0].points[0].ts, r.tracks[0].points[0].ts);
});

test('distancia y desnivel', () => {
  const d = haversine({ lat: -33.4, lon: -70.3 }, { lat: -33.401, lon: -70.3 });
  assert.ok(Math.abs(d - 111.2) < 0.5, `d=${d}`);
  const pts = parseGeoFile(GPX).tracks[0].points;
  assert.ok(Math.abs(trackDistance(pts) - 333.6) < 1);
  // 2000→2002 es ruido (<4 m); 2000→2010 cuenta 10; 2010→2005 cuenta 5 de bajada
  assert.deepEqual(elevationGain(pts), { gain: 10, loss: 5 });
});

test('límite de tiles de OpenFreeMap', () => {
  const b: [number, number, number, number] = [-70.45, -33.75, -70.05, -33.45]; // Cajón del Maipo aprox.
  const z = maxZoomWithin(b, 8, 3000, 15);
  assert.ok(countTiles(b, 8, z) <= 3000);
  assert.ok(z === 15 || countTiles(b, 8, z + 1) > 3000);
  console.log('Cajón del Maipo → zoom máx', z, 'tiles', countTiles(b, 8, z));
});

test('la categoría del waypoint sobrevive al exportar e importar', async () => {
  const { guessCategory } = await import('../src/lib/categories');
  const back = parseGeoFile(toGpx({ waypoints: [{ name: 'Vega', lat: -33, lon: -70, category: 'water' }, { name: 'X', lat: -33, lon: -70, category: 'generic' }] }));
  assert.equal(back.waypoints[0].type, 'water');
  assert.equal(guessCategory(back.waypoints[0].type), 'water');
  assert.equal(back.waypoints[1].type, null);
  assert.equal(guessCategory('Cumbre Cerro Plomo'), 'summit');
  assert.equal(guessCategory('Refugio Otto Meiling'), 'shelter');
});

test('GeoJSON de Gaia: track, multilínea y waypoint', async () => {
  const { parseGeoFile } = await import('../src/lib/gpx');
  const gj = JSON.stringify({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { title: 'Subida al Plomo' }, geometry: { type: 'LineString', coordinates: [[-70.21, -33.23, 3500], [-70.22, -33.24, 3600]] } },
      { type: 'Feature', properties: { name: 'Dos tramos' }, geometry: { type: 'MultiLineString', coordinates: [[[-70, -33], [-70.01, -33.01]], [[-70.02, -33.02], [-70.03, -33.03]]] } },
      { type: 'Feature', properties: { title: 'Agua', icon: 'water' }, geometry: { type: 'Point', coordinates: [-70.2, -33.2, 3000] } },
    ],
  });
  const r = parseGeoFile(gj);
  assert.equal(r.tracks.length, 2);
  assert.equal(r.tracks[0].name, 'Subida al Plomo');
  assert.equal(r.tracks[0].points[1].ele, 3600);
  assert.equal(r.tracks[1].points.length, 4);
  assert.deepEqual([r.waypoints[0].name, r.waypoints[0].type, r.waypoints[0].lat], ['Agua', 'water', -33.2]);
});

test('TCX de Wikiloc/Garmin: recorrido y actividad', async () => {
  const { parseGeoFile } = await import('../src/lib/gpx');
  const tp = (lat: number, lon: number, ele: number) => `<Trackpoint><Time>2026-11-01T10:00:00Z</Time><Position><LatitudeDegrees>${lat}</LatitudeDegrees><LongitudeDegrees>${lon}</LongitudeDegrees></Position><AltitudeMeters>${ele}</AltitudeMeters></Trackpoint>`;
  const tcx = `<?xml version="1.0"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
    <Courses><Course><Name>Cerro Manquehue</Name><Track>${tp(-33.35, -70.58, 900)}${tp(-33.351, -70.581, 950)}</Track>
    <CoursePoint><Name>Cumbre</Name><Position><LatitudeDegrees>-33.352</LatitudeDegrees><LongitudeDegrees>-70.582</LongitudeDegrees></Position><PointType>Summit</PointType></CoursePoint></Course></Courses>
    <Activities><Activity Sport="Hiking"><Id>2026-11-01T10:00:00Z</Id><Lap><Track>${tp(-33.1, -70.1, 1000)}</Track></Lap><Lap><Track>${tp(-33.2, -70.2, 1100)}</Track></Lap></Activity></Activities>
  </TrainingCenterDatabase>`;
  const r = parseGeoFile(tcx);
  assert.equal(r.tracks.length, 2);
  const course = r.tracks.find((t) => t.name === 'Cerro Manquehue')!;
  assert.equal(course.points.length, 2);
  assert.equal(course.points[1].ele, 950);
  assert.equal(r.tracks.find((t) => t.name !== 'Cerro Manquehue')!.points.length, 2);
  assert.deepEqual([r.waypoints[0].name, r.waypoints[0].type], ['Cumbre', 'Summit']);
});

test('formato desconocido da un error claro', async () => {
  const { parseGeoFile } = await import('../src/lib/gpx');
  assert.throws(() => parseGeoFile('hola'), /GPX, KML, KMZ, GeoJSON y TCX/);
});
