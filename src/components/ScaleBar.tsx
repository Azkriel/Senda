// Escala del mapa en metros/kilómetros. La escala nativa de MapLibre usa pies cuando el
// teléfono está en una región como "Español (EE. UU.)"; esta siempre es métrica.
import { Text, View } from 'react-native';
import { metersPerPixel } from '../lib/useUserHeading';

const STEPS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000];

export function niceScale(mpp: number, maxPx = 110): { meters: number; px: number } {
  const maxM = mpp * maxPx;
  const meters = [...STEPS].reverse().find((s) => s <= maxM) ?? STEPS[0];
  return { meters, px: meters / mpp };
}

export default function ScaleBar({ lat, zoom, color, halo, style }: { lat: number; zoom: number; color: string; halo: string; style?: object }) {
  const { meters, px } = niceScale(metersPerPixel(lat, zoom));
  const label = meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
  const shadow = { textShadowColor: halo, textShadowRadius: 3, textShadowOffset: { width: 0, height: 0 } };
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', left: 12 }, style]} accessibilityLabel={`Escala ${label}`}>
      <Text style={[{ color, fontSize: 12, fontWeight: '700', marginBottom: 2 }, shadow]}>{label}</Text>
      <View style={{ width: px, height: 6, borderLeftWidth: 2, borderRightWidth: 2, borderBottomWidth: 2, borderColor: color }} />
    </View>
  );
}
