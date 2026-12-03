// Categorías de waypoint. `icon` = nombre en Ionicons; `mapIcon` = imagen en assets/map/.
export type CategoryId = 'generic' | 'summit' | 'water' | 'camp' | 'viewpoint' | 'shelter' | 'danger';

export type Category = { id: CategoryId; label: string; color: string; icon: 'flag' | 'triangle' | 'water' | 'bonfire' | 'eye' | 'home' | 'warning' };

export const CATEGORIES: Category[] = [
  { id: 'summit', label: 'Cumbre', color: '#C2410C', icon: 'triangle' },
  { id: 'water', label: 'Agua', color: '#0369A1', icon: 'water' },
  { id: 'camp', label: 'Campamento', color: '#1F6E43', icon: 'bonfire' },
  { id: 'viewpoint', label: 'Mirador', color: '#6D28D9', icon: 'eye' },
  { id: 'shelter', label: 'Refugio', color: '#92400E', icon: 'home' },
  { id: 'danger', label: 'Peligro', color: '#B91C1C', icon: 'warning' },
  { id: 'generic', label: 'Otro', color: '#1565C0', icon: 'flag' },
];

export const categoryOf = (id: string | null | undefined): Category => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

/** Al importar GPX/KML: reconoce el tipo por palabras comunes (español e inglés). */
export function guessCategory(text: string | null | undefined): CategoryId {
  const t = (text ?? '').toLowerCase();
  if (/summit|peak|cumbre|cima|cerro|volc|pico/.test(t)) return 'summit';
  if (/water|agua|vertiente|fuente|spring|estero|r[ií]o\b/.test(t)) return 'water';
  if (/camp|campamento|carpa|tent/.test(t)) return 'camp';
  if (/view|mirador|scenic|lookout/.test(t)) return 'viewpoint';
  if (/shelter|hut|refugio|cabin|caba[ñn]a/.test(t)) return 'shelter';
  if (/danger|peligro|hazard|caution|precauci/.test(t)) return 'danger';
  return 'generic';
}
