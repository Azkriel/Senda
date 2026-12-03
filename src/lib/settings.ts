import { useCallback, useState } from 'react';
import { BASEMAPS, DEFAULT_BASEMAP, OVERLAYS, type BaseMap } from './catalog';
import { kvGet, kvSet } from './db';

export function getBasemap(): BaseMap {
  const id = kvGet('map.basemap');
  return BASEMAPS.find((b) => b.id === id) ?? DEFAULT_BASEMAP;
}

export function useMapSettings() {
  const [basemap, setBasemapState] = useState<BaseMap>(getBasemap);
  const [overlays, setOverlaysState] = useState<string[]>(() => {
    try {
      const v = JSON.parse(kvGet('map.overlays') ?? '[]');
      return Array.isArray(v) ? v.filter((id) => OVERLAYS.some((o) => o.id === id)) : [];
    } catch {
      return [];
    }
  });

  const setBasemap = useCallback((b: BaseMap) => {
    kvSet('map.basemap', b.id);
    setBasemapState(b);
  }, []);

  const toggleOverlay = useCallback((id: string) => {
    setOverlaysState((cur) => {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      kvSet('map.overlays', JSON.stringify(next));
      return next;
    });
  }, []);

  return { basemap, setBasemap, overlays, toggleOverlay };
}

/** Fase 4: aquí se conectará la suscripción real. Por ahora todo es gratis en desarrollo. */
export function isPremium(): boolean {
  return true;
}
