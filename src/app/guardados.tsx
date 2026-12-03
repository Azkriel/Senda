import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { TrackDetail } from '../components/TrackDetail';
import { useTheme } from '../components/theme';
import { categoryOf } from '../lib/categories';
import {
  deleteTrack, deleteWaypoint, getPoints, kvGet, kvSet, listTracks, listWaypoints, renameTrack, setTrackVisible, setWaypointVisible,
  type Track, type Waypoint,
} from '../lib/db';
import { exportAllWaypoints, exportTrack, importFromLink, pickAndImport, type ImportCount } from '../lib/files';
import { fmtCoord, fmtDistance, fmtDuration } from '../lib/geo';
import { sparkPath } from '../lib/profile';
import { activeTrackId } from '../lib/recording';

type Tab = 'tracks' | 'waypoints';
type TrackRow = Track & { spark: string };

export default function Guardados() {
  const { c, ui } = useTheme();
  const [tab, setTab] = useState<Tab>('tracks');
  const [tracks, setTracks] = useState<TrackRow[]>([]);
  const [wps, setWps] = useState<Waypoint[]>([]);
  const [renaming, setRenaming] = useState<Track | null>(null);
  const [newName, setNewName] = useState('');
  const [detail, setDetail] = useState<Track | null>(null);
  const [navId, setNavId] = useState<number | null>(null);

  const reload = useCallback(() => {
    setTracks(listTracks().map((t) => ({ ...t, spark: sparkPath(getPoints(t.id), 88, 40) })));
    setWps(listWaypoints());
    setNavId(Number(kvGet('nav.trackId')) || null);
  }, []);
  useFocusEffect(reload);

  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  function done(r: ImportCount) {
    reload();
    Alert.alert('Importación lista', `${r.tracks} track(s) y ${r.waypoints} waypoint(s) importados.${r.names.length ? `\n\n${r.names.slice(0, 5).join('\n')}` : ''}`);
  }
  async function doImport() {
    try {
      const r = await pickAndImport();
      if (r) done(r);
    } catch (e) {
      Alert.alert('No se pudo importar', String((e as Error).message ?? e));
    }
  }
  async function doLink() {
    setBusy(true);
    try {
      done(await importFromLink(link));
      setLink('');
      setLinkOpen(false);
    } catch (e) {
      Alert.alert('No se pudo importar el link', String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete(label: string, fn: () => void) {
    Alert.alert('Eliminar', `¿Eliminar "${label}"? No se puede deshacer.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => { fn(); reload(); } },
    ]);
  }

  function follow(t: Track) {
    kvSet('nav.trackId', String(t.id));
    setDetail(null);
    router.navigate({ pathname: '/', params: { focusTrack: String(t.id), at: String(Date.now()) } });
  }

  const active = activeTrackId();
  const Seg = ({ id, label }: { id: Tab; label: string }) => (
    <Pressable
      onPress={() => setTab(id)}
      accessibilityRole="tab"
      accessibilityState={{ selected: tab === id }}
      style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === id ? c.surface : 'transparent', borderWidth: tab === id ? 1 : 0, borderColor: c.border }}
    >
      <Text style={{ color: tab === id ? c.text : c.muted, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={ui.screen}>
      <View style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: 14, padding: 4, gap: 4 }}>
          <Seg id="tracks" label={`Tracks (${tracks.length})`} />
          <Seg id="waypoints" label={`Waypoints (${wps.length})`} />
        </View>
        <View style={ui.row}>
          <Pressable style={[ui.btn, { flex: 1, flexDirection: 'row', gap: 6 }]} onPress={doImport}>
            <Ionicons name="download-outline" size={18} color={c.onPrimary} />
            <Text style={ui.btnText}>Importar archivo</Text>
          </Pressable>
          <Pressable style={[ui.btnGhost, { flexDirection: 'row', gap: 6, paddingHorizontal: 14 }]} onPress={() => setLinkOpen((v) => !v)} accessibilityLabel="Importar desde un link">
            <Ionicons name="link-outline" size={18} color={c.text} />
            <Text style={ui.btnGhostText}>Link</Text>
          </Pressable>
          {tab === 'waypoints' && wps.length ? (
            <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={() => exportAllWaypoints()}><Text style={ui.btnGhostText}>Exportar todos</Text></Pressable>
          ) : null}
        </View>
        {linkOpen ? (
          <View style={[ui.card, { gap: 8 }]}>
            <Text style={ui.muted}>Pega un link a un archivo (.gpx, .kml, .kmz, .geojson, .tcx) o a una ruta de Gaia GPS o Wikiloc.</Text>
            <TextInput style={ui.input} value={link} onChangeText={setLink} placeholder="https://…" placeholderTextColor={c.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Pressable style={[ui.btn, { opacity: busy || !link.trim() ? 0.6 : 1 }]} disabled={busy || !link.trim()} onPress={doLink}>
              <Text style={ui.btnText}>{busy ? 'Importando…' : 'Importar desde el link'}</Text>
            </Pressable>
            <Text style={ui.muted}>También puedes abrir un archivo GPX, KML, KMZ, GeoJSON o TCX desde Descargas, WhatsApp o el correo y elegir Senda.</Text>
          </View>
        ) : null}
      </View>

      {tab === 'tracks' ? (
        <FlatList
          data={tracks}
          keyExtractor={(t) => String(t.id)}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24, gap: 10 }}
          ListEmptyComponent={<Text style={[ui.muted, { textAlign: 'center', marginTop: 40 }]}>Aún no hay tracks. Graba uno desde el mapa o importa un GPX.</Text>}
          renderItem={({ item: t }) => {
            const isNav = navId === t.id;
            return (
              <View style={[ui.card, { gap: 10 }, isNav && { borderColor: c.accent, borderWidth: 2 }]}>
                <Pressable style={ui.row} onPress={() => setDetail(t)} accessibilityHint="Abre el detalle del track">
                  <View style={{ flex: 1 }}>
                    <Text style={ui.h2} numberOfLines={1}>{t.name}{t.id === active ? '  ● grabando' : ''}</Text>
                    <Text style={[ui.muted, ui.num]}>
                      {new Date(t.started_at).toLocaleDateString('es-CL')}
                      {t.ended_at && t.ended_at - t.started_at > 60_000 ? ` · ${fmtDuration(t.ended_at - t.started_at)}` : ''}
                      {t.source === 'imported' ? ' · importado' : ''}
                    </Text>
                  </View>
                  <View style={{ width: 88, height: 40, borderRadius: 10, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
                    {t.spark ? (
                      <Svg width={88} height={40}><Path d={t.spark} stroke={c.accent} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
                    ) : null}
                  </View>
                </Pressable>
                <View style={[ui.row, { gap: 12 }]}>
                  <Text style={[ui.num, { color: c.text, fontWeight: '800', backgroundColor: c.surfaceAlt, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 }]}>{fmtDistance(t.distance_m)}</Text>
                  <Text style={[ui.num, { color: c.primary, fontWeight: '800' }]}>+{Math.round(t.gain_m)} m</Text>
                  <Text style={[ui.num, { color: c.muted, fontWeight: '700' }]}>−{Math.round(t.loss_m)} m</Text>
                </View>
                <View style={[ui.row, { borderTopWidth: 1, borderTopColor: c.border, paddingTop: 8 }]}>
                  {t.id !== active ? (
                    <Pressable
                      onPress={() => follow(t)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: isNav ? c.accent : c.surfaceAlt, marginRight: 'auto' }}
                    >
                      <Ionicons name="navigate" size={16} color={isNav ? c.onAccent : c.primary} />
                      <Text style={{ color: isNav ? c.onAccent : c.primary, fontWeight: '800' }}>{isNav ? 'Siguiendo' : 'Seguir ruta'}</Text>
                    </Pressable>
                  ) : <View style={{ marginRight: 'auto' }} />}
                  <Icon c={c} name={t.visible ? 'eye' : 'eye-off'} label={t.visible ? 'Ocultar del mapa' : 'Mostrar en el mapa'} onPress={() => { setTrackVisible(t.id, !t.visible); reload(); }} />
                  <Icon c={c} name="pencil" label="Renombrar" onPress={() => { setRenaming(t); setNewName(t.name); }} />
                  <Icon c={c} name="share-outline" label="Exportar GPX" onPress={() => exportTrack(t.id)} />
                  {t.id !== active ? (
                    <Icon c={c} name="trash-outline" color={c.danger} label="Eliminar" onPress={() => confirmDelete(t.name, () => { if (Number(kvGet('nav.trackId')) === t.id) kvSet('nav.trackId', null); deleteTrack(t.id); })} />
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      ) : (
        <FlatList
          data={wps}
          keyExtractor={(w) => String(w.id)}
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24, gap: 10 }}
          ListEmptyComponent={<Text style={[ui.muted, { textAlign: 'center', marginTop: 40 }]}>Mantén presionado el mapa para crear un waypoint.</Text>}
          renderItem={({ item: w }) => {
            const cat = categoryOf(w.category);
            return (
              <View style={[ui.card, ui.row]}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={cat.icon} size={22} color={cat.color} />
                </View>
                <Pressable style={{ flex: 1 }} onPress={() => router.navigate({ pathname: '/', params: { focusWp: String(w.id), at: String(Date.now()) } })}>
                  <Text style={ui.h2} numberOfLines={1}>{w.name}{w.photo_uri ? '  📷' : ''}</Text>
                  <Text style={[ui.muted, ui.num]}>{cat.label} · {fmtCoord(w.lat, w.lon)}{w.ele != null ? ` · ${Math.round(w.ele)} m` : ''}</Text>
                  {w.notes ? <Text style={ui.muted} numberOfLines={2}>{w.notes}</Text> : null}
                </Pressable>
                <Icon c={c} name={w.visible ? 'eye' : 'eye-off'} label={w.visible ? 'Ocultar del mapa' : 'Mostrar en el mapa'} onPress={() => { setWaypointVisible(w.id, !w.visible); reload(); }} />
                <Icon c={c} name="trash-outline" color={c.danger} label="Eliminar" onPress={() => confirmDelete(w.name, () => deleteWaypoint(w.id))} />
              </View>
            );
          }}
        />
      )}

      <TrackDetail
        track={detail}
        following={detail ? navId === detail.id : false}
        onClose={() => setDetail(null)}
        onFollow={follow}
        onShowOnMap={(t) => { setDetail(null); router.navigate({ pathname: '/', params: { focusTrack: String(t.id), at: String(Date.now()) } }); }}
        onExport={(t) => exportTrack(t.id)}
      />

      <Modal visible={!!renaming} transparent animationType="fade" onRequestClose={() => setRenaming(null)}>
        <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#000a', padding: 20 }}>
          <View style={[ui.card, { gap: 12 }]}>
            <Text style={ui.h2}>Renombrar track</Text>
            <TextInput style={ui.input} value={newName} onChangeText={setNewName} autoFocus placeholderTextColor={c.muted} />
            <View style={ui.row}>
              <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={() => setRenaming(null)}><Text style={ui.btnGhostText}>Cancelar</Text></Pressable>
              <Pressable
                style={[ui.btn, { flex: 1 }]}
                onPress={() => {
                  if (renaming && newName.trim()) renameTrack(renaming.id, newName.trim());
                  setRenaming(null);
                  reload();
                }}
              >
                <Text style={ui.btnText}>Guardar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Icon({ c, name, onPress, color, label }: { c: ReturnType<typeof useTheme>['c']; name: keyof typeof Ionicons.glyphMap; onPress: () => void; color?: string; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 }}>
      <Ionicons name={name} size={22} color={color ?? c.text} />
    </Pressable>
  );
}
