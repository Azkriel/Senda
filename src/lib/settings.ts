import { useCallback, useEffect, useState } from 'react';
import { BASEMAPS, DEFAULT_BASEMAP, OVERLAYS, type BaseMap } from './catalog';
import { kvGet, kvSet } from './db';

// Protección contra capas que cierran la app: antes de aplicar un cambio de capas se guarda
// la configuración anterior en PENDING. Si la app se cae antes de confirmar el cambio
// (CONFIRM_MS con el mapa funcionando), al volver a abrirla se restaura la anterior.
const PENDING = 'map.pendingChange';
const RECOVERED = 'map.recovered';
const CONFIRM_MS = 8000;

type Snapshot = { basemap: string; overlays: string[] };

function readOverlays(): string[] {
  try {
    const v = JSON.parse(kvGet('map.overlays') ?? '[]');
    return Array.isArray(v) ? v.filter((id) => OVERLAYS.some((o) => o.id === id)) : [];
  } catch {
    return [];
  }
}

/** Se llama una vez al iniciar: si quedó un cambio sin confirmar, la app se cayó con él. */
function recoverFromCrash() {
  const raw = kvGet(PENDING);
  if (!raw) return;
  kvSet(PENDING, null);
  try {
    const prev = JSON.parse(raw) as Snapshot & { tried: string };
    kvSet('map.basemap', prev.basemap);
    kvSet('map.overlays', JSON.stringify(prev.overlays));
    kvSet(RECOVERED, prev.tried);
  } catch {
    kvSet('map.overlays', '[]');
  }
}
let recovered = false;

export function getBasemap(): BaseMap {
  const id = kvGet('map.basemap');
  return BASEMAPS.find((b) => b.id === id) ?? DEFAULT_BASEMAP;
}

/** Nombre de la capa que cerró la app la vez anterior (una sola vez), para avisar. */
export function takeRecoveredLayer(): string | null {
  const id = kvGet(RECOVERED);
  if (!id) return null;
  kvSet(RECOVERED, null);
  return OVERLAYS.find((o) => o.id === id)?.name ?? BASEMAPS.find((b) => b.id === id)?.name ?? id;
}

export function useMapSettings() {
  if (!recovered) {
    recovered = true;
    recoverFromCrash();
  }
  const [basemap, setBasemapState] = useState<BaseMap>(getBasemap);
  const [overlays, setOverlaysState] = useState<string[]>(readOverlays);
  const [pendingAt, setPendingAt] = useState(0);

  const markPending = useCallback((tried: string) => {
    if (!kvGet(PENDING)) {
      kvSet(PENDING, JSON.stringify({ basemap: getBasemap().id, overlays: readOverlays(), tried }));
    }
    setPendingAt(Date.now());
  }, []);

  // El cambio se confirma si el mapa siguió funcionando unos segundos.
  useEffect(() => {
    if (!pendingAt) return;
    const h = setTimeout(() => kvSet(PENDING, null), CONFIRM_MS);
    return () => clearTimeout(h);
  }, [pendingAt]);

  const setBasemap = useCallback((b: BaseMap) => {
    markPending(b.id);
    kvSet('map.basemap', b.id);
    setBasemapState(b);
  }, [markPending]);

  const toggleOverlay = useCallback((id: string) => {
    markPending(id);
    setOverlaysState((cur) => {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      kvSet('map.overlays', JSON.stringify(next));
      return next;
    });
  }, [markPending]);

  return { basemap, setBasemap, overlays, toggleOverlay };
}

/** Fase 4: aquí se conectará la suscripción real. Por ahora todo es gratis en desarrollo. */
export function isPremium(): boolean {
  return true;
}
