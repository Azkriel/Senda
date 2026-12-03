import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { BASEMAPS, OVERLAYS, type BaseMap } from '../lib/catalog';
import { isPremium } from '../lib/settings';
import { setThemePref, useTheme, type ThemePref } from './theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  basemap: BaseMap;
  onBasemap: (b: BaseMap) => void;
  overlays: string[];
  onToggleOverlay: (id: string) => void;
};

const PREFS: [ThemePref, string, 'phone-portrait' | 'sunny' | 'moon'][] = [
  ['system', 'Automático', 'phone-portrait'],
  ['light', 'Sol directo', 'sunny'],
  ['dark', 'Noche', 'moon'],
];

export function LayersSheet({ visible, onClose, basemap, onBasemap, overlays, onToggleOverlay }: Props) {
  const { c, ui, pref } = useTheme();
  const premium = isPremium();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: '#0008' }} onPress={onClose} accessibilityLabel="Cerrar capas" />
      <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '78%', padding: 16, borderTopWidth: 1, borderColor: c.border }}>
        <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, alignSelf: 'center', marginBottom: 10 }} />
        <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 8 }]}>
          <Text style={ui.h2}>Capas y apariencia</Text>
          <Pressable onPress={onClose} hitSlop={8} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Cerrar">
            <Ionicons name="close" size={22} color={c.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 28 }}>
          <Text style={ui.label}>Mapa base</Text>
          {BASEMAPS.map((b) => {
            const on = b.id === basemap.id;
            return (
              <Pressable
                key={b.id}
                onPress={() => onBasemap(b)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={[ui.card, ui.row, { minHeight: 56 }, on && { borderColor: c.primary, borderWidth: 2 }]}
              >
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? c.primary : c.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: c.text }}>{b.name}</Text>
                  <Text style={ui.muted}>{b.attribution}</Text>
                </View>
                <Text style={{ fontSize: 11, fontWeight: '800', color: b.offline.allowed ? c.primary : c.muted }}>{b.offline.allowed ? 'OFFLINE' : 'EN LÍNEA'}</Text>
              </Pressable>
            );
          })}

          <Text style={[ui.label, { marginTop: 8 }]}>Capas superpuestas</Text>
          {OVERLAYS.map((o) => {
            const locked = o.tier === 'premium' && !premium;
            return (
              <View key={o.id} style={[ui.card, ui.row, { minHeight: 56 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: c.text }}>
                    {o.name}{o.tier === 'premium' ? '  ★ PRO' : ''}
                  </Text>
                  <Text style={ui.muted}>{o.description}</Text>
                </View>
                <Switch
                  value={overlays.includes(o.id)}
                  disabled={locked}
                  onValueChange={() => onToggleOverlay(o.id)}
                  trackColor={{ true: c.primary, false: c.border }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel={o.name}
                />
              </View>
            );
          })}

          <Text style={[ui.label, { marginTop: 8 }]}>Apariencia de la app</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {PREFS.map(([id, label, icon]) => {
              const on = pref === id;
              return (
                <Pressable
                  key={id}
                  onPress={() => setThemePref(id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={{ flex: 1, minHeight: 56, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? c.primary : c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', gap: 2 }}
                >
                  <Ionicons name={icon} size={18} color={on ? c.primary : c.muted} />
                  <Text style={{ color: c.text, fontWeight: on ? '800' : '600', fontSize: 13 }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={ui.muted}>
            El modo Noche oscurece los paneles. Para que también el mapa sea oscuro, elige "Oscuro (OSM)" arriba y descárgalo aparte si lo vas a usar sin señal.
          </Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>Próximamente: áreas protegidas (SNASPE), incendios, pendiente y curvas de nivel.</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}
