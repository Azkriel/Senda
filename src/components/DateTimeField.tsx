// Campo de fecha y hora. Android: diálogos del sistema (fecha y luego hora, 24 h).
// iOS: ventana con el selector del sistema y botón "Listo".
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import { fmtClock, fmtDay } from '../lib/trip';
import { useTheme } from './theme';

type Props = { label: string; value: number; onChange: (ms: number) => void; min?: number; hint?: string };

export default function DateTimeField({ label, value, onChange, min, hint }: Props) {
  const { c, ui } = useTheme();
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState(new Date(value));

  const clamp = (d: Date) => onChange(Math.max(min ?? -Infinity, d.getTime()));

  function open() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: new Date(value),
        mode: 'date',
        minimumDate: min != null ? new Date(min) : undefined,
        onChange: (e, d) => {
          if (e.type !== 'set' || !d) return;
          DateTimePickerAndroid.open({
            value: d,
            mode: 'time',
            is24Hour: true,
            onChange: (e2, t) => {
              if (e2.type === 'set' && t) clamp(t);
            },
          });
        },
      });
    } else {
      setDraft(new Date(value));
      setIosOpen(true);
    }
  }

  return (
    <>
      <Pressable onPress={open} style={[ui.input, { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' }]} accessibilityRole="button" accessibilityLabel={`${label}: ${fmtDay(value)} ${fmtClock(value)}. Toca para cambiar`}>
        <View style={{ flex: 1 }}>
          <Text style={[ui.label, { marginBottom: 2 }]}>{label}</Text>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
            {fmtDay(value)} · {fmtClock(value)}
          </Text>
          {hint ? <Text style={ui.muted}>{hint}</Text> : null}
        </View>
        <Ionicons name="time-outline" size={22} color={c.primary} />
      </Pressable>
      {Platform.OS === 'ios' ? (
        <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
          <View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' }}>
            <View style={[ui.card, { margin: 12, gap: 8 }]}>
              <Text style={ui.h2}>{label}</Text>
              <DateTimePicker
                value={draft}
                mode="datetime"
                display="spinner"
                locale="es-CL"
                minimumDate={min != null ? new Date(min) : undefined}
                onChange={(_, d) => d && setDraft(d)}
              />
              <View style={ui.row}>
                <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={() => setIosOpen(false)}><Text style={ui.btnGhostText}>Cancelar</Text></Pressable>
                <Pressable style={[ui.btn, { flex: 1 }]} onPress={() => { clamp(draft); setIosOpen(false); }}><Text style={ui.btnText}>Listo</Text></Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}
