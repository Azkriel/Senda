// Perfil de elevación: color por pendiente real, tramo recorrido vs. restante,
// y consulta deslizando el dedo (distancia, altura y pendiente en ese punto).
import { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { ClipPath, Defs, G, Line, Path, Rect, Circle } from 'react-native-svg';
import { fmtDistance } from '../lib/geo';
import { GRADE_LABEL, runs, sampleAt, type GradeClass, type Profile } from '../lib/profile';
import { useTheme } from './theme';

type Props = { profile: Profile; progressFrac?: number | null; height?: number; showLegend?: boolean };

export function ElevationProfile({ profile, progressFrac = null, height = 64, showLegend = true }: Props) {
  const { c, ui } = useTheme();
  const [w, setW] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const wRef = useRef(0);
  const pad = 6;
  const range = Math.max(1, profile.max - profile.min);
  const x = (d: number) => (d / profile.total) * w;
  const y = (e: number) => pad + (1 - (e - profile.min) / range) * (height - 2 * pad);
  const color: Record<GradeClass, string> = { easy: c.primary, moderate: c.warning, steep: c.accent, extreme: c.danger };

  const shapes = useMemo(() => {
    if (!w) return null;
    const line = profile.pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)} ${y(p.ele).toFixed(1)}`).join(' ');
    const area = `${line} L${w} ${height} L0 ${height} Z`;
    const segs = runs(profile).map((r) => {
      const pts = profile.pts.slice(r.from, r.to + 1);
      return { cls: r.cls, d: pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)} ${y(p.ele).toFixed(1)}`).join(' ') };
    });
    return { area, segs };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, w, height, c]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false, // que el mapa no se robe el gesto
        onPanResponderGrant: (e) => setScrub(Math.max(0, Math.min(1, e.nativeEvent.locationX / (wRef.current || 1)))),
        onPanResponderMove: (e) => setScrub(Math.max(0, Math.min(1, e.nativeEvent.locationX / (wRef.current || 1)))),
        onPanResponderRelease: () => setScrub(null),
        onPanResponderTerminate: () => setScrub(null),
      }),
    [],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    wRef.current = e.nativeEvent.layout.width;
    setW(e.nativeEvent.layout.width);
  };

  const active = scrub ?? progressFrac;
  const s = active != null ? sampleAt(profile, active) : null;
  const doneW = progressFrac != null ? progressFrac * w : 0;

  return (
    <View style={{ gap: 4 }}>
      <View style={{ height: 18, justifyContent: 'center' }}>
        {s ? (
          <Text style={[ui.label, ui.num, { color: scrub != null ? c.text : c.muted }]} numberOfLines={1}>
            {scrub != null ? 'Aquí: ' : 'Estás en: '}
            {fmtDistance(s.d)} · {Math.round(s.ele)} m · {s.grade >= 0 ? '+' : ''}{Math.round(s.grade * 100)} %
          </Text>
        ) : (
          <Text style={ui.label}>Desliza el dedo sobre el perfil</Text>
        )}
      </View>
      <View onLayout={onLayout} style={{ height }} {...pan.panHandlers} accessibilityLabel="Perfil de elevación; desliza para consultar">
        {shapes ? (
          <Svg width={w} height={height}>
            <Defs>
              <ClipPath id="done"><Rect x={0} y={0} width={progressFrac != null ? doneW : w} height={height} /></ClipPath>
              <ClipPath id="left"><Rect x={progressFrac != null ? doneW : w} y={0} width={w} height={height} /></ClipPath>
            </Defs>
            <Path d={shapes.area} fill={c.accent} fillOpacity={0.1} />
            {/* Tramo restante: atenuado */}
            <G clipPath="url(#left)" opacity={0.45}>
              {shapes.segs.map((sg, i) => <Path key={i} d={sg.d} stroke={color[sg.cls]} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
            </G>
            {/* Tramo recorrido (o todo, si no se está siguiendo) */}
            <G clipPath="url(#done)">
              {shapes.segs.map((sg, i) => <Path key={i} d={sg.d} stroke={color[sg.cls]} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
            </G>
            {s ? (
              <>
                <Line x1={x(s.d)} x2={x(s.d)} y1={0} y2={height} stroke={scrub != null ? c.text : c.waypoint} strokeWidth={1.5} strokeDasharray={scrub != null ? '3 3' : undefined} />
                <Circle cx={x(s.d)} cy={y(s.ele)} r={5} fill={c.surface} stroke={scrub != null ? c.text : c.waypoint} strokeWidth={2.5} />
              </>
            ) : null}
          </Svg>
        ) : null}
      </View>
      {showLegend ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {(Object.keys(GRADE_LABEL) as GradeClass[]).map((k) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 10, height: 4, borderRadius: 2, backgroundColor: color[k] }} />
              <Text style={[ui.label, { fontWeight: '600' }]}>{GRADE_LABEL[k]}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
