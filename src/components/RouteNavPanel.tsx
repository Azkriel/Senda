// Panel de ruta: plegado = una línea con lo esencial; abierto = + perfil con pendiente.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { fmtDistance } from '../lib/geo';
import type { Profile } from '../lib/profile';
import type { RouteProgress } from '../lib/route';
import { ElevationProfile } from './ElevationProfile';
import { useTheme } from './theme';

type Props = {
  name: string;
  total: number;
  progress: RouteProgress | null;
  profile: Profile | null;
  offRoute: boolean;
  expanded: boolean;
  onToggle: () => void;
  onClose: () => void;
  onCenter: () => void;
};

export function RouteNavPanel({ name, total, progress, profile, offRoute, expanded, onToggle, onClose, onCenter }: Props) {
  const { c, ui } = useTheme();
  const frac = progress && total ? Math.min(1, progress.along / total) : 0;
  return (
    <View
      style={{
        backgroundColor: c.surface, borderRadius: 16, padding: 12, gap: 8,
        borderWidth: offRoute ? 2 : 1, borderColor: offRoute ? c.danger : c.border,
        shadowColor: c.shadow, shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 5,
      }}
    >
      <View style={ui.row}>
        <Ionicons name="navigate" size={16} color={c.accent} />
        <Text style={{ flex: 1, fontWeight: '700', color: c.text }} numberOfLines={1}>{name}</Text>
        <Pressable onPress={onCenter} hitSlop={10} style={btn(c.surfaceAlt)} accessibilityLabel="Ver la ruta completa en el mapa">
          <Ionicons name="scan-outline" size={18} color={c.text} />
        </Pressable>
        <Pressable onPress={onToggle} hitSlop={10} style={btn(c.surfaceAlt)} accessibilityLabel={expanded ? 'Ocultar perfil' : 'Mostrar perfil'}>
          <Ionicons name={expanded ? 'chevron-down' : 'chevron-up'} size={18} color={c.text} />
        </Pressable>
        <Pressable onPress={onClose} hitSlop={10} style={btn(c.surfaceAlt)} accessibilityLabel="Dejar de seguir la ruta">
          <Ionicons name="close" size={18} color={c.text} />
        </Pressable>
      </View>

      {offRoute ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.surfaceAlt, borderRadius: 10, padding: 8 }}>
          <Ionicons name="warning" size={16} color={c.danger} />
          <Text style={[ui.num, { color: c.danger, fontWeight: '800' }]}>Fuera de ruta · a {fmtDistance(progress?.offRoute ?? 0).replace('.', ',')} del sendero</Text>
        </View>
      ) : null}

      <Pressable onPress={onToggle} style={{ flexDirection: 'row', gap: 8 }} accessibilityHint="Toca para ver el perfil">
        <Metric c={c} value={progress ? fmtDistance(progress.remaining) : '—'} label="Faltan" />
        <Metric c={c} value={progress ? `+${Math.round(progress.gainRemaining)} m` : '—'} label="Subida que queda" />
        <Metric c={c} value={progress?.elevation != null ? `${Math.round(progress.elevation)} m` : '—'} label="Altura" />
      </Pressable>

      {expanded ? (
        profile ? (
          <ElevationProfile profile={profile} progressFrac={progress ? frac : null} />
        ) : (
          <Text style={ui.muted}>Esta ruta no tiene datos de altura.</Text>
        )
      ) : null}
    </View>
  );
}

const btn = (bg: string) => ({ width: 36, height: 36, borderRadius: 10, backgroundColor: bg, alignItems: 'center' as const, justifyContent: 'center' as const });

function Metric({ c, value, label }: { c: ReturnType<typeof useTheme>['c']; value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', backgroundColor: c.surfaceAlt, borderRadius: 12, paddingVertical: 6 }}>
      <Text style={{ fontSize: 16, fontWeight: '800', color: c.text, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={{ fontSize: 11, color: c.muted }} numberOfLines={1}>{label}</Text>
    </View>
  );
}
