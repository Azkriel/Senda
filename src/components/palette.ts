// Colores puros (sin React Native) para poder medir su contraste en Node.
// Base: brief de rediseño "Topográfico técnico", con ajustes donde el contraste no alcanzaba:
// - onPrimary oscuro: el texto blanco sobre el verde #34C77B daba 2,2:1.
// - warningText claro: el ámbar #D97706 sobre blanco daba 3,2:1 (se usa #B45309 para texto).
// - dangerFill: los botones rojos usan #D92D20 en ambos modos (blanco encima = 4,8:1).

export type Palette = {
  bg: string; surface: string; surfaceAlt: string; border: string;
  text: string; muted: string;
  primary: string; onPrimary: string;
  accent: string; onAccent: string; // track y ruta
  waypoint: string; // GPS, cono de brújula, waypoints
  warning: string; warningText: string;
  danger: string; dangerFill: string; onDanger: string;
  casing: string; // borde de las líneas en el mapa
  shadow: string;
  // nombres antiguos, para no romper código existente
  card: string; record: string; track: string; trackLive: string;
};

const L = {
  bg: '#F6F7F4', surface: '#FFFFFF', surfaceAlt: '#ECEEE8', border: '#DCE1D8',
  text: '#141A17', muted: '#5A6660',
  primary: '#1F6E43', onPrimary: '#FFFFFF',
  accent: '#E85D04', onAccent: '#1A0A00',
  waypoint: '#1565C0',
  warning: '#D97706', warningText: '#B45309',
  danger: '#D92D20', dangerFill: '#D92D20', onDanger: '#FFFFFF',
  casing: '#FFFFFF', shadow: '#0A140E',
};
const D = {
  bg: '#0E1311', surface: '#171F1B', surfaceAlt: '#1F2A24', border: '#27332D',
  text: '#F2F5F3', muted: '#94A39B',
  primary: '#34C77B', onPrimary: '#06140C',
  accent: '#FF6B2B', onAccent: '#1A0A00',
  waypoint: '#38BDF8',
  warning: '#F59E0B', warningText: '#F59E0B',
  danger: '#F35B50', dangerFill: '#D92D20', onDanger: '#FFFFFF', // #F04438 del brief daba 4,48:1 sobre surface
  casing: '#0E1311', shadow: '#000000',
};

const withAliases = (p: typeof L): Palette => ({ ...p, card: p.surface, record: p.danger, track: p.accent, trackLive: p.danger });
export const LIGHT = withAliases(L);
export const DARK = withAliases(D);
