// Tema "Topográfico técnico": claro sólido para sol directo, oscuro real para la noche.
// Contraste medido (WCAG) con tests/theme.test.ts: todo texto ≥ 4,5:1 sobre su fondo.
import { useMemo, useSyncExternalStore } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { kvGet, kvSet } from '../lib/db';
import { LIGHT, DARK, type Palette } from './palette';

export type { Palette };
export type ThemePref = 'system' | 'light' | 'dark';

// --- preferencia global (cambia todas las pantallas a la vez) ---
let pref: ThemePref = ((): ThemePref => {
  const v = kvGet('ui.theme');
  return v === 'light' || v === 'dark' ? v : 'system';
})();
const listeners = new Set<() => void>();
export function setThemePref(p: ThemePref) {
  pref = p;
  kvSet('ui.theme', p === 'system' ? null : p);
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function makeUi(c: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    card: { backgroundColor: c.surface, borderRadius: 16, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
    h2: { fontSize: 17, fontWeight: '700', color: c.text },
    muted: { color: c.muted, fontSize: 13 },
    label: { color: c.muted, fontSize: 12, fontWeight: '700' },
    num: { fontVariant: ['tabular-nums'] },
    btn: { backgroundColor: c.primary, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 14, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
    btnText: { color: c.onPrimary, fontWeight: '700', fontSize: 15 },
    btnDanger: { backgroundColor: c.dangerFill, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 14, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
    btnDangerText: { color: c.onDanger, fontWeight: '800', fontSize: 15 },
    btnGhost: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, minHeight: 48 },
    btnGhostText: { color: c.text, fontWeight: '600', fontSize: 15 },
    input: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, fontSize: 16, color: c.text, backgroundColor: c.surface, minHeight: 48 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    chip: { borderWidth: 1, borderColor: c.border, borderRadius: 20, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: c.surface, maxWidth: 220, minHeight: 40, justifyContent: 'center' },
    chipOn: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.text, fontWeight: '600' },
    chipTextOn: { color: c.onPrimary, fontWeight: '700' },
  });
}
const UI = { light: makeUi(LIGHT), dark: makeUi(DARK) };

/** Paleta, estilos comunes y modo actual. Úsalo en cada componente que pinte colores. */
export function useTheme() {
  const system = useColorScheme();
  const p = useSyncExternalStore(subscribe, () => pref);
  const scheme: 'light' | 'dark' = p === 'system' ? (system === 'dark' ? 'dark' : 'light') : p;
  return useMemo(() => ({ c: scheme === 'dark' ? DARK : LIGHT, ui: UI[scheme], scheme, pref: p }), [scheme, p]);
}

// Pantalla de emergencia: paleta propia ("Obsidiana-Carmesí"), igual en claro y oscuro.
export const EMERGENCY = {
  bg: '#140A0B',
  card: '#221214',
  border: '#4A2529',
  text: '#F7F2F2',
  soft: '#D8C4C6',
  label: '#F2A7AE',
  call: '#D92D20',
  btn: '#3A2124',
  link: '#9CC8FF',
};
