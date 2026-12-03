// Minutos escritos a mano: "45", "1:30", "2h". Sin opciones predefinidas.
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { fmtMinutes, parseMinutes } from '../lib/timeinput';
import { useTheme } from './theme';

type Props = { label: string; value: number | null; onChange: (m: number | null) => void; zeroText?: string; help?: string };

export default function MinutesField({ label, value, onChange, zeroText, help }: Props) {
  const { c, ui } = useTheme();
  const [text, setText] = useState(value != null ? String(value) : '');
  useEffect(() => {
    if (value != null && parseMinutes(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const m = parseMinutes(text);
  const bad = text.trim() !== '' && m == null;
  return (
    <View style={{ gap: 4 }}>
      <Text style={ui.label}>{label}</Text>
      <View style={[ui.row, { alignItems: 'center' }]}>
        <TextInput
          style={[ui.input, { flex: 1, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] }, bad && { borderColor: c.danger }]}
          value={text}
          onChangeText={(t) => { setText(t); onChange(parseMinutes(t)); }}
          placeholder="minutos (ej. 45 o 1:30)"
          placeholderTextColor={c.muted}
          keyboardType="numbers-and-punctuation"
          maxLength={8}
          accessibilityLabel={label}
        />
        <Text style={[ui.muted, { minWidth: 96 }]}>{bad ? '' : m == null ? '' : m === 0 && zeroText ? zeroText : `= ${fmtMinutes(m)}`}</Text>
      </View>
      {bad ? <Text style={{ color: c.danger, fontWeight: '600' }}>Escribe minutos (ej. 45) u horas:minutos (ej. 1:30), hasta 24 h.</Text> : help ? <Text style={ui.muted}>{help}</Text> : null}
    </View>
  );
}
