// Importa el archivo con que se abrió Senda (GPX, KML, KMZ, GeoJSON o TCX desde Gaia, Wikiloc, WhatsApp, etc.).
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTheme } from '../components/theme';
import { importFromUri, type ImportCount } from '../lib/files';

export default function Importar() {
  const { c, ui } = useTheme();
  const { uri } = useLocalSearchParams<{ uri?: string }>();
  const [state, setState] = useState<{ ok: ImportCount } | { error: string } | null>(null);

  useEffect(() => {
    if (!uri) return setState({ error: 'No llegó ningún archivo.' });
    importFromUri(String(uri))
      .then((ok) => setState({ ok }))
      .catch((e) => setState({ error: String((e as Error).message ?? e) }));
  }, [uri]);

  return (
    <View style={[ui.screen, { padding: 24, justifyContent: 'center', gap: 16 }]}>
      {!state ? (
        <>
          <ActivityIndicator size="large" color={c.primary} />
          <Text style={[ui.h2, { textAlign: 'center' }]}>Importando…</Text>
        </>
      ) : 'ok' in state ? (
        <>
          <Ionicons name="checkmark-circle" size={56} color={c.primary} style={{ alignSelf: 'center' }} />
          <Text style={[ui.h2, { textAlign: 'center' }]}>Importación lista</Text>
          <Text style={[ui.muted, { textAlign: 'center' }]}>
            {state.ok.tracks} track(s) y {state.ok.waypoints} waypoint(s).{state.ok.names.length ? `\n${state.ok.names.slice(0, 5).join('\n')}` : ''}
          </Text>
          <Pressable style={ui.btn} onPress={() => router.replace('/guardados')}><Text style={ui.btnText}>Ver en Guardados</Text></Pressable>
          <Pressable style={ui.btnGhost} onPress={() => router.replace('/')}><Text style={ui.btnGhostText}>Ir al mapa</Text></Pressable>
        </>
      ) : (
        <>
          <Ionicons name="alert-circle" size={56} color={c.danger} style={{ alignSelf: 'center' }} />
          <Text style={[ui.h2, { textAlign: 'center' }]}>No se pudo importar</Text>
          <Text style={[ui.muted, { textAlign: 'center' }]}>{state.error}</Text>
          <Pressable style={ui.btn} onPress={() => router.replace('/guardados')}><Text style={ui.btnText}>Volver</Text></Pressable>
        </>
      )}
    </View>
  );
}
