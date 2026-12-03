import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { classifyLink, findFileLinks, parseGeoBytes } from '../src/lib/importdata';

const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Ruta KMZ</name><LineString><coordinates>-70.1,-33.1,1000 -70.2,-33.2,1100</coordinates></LineString></Placemark></Document></kml>`;

test('KMZ (zip con doc.kml) se lee como KML', () => {
  const kmz = zipSync({ 'doc.kml': strToU8(kml), 'files/foto.jpg': new Uint8Array([1, 2, 3]) });
  const r = parseGeoBytes(kmz);
  assert.equal(r.tracks.length, 1);
  assert.equal(r.tracks[0].name, 'Ruta KMZ');
});

test('texto UTF-8 con BOM y tildes', () => {
  const gpx = '﻿<?xml version="1.0"?><gpx version="1.1"><trk><name>Cajón del Maipo</name><trkseg><trkpt lat="-33.6" lon="-70.3"/><trkpt lat="-33.61" lon="-70.31"/></trkseg></trk></gpx>';
  const r = parseGeoBytes(strToU8(gpx));
  assert.equal(r.tracks[0].name, 'Cajón del Maipo');
});

test('clasifica links de Gaia, Wikiloc y archivos', () => {
  assert.equal(classifyLink('https://www.gaiagps.com/public/WBJ4JAxkkUlqcjzWdKoG4JqL')?.kind, 'gaia');
  assert.equal(classifyLink('https://es.wikiloc.com/rutas-senderismo/cerro-x-123')?.kind, 'wikiloc');
  assert.equal(classifyLink('https://ejemplo.cl/ruta.gpx?x=1')?.kind, 'file');
  assert.equal(classifyLink('no es un link'), null);
  assert.equal(classifyLink('ftp://x.cl/a.gpx'), null);
});

test('encuentra enlaces a archivos en una página', () => {
  const html = `<a href="/api/track/abc.gpx">GPX</a> <a href="https://x.com/b.KML?dl=1">kml</a> <img src="logo.png"> "https://cdn.x.com/c.geojson"`;
  assert.deepEqual(findFileLinks(html, 'https://www.gaiagps.com/public/abc'), [
    'https://www.gaiagps.com/api/track/abc.gpx',
    'https://x.com/b.KML?dl=1',
    'https://cdn.x.com/c.geojson',
  ]);
});
