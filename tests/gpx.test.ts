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
