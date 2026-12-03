import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useTheme } from '../components/theme';
import { BASEMAPS } from '../lib/catalog';
import { kvGet } from '../lib/db';
import type { Bounds } from '../lib/geo';
import { deletePack, downloadArea, fmtBytes, listPacks, planDownload, type PackInfo } from '../lib/offline';
import { getBasemap } from '../lib/settings';

export default function Descargas() {
  const { c: colors, ui } = useTheme();
  const [packs, setPacks] = useState<PackInfo[]>([]);
  const [name, setName] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);

  const reload = useCallback(() => {
    listPacks().then(setPacks).catch(() => setPacks([]));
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

  async function start() {
    if (!bounds || !plan) return;
    if (!plan.ok) {
      return Alert.alert('Área muy grande', 'Acerca el mapa a una zona más pequeña. Cada descarga tiene un límite de tiles del proveedor; puedes hacer varias descargas contiguas.');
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

  return (
    <View style={ui.screen}>
      <View style={[ui.card, { margin: 12, gap: 10 }]}>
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
              <Pressable style={[ui.btn, { flex: 1 }, progress != null && { opacity: 0.6 }]} disabled={progress != null} onPress={start}>
                <Text style={ui.btnText}>{progress != null ? `Descargando ${Math.round(progress)}%` : 'Descargar'}</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>

      <FlatList
        data={packs}
        keyExtractor={(p) => p.pack.id}
        contentContainerStyle={{ paddingHorizontal: 12, gap: 10, paddingBottom: 24 }}
        ListHeaderComponent={<Text style={[ui.muted, { marginBottom: 4 }]}>ÁREAS GUARDADAS</Text>}
        ListEmptyComponent={<Text style={ui.muted}>Todavía no hay áreas descargadas.</Text>}
        renderItem={({ item }) => {
          const st = item.status;
          const bm = BASEMAPS.find((b) => b.id === item.basemapId);
          return (
            <View style={[ui.card, ui.row]}>
              <View style={{ flex: 1 }}>
                <Text style={ui.h2}>{item.name}</Text>
                <Text style={ui.muted}>
                  {bm?.name ?? 'Mapa'} · {st ? `${Math.round(st.percentage)}% · ${fmtBytes(st.completedResourceSize)}` : '—'}
                </Text>
              </View>
              <Pressable
                hitSlop={10}
                onPress={() =>
                  Alert.alert('Eliminar área', `¿Eliminar "${item.name}" del teléfono?`, [
                    { text: 'Cancelar', style: 'cancel' },
                    { text: 'Eliminar', style: 'destructive', onPress: () => deletePack(item.pack.id).then(reload) },
                  ])
                }
              >
                <Text style={{ color: colors.danger, fontWeight: '700' }}>Eliminar</Text>
              </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}
