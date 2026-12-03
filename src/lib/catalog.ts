// Catálogo de capas, mismo patrón que Gaia (mapsourcesV3.json): cada capa declara su
// nivel de plan, si permite descarga offline y su atribución. En producción este JSON
// se sirve desde tu servidor para mover capas entre planes sin publicar una versión.

export type Tier = 'free' | 'premium';

export type BaseMap = {
  id: string;
  name: string;
  styleUrl: string;
  tier: Tier;
  offline: { allowed: boolean; maxTilesPerPack?: number; maxZoom?: number };
  attribution: string;
};

export type Overlay = {
  id: string;
  name: string;
  description: string;
  tier: Tier;
  kind: 'raster' | 'hillshade';
  tiles: string[];
  tileSize: number;
  minzoom?: number;
  maxzoom: number;
  encoding?: 'terrarium' | 'mapbox';
  opacity: number;
  offlineAllowed: boolean;
  attribution: string;
};

export const BASEMAPS: BaseMap[] = [
  {
    id: 'ofm-liberty',
    name: 'Calles y senderos (OSM)',
    styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    tier: 'free',
    // Términos de OpenFreeMap: offline permitido hasta 3.000 tiles / 50 MB por descarga.
    offline: { allowed: true, maxTilesPerPack: 3000, maxZoom: 15 },
    attribution: '© OpenMapTiles © OpenStreetMap',
  },
  {
    id: 'ofm-dark',
    name: 'Oscuro (OSM)',
    styleUrl: 'https://tiles.openfreemap.org/styles/dark',
    tier: 'free',
    // Mapa oscuro para la noche (pantallas OLED). Se descarga aparte: los mapas guardados
    // sin conexión son por estilo, así que un área bajada en otro estilo no sirve para este.
    offline: { allowed: true, maxTilesPerPack: 3000, maxZoom: 15 },
    attribution: '© OpenMapTiles © OpenStreetMap',
  },
  {
    id: 'ofm-bright',
    name: 'Claro (OSM)',
    styleUrl: 'https://tiles.openfreemap.org/styles/bright',
    tier: 'free',
    offline: { allowed: true, maxTilesPerPack: 3000, maxZoom: 15 },
    attribution: '© OpenMapTiles © OpenStreetMap',
  },
];

export const OVERLAYS: Overlay[] = [
  {
    id: 'hillshade',
    name: 'Sombreado de relieve',
    description: 'Relieve calculado desde un modelo de elevación global (Terrain Tiles, AWS Open Data).',
    tier: 'free',
    kind: 'hillshade',
    tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
    tileSize: 256,
    // El relieve se ve igual de bien con datos de zoom 12 estirados: 16 veces menos
    // descargas a zoom 14 (los servidores de AWS están en EE. UU.).
    maxzoom: 12,
    encoding: 'terrarium',
    opacity: 0.6,
    offlineAllowed: false,
    attribution: 'Terrain Tiles: Mapzen / AWS Open Data',
  },
  {
    id: 'opentopomap',
    name: 'Topográfico (OpenTopoMap)',
    description: 'Curvas de nivel y sombreado. Solo en línea: sus términos no permiten descarga masiva.',
    tier: 'free',
    kind: 'raster',
    tiles: [
      'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
      'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
      'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
    ],
    tileSize: 256,
    // Sus servidores son lentos: sobre zoom 16 se estiran los tiles en vez de pedir más.
    maxzoom: 16,
    opacity: 1,
    offlineAllowed: false,
    attribution: '© OpenTopoMap (CC-BY-SA) © OpenStreetMap',
  },
  // Fase 2 — capas chilenas (SNASPE/CONAF, Bienes Nacionales, incendios, cobertura).
  // Se agregan aquí con tier 'premium' cuando estén generadas y alojadas en tu servidor.
];

export const DEFAULT_BASEMAP = BASEMAPS[0];
export const CHILE_CENTER: [number, number] = [-70.6483, -33.4569]; // Santiago
