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
import { addContact, deleteContact, listContacts, listTracks, updateContact, type ContactRow, type Track } from '../lib/db';
import { activeTrackId, startRecording, stopRecording } from '../lib/recording';
import { extendTrip, finishTrip, getTrip, sendSafeSms, sendStartSms, startTrip, tripShareUrl, updateTripTiming } from '../lib/safety';
import { serverEnabled } from '../lib/server';
import { fmtClock, fmtDay, fmtLeft, normalizePhone, suggestReturn, tripPhase, type Trip } from '../lib/trip';

const HOURS = [2, 4, 6, 8, 10];
const GRACE = [0, 15, 30, 60, 120];
const REMIND = [0, 15, 30, 60];
const fmtMin = (m: number) => (m === 0 ? '0 min' : m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);

export default function Salida() {
  const { c: colors, ui } = useTheme();
  const [trip, setTrip] = useState<Trip | null>(getTrip);
  const [now, setNow] = useState(Date.now());
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);

  // formulario
  const [name, setName] = useState('');
  const [departAt, setDepartAt] = useState<number | null>(null); // null = ahora
  const [returnBy, setReturnBy] = useState(() => suggestReturn(Date.now(), 4));
  const [returnManual, setReturnManual] = useState(false);
  const [hours, setHours] = useState<number | null>(4);
  const [grace, setGrace] = useState(60);
  const [remind, setRemind] = useState(30);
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
  // Con una duración elegida, el regreso se calcula desde la salida (y se mueve con ella).
  const base = departAt ?? now;
  useEffect(() => {
    if (hours != null && !returnManual) setReturnBy(suggestReturn(base, hours));
  }, [base, hours, returnManual]);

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
    if (returnBy <= Math.max(Date.now(), departAt ?? 0)) return Alert.alert('Revisa la hora de regreso', 'Tiene que ser después de la hora de salida.');
    setBusy(true);
    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      const p = fg.granted ? await Location.getLastKnownPositionAsync() : null;
      const pos = p ? { lat: p.coords.latitude, lon: p.coords.longitude, ele: p.coords.altitude, accuracy: p.coords.accuracy, at: p.timestamp } : null;
      const { trip: t, remoteError } = await startTrip(
        { name: name.trim(), routeTrackId: routeId, returnBy, graceMin: grace, remindBeforeMin: remind, departAt, notes: notes.trim() || null, contactIds: picked },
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
      <Pressable style={[ui.btnDanger, { flexDirection: 'row', gap: 8 }]} onPress={() => openSos()}>
        <Ionicons name="warning" size={20} color="#fff" />
        <Text style={ui.btnText}>Emergencia: coordenadas y números</Text>
      </Pressable>

      {trip ? (
        <ActiveTrip trip={trip} now={now} url={url} onExtend={extend} onFinish={finish} onSms={() => sendStartSms(trip)} onChange={async (ch) => { const t = await updateTripTiming(ch); if (t) setTrip({ ...t }); }} />
      ) : (
        <View style={[ui.card, { gap: 10 }]}>
          <Text style={ui.h2}>Nueva salida</Text>
          <Text style={ui.muted}>Deja dicho a dónde vas y cuándo vuelves. Si no marcas "Llegué bien", Senda te recuerda{serverEnabled() ? ' y avisa a tus contactos' : ''}.</Text>
          <TextInput style={ui.input} placeholderTextColor={colors.muted} placeholder="¿A dónde vas? (ej. Cerro La Cruz)" value={name} onChangeText={setName} />

          <DateTimeField
            label="Salida"
            value={departAt ?? now}
            min={now - 12 * 3_600_000}
            hint={departAt == null ? 'Ahora (toca para elegir otra hora)' : undefined}
            onChange={(ms) => setDepartAt(Math.abs(ms - Date.now()) < 5 * 60_000 ? null : ms)}
          />
          {departAt != null ? (
            <Pressable onPress={() => setDepartAt(null)} hitSlop={8}><Text style={[ui.muted, { color: colors.primary, fontWeight: '700' }]}>Salgo ahora</Text></Pressable>
          ) : null}

          <Text style={ui.label}>Duración estimada</Text>
          <Chips options={HOURS.map((h) => [h, `${h} h`])} value={returnManual ? null : hours} onChange={(h) => { setReturnManual(false); setHours(h); }} />
          <DateTimeField
            label="Regreso a más tardar"
            value={returnBy}
            min={base + 15 * 60_000}
            hint={returnManual ? 'Hora elegida a mano' : `${fmtLeft(returnBy - base).replace('faltan ', '')} después de salir`}
            onChange={(ms) => { setReturnManual(true); setHours(null); setReturnBy(Math.floor(ms / 60_000) * 60_000); }}
          />

          <Text style={ui.label}>Margen antes de alertar a tus contactos</Text>
          <MinutesPicker options={GRACE} value={grace} onChange={setGrace} max={24 * 60} />

          <Text style={ui.label}>Recordarme antes de la hora de regreso</Text>
          <Chips options={REMIND.map((m) => [m, m === 0 ? 'Sin aviso' : fmtMin(m)] as [number, string])} value={remind} onChange={setRemind} />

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
function ActiveTrip({ trip, now, url, onExtend, onFinish, onSms, onChange }: { trip: Trip; now: number; url: string | null; onExtend: (m: number) => void; onFinish: () => void; onSms: () => void; onChange: (c: TimingChange) => void }) {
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
      <Text style={ui.muted}>{fmtDay(trip.returnBy)} · {fmtLeft(trip.returnBy - now)} · margen {fmtMin(trip.graceMin)} · {trip.contacts.map((c) => c.name).join(', ')}</Text>
      <View style={ui.row}>
        {[30, 60, 120].map((m) => (
          <Pressable key={m} style={[ui.btnGhost, { flex: 1, paddingHorizontal: 6 }]} onPress={() => onExtend(m)}>
            <Text style={ui.btnGhostText}>+{m < 60 ? `${m} min` : `${m / 60} h`}</Text>
          </Pressable>
        ))}
      </View>
      <DateTimeField label="Cambiar hora de regreso" value={trip.returnBy} min={now} onChange={(ms) => onChange({ returnBy: ms })} />
      <Text style={ui.label}>Margen antes de alertar</Text>
      <MinutesPicker options={GRACE} value={trip.graceMin} onChange={(g) => onChange({ graceMin: g })} max={24 * 60} />
      <Text style={ui.label}>Recordarme antes del regreso</Text>
      <Chips options={REMIND.map((m) => [m, m === 0 ? 'Sin aviso' : fmtMin(m)] as [number, string])} value={trip.remindBeforeMin ?? 30} onChange={(m) => onChange({ remindBeforeMin: m })} />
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



/** Opciones rápidas + "Otro" para escribir los minutos a mano. */
function MinutesPicker({ options, value, onChange, max }: { options: number[]; value: number; onChange: (m: number) => void; max: number }) {
  const { c: colors, ui } = useTheme();
  const custom = !options.includes(value);
  const [other, setOther] = useState(custom);
  const [text, setText] = useState(custom ? String(value) : '');
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((m) => (
          <Pressable key={m} onPress={() => { setOther(false); onChange(m); }} style={[ui.chip, !other && m === value && ui.chipOn]}>
            <Text style={!other && m === value ? ui.chipTextOn : ui.chipText}>{fmtMin(m)}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setOther(true)} style={[ui.chip, other && ui.chipOn]}>
          <Text style={other ? ui.chipTextOn : ui.chipText}>Otro</Text>
        </Pressable>
      </View>
      {other ? (
        <View style={[ui.row, { alignItems: 'center' }]}>
          <TextInput
            style={[ui.input, { flex: 1 }]}
            placeholderTextColor={colors.muted}
            placeholder="Minutos (ej. 45)"
            keyboardType="number-pad"
            value={text}
            onChangeText={(t) => {
              const d = t.replace(/\D/g, '').slice(0, 4);
              setText(d);
              const n = Number(d);
              if (d && n <= max) onChange(n);
            }}
          />
          <Text style={ui.muted}>min{text && Number(text) > max ? ` (máx. ${max})` : ''}</Text>
        </View>
      ) : null}
    </View>
  );
}
