// Descargas de mapas sin conexión, respetando los límites de cada proveedor.
import { OfflineManager, type OfflinePack, type OfflinePackStatus } from '@maplibre/maplibre-react-native';
import type { BaseMap } from './catalog';
import { countTiles, maxZoomWithin, type Bounds, type Pt } from './geo';
import { planRouteCorridor } from './offlineplan';

export const OFFLINE_MIN_ZOOM = 8;

export type PackInfo = { pack: OfflinePack; name: string; basemapId: string; createdAt: number; status: OfflinePackStatus | null; trackId: number | null; part: number; parts: number };

export function planDownload(basemap: BaseMap, bounds: Bounds, wantedMaxZoom: number) {
  const cap = basemap.offline.maxTilesPerPack ?? 20000;
  const hardMax = Math.min(wantedMaxZoom, basemap.offline.maxZoom ?? 16);
  const maxZoom = maxZoomWithin(bounds, OFFLINE_MIN_ZOOM, cap, hardMax);
  const tiles = maxZoom >= OFFLINE_MIN_ZOOM ? countTiles(bounds, OFFLINE_MIN_ZOOM, maxZoom) : countTiles(bounds, OFFLINE_MIN_ZOOM, OFFLINE_MIN_ZOOM);
  return {
    ok: maxZoom >= Math.min(12, hardMax), // menos de z12 no sirve para senderismo
    maxZoom,
    tiles,
    cap,
    limitedByCap: maxZoom < hardMax,
  };
}

export async function downloadArea(
  basemap: BaseMap,
  name: string,
  bounds: Bounds,
  maxZoom: number,
  onProgress: (pct: number) => void,
  onError: (msg: string) => void,
) {
  if (!basemap.offline.allowed) throw new Error('Este mapa no permite descarga sin conexión.');
  return OfflineManager.createPack(
    {
      mapStyle: basemap.styleUrl,
      bounds,
      minZoom: OFFLINE_MIN_ZOOM,
      maxZoom,
      metadata: { name, basemapId: basemap.id, createdAt: Date.now() },
    },
    (_pack, status) => onProgress(status.percentage),
    (_pack, err) => onError(err.message),
  );
}

export async function listPacks(): Promise<PackInfo[]> {
  const packs = await OfflineManager.getPacks();
  return Promise.all(
    packs.map(async (pack) => ({
      pack,
      name: String(pack.metadata?.name ?? 'Área'),
      basemapId: String(pack.metadata?.basemapId ?? ''),
      createdAt: Number(pack.metadata?.createdAt ?? 0),
      status: await pack.status().catch(() => null),
      trackId: pack.metadata?.trackId != null ? Number(pack.metadata.trackId) : null,
      part: Number(pack.metadata?.part ?? 1),
      parts: Number(pack.metadata?.parts ?? 1),
    })),
  );
}

export async function deletePack(id: string) {
  await OfflineManager.deletePack(id);
}

export function fmtBytes(b: number) {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/** Caché del mapa visto (no descargado): más grande = las zonas ya vistas cargan al instante. */
export async function setupMapCache() {
  try {
    await OfflineManager.setMaximumAmbientCacheSize(200 * 1024 * 1024);
  } catch {
    // no es crítico
  }
}

export function planRoute(basemap: BaseMap, pts: Pt[]) {
  return planRouteCorridor(pts, {
    minZoom: OFFLINE_MIN_ZOOM,
    maxZoom: basemap.offline.maxZoom ?? 15,
    cap: basemap.offline.maxTilesPerPack ?? 3000,
  });
}

/** Descarga el corredor de una ruta (uno o varios paquetes) y avisa el avance total. */
export async function downloadRoute(
  basemap: BaseMap,
  track: { id: number; name: string },
  pts: Pt[],
  onProgress: (pct: number) => void,
): Promise<void> {
  if (!basemap.offline.allowed) throw new Error('Este mapa no permite descarga sin conexión.');
  const plan = planRoute(basemap, pts);
  if (!plan) throw new Error('La ruta es demasiado larga para descargarla con detalle. Descarga por áreas desde la pestaña Sin conexión.');
  // Reemplaza una descarga anterior de la misma ruta y del mismo mapa.
  for (const p of await listPacks()) if (p.trackId === track.id && p.basemapId === basemap.id) await OfflineManager.deletePack(p.pack.id).catch(() => {});
  const n = plan.boxes.length;
  const createdAt = Date.now();
  for (let i = 0; i < n; i++) {
    await new Promise<void>((resolve, reject) => {
      let done = false;
      OfflineManager.createPack(
        {
          mapStyle: basemap.styleUrl,
          bounds: plan.boxes[i],
          minZoom: OFFLINE_MIN_ZOOM,
          maxZoom: plan.maxZoom,
          metadata: { name: track.name, basemapId: basemap.id, createdAt, trackId: track.id, part: i + 1, parts: n },
        },
        (_pack, status) => {
          onProgress(((i + status.percentage / 100) / n) * 100);
          if (!done && status.percentage >= 100) {
            done = true;
            resolve();
          }
        },
        (_pack, err) => {
          if (!done) {
            done = true;
            reject(new Error(err.message));
          }
        },
      ).catch(reject);
    });
  }
  onProgress(100);
}

export async function deletePacks(ids: string[]) {
  for (const id of ids) await OfflineManager.deletePack(id).catch(() => {});
}
