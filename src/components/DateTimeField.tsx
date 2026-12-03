// Fecha y hora escritas a mano (DD-MM-AAAA y HH:MM, 24 h). El ícono del reloj abre,
// si se prefiere, el selector del sistema; no hay opciones predefinidas.
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { fmtClock, fmtDay } from '../lib/trip';
import { fmtDateInput, fmtTimeInput, parseDate, parseTime, toMs } from '../lib/timeinput';
import { useTheme } from './theme';

type Props = {
  label: string;
  value: number | null; // null = vacío, hay que escribirla
  onChange: (ms: number | null) => void;
  min?: number;
  minLabel?: string; // texto del error cuando es antes de `min`
};

export default function DateTimeField({ label, value, onChange, min, minLabel }: Props) {
  const { c, ui } = useTheme();
  const [date, setDate] = useState(value != null ? fmtDateInput(value) : fmtDateInput(Date.now()));
  const [time, setTime] = useState(value != null ? fmtTimeInput(value) : '');
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState(new Date(value ?? Date.now()));

  // Si el valor cambia desde afuera (p. ej. el selector), se reflejan los textos.
  useEffect(() => {
    if (value == null) return;
    const ms = toMs(date, time);
    if (ms !== value) {
      setDate(fmtDateInput(value));
      setTime(fmtTimeInput(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const ms = toMs(date, time);
  const dateBad = date.trim() !== '' && !parseDate(date);
  const timeBad = time.trim() !== '' && !parseTime(time);
  const early = ms != null && min != null && ms < min;
  const error = dateBad ? 'Fecha no válida (DD-MM-AAAA)' : timeBad ? 'Hora no válida (HH:MM, 24 h)' : early ? (minLabel ?? 'Hora demasiado temprana') : null;

  function update(d: string, t: string) {
    const v = toMs(d, t);
    onChange(v != null && (min == null || v >= min) ? v : null);
  }

  function openPicker() {
    const start = new Date(ms ?? value ?? Date.now());
    const apply = (d: Date) => {
      const f = fmtDateInput(d.getTime()), h = fmtTimeInput(d.getTime());
      setDate(f);
      setTime(h);
      update(f, h);
    };
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: start,
        mode: 'date',
        onChange: (e, d) => {
          if (e.type !== 'set' || !d) return;
          DateTimePickerAndroid.open({ value: d, mode: 'time', is24Hour: true, onChange: (e2, t) => e2.type === 'set' && t && apply(t) });
        },
      });
    } else {
      setDraft(start);
      setIosOpen(true);
    }
  }

  const field = (bad: boolean) => [ui.input, { fontSize: 18, fontWeight: '700' as const, fontVariant: ['tabular-nums' as const] }, bad && { borderColor: c.danger }];

  return (
    <View style={{ gap: 4 }}>
      <Text style={ui.label}>{label}</Text>
      <View style={[ui.row, { alignItems: 'center' }]}>
        <TextInput
          style={[field(dateBad), { flex: 1.25 }]}
          value={date}
          onChangeText={(d) => { setDate(d); update(d, time); }}
          placeholder="DD-MM-AAAA"
          placeholderTextColor={c.muted}
          keyboardType="numbers-and-punctuation"
          maxLength={10}
          accessibilityLabel={`${label}, fecha`}
        />
        <TextInput
          style={[field(timeBad), { flex: 1 }]}
          value={time}
          onChangeText={(t) => { setTime(t); update(date, t); }}
          placeholder="HH:MM"
          placeholderTextColor={c.muted}
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          accessibilityLabel={`${label}, hora`}
        />
        <Pressable onPress={openPicker} hitSlop={6} style={{ padding: 10 }} accessibilityLabel="Elegir en el calendario">
          <Ionicons name="calendar-outline" size={22} color={c.primary} />
        </Pressable>
      </View>
      {error ? (
        <Text style={{ color: c.danger, fontWeight: '600' }}>{error}</Text>
      ) : ms != null ? (
        <Text style={ui.muted}>{fmtDay(ms)} a las {fmtClock(ms)}</Text>
      ) : null}
      {Platform.OS === 'ios' ? (
        <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
          <View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' }}>
            <View style={[ui.card, { margin: 12, gap: 8 }]}>
              <Text style={ui.h2}>{label}</Text>
              <DateTimePicker value={draft} mode="datetime" display="spinner" locale="es-CL" onChange={(_, d) => d && setDraft(d)} />
              <View style={ui.row}>
                <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={() => setIosOpen(false)}><Text style={ui.btnGhostText}>Cancelar</Text></Pressable>
                <Pressable style={[ui.btn, { flex: 1 }]} onPress={() => { const f = fmtDateInput(draft.getTime()), h = fmtTimeInput(draft.getTime()); setDate(f); setTime(h); update(f, h); setIosOpen(false); }}>
                  <Text style={ui.btnText}>Listo</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
