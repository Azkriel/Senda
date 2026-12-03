// Pestaña "Salida": planificar una salida con hora de regreso y contactos, seguirla y cerrarla.
import { openSos } from '../lib/sos';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { useTheme } from '../components/theme';
import DateTimeField from '../components/DateTimeField';
import MinutesField from '../components/MinutesField';
import { addContact, deleteContact, listContacts, listTracks, updateContact, type ContactRow, type Track } from '../lib/db';
import { activeTrackId, startRecording, stopRecording } from '../lib/recording';
import { tripAlertStatus, finishTrip, getTrip, sendSafeSms, sendStartSms, startTrip, tripShareUrl, updateTripTiming } from '../lib/safety';
import { explainSendError, serverEnabled, testEmailRemote } from '../lib/server';
import { fmtMinutes } from '../lib/timeinput';
import { fmtClock, fmtDay, fmtLeft, normalizePhone, tripPhase, type Trip } from '../lib/trip';


export default function Salida() {
  const { c: colors, ui } = useTheme();
  const [trip, setTrip] = useState<Trip | null>(getTrip);
  const [now, setNow] = useState(Date.now());
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);

  // formulario
  const [name, setName] = useState('');
  // Todo se escribe a mano: hora de salida (parte con la actual), regreso, margen y aviso.
  const [departAt, setDepartAt] = useState<number | null>(() => Math.floor(Date.now() / 60_000) * 60_000);
  const [returnBy, setReturnBy] = useState<number | null>(null);
  const [grace, setGrace] = useState<number | null>(null);
  const [remind, setRemind] = useState<number | null>(null);
  const [routeId, setRouteId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  // contacto nuevo o en edición
  const [editId, setEditId] = useState<number | null>(null);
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
    if (editId != null) {
      updateContact(editId, { name: cName.trim(), phone, email });
    } else {
      const id = addContact({ name: cName.trim(), phone, email });
      setPicked((p) => [...p, id]);
    }
    clearContactForm();
    reload();
  }
  const [testing, setTesting] = useState<number | null>(null);
  async function testEmail(c: ContactRow) {
    setTesting(c.id);
    try {
      const r = await testEmailRemote(c.email!, c.name);
      if (r.ok) Alert.alert('Correo de prueba enviado', `Pídele a ${c.name} que revise ${c.email} (y la carpeta de spam). Si le llega, también le llegará la alerta automática.`);
      else Alert.alert('El correo no salió', explainSendError(r.error));
    } catch {
      Alert.alert('Sin conexión', 'No se pudo hablar con el servidor de Senda. Revisa tu internet.');
    } finally {
      setTesting(null);
    }
  }
  function clearContactForm() {
    setEditId(null);
    setCName(''); setCPhone(''); setCEmail('');
  }
  function editContact(c: ContactRow) {
    setEditId(c.id);
    setCName(c.name);
    setCPhone(c.phone.replace(/^\+56/, ''));
    setCEmail(c.email ?? '');
  }
  function removeContact(c: ContactRow) {
    Alert.alert(`¿Eliminar a ${c.name}?`, 'Dejará de estar en tu lista de contactos de emergencia.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => { deleteContact(c.id); if (editId === c.id) clearContactForm(); reload(); } },
    ]);
  }

  async function start() {
    if (!name.trim()) return Alert.alert('Falta el nombre', 'Escribe a dónde vas (ej. Cerro La Cruz).');
    if (!picked.length) return Alert.alert('Sin contactos', 'Agrega al menos una persona que sepa de tu salida.');
    if (departAt == null) return Alert.alert('Falta la hora de salida', 'Escríbela como DD-MM-AAAA y HH:MM.');
    if (returnBy == null) return Alert.alert('Falta la hora de regreso', 'Escribe a qué hora vuelves a más tardar.');
    if (returnBy <= Math.max(Date.now(), departAt)) return Alert.alert('Revisa la hora de regreso', 'Tiene que ser después de la salida y de la hora actual.');
    if (grace == null) return Alert.alert('Falta el margen', 'Escribe cuántos minutos esperar después del regreso antes de avisar a tus contactos (0 = de inmediato).');
    if (remind == null) return Alert.alert('Falta el recordatorio', 'Escribe cuántos minutos antes del regreso quieres el aviso (0 = sin aviso).');
    setBusy(true);
    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      const p = fg.granted ? await Location.getLastKnownPositionAsync() : null;
      const pos = p ? { lat: p.coords.latitude, lon: p.coords.longitude, ele: p.coords.altitude, accuracy: p.coords.accuracy, at: p.timestamp } : null;
      const { trip: t, remoteError } = await startTrip(
        { name: name.trim(), routeTrackId: routeId, returnBy, graceMin: grace, remindBeforeMin: remind, departAt: departAt - Date.now() > 5 * 60_000 ? departAt : null, notes: notes.trim() || null, contactIds: picked },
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

  const url = tripShareUrl(trip);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}>
      <Pressable style={[ui.btnDanger, { flexDirection: 'row', gap: 8 }]} onPress={() => openSos()}>
        <Ionicons name="warning" size={20} color="#fff" />
        <Text style={ui.btnText}>Emergencia: coordenadas y números</Text>
      </Pressable>

      {trip ? (
        <ActiveTrip trip={trip} now={now} url={url} onFinish={finish} onSms={() => sendStartSms(trip)} onChange={async (ch) => { const t = await updateTripTiming(ch); if (t) setTrip({ ...t }); }} />
      ) : (
        <View style={[ui.card, { gap: 10 }]}>
          <Text style={ui.h2}>Nueva salida</Text>
          <Text style={ui.muted}>Deja dicho a dónde vas y cuándo vuelves. Si no marcas "Llegué bien", Senda te recuerda{serverEnabled() ? ' y avisa a tus contactos' : ''}.</Text>
          <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="¿A dónde vas? (ej. Cerro La Cruz)" value={name} onChangeText={setName} />

          <DateTimeField label="Salida" value={departAt} onChange={setDepartAt} min={now - 24 * 3_600_000} minLabel="La salida no puede ser de hace más de un día" />
          <DateTimeField label="Regreso a más tardar" value={returnBy} onChange={setReturnBy} min={Math.max(now, departAt ?? now) + 60_000} minLabel="Tiene que ser después de la salida y de la hora actual" />
          {departAt != null && returnBy != null && returnBy > departAt ? <Text style={ui.muted}>Duración: {fmtMinutes(Math.round((returnBy - departAt) / 60_000))}</Text> : null}
          <MinutesField label="Margen antes de alertar a tus contactos" value={grace} onChange={setGrace} zeroText="avisa apenas se cumpla la hora" help="Minutos después de la hora de regreso. Ej. 60 o 1:00." />
          <MinutesField label="Recordarme antes de la hora de regreso" value={remind} onChange={setRemind} zeroText="sin recordatorio" help="Minutos antes del regreso. 0 = sin recordatorio." />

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
          <View key={c.id} style={[ui.row, editId === c.id && { opacity: 0.5 }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: colors.text }}>{c.name}</Text>
              <Text style={ui.muted}>{c.phone}{c.email ? ` · ${c.email}` : ' · sin correo (no recibirá la alerta automática)'}</Text>
            </View>
            {c.email && serverEnabled() ? (
              <Pressable hitSlop={6} style={{ padding: 10, opacity: testing === c.id ? 0.4 : 1 }} disabled={testing != null} onPress={() => testEmail(c)} accessibilityLabel={`Enviar correo de prueba a ${c.name}`}>
                <Ionicons name="mail-unread-outline" size={22} color={colors.primary} />
              </Pressable>
            ) : null}
            <Pressable hitSlop={6} style={{ padding: 10 }} onPress={() => editContact(c)} accessibilityLabel={`Editar a ${c.name}`}>
              <Ionicons name="create-outline" size={22} color={colors.text} />
            </Pressable>
            <Pressable hitSlop={6} style={{ padding: 10 }} onPress={() => removeContact(c)} accessibilityLabel={`Eliminar a ${c.name}`}>
              <Ionicons name="trash-outline" size={22} color={colors.danger} />
            </Pressable>
          </View>
        ))}
        {editId != null ? <Text style={[ui.label, { color: colors.primary }]}>Editando a {contacts.find((c) => c.id === editId)?.name}</Text> : null}
        <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="Nombre" value={cName} onChangeText={setCName} />
        <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="Celular (ej. 9 8765 4321)" keyboardType="phone-pad" value={cPhone} onChangeText={setCPhone} />
        <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="Correo (para la alerta automática)" keyboardType="email-address" autoCapitalize="none" value={cEmail} onChangeText={setCEmail} />
        {editId != null ? (
          <View style={ui.row}>
            <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={clearContactForm}><Text style={ui.btnGhostText}>Cancelar</Text></Pressable>
            <Pressable style={[ui.btn, { flex: 1 }]} onPress={saveContact}><Text style={ui.btnText}>Guardar cambios</Text></Pressable>
          </View>
        ) : (
          <Pressable style={ui.btnGhost} onPress={saveContact}><Text style={ui.btnGhostText}>Agregar contacto</Text></Pressable>
        )}
        {trip && editId != null ? <Text style={ui.muted}>Los cambios se usan desde la próxima salida; la salida en curso conserva los datos con que partió.</Text> : null}
      </View>
    </ScrollView>
  );
}

type TimingChange = { returnBy?: number; graceMin?: number; remindBeforeMin?: number };
function ActiveTrip({ trip, now, url, onFinish, onSms, onChange }: { trip: Trip; now: number; url: string | null; onFinish: () => void; onSms: () => void; onChange: (c: TimingChange) => Promise<void> }) {
  const { c: colors, ui } = useTheme();
  const phase = tripPhase(trip, now);
  const tone = { on_time: colors.primary, due_soon: colors.warningText, overdue: colors.danger, alert: colors.danger }[phase];
  const label = {
    on_time: 'En curso',
    due_soon: 'Se acerca tu hora de regreso',
    overdue: 'Atrasado: cambia la hora de regreso o marca que llegaste',
    alert: serverEnabled() ? 'Se avisó a tus contactos' : 'Se cumplió el margen: avisa a tus contactos',
  }[phase];
  // Si el servidor ya avisó, mostrar cómo salió cada correo (para no creer que llegó si no).
  const [sendLog, setSendLog] = useState<Awaited<ReturnType<typeof tripAlertStatus>>>(null);
  useEffect(() => {
    if (phase !== 'alert' && phase !== 'overdue') return;
    let alive = true;
    const load = () => tripAlertStatus().then((r) => alive && setSendLog(r));
    load();
    const h = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(h);
    };
  }, [phase]);
  // Borrador: los cambios se aplican al tocar "Guardar cambios" (no a cada tecla).
  const [ret, setRet] = useState<number | null>(trip.returnBy);
  const [grace, setGrace] = useState<number | null>(trip.graceMin);
  const [remind, setRemind] = useState<number | null>(trip.remindBeforeMin ?? 30);
  const [editing, setEditing] = useState(false);
  const dirty = ret !== trip.returnBy || grace !== trip.graceMin || remind !== (trip.remindBeforeMin ?? 30);
  const valid = ret != null && grace != null && remind != null;
  async function save() {
    if (!valid) return Alert.alert('Revisa los datos', 'Completa la hora de regreso, el margen y el recordatorio.');
    await onChange({ returnBy: ret!, graceMin: grace!, remindBeforeMin: remind! });
    setEditing(false);
  }
  return (
    <View style={[ui.card, { gap: 12, borderColor: tone, borderWidth: 2 }]}>
      <Text style={{ color: tone, fontWeight: '800' }}>{label}</Text>
      <Text style={ui.h2}>{trip.name}</Text>
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text }}>Regreso {fmtClock(trip.returnBy)}</Text>
      <Text style={ui.muted}>
        {fmtDay(trip.returnBy)} · {fmtLeft(trip.returnBy - now)} · margen {fmtMinutes(trip.graceMin)} · recordatorio {(trip.remindBeforeMin ?? 30) ? `${fmtMinutes(trip.remindBeforeMin ?? 30)} antes` : 'no'} · {trip.contacts.map((c) => c.name).join(', ')}
      </Text>
      {sendLog?.log ? (
        <View style={{ gap: 4, padding: 10, borderRadius: 12, backgroundColor: colors.surfaceAlt }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Aviso automático ({fmtClock(Date.parse(sendLog.log.at))})</Text>
          {sendLog.log.results.map((r, i) => (
            <Text key={i} style={{ color: r.ok ? colors.primary : colors.danger }}>
              {r.ok ? `✓ Correo enviado a ${r.to}` : `✗ ${r.to === '-' ? '' : `${r.to}: `}${explainSendError(r.error)}`}
            </Text>
          ))}
        </View>
      ) : null}
      {editing ? (
        <View style={{ gap: 10 }}>
          <DateTimeField label="Nueva hora de regreso" value={ret} onChange={setRet} min={now} minLabel="Tiene que ser después de la hora actual" />
          <MinutesField label="Margen antes de alertar" value={grace} onChange={setGrace} zeroText="avisa apenas se cumpla la hora" />
          <MinutesField label="Recordarme antes del regreso" value={remind} onChange={setRemind} zeroText="sin recordatorio" />
          <View style={ui.row}>
            <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={() => { setRet(trip.returnBy); setGrace(trip.graceMin); setRemind(trip.remindBeforeMin ?? 30); setEditing(false); }}>
              <Text style={ui.btnGhostText}>Cancelar</Text>
            </Pressable>
            <Pressable style={[ui.btn, { flex: 1, opacity: dirty && valid ? 1 : 0.5 }]} disabled={!dirty} onPress={save}>
              <Text style={ui.btnText}>Guardar cambios</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable style={ui.btnGhost} onPress={() => setEditing(true)}>
          <Text style={ui.btnGhostText}>Cambiar horario y alertas</Text>
        </Pressable>
      )}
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
