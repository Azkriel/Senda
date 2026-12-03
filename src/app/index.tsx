import { openSos } from '../lib/sos';
import { Ionicons } from '@expo/vector-icons';
import {
  Camera,
  GeoJSONSource,
  Images,
  Layer,
  Map,
  RasterDEMSource,
  RasterSource,
  type CameraRef,
} from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, Vibration, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LayersSheet } from '../components/LayersSheet';
import ScaleBar from '../components/ScaleBar';
import { RouteNavPanel } from '../components/RouteNavPanel';
import { useTheme, type Palette } from '../components/theme';
import { WaypointEditor, type WaypointDraft } from '../components/WaypointEditor';
import { CHILE_CENTER, OVERLAYS } from '../lib/catalog';
import {
  addWaypoint, deleteWaypoint, getPoints, getTrack, kvGet, kvSet, listTracks, listWaypoints, updateWaypoint,
  type Track, type Waypoint,
} from '../lib/db';
import { boundsOf, fmtDistance, fmtDuration } from '../lib/geo';
import { cardinal } from '../lib/heading';
import { activeTrackId, ensurePermissions, startRecording, stopRecording } from '../lib/recording';
import { indexRoute, OFF_ROUTE_M, progressOn, type RouteIndex, type RouteProgress } from '../lib/route';
import { buildProfile } from '../lib/profile';
import { CATEGORIES } from '../lib/categories';
import { takeRecoveredLayer, useMapSettings } from '../lib/settings';
import { getTrip } from '../lib/safety';
import { fmtClock, fmtLeft, tripPhase, type Trip } from '../lib/trip';
import { router } from 'expo-router';
import { circlePolygon, conePolygon, metersPerPixel, useUserHeading } from '../lib/useUserHeading';

const MAP_ICONS = {
  'user-arrow': require('../../assets/map/user-arrow.png'),
  'user-arrow-stale': require('../../assets/map/user-arrow-stale.png'),
  'user-dot': require('../../assets/map/user-dot.png'),
  'wp-summit': require('../../assets/map/wp-summit.png'),
  'wp-water': require('../../assets/map/wp-water.png'),
  'wp-camp': require('../../assets/map/wp-camp.png'),
  'wp-viewpoint': require('../../assets/map/wp-viewpoint.png'),
  'wp-shelter': require('../../assets/map/wp-shelter.png'),
  'wp-danger': require('../../assets/map/wp-danger.png'),
  'wp-generic': require('../../assets/map/wp-generic.png'),
};
const WP_ICON_IDS = new Set(CATEGORIES.map((c) => `wp-${c.id}`));

// Botón de ubicación: libre → seguir con norte arriba → seguir con mi dirección arriba.
type Follow = 'off' | 'north' | 'heading';
const NEXT_FOLLOW: Record<Follow, Follow> = { off: 'north', north: 'heading', heading: 'off' };
const FOLLOW_ICON = { off: 'locate-outline', north: 'locate', heading: 'compass' } as const;

type FC = GeoJSON.FeatureCollection;
const emptyFC: FC = { type: 'FeatureCollection', features: [] };

function KeepAwake() {
  useKeepAwake();
  return null;
}

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const { c, scheme } = useTheme();
  const styles = useMemo(() => makeStyles(c), [c]);
  const { height: winH } = useWindowDimensions();
  const camera = useRef<CameraRef>(null);
  const params = useLocalSearchParams<{ focusTrack?: string; focusWp?: string; at?: string }>();
  const { basemap, setBasemap, overlays, toggleOverlay } = useMapSettings();

  const [tracks, setTracks] = useState<Track[]>([]);
  const [tracksFC, setTracksFC] = useState<FC>(emptyFC);
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const [recId, setRecId] = useState<number | null>(activeTrackId());
  const [liveFC, setLiveFC] = useState<FC>(emptyFC);
  const [live, setLive] = useState<Track | null>(null);
  const [follow, setFollow] = useState<Follow>('off');
  const [locOk, setLocOk] = useState(false);
  const [zoom, setZoom] = useState(10);
  const { fix, heading } = useUserHeading(locOk);
  // Aviso de calibrar la brújula: solo si sigue mala 20 s mientras la flecha guía (modo rumbo),
  // y al cerrarlo no vuelve a aparecer en 7 días.
  const [calibHiddenUntil, setCalibHiddenUntil] = useState(() => Number(kvGet('calib.hiddenUntil')) || 0);
  const lowSince = useRef<number | null>(null);
  const [calibWarn, setCalibWarn] = useState(false);
  const [mapBearing, setMapBearing] = useState(0);
  const mapCenter = useRef<[number, number]>(CHILE_CENTER);
  const [bottomH, setBottomH] = useState(76);
  // En pantallas bajas (≈ 360×640) el panel de ruta parte plegado para no tapar el mapa.
  const [navExpanded, setNavExpanded] = useState(() => winH >= 720);

  // Navegación por ruta
  const [navId, setNavId] = useState<number | null>(() => Number(kvGet('nav.trackId')) || null);
  const [route, setRoute] = useState<{ name: string; idx: RouteIndex } | null>(null);
  const [progress, setProgress] = useState<RouteProgress | null>(null);
  const [offRoute, setOffRoute] = useState(false);
  const hint = useRef<number | null>(null);
  const offCount = useRef(0);
  const lastCam = useRef(0);
  const [trip, setTrip] = useState<Trip | null>(getTrip);

  useEffect(() => {
    const low = follow === 'heading' && heading.source === 'compass' && heading.lowCompassAccuracy && Date.now() > calibHiddenUntil;
    if (!low) {
      lowSince.current = null;
      setCalibWarn(false);
      return;
    }
    lowSince.current ??= Date.now();
    const h = setTimeout(() => setCalibWarn(true), Math.max(0, 20_000 - (Date.now() - lowSince.current)));
    return () => clearTimeout(h);
  }, [follow, heading.source, heading.lowCompassAccuracy, calibHiddenUntil]);
  const hideCalib = () => {
    const until = Date.now() + 7 * 86_400_000;
    kvSet('calib.hiddenUntil', String(until));
    setCalibHiddenUntil(until);
  };

  // Si una capa cerró la app la vez anterior, se desactivó sola: avisar una vez.
  useEffect(() => {
    const name = takeRecoveredLayer();
    if (name) Alert.alert('Capa desactivada', `La app se cerró al activar "${name}" y se desactivó para que puedas seguir usándola.`);
  }, []);
  useEffect(() => {
    if (!trip) return;
    const h = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(h);
  }, [trip]);
  const [layersOpen, setLayersOpen] = useState(false);
  const [draft, setDraft] = useState<WaypointDraft | null>(null);
  const [now, setNow] = useState(Date.now());

  const reload = useCallback(() => {
    const all = listTracks();
    setTracks(all);
    const active = activeTrackId();
    setTracksFC({
      type: 'FeatureCollection',
      features: all
        .filter((t) => t.visible && t.id !== active)
        .map((t) => ({
          type: 'Feature',
          id: t.id,
          properties: { id: t.id, name: t.name },
          geometry: { type: 'LineString', coordinates: getPoints(t.id).map((p) => [p.lon, p.lat]) },
        })),
    });
    setWaypoints(listWaypoints());
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
      setNavId(Number(kvGet('nav.trackId')) || null);
      setTrip(getTrip());
    }, [reload]),
  );

  // Cargar la ruta a seguir
  useEffect(() => {
    hint.current = null;
    offCount.current = 0;
    setOffRoute(false);
    setProgress(null);
    if (navId == null) return setRoute(null);
    const t = getTrack(navId);
    if (!t) {
      kvSet('nav.trackId', null);
      return setRoute(null);
    }
    setRoute({ name: t.name, idx: indexRoute(getPoints(navId)) });
  }, [navId]);

  const navProfile = useMemo(() => (route ? buildProfile(route.idx) : null), [route]);

  // Avance sobre la ruta y alerta de fuera de ruta (3 lecturas seguidas > 40 m)
  useEffect(() => {
    if (!route || !fix) return;
    const pr = progressOn(route.idx, fix, hint.current);
    if (!pr) return;
    hint.current = pr.segment;
    setProgress(pr);
    const far = pr.offRoute > OFF_ROUTE_M + (fix.accuracy ?? 0) / 2;
    offCount.current = far ? offCount.current + 1 : 0;
    if (offCount.current === 3) Vibration.vibrate([0, 300, 150, 300]);
    setOffRoute(offCount.current >= 3);
  }, [fix, route]);

  // Seguir al usuario con la cámara (máx. ~1 vez por segundo)
  useEffect(() => {
    if (follow === 'off' || !fix) return;
    const t = Date.now();
    if (t - lastCam.current < 800) return;
    lastCam.current = t;
    camera.current?.easeTo({
      center: [fix.lon, fix.lat],
      bearing: follow === 'heading' && heading.bearing != null ? heading.bearing : 0,
      duration: 700,
    });
  }, [fix, heading.bearing, follow]);

  const userFC = useMemo<FC>(() => {
    if (!fix) return emptyFC;
    const features: GeoJSON.Feature[] = [];
    if (fix.accuracy && fix.accuracy > 8) {
      features.push({ type: 'Feature', properties: { kind: 'acc' }, geometry: circlePolygon(fix, fix.accuracy) });
    }
    if (heading.source === 'compass' && heading.bearing != null) {
      const r = metersPerPixel(fix.lat, zoom) * 70;
      features.push({ type: 'Feature', properties: { kind: 'cone' }, geometry: conePolygon(fix, heading.bearing, heading.coneDeg, r) });
    }
    const icon = heading.source === 'course' ? 'user-arrow' : heading.source === 'stale' && heading.bearing != null ? 'user-arrow-stale' : 'user-dot';
    features.push({
      type: 'Feature',
      properties: { kind: 'me', icon, bearing: heading.source === 'compass' ? 0 : heading.bearing ?? 0 },
      geometry: { type: 'Point', coordinates: [fix.lon, fix.lat] },
    });
    return { type: 'FeatureCollection', features };
  }, [fix, heading, zoom]);

  const navFC = useMemo<FC>(
    () =>
      route
        ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.idx.pts.map((p) => [p.lon, p.lat]) } }] }
        : emptyFC,
    [route],
  );

  function stopNav() {
    kvSet('nav.trackId', null);
    setNavId(null);
  }

  // Refresco de la grabación en curso (la tarea en segundo plano escribe en SQLite).
  useEffect(() => {
    if (recId == null) return;
    const tick = () => {
      const pts = getPoints(recId);
      setLiveFC({
        type: 'FeatureCollection',
        features: pts.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.map((p) => [p.lon, p.lat]) } }] : [],
      });
      setLive(getTrack(recId));
      setNow(Date.now());
    };
    tick();
    const h = setInterval(tick, 2000);
    return () => clearInterval(h);
  }, [recId]);

  // Encuadra una ruta completa. Se apaga el seguimiento: si no, la cámara vuelve a la posición.
  const fitTrack = useCallback(
    (trackId: number) => {
      const b = boundsOf(getPoints(trackId));
      if (!b) return;
      setFollow('off');
      camera.current?.fitBounds(b, { padding: { top: 110, bottom: bottomH + 40, left: 40, right: 72 }, duration: 800 });
    },
    [bottomH],
  );

  // Enfocar un track o waypoint al venir desde "Guardados". `at` cambia en cada toque,
  // así "Ver en el mapa" vuelve a centrar aunque sea la misma ruta.
  useEffect(() => {
    if (params.focusTrack) fitTrack(Number(params.focusTrack));
    else if (params.focusWp) {
      const w = listWaypoints().find((x) => x.id === Number(params.focusWp));
      if (w) {
        setFollow('off');
        camera.current?.flyTo({ center: [w.lon, w.lat], zoom: 15 });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.focusTrack, params.focusWp, params.at]);

  // Primer arranque: centrar en el usuario si da permiso.
  useEffect(() => {
    (async () => {
      const p = await ensurePermissions(false);
      if (!p.ok) return;
      setLocOk(true);
      const last = await Location.getLastKnownPositionAsync();
      if (last) camera.current?.jumpTo({ center: [last.coords.longitude, last.coords.latitude], zoom: 13 });
    })().catch(() => {});
  }, []);

  const wpFC = useMemo<FC>(
    () => ({
      type: 'FeatureCollection',
      features: waypoints
        .filter((w) => w.visible)
        .map((w) => {
          const icon = `wp-${w.category ?? 'generic'}`;
          return {
            type: 'Feature', id: w.id,
            properties: { id: w.id, name: w.name, icon: WP_ICON_IDS.has(icon) ? icon : 'wp-generic' },
            geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
          };
        }),
    }),
    [waypoints],
  );

  async function toggleRecording() {
    try {
      if (recId == null) {
        const id = await startRecording();
        setRecId(id);
        setLocOk(true);
        setFollow('north');
      } else {
        const id = await stopRecording();
        setRecId(null);
        setLiveFC(emptyFC);
        setLive(null);
        reload();
        const t = id != null ? getTrack(id) : null;
        if (t) Alert.alert('Recorrido guardado', `${t.name}\n${fmtDistance(t.distance_m)} · +${Math.round(t.gain_m)} m`);
      }
    } catch (e) {
      Alert.alert('No se pudo grabar', String((e as Error).message ?? e));
    }
  }

  async function waypointHere() {
    const p = await ensurePermissions(false);
    if (!p.ok) return Alert.alert('Ubicación', p.reason);
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    setDraft({ name: '', lat: pos.coords.latitude, lon: pos.coords.longitude, ele: pos.coords.altitude });
  }

  function saveDraft(d: WaypointDraft) {
    if (d.id) updateWaypoint(d.id, d);
    else addWaypoint(d);
    setDraft(null);
    reload();
  }

  const activeOverlays = OVERLAYS.filter((o) => overlays.includes(o.id));
  const elapsed = live ? now - live.started_at : 0;

  const halo = scheme === 'dark' ? '#0E1311' : '#FFFFFF';
  const labelColor = scheme === 'dark' ? '#F2F5F3' : '#102030';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {recId != null ? <KeepAwake /> : null}
      <Map
        style={{ flex: 1 }}
        mapStyle={basemap.styleUrl}
        compass={false}
        scaleBar={false}
        attributionPosition={{ bottom: bottomH + 20, left: 12 }}
        onLongPress={(e) => {
          const [lon, lat] = e.nativeEvent.lngLat;
          setDraft({ name: '', lat, lon });
        }}
        onRegionDidChange={(e) => {
          kvSet('map.lastBounds', JSON.stringify(e.nativeEvent.bounds));
          kvSet('map.lastZoom', String(e.nativeEvent.zoom));
          setZoom(e.nativeEvent.zoom);
          setMapBearing(e.nativeEvent.bearing ?? 0);
          mapCenter.current = e.nativeEvent.center as [number, number];
          if (e.nativeEvent.userInteraction) setFollow('off');
        }}
      >
        <Camera ref={camera} initialViewState={{ center: CHILE_CENTER, zoom: 10 }} />
        <Images images={MAP_ICONS} />

        {activeOverlays.map((o) =>
          o.kind === 'hillshade' ? (
            <RasterDEMSource key={o.id} id={o.id} tiles={o.tiles} tileSize={o.tileSize} maxzoom={o.maxzoom} encoding={o.encoding} attribution={o.attribution}>
              <Layer type="hillshade" id={`${o.id}-layer`} paint={{ 'hillshade-exaggeration': o.opacity }} />
            </RasterDEMSource>
          ) : (
            <RasterSource key={o.id} id={o.id} tiles={o.tiles} tileSize={o.tileSize} maxzoom={o.maxzoom} attribution={o.attribution}>
              <Layer type="raster" id={`${o.id}-layer`} paint={{ 'raster-opacity': o.opacity }} />
            </RasterSource>
          ),
        )}

        <GeoJSONSource id="saved-tracks" data={tracksFC}>
          <Layer type="line" id="saved-tracks-casing" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.casing, 'line-width': 6 }} />
          <Layer type="line" id="saved-tracks-line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.accent, 'line-width': 3.5, 'line-opacity': 0.75 }} />
        </GeoJSONSource>

        {/* Ruta a seguir: naranja baliza, encima de los tracks guardados */}
        <GeoJSONSource id="nav-route" data={navFC}>
          <Layer type="line" id="nav-route-casing" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.casing, 'line-width': 9 }} />
          <Layer type="line" id="nav-route-line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.accent, 'line-width': 5 }} />
        </GeoJSONSource>

        <GeoJSONSource id="live-track" data={liveFC}>
          <Layer type="line" id="live-track-casing" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.casing, 'line-width': 7 }} />
          <Layer type="line" id="live-track-line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': c.danger, 'line-width': 4 }} />
        </GeoJSONSource>

        <GeoJSONSource
          id="waypoints"
          data={wpFC}
          onPress={(e) => {
            const f = e.nativeEvent.features?.[0];
            const w = waypoints.find((x) => x.id === Number(f?.properties?.id));
            if (w) {
              e.stopPropagation?.();
              setDraft({ ...w });
            }
          }}
        >
          <Layer
            type="symbol"
            id="waypoints-icon"
            layout={{
              'icon-image': ['get', 'icon'], 'icon-size': 0.5, 'icon-allow-overlap': true,
              'text-field': ['get', 'name'], 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-optional': true,
              'text-font': ['Noto Sans Regular'],
            }}
            paint={{ 'text-color': labelColor, 'text-halo-color': halo, 'text-halo-width': 1.6 }}
          />
        </GeoJSONSource>

        {/* Ubicación propia: precisión + cono de brújula + flecha/punto */}
        <GeoJSONSource id="me" data={userFC}>
          <Layer type="fill" id="me-acc" filter={['==', ['get', 'kind'], 'acc']} paint={{ 'fill-color': '#1E88E5', 'fill-opacity': 0.12 }} />
          <Layer type="fill" id="me-cone" filter={['==', ['get', 'kind'], 'cone']} paint={{ 'fill-color': '#1E88E5', 'fill-opacity': 0.28 }} />
          <Layer
            type="symbol"
            id="me-icon"
            filter={['==', ['get', 'kind'], 'me']}
            layout={{
              'icon-image': ['get', 'icon'],
              'icon-size': 0.5,
              'icon-rotate': ['get', 'bearing'],
              'icon-rotation-alignment': 'map',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            }}
          />
        </GeoJSONSource>
      </Map>
      <ScaleBar lat={mapCenter.current[1]} zoom={zoom} color={scheme === 'dark' ? '#F2F5F3' : '#14201A'} halo={scheme === 'dark' ? '#000' : '#fff'} style={{ bottom: bottomH + 44 }} />

      {/* ARRIBA: un solo bloque compacto (máx. 2 filas + aviso) */}
      <View style={[styles.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        {live ? (
          <View style={styles.stats} accessibilityRole="summary">
            <Stat c={c} label="Tiempo" value={fmtDuration(elapsed)} rec />
            <Stat c={c} label="Distancia" value={fmtDistance(live.distance_m)} />
            <Stat c={c} label="Desnivel +" value={`${Math.round(live.gain_m)} m`} />
            <Stat c={c} label="Rumbo" value={heading.bearing != null && heading.source !== 'stale' ? `${Math.round(heading.bearing)}° ${cardinal(heading.bearing)}` : '—'} />
          </View>
        ) : null}
        <View style={styles.rowTop} pointerEvents="box-none">
          <Pressable style={styles.sos} hitSlop={8} onPress={() => openSos()} accessibilityLabel="Emergencia: coordenadas y números">
            <Text style={styles.sosText}>SOS</Text>
          </Pressable>
          {trip ? (
            <Pressable style={styles.tripChip} onPress={() => router.navigate('/salida')} accessibilityLabel="Ver la salida en curso">
              <Ionicons name="shield-checkmark" size={16} color={tripPhase(trip, now) === 'on_time' ? c.primary : c.danger} />
              <Text style={[styles.tripText, { fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                Regreso {fmtClock(trip.returnBy)} · {fmtLeft(trip.returnBy - now)}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {calibWarn ? (
          <Pressable style={styles.warnChip} onPress={hideCalib} accessibilityHint="Toca para ocultar por 7 días">
            <Ionicons name="compass" size={16} color={c.warningText} />
            <Text style={styles.warnText}>Brújula imprecisa: mueve el teléfono en forma de 8</Text>
            <Ionicons name="close" size={16} color={c.warningText} />
          </Pressable>
        ) : null}
      </View>

      {/* DERECHA, zona del pulgar: capas, norte y ubicación */}
      <View style={[styles.side, { bottom: bottomH + 24 }]} pointerEvents="box-none">
        {Math.abs(mapBearing) > 1 ? (
          <Fab c={c} label="Volver al norte arriba" onPress={() => {
            if (follow === 'heading') setFollow('north');
            camera.current?.easeTo({ center: mapCenter.current, bearing: 0, duration: 400 });
          }}>
            <Ionicons name="navigate" size={22} color={c.danger} style={{ transform: [{ rotate: `${-mapBearing - 45}deg` }] }} />
          </Fab>
        ) : null}
        <Fab c={c} label="Capas y apariencia" onPress={() => setLayersOpen(true)}>
          <Ionicons name="layers" size={22} color={c.text} />
        </Fab>
        <Fab
          c={c}
          active={follow !== 'off'}
          label={follow === 'off' ? 'Seguir mi ubicación' : follow === 'north' ? 'Girar el mapa con mi dirección' : 'Dejar de seguir'}
          onPress={() => {
            setLocOk(true);
            lastCam.current = 0;
            setFollow(NEXT_FOLLOW[follow]);
          }}
        >
          <Ionicons name={FOLLOW_ICON[follow]} size={22} color={follow !== 'off' ? c.onPrimary : c.text} />
        </Fab>
      </View>

      {/* ABAJO: panel de ruta (plegable) + barra de acciones */}
      <View style={styles.bottom} onLayout={(e) => setBottomH(e.nativeEvent.layout.height)} pointerEvents="box-none">
        {route ? (
          <RouteNavPanel
            name={route.name}
            total={route.idx.total}
            progress={progress}
            profile={navProfile}
            offRoute={offRoute}
            expanded={navExpanded}
            onToggle={() => setNavExpanded((v) => !v)}
            onClose={stopNav}
            onCenter={() => navId != null && fitTrack(navId)}
          />
        ) : null}
        <View style={styles.actions}>
          <Pressable style={styles.wpBtn} onPress={waypointHere} accessibilityLabel="Crear waypoint en mi posición">
            <Ionicons name="flag" size={20} color={c.waypoint} />
            <Text style={styles.wpText}>Waypoint</Text>
          </Pressable>
          <Pressable style={[styles.recBtn, { backgroundColor: recId != null ? c.dangerFill : c.primary }]} onPress={toggleRecording}>
            <Ionicons name={recId != null ? 'stop' : 'radio-button-on'} size={20} color={recId != null ? c.onDanger : c.onPrimary} />
            <Text style={[styles.recText, { color: recId != null ? c.onDanger : c.onPrimary }]}>{recId != null ? 'Detener grabación' : 'Grabar recorrido'}</Text>
          </Pressable>
        </View>
      </View>

      <LayersSheet
        visible={layersOpen}
        onClose={() => setLayersOpen(false)}
        basemap={basemap}
        onBasemap={setBasemap}
        overlays={overlays}
        onToggleOverlay={toggleOverlay}
      />
      <WaypointEditor
        draft={draft}
        onCancel={() => setDraft(null)}
        onSave={saveDraft}
        onDelete={(id) => {
          deleteWaypoint(id);
          setDraft(null);
          reload();
        }}
      />
    </View>
  );
}

function Fab({ c, onPress, active, label, children }: { c: Palette; onPress: () => void; active?: boolean; label: string; children: React.ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
        backgroundColor: active ? c.primary : c.surface, borderWidth: 1, borderColor: active ? c.primary : c.border,
        shadowColor: c.shadow, shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4,
      }}
    >
      {children}
    </Pressable>
  );
}

function Stat({ c, label, value, rec }: { c: Palette; label: string; value: string; rec?: boolean }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {rec ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.danger }} /> : null}
        <Text style={{ fontSize: 16, fontWeight: '800', color: c.text, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      </View>
      <Text style={{ fontSize: 11, color: c.muted }}>{label}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) => {
  const shadow = { shadowColor: c.shadow, shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4 };
  return StyleSheet.create({
    top: { position: 'absolute', left: 12, right: 12, gap: 8 },
    stats: { flexDirection: 'row', backgroundColor: c.surface, borderRadius: 16, paddingVertical: 8, borderWidth: 1, borderColor: c.border, ...shadow },
    rowTop: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    sos: { width: 56, height: 48, borderRadius: 14, backgroundColor: c.dangerFill, alignItems: 'center', justifyContent: 'center', ...shadow },
    sosText: { color: c.onDanger, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
    tripChip: { flex: 1, height: 48, borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, ...shadow },
    tripText: { color: c.text, fontWeight: '700', fontSize: 14, flexShrink: 1 },
    warnChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: 14, padding: 10, borderWidth: 1, borderColor: c.warning, minHeight: 44 },
    warnText: { color: c.warningText, fontSize: 13, fontWeight: '700', flex: 1 },
    side: { position: 'absolute', right: 12, gap: 10 },
    bottom: { position: 'absolute', left: 12, right: 12, bottom: 12, gap: 10 },
    actions: { flexDirection: 'row', gap: 10 },
    wpBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 52, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, ...shadow },
    wpText: { color: c.text, fontWeight: '700', fontSize: 15 },
    recBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 16, ...shadow },
    recText: { fontWeight: '800', fontSize: 15 },
  });
};
