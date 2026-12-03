// Vista de emergencia: todo lo que hay que dictar o enviar, sin depender de datos móviles.
// Se abre como ventana encima de todo (ver lib/sos.ts), sin depender de la navegación.
import { Ionicons } from '@expo/vector-icons';
import * as Battery from 'expo-battery';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import * as SMS from 'expo-sms';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EMERGENCY as E } from './theme';
import { fmtUTM, mapsLink, toDMS, toUTM } from '../lib/coords';
import { listContacts } from '../lib/db';
import { getLastPos, getTrip, smsTo } from '../lib/safety';
import { smsSegments } from '../lib/sms';
import { fmtClock, refFromStart, sosMessage } from '../lib/trip';

const NUMBERS: [string, string, string][] = [
  ['136', 'Socorro Andino', 'Rescate en montaña'],
  ['133', 'Carabineros', 'Emergencias en general'],
  ['131', 'SAMU', 'Ambulancia'],
  ['132', 'Bomberos', 'Rescate e incendios'],
  ['130', 'CONAF', 'Incendio forestal'],
];

type Fix = { lat: number; lon: number; ele: number | null; accuracy: number | null; at: number };

export default function EmergencyView({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [fix, setFix] = useState<Fix | null>(() => getLastPos());
  const [live, setLive] = useState(false);
  const [battery, setBattery] = useState<number | null>(null);
  const start = getTrip()?.start ?? null;
  const msg = fix ? sosMessage(fix, { battery, start }) : null;

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.status !== 'granted') return;
      const last = await Location.getLastKnownPositionAsync().catch(() => null);
      if (last) setFix((f) => f ?? { lat: last.coords.latitude, lon: last.coords.longitude, ele: last.coords.altitude, accuracy: last.coords.accuracy, at: last.timestamp });
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 0 }, (l) => {
        setLive(true);
        setFix({ lat: l.coords.latitude, lon: l.coords.longitude, ele: l.coords.altitude, accuracy: l.coords.accuracy, at: l.timestamp });
      });
    })().catch(() => {});
    Battery.getBatteryLevelAsync().then((b) => setBattery(b >= 0 ? b : null)).catch(() => {});
    return () => sub?.remove();
  }, []);

  const call = (n: string) => Linking.openURL(`tel:${n}`).catch(() => Alert.alert('No se pudo llamar', `Marca ${n} manualmente.`));

  async function sms() {
    if (!fix) return Alert.alert('Sin posición', 'Espera unos segundos a que el GPS encuentre tu ubicación.');
    const phones = listContacts().map((c) => c.phone);
    // Sin contactos igual se abre el SMS: la persona elige a quién mandarlo.
    const can = await SMS.isAvailableAsync().catch(() => false);
    if (!can) return Alert.alert('Este teléfono no puede enviar SMS', 'Copia el texto con "Copiar para WhatsApp" y pégalo en un mensaje.');
    await smsTo(phones, msg!).catch(() => Alert.alert('No se abrió el SMS', 'Copia el texto con "Copiar para WhatsApp" y pégalo en un mensaje.'));
  }

  async function copy() {
    if (!fix) return;
    await Clipboard.setStringAsync(msg!);
    Alert.alert('Copiado', 'Pega el texto en WhatsApp o en cualquier mensaje.');
  }

  const utm = fix ? toUTM(fix.lat, fix.lon) : null;
  const old = fix ? Date.now() - fix.at > 2 * 60_000 : false;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: E.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, gap: 14, paddingBottom: 40 }}>
      <View style={styles.head}>
        <Text style={styles.title}>Emergencia</Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Cerrar">
          <Ionicons name="close" size={28} color="#fff" />
        </Pressable>
      </View>

      <View style={styles.coords}>
        <Text style={styles.label}>{fix ? (live && !old ? 'TU UBICACIÓN AHORA' : `ÚLTIMA UBICACIÓN · ${fmtClock(fix.at)}`) : 'BUSCANDO GPS…'}</Text>
        {fix && utm ? (
          <>
            <Text style={styles.big} selectable>{fix.lat.toFixed(5)}, {fix.lon.toFixed(5)}</Text>
            <Text style={styles.line} selectable>{toDMS(fix.lat, fix.lon)}</Text>
            <Text style={styles.line} selectable>UTM {fmtUTM(utm)}</Text>
            <Text style={styles.small}>
              {fix.ele != null ? `Altura ${Math.round(fix.ele)} m · ` : ''}
              {fix.accuracy != null ? `Precisión ±${Math.round(fix.accuracy)} m` : ''}
              {battery != null ? ` · Batería ${Math.round(battery * 100)} %` : ''}
            </Text>
            {start ? <Text style={styles.small}>{refFromStart(start, fix)}</Text> : null}
          </>
        ) : (
          <Text style={styles.line}>Si estás bajo árboles o en una quebrada, intenta moverte a un lugar abierto.</Text>
        )}
      </View>

      <View style={{ gap: 10 }}>
        {NUMBERS.map(([n, who, what], i) => (
          <Pressable key={n} onPress={() => call(n)} style={[styles.callBtn, i === 0 && styles.callMain]} accessibilityLabel={`Llamar al ${n}, ${who}`}>
            <Text style={[styles.callNum, i === 0 && { fontSize: 34 }]}>{n}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.callWho}>{who}</Text>
              <Text style={styles.callWhat}>{what}</Text>
            </View>
            <Ionicons name="call" size={22} color="#fff" />
          </Pressable>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable style={styles.act} onPress={sms}>
          <Ionicons name="chatbubble-ellipses" size={20} color="#fff" />
          <Text style={styles.actText}>SMS con mi ubicación{msg && smsSegments(msg) === 1 ? ' (1 SMS)' : ''}</Text>
        </Pressable>
        <Pressable style={styles.act} onPress={copy}>
          <Ionicons name="copy" size={20} color="#fff" />
          <Text style={styles.actText}>Copiar para WhatsApp</Text>
        </Pressable>
      </View>
      {fix ? (
        <Pressable onPress={() => Linking.openURL(mapsLink(fix.lat, fix.lon))}>
          <Text style={styles.link}>Abrir en Google Maps</Text>
        </Pressable>
      ) : null}

      <View style={styles.tips}>
        <Text style={styles.tipsTitle}>Si no hay señal para llamar</Text>
        <Text style={styles.tip}>• Al llamar, pon el altavoz y vuelve a Senda para leer tu UTM en voz alta.</Text>
        <Text style={styles.tip}>• Un SMS necesita menos señal que una llamada: inténtalo aunque la llamada no salga.</Text>
        <Text style={styles.tip}>• Sube a un punto alto y despejado, y apaga lo que no uses para cuidar la batería.</Text>
        <Text style={styles.tip}>• Al hablar, dicta primero la UTM o las coordenadas, luego qué pasó y cuántas personas son.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: '#fff', fontSize: 28, fontWeight: '800' },
  coords: { backgroundColor: E.card, borderRadius: 16, padding: 16, gap: 4, borderWidth: 1, borderColor: E.border },
  label: { color: E.label, fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  big: { color: '#fff', fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  line: { color: E.text, fontSize: 17, fontVariant: ['tabular-nums'] },
  small: { color: E.soft, fontSize: 14, marginTop: 4 },
  callBtn: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: E.card, borderWidth: 1, borderColor: E.border, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, minHeight: 64 },
  callMain: { backgroundColor: E.call, borderColor: E.call, paddingVertical: 16, minHeight: 76 },
  callNum: { color: '#fff', fontSize: 26, fontWeight: '900', width: 64, fontVariant: ['tabular-nums'] },
  callWho: { color: '#fff', fontSize: 17, fontWeight: '700' },
  callWhat: { color: '#F2D9DB', fontSize: 13 },
  act: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: E.btn, borderRadius: 14, padding: 14, minHeight: 56 },
  actText: { color: '#fff', fontWeight: '700', fontSize: 14, flexShrink: 1 },
  link: { color: E.link, textAlign: 'center', fontSize: 15, padding: 6 },
  tips: { backgroundColor: E.card, borderWidth: 1, borderColor: E.border, borderRadius: 14, padding: 14, gap: 6 },
  tipsTitle: { color: '#fff', fontWeight: '700', fontSize: 15 },
  tip: { color: E.soft, fontSize: 14, lineHeight: 20 },
});
