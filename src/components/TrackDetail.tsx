// Ficha de un track: números, perfil con pendiente y tiempo estimado.
import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import type { Track } from '../lib/db';
import { getPoints } from '../lib/db';
import { fmtDistance, fmtDuration } from '../lib/geo';
import { buildProfile, fmtHours, naismithHours, runs } from '../lib/profile';
import { indexRoute } from '../lib/route';
import { ElevationProfile } from './ElevationProfile';
import { useTheme } from './theme';

type Props = {
  track: Track | null;
  following: boolean;
  onClose: () => void;
  onFollow: (t: Track) => void;
  onShowOnMap: (t: Track) => void;
  onExport: (t: Track) => void;
};

export function TrackDetail({ track, following, onClose, onFollow, onShowOnMap, onExport }: Props) {
  const { c, ui } = useTheme();
  const data = useMemo(() => {
    if (!track) return null;
    const idx = indexRoute(getPoints(track.id));
    const profile = buildProfile(idx);
    const steepM = profile ? runs(profile).filter((r) => r.cls === 'steep' || r.cls === 'extreme')
      .reduce((a, r) => a + profile.segs.slice(r.from, r.to).reduce((s, g) => s + (g.d1 - g.d0), 0), 0) : 0;
    return { profile, steepM, est: naismithHours(track.distance_m, track.gain_m) };
  }, [track]);
  if (!track || !data) return null;

  const moved = track.ended_at ? track.ended_at - track.started_at : null;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, paddingTop: 52, gap: 14, paddingBottom: 40 }}>
        <View style={ui.row}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 24, fontWeight: '800', color: c.text }}>{track.name}</Text>
            <Text style={ui.muted}>
              {new Date(track.started_at).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
              {track.source === 'imported' ? ' · importado' : ''}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={8} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Cerrar">
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Big c={c} label="Distancia" value={fmtDistance(track.distance_m)} />
          <Big c={c} label="Subida" value={`+${Math.round(track.gain_m)} m`} />
          <Big c={c} label="Bajada" value={`−${Math.round(track.loss_m)} m`} />
          <Big c={c} label={moved ? 'Duración' : 'Tiempo estimado'} value={moved ? fmtDuration(moved) : fmtHours(data.est)} />
        </View>

        <View style={[ui.card, { gap: 8 }]}>
          <Text style={ui.h2}>Perfil y pendiente</Text>
          {data.profile ? (
            <>
              <ElevationProfile profile={data.profile} height={110} />
              <Text style={ui.muted}>
                Altura {Math.round(data.profile.min)}–{Math.round(data.profile.max)} m
                {data.steepM > 0 ? ` · ${fmtDistance(data.steepM)} con pendiente fuerte (más de 20 %)` : ' · sin tramos de pendiente fuerte'}
              </Text>
            </>
          ) : (
            <Text style={ui.muted}>Este track no tiene datos de altura.</Text>
          )}
        </View>

        <View style={[ui.card, { gap: 4 }]}>
          <Text style={ui.h2}>Tiempo estimado: {fmtHours(data.est)}</Text>
          <Text style={ui.muted}>
            Regla de Naismith: 5 km/h más 1 hora por cada 600 m de subida. Es una referencia general; el terreno, la carga, la altura y el clima pueden alargarlo bastante.
          </Text>
        </View>

        <Pressable style={[ui.btn, { flexDirection: 'row', gap: 8, backgroundColor: following ? c.accent : c.primary }]} onPress={() => onFollow(track)}>
          <Ionicons name="navigate" size={18} color={following ? c.onAccent : c.onPrimary} />
          <Text style={[ui.btnText, following && { color: c.onAccent }]}>{following ? 'Siguiendo esta ruta' : 'Seguir esta ruta'}</Text>
        </Pressable>
        <View style={ui.row}>
          <Pressable style={[ui.btnGhost, { flex: 1, flexDirection: 'row', gap: 6 }]} onPress={() => onShowOnMap(track)}>
            <Ionicons name="map" size={18} color={c.text} /><Text style={ui.btnGhostText}>Ver en el mapa</Text>
          </Pressable>
          <Pressable style={[ui.btnGhost, { flex: 1, flexDirection: 'row', gap: 6 }]} onPress={() => onExport(track)}>
            <Ionicons name="share-outline" size={18} color={c.text} /><Text style={ui.btnGhostText}>Exportar GPX</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Modal>
  );
}

function Big({ c, label, value }: { c: ReturnType<typeof useTheme>['c']; label: string; value: string }) {
  return (
    <View style={{ width: '48.5%', backgroundColor: c.surface, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: c.border }}>
      <Text style={{ fontSize: 12, color: c.muted, fontWeight: '700' }}>{label}</Text>
      <Text style={{ fontSize: 22, fontWeight: '800', color: c.text, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}
