// Importa lo que llega de otra app: un archivo abierto con Senda o compartido a Senda
// (GPX, KML, KMZ, GeoJSON o TCX desde Gaia, Wikiloc, WhatsApp, etc.), o un link compartido.
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTheme } from '../components/theme';
import { useShareIntentContext } from 'expo-share-intent';
import { importFromLink, importFromUri, type ImportCount } from '../lib/files';

export default function Importar() {
  const { c, ui } = useTheme();
  const { uri, share } = useLocalSearchParams<{ uri?: string; share?: string }>();
  const { hasShareIntent, shareIntent, resetShareIntent, isReady } = useShareIntentContext();
  const [state, setState] = useState<{ ok: ImportCount } | { error: string } | null>(null);

  useEffect(() => {
    if (share) return; // lo maneja el efecto de abajo
    if (!uri) return setState({ error: 'No llegó ningún archivo.' });
    importFromUri(String(uri))
      .then((ok) => setState({ ok }))
      .catch((e) => setState({ error: String((e as Error).message ?? e) }));
  }, [uri, share]);

  // Compartido desde otra app: uno o varios archivos, o un texto con un link.
  useEffect(() => {
    if (!share || !isReady) return;
    if (!hasShareIntent) return setState((s) => s ?? { error: 'No llegó ningún archivo.' });
    (async () => {
      const acc: ImportCount = { tracks: 0, waypoints: 0, names: [] };
      const errors: string[] = [];
      for (const f of shareIntent.files ?? []) {
        try {
          await importFromUri(f.path, acc);
        } catch (e) {
          errors.push(`${f.fileName ?? 'archivo'}: ${(e as Error).message}`);
        }
      }
      const link = shareIntent.webUrl ?? shareIntent.text?.match(/https?:\/\/\S+/)?.[0] ?? null;
      if (!shareIntent.files?.length && link) {
        try {
          await importFromLink(link, acc);
        } catch (e) {
          errors.push((e as Error).message);
        }
      }
      resetShareIntent();
      if (acc.tracks || acc.waypoints) setState({ ok: acc });
      else setState({ error: errors.join('\n') || 'Senda importa rutas en GPX, KML, KMZ, GeoJSON o TCX. Lo compartido no es una ruta.' });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share, isReady, hasShareIntent]);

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
