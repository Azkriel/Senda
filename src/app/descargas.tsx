import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTheme } from '../components/theme';
import { BASEMAPS } from '../lib/catalog';
import { getPoints, kvGet, listTracks, type Track } from '../lib/db';
import { fmtDistance, type Bounds } from '../lib/geo';
import { deletePacks, downloadArea, downloadRoute, fmtBytes, listPacks, planDownload, planRoute, type PackInfo } from '../lib/offline';
import { matchesName } from '../lib/offlineplan';
import { getBasemap } from '../lib/settings';

type Group = { key: string; name: string; basemapId: string; trackId: number | null; packs: PackInfo[]; pct: number; bytes: number };

function groupPacks(packs: PackInfo[]): Group[] {
  const map = new Map<string, Group>();
  for (const p of packs) {
    const key = p.trackId != null ? `t${p.trackId}:${p.basemapId}` : `a${p.pack.id}`;
    const g = map.get(key) ?? { key, name: p.name, basemapId: p.basemapId, trackId: p.trackId, packs: [], pct: 0, bytes: 0 };
    g.packs.push(p);
    map.set(key, g);
  }
  return [...map.values()].map((g) => ({
    ...g,
    pct: g.packs.reduce((a, p) => a + (p.status?.percentage ?? 0), 0) / Math.max(g.packs[0]?.parts ?? 1, g.packs.length),
    bytes: g.packs.reduce((a, p) => a + (p.status?.completedResourceSize ?? 0), 0),
  }));
}

export default function Descargas() {
  const { c: colors, ui } = useTheme();
  const [packs, setPacks] = useState<PackInfo[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [routeProgress, setRouteProgress] = useState<{ id: number; pct: number } | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);

  const reload = useCallback(() => {
    listPacks().then(setPacks).catch(() => setPacks([]));
    setTracks(listTracks());
    try {
      const b = JSON.parse(kvGet('map.lastBounds') ?? 'null');
      setBounds(Array.isArray(b) && b.length === 4 ? (b as Bounds) : null);
    } catch {
      setBounds(null);
    }
  }, []);
  useFocusEffect(reload);

  const basemap = getBasemap();
  const plan = bounds && basemap.offline.allowed ? planDownload(basemap, bounds, 15) : null;
  const groups = useMemo(() => groupPacks(packs), [packs]);
  const found = useMemo(() => tracks.filter((t) => matchesName(t.name, query)).slice(0, 30), [tracks, query]);
  const downloadedTrack = (id: number) => groups.find((g) => g.trackId === id && g.basemapId === basemap.id && g.pct >= 99.5);

  async function startArea() {
    if (!bounds || !plan) return;
    if (!plan.ok) {
      return Alert.alert('Área muy grande', 'Acerca el mapa a una zona más pequeña. Cada descarga tiene un límite de tiles del proveedor; puedes hacer varias descargas contiguas o descargar una ruta guardada.');
    }
    setProgress(0);
    try {
      await downloadArea(
        basemap,
        name.trim() || `Área ${new Date().toLocaleDateString('es-CL')}`,
        bounds,
        plan.maxZoom,
        (pct) => {
          setProgress(pct);
          if (pct >= 100) {
            setProgress(null);
            setName('');
            reload();
          }
        },
        (msg) => {
          setProgress(null);
          Alert.alert('Error de descarga', msg);
        },
      );
    } catch (e) {
      setProgress(null);
      Alert.alert('Error de descarga', String((e as Error).message ?? e));
    }
  }

  async function startRoute(t: Track) {
    if (routeProgress) return;
    const pts = getPoints(t.id);
    const p = planRoute(basemap, pts);
    if (!p) return Alert.alert('Ruta muy larga', 'No cabe con buen detalle. Descárgala por partes con "Descargar el área visible".');
    const go = async () => {
      setRouteProgress({ id: t.id, pct: 0 });
      try {
        await downloadRoute(basemap, t, pts, (pct) => setRouteProgress({ id: t.id, pct }));
        Alert.alert('Ruta descargada', `"${t.name}" ya se puede ver sin conexión en el mapa ${basemap.name}.`);
      } catch (e) {
        Alert.alert('Error de descarga', String((e as Error).message ?? e));
      } finally {
        setRouteProgress(null);
        reload();
      }
    };
    Alert.alert(
      'Descargar ruta sin conexión',
      `"${t.name}" en ${basemap.name}: franja de ~500 m a cada lado, detalle hasta zoom ${p.maxZoom}, ~${p.tiles.toLocaleString('es-CL')} tiles${p.boxes.length > 1 ? ` en ${p.boxes.length} partes` : ''}.${p.truncated ? '\nEs una ruta larga: se bajó un poco el detalle para no pasar el límite del proveedor.' : ''}`,
      [{ text: 'Cancelar', style: 'cancel' }, { text: 'Descargar', onPress: go }],
    );
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <View style={[ui.card, { gap: 10 }]}>
        <Text style={ui.h2}>Descargar una ruta guardada</Text>
        {!basemap.offline.allowed ? (
          <Text style={ui.muted}>El mapa base actual ({basemap.name}) no permite descarga. Cambia de mapa base en Capas.</Text>
        ) : (
          <>
            <Text style={ui.muted}>Baja el mapa a lo largo del recorrido ({basemap.name}).</Text>
            <View style={[ui.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0 }]}>
              <Ionicons name="search" size={18} color={colors.muted} />
              <TextInput
                style={{ flex: 1, color: colors.text, fontSize: 16, minHeight: 46 }}
                placeholder="Buscar ruta por nombre"
                placeholderTextColor={colors.muted}
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                accessibilityLabel="Buscar ruta guardada por nombre"
              />
              {query ? (
                <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Borrar búsqueda">
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>
            {tracks.length === 0 ? (
              <Text style={ui.muted}>Aún no tienes rutas guardadas. Impórtalas o grábalas y aparecerán aquí.</Text>
            ) : found.length === 0 ? (
              <Text style={ui.muted}>Ninguna ruta se llama así.</Text>
            ) : (
              found.map((t) => {
                const dl = downloadedTrack(t.id);
                const busy = routeProgress?.id === t.id;
                return (
                  <View key={t.id} style={[ui.row, { alignItems: 'center' }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }} numberOfLines={1}>{t.name}</Text>
                      <Text style={ui.muted}>{fmtDistance(t.distance_m)}{dl ? ` · descargada (${fmtBytes(dl.bytes)})` : ''}</Text>
                    </View>
                    <Pressable
                      style={[dl ? ui.btnGhost : ui.btn, { paddingHorizontal: 14, minHeight: 44, opacity: routeProgress && !busy ? 0.5 : 1 }]}
                      disabled={!!routeProgress}
                      onPress={() => startRoute(t)}
                      accessibilityLabel={`${dl ? 'Volver a descargar' : 'Descargar'} ${t.name}`}
                    >
                      <Text style={dl ? ui.btnGhostText : ui.btnText}>{busy ? `${Math.round(routeProgress!.pct)}%` : dl ? 'Actualizar' : 'Descargar'}</Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </>
        )}
      </View>

      <View style={[ui.card, { gap: 10 }]}>
        <Text style={ui.h2}>Descargar el área visible del mapa</Text>
        {!basemap.offline.allowed ? (
          <Text style={ui.muted}>El mapa base actual ({basemap.name}) no permite descarga. Cambia de mapa base en Capas.</Text>
        ) : !bounds ? (
          <Text style={ui.muted}>Mueve el mapa a la zona que quieres guardar y vuelve a esta pestaña.</Text>
        ) : (
          <>
            <Text style={ui.muted}>
              Mapa: {basemap.name}{'\n'}
              Detalle hasta zoom {plan!.maxZoom} · ~{plan!.tiles.toLocaleString('es-CL')} tiles
              {plan!.limitedByCap ? `\nLimitado por el máximo del proveedor (${plan!.cap.toLocaleString('es-CL')} tiles). Acerca el mapa para más detalle.` : ''}
            </Text>
            <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="Nombre (ej. Cajón del Maipo)" value={name} onChangeText={setName} />
            <View style={ui.row}>
              <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={() => router.navigate('/')}><Text style={ui.btnGhostText}>Ajustar en el mapa</Text></Pressable>
              <Pressable style={[ui.btn, { flex: 1 }, progress != null && { opacity: 0.6 }]} disabled={progress != null} onPress={startArea}>
                <Text style={ui.btnText}>{progress != null ? `Descargando ${Math.round(progress)}%` : 'Descargar'}</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>

      <Text style={[ui.label, { marginTop: 4 }]}>GUARDADO EN EL TELÉFONO</Text>
      {groups.length === 0 ? <Text style={ui.muted}>Todavía no hay mapas descargados.</Text> : null}
      {groups.map((g) => {
        const bm = BASEMAPS.find((b) => b.id === g.basemapId);
        return (
          <View key={g.key} style={[ui.card, ui.row, { alignItems: 'center' }]}>
            <Ionicons name={g.trackId != null ? 'trail-sign-outline' : 'map-outline'} size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={ui.h2} numberOfLines={1}>{g.name}</Text>
              <Text style={ui.muted}>
                {g.trackId != null ? 'Ruta' : 'Área'} · {bm?.name ?? 'Mapa'} · {Math.min(100, Math.round(g.pct))}% · {fmtBytes(g.bytes)}
              </Text>
            </View>
            <Pressable
              hitSlop={10}
              style={{ padding: 8 }}
              accessibilityLabel={`Eliminar ${g.name}`}
              onPress={() =>
                Alert.alert('Eliminar del teléfono', `¿Eliminar el mapa descargado de "${g.name}"?`, [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Eliminar', style: 'destructive', onPress: () => deletePacks(g.packs.map((p) => p.pack.id)).then(reload) },
                ])
              }
            >
              <Ionicons name="trash-outline" size={22} color={colors.danger} />
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}
