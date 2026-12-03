// Pestaña "Salida": planificar una salida con hora de regreso y contactos, seguirla y cerrarla.
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { useTheme } from '../components/theme';
import { addContact, deleteContact, listContacts, listTracks, type ContactRow, type Track } from '../lib/db';
import { activeTrackId, startRecording, stopRecording } from '../lib/recording';
import { extendTrip, finishTrip, getTrip, sendSafeSms, sendStartSms, startTrip, tripShareUrl } from '../lib/safety';
import { serverEnabled } from '../lib/server';
import { fmtClock, fmtDay, fmtLeft, normalizePhone, suggestReturn, tripPhase, type Trip } from '../lib/trip';

const HOURS = [2, 4, 6, 8, 10];
const GRACE = [30, 60, 120];

export default function Salida() {
  const { c: colors, ui } = useTheme();
  const [trip, setTrip] = useState<Trip | null>(getTrip);
  const [now, setNow] = useState(Date.now());
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);

  // formulario
  const [name, setName] = useState('');
  const [hours, setHours] = useState(4);
  const [grace, setGrace] = useState(60);
  const [routeId, setRouteId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  // nuevo contacto
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');

  const reload = useCallback(() => {
    setTrip(getTrip());
    const cs = listContacts();
    setContacts(cs);
    setPicked((p) => (p.length ? p.filter((id) => cs.some((c) => c.id === id)) : cs.map((c) => c.id)));
    setTracks(listTracks().filter((t) => t.id !== activeTrackId()));
  }, []);
  useFocusEffect(reload);
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(h);
  }, []);

  function saveContact() {
    const phone = normalizePhone(cPhone);
    if (!cName.trim() || !phone) return Alert.alert('Revisa el contacto', 'Necesita nombre y un celular válido (ej. 9 8765 4321).');
    const email = cEmail.trim() || null;
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return Alert.alert('Correo inválido', 'Revisa el correo o déjalo vacío.');
    const id = addContact({ name: cName.trim(), phone, email });
    setPicked((p) => [...p, id]);
    setCName(''); setCPhone(''); setCEmail('');
    reload();
  }

  async function start() {
    if (!name.trim()) return Alert.alert('Falta el nombre', 'Escribe a dónde vas (ej. Cerro La Cruz).');
    if (!picked.length) return Alert.alert('Sin contactos', 'Agrega al menos una persona que sepa de tu salida.');
    setBusy(true);
    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      const p = fg.granted ? await Location.getLastKnownPositionAsync() : null;
      const pos = p ? { lat: p.coords.latitude, lon: p.coords.longitude, ele: p.coords.altitude, accuracy: p.coords.accuracy, at: p.timestamp } : null;
      const { trip: t, remoteError } = await startTrip(
        { name: name.trim(), routeTrackId: routeId, returnBy: suggestReturn(Date.now(), hours), graceMin: grace, notes: notes.trim() || null, contactIds: picked },
        pos,
      );
      if (activeTrackId() == null) await startRecording(name.trim()).catch(() => {});
      setTrip(t);
      Alert.alert(
        'Salida iniciada',
        `${remoteError ? 'No hubo conexión para crear el link en vivo; los recordatorios funcionan igual.\n\n' : ''}¿Avisar ahora por SMS a tus contactos?`,
        [{ text: 'Después' }, { text: 'Enviar SMS', onPress: () => sendStartSms(t) }],
      );
    } catch (e) {
      Alert.alert('No se pudo iniciar', String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    const t = await finishTrip();
    if (activeTrackId() != null) await stopRecording().catch(() => {});
    setTrip(null);
    if (t) Alert.alert('¡Bien!', '¿Avisar a tus contactos que llegaste?', [{ text: 'No' }, { text: 'Enviar SMS', onPress: () => sendSafeSms(t) }]);
  }

  async function extend(min: number) {
    const t = await extendTrip(min);
    if (t) setTrip(t);
  }

  const url = tripShareUrl(trip);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}>
      <Pressable style={[ui.btnDanger, { flexDirection: 'row', gap: 8 }]} onPress={() => router.push('/emergencia')}>
        <Ionicons name="warning" size={20} color="#fff" />
        <Text style={ui.btnText}>Emergencia: coordenadas y números</Text>
      </Pressable>

      {trip ? (
        <ActiveTrip trip={trip} now={now} url={url} onExtend={extend} onFinish={finish} onSms={() => sendStartSms(trip)} />
      ) : (
        <View style={[ui.card, { gap: 10 }]}>
          <Text style={ui.h2}>Nueva salida</Text>
          <Text style={ui.muted}>Deja dicho a dónde vas y cuándo vuelves. Si no marcas "Llegué bien", Senda te recuerda{serverEnabled() ? ' y avisa a tus contactos' : ''}.</Text>
          <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="¿A dónde vas? (ej. Cerro La Cruz)" value={name} onChangeText={setName} />

          <Text style={ui.muted}>Duración estimada → regreso a las {fmtClock(suggestReturn(now, hours))}</Text>
          <Chips options={HOURS.map((h) => [h, `${h} h`])} value={hours} onChange={setHours} />

          <Text style={ui.muted}>Margen antes de alertar</Text>
          <Chips options={GRACE.map((g) => [g, g < 60 ? `${g} min` : `${g / 60} h`])} value={grace} onChange={setGrace} />

          {tracks.length ? (
            <>
              <Text style={ui.muted}>Ruta (opcional)</Text>
              <Chips options={[[null, 'Ninguna'], ...tracks.slice(0, 6).map((t) => [t.id, t.name] as [number, string])]} value={routeId} onChange={setRouteId} />
            </>
          ) : null}

          <TextInput style={[ui.input, { minHeight: 60, textAlignVertical: 'top' }]} placeholderTextColor={colors.muted} placeholder="Con quién vas, equipo, plan B…" value={notes} onChangeText={setNotes} multiline />

          <Text style={ui.muted}>Avisar a</Text>
          {contacts.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {contacts.map((c) => {
                const on = picked.includes(c.id);
                return (
                  <Pressable key={c.id} onPress={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))} style={[ui.chip, on && ui.chipOn]}>
                    <Text style={on ? ui.chipTextOn : ui.chipText}>{on ? '✓ ' : ''}{c.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Text style={ui.muted}>Primero agrega un contacto abajo.</Text>
          )}
          <Pressable style={[ui.btn, busy && { opacity: 0.6 }]} disabled={busy} onPress={start}>
            <Text style={ui.btnText}>{busy ? 'Iniciando…' : 'Iniciar salida y grabar'}</Text>
          </Pressable>
        </View>
      )}

      <View style={[ui.card, { gap: 10 }]}>
        <Text style={ui.h2}>Contactos de emergencia</Text>
        {contacts.map((c) => (
          <View key={c.id} style={ui.row}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: colors.text }}>{c.name}</Text>
              <Text style={ui.muted}>{c.phone}{c.email ? ` · ${c.email}` : ' · sin correo (no recibirá la alerta automática)'}</Text>
            </View>
            <Pressable hitSlop={10} onPress={() => { deleteContact(c.id); reload(); }} accessibilityLabel={`Eliminar a ${c.name}`}>
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
            </Pressable>
          </View>
        ))}
        <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="Nombre" value={cName} onChangeText={setCName} />
        <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="Celular (ej. 9 8765 4321)" keyboardType="phone-pad" value={cPhone} onChangeText={setCPhone} />
        <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="Correo (para la alerta automática)" keyboardType="email-address" autoCapitalize="none" value={cEmail} onChangeText={setCEmail} />
        <Pressable style={ui.btnGhost} onPress={saveContact}><Text style={ui.btnGhostText}>Agregar contacto</Text></Pressable>
      </View>
    </ScrollView>
  );
}

function ActiveTrip({ trip, now, url, onExtend, onFinish, onSms }: { trip: Trip; now: number; url: string | null; onExtend: (m: number) => void; onFinish: () => void; onSms: () => void }) {
  const { c: colors, ui } = useTheme();
  const phase = tripPhase(trip, now);
  const tone = { on_time: colors.primary, due_soon: colors.warningText, overdue: colors.danger, alert: colors.danger }[phase];
  const label = {
    on_time: 'En curso',
    due_soon: 'Se acerca tu hora de regreso',
    overdue: 'Atrasado: extiende la hora o marca que llegaste',
    alert: serverEnabled() ? 'Se avisó a tus contactos' : 'Se cumplió el margen: avisa a tus contactos',
  }[phase];
  return (
    <View style={[ui.card, { gap: 12, borderColor: tone, borderWidth: 2 }]}>
      <Text style={{ color: tone, fontWeight: '800' }}>{label}</Text>
      <Text style={ui.h2}>{trip.name}</Text>
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text }}>Regreso {fmtClock(trip.returnBy)}</Text>
      <Text style={ui.muted}>{fmtDay(trip.returnBy)} · {fmtLeft(trip.returnBy - now)} · margen {trip.graceMin} min · {trip.contacts.map((c) => c.name).join(', ')}</Text>
      <View style={ui.row}>
        {[30, 60, 120].map((m) => (
          <Pressable key={m} style={[ui.btnGhost, { flex: 1, paddingHorizontal: 6 }]} onPress={() => onExtend(m)}>
            <Text style={ui.btnGhostText}>+{m < 60 ? `${m} min` : `${m / 60} h`}</Text>
          </Pressable>
        ))}
      </View>
      {url ? (
        <View style={ui.row}>
          <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={() => Share.share({ message: `Sígueme en vivo: ${url}` })}>
            <Text style={ui.btnGhostText}>Compartir link en vivo</Text>
          </Pressable>
          <Pressable style={[ui.btnGhost, { width: 56 }]} onPress={() => Clipboard.setStringAsync(url)} accessibilityLabel="Copiar link">
            <Ionicons name="copy-outline" size={20} color={colors.text} />
          </Pressable>
        </View>
      ) : (
        <Text style={ui.muted}>{serverEnabled() ? 'El link en vivo se creará cuando haya señal.' : 'Link en vivo desactivado: falta configurar el servidor (ver README).'}</Text>
      )}
      <Pressable style={ui.btnGhost} onPress={onSms}><Text style={ui.btnGhostText}>Reenviar SMS con el plan</Text></Pressable>
      <Pressable style={ui.btn} onPress={onFinish}><Text style={ui.btnText}>Llegué bien</Text></Pressable>
    </View>
  );
}

function Chips<T extends string | number | null>({ options, value, onChange }: { options: [T, string][]; value: T; onChange: (v: T) => void }) {
  const { ui } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map(([v, l]) => (
        <Pressable key={String(v)} onPress={() => onChange(v)} style={[ui.chip, v === value && ui.chipOn]}>
          <Text style={v === value ? ui.chipTextOn : ui.chipText} numberOfLines={1}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}


