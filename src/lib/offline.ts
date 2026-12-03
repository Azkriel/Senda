// Descargas de mapas sin conexión, respetando los límites de cada proveedor.
import { OfflineManager, type OfflinePack, type OfflinePackStatus } from '@maplibre/maplibre-react-native';
import type { BaseMap } from './catalog';
import { countTiles, maxZoomWithin, type Bounds } from './geo';

export const OFFLINE_MIN_ZOOM = 8;

export type PackInfo = { pack: OfflinePack; name: string; basemapId: string; createdAt: number; status: OfflinePackStatus | null };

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
