import '../lib/recording'; // registra la tarea de grabación en segundo plano antes de todo
import { Ionicons } from '@expo/vector-icons';
import { TransformRequestManager } from '@maplibre/maplibre-react-native';
import * as Notifications from 'expo-notifications';
import { router, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { Alert } from 'react-native';
import { setupMapCache } from '../lib/offline';
import { resumeIfNeeded } from '../lib/recording';
import { lowBatterySms, watchBattery } from '../lib/safety';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider } from 'expo-share-intent';
import SosModal from '../components/SosModal';
import { useTheme } from '../components/theme';

// OpenFreeMap pide un User-Agent propio que identifique la app.
TransformRequestManager.addHeader({ id: 'ua', match: 'openfreemap\\.org', name: 'User-Agent', value: 'Senda/0.1 (cl.senda.app)' });

export default function RootLayout() {
  const { c, scheme } = useTheme();
  useEffect(() => {
    resumeIfNeeded().catch(() => {});
    setupMapCache();
    // Tocar un recordatorio abre la pantalla indicada (ej. /salida)
    const open = (r: Notifications.NotificationResponse | null) => {
      const url = r?.notification.request.content.data?.url;
      if (typeof url === 'string') router.push(url as never);
    };
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    const stopBattery = watchBattery((trip, level) =>
      Alert.alert(`Batería al ${Math.round(level * 100)} %`, '¿Enviar tu última posición por SMS a tus contactos?', [
        { text: 'Ahora no' },
        { text: 'Enviar SMS', onPress: () => lowBatterySms(trip, level) },
      ]),
    );
    return () => {
      sub.remove();
      stopBattery();
    };
  }, []);

  return (
    <ShareIntentProvider>
    <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
        headerStyle: { backgroundColor: c.surface },
        headerTitleStyle: { color: c.text, fontWeight: '800' },
        headerTintColor: c.text,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Mapa', headerShown: false, tabBarIcon: ({ color, size }) => <Ionicons name="map" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="guardados"
        options={{ title: 'Guardados', tabBarIcon: ({ color, size }) => <Ionicons name="bookmark" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="salida"
        options={{ title: 'Salida', tabBarIcon: ({ color, size }) => <Ionicons name="shield-checkmark" color={color as string} size={size} /> }}
      />
      <Tabs.Screen name="emergencia" options={{ href: null, headerShown: false, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="importar" options={{ href: null, title: 'Importar', tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen
        name="descargas"
        options={{ title: 'Sin conexión', tabBarIcon: ({ color, size }) => <Ionicons name="cloud-download" color={color as string} size={size} /> }}
      />
    </Tabs>
    <SosModal />
    </ShareIntentProvider>
  );
}
