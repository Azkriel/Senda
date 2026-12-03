# Senda — app outdoor para Chile (fase 1)

App multiplataforma (Android + iOS) con React Native + Expo SDK 58 y MapLibre.
Inspirada en el análisis REA de Gaia GPS, construida 100 % con piezas y datos abiertos.

## Qué hace la fase 1
- **Mapa** vectorial OSM (OpenFreeMap), con ubicación, brújula, escala y seguimiento.
- **Capas**: mapas base intercambiables + capas superpuestas (sombreado de relieve, OpenTopoMap).
  El catálogo (`src/lib/catalog.ts`) sigue el patrón de Gaia: cada capa declara su plan (`free`/`premium`), si permite descarga offline y su atribución.
- **Grabación de recorridos** en segundo plano (pantalla apagada), con filtro de precisión GPS, distancia, tiempo y desnivel (con umbral anti-ruido).
- **Waypoints**: en tu posición o manteniendo presionado el mapa; nombre, notas y foto (cámara o galería).
- **Importar GPX/KML** (incluye rutas `<rte>` y `gx:Track`) y **exportar GPX** para compartir.
- **Mapas sin conexión**: descarga el área visible, respetando el límite de OpenFreeMap (3.000 tiles por descarga).
- **Flecha híbrida** (`src/lib/heading.ts`): punta de flecha con el rumbo GPS cuando te mueves, punto con cono de brújula cuando estás detenido (el ancho del cono = precisión), flecha gris sin señal. Aviso de calibración y rumbo en grados.
- **Botón de ubicación con 3 estados**: libre → seguir con norte arriba → seguir con tu dirección arriba.
- **Seguir una ruta** (`src/lib/route.ts`): distancia restante, subida que queda, altura, perfil de elevación con tu posición y alerta con vibración al salirte más de 40 m del sendero.

- **Salida segura** (pestaña Salida): a dónde vas, hora de regreso, margen y contactos. Inicia la grabación, programa recordatorios locales (30 min antes, a la hora y al vencer el margen; funcionan sin señal) y ofrece avisar por SMS al salir y al llegar. Botones para extender +30 min / +1 h / +2 h y "Llegué bien".
- **Emergencia** (botón SOS en el mapa): coordenadas en decimal, grados-minutos-segundos y UTM (verificada contra PROJ), altura y precisión; llamadas directas al 136 Socorro Andino, 133, 131, 132 y 130 CONAF; SMS con tu ubicación y copiar para WhatsApp.
- **Batería baja** (≤ 15 %, una vez por salida): ofrece enviar tu última posición por SMS y, con servidor, avisa a tus contactos por correo.
- **Con servidor (opcional)**: link para seguirte en vivo y **alerta automática** a tus contactos si no marcas tu regreso, aunque tu teléfono esté sin señal o apagado.

## Requisitos
- Node 20+ y una cuenta gratuita de Expo (para EAS), **o** Android Studio para compilar localmente.
- Un teléfono Android (o el emulador). MapLibre usa código nativo, así que **no funciona en Expo Go**: se necesita un *development build*.

## Correr la app
```bash
npm install
npx expo install --check        # alinea versiones con el SDK (necesita internet)

# Opción A — compilar en la nube (sin Android Studio):
npx eas-cli@latest login
npx eas-cli@latest build --profile development --platform android
#   → instala el APK que entrega EAS en el teléfono y luego:
npm start                        # escanea el QR con la app instalada

# Opción B — compilar localmente (requiere Android Studio + SDK):
npm run android
```

## Pruebas
```bash
npm run typecheck
npm test          # GPX/KML, distancias, tiles, flecha, rutas, UTM, salidas y lógica del servidor
```

## Estructura
```
src/app/            pantallas (expo-router): index (mapa), guardados, salida, emergencia, descargas
src/components/     hoja de capas, editor de waypoints, tema
src/lib/
  catalog.ts        catálogo de mapas y capas (free/premium, offline, atribución)
  recording.ts      tarea de grabación en segundo plano
  db.ts             SQLite: tracks, puntos, waypoints, ajustes
  gpx.ts            importación GPX/KML y exportación GPX
  heading.ts        flecha híbrida GPS/brújula (lógica pura)
  route.ts          avance sobre una ruta, restante, perfil, fuera de ruta
  useUserHeading.ts ubicación + brújula en primer plano
  geo.ts            distancia, desnivel, tiles, formatos
  offline.ts        descargas de áreas con MapLibre
  files.ts          selector de archivos, compartir, fotos
  coords.ts         grados-minutos-segundos y UTM
  trip.ts           fases de una salida y textos de los mensajes
  safety.ts         salidas, recordatorios, SMS, batería, posición en vivo
  server.ts         cliente del servidor (opcional)
supabase/           servidor: tablas, funciones (trip, overdue) y tareas programadas
web/seguir.html     página pública de seguimiento para los contactos
tests/              pruebas unitarias (Node)
```

## Servidor de seguridad (opcional)

El teléfono no puede enviar SMS ni correos por sí solo (Android e iOS exigen que la persona toque *Enviar*). Por eso la alerta automática por retraso sale de un servidor, que además funciona aunque el teléfono esté sin señal o sin batería. Está hecho para **Supabase** (plan gratuito):

1. Crea un proyecto en supabase.com e instala el CLI (`npm i -g supabase`), luego `supabase login` y `supabase link`.
2. Base de datos: `supabase db push` aplica `supabase/migrations/`. Antes de la migración `..._cron.sql`, guarda los dos secretos de Vault que indica el archivo.
3. Correo: crea una cuenta en resend.com y verifica tu dominio.
4. Secretos de las funciones:
   ```bash
   supabase secrets set RESEND_API_KEY=... ALERT_FROM="Senda <alertas@tudominio.cl>" \
     CRON_SECRET=<el mismo texto aleatorio de Vault> SHARE_URL=https://TU-SITIO/seguir
   # SMS automáticos (opcional, con costo): TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
   ```
5. `supabase functions deploy trip` y `supabase functions deploy overdue`.
6. Publica `web/seguir.html` (Netlify, Cloudflare Pages o GitHub Pages) después de poner tu URL y clave pública arriba del archivo. Supabase no sirve páginas HTML desde sus funciones, por eso va aparte.
7. Copia `.env.example` como `.env` con tus valores y vuelve a compilar la app.

Qué reciben los contactos: un correo (y SMS si configuraste Twilio) cuando se cumple el margen, con la última posición, el link en vivo y qué hacer (llamarte primero; si no responde, 136 o 133). Si después extiendes la hora o marcas "Llegué bien", reciben un segundo aviso para tranquilizarlos. Las salidas cerradas se borran a los 30 días. La página pública nunca muestra los contactos.

## Fuentes de datos y licencias
| Fuente | Uso | Condiciones |
|---|---|---|
| OpenFreeMap (OSM) | mapa base, offline | Uso comercial permitido; offline ≤ 3.000 tiles / 50 MB por descarga; User-Agent propio; atribución © OpenMapTiles © OpenStreetMap |
| OpenTopoMap | capa topográfica | Solo en línea, sin descarga masiva; CC-BY-SA |
| Terrain Tiles (AWS Open Data) | sombreado de relieve | Atribución a las fuentes de elevación |

Antes de publicar en tiendas, revisa los términos vigentes de cada proveedor. Para escalar, lo recomendado es generar y alojar tus propios tiles de Chile (PMTiles), lo que elimina los límites por descarga.

## Próximas fases
2. Capas chilenas: SNASPE/CONAF, Bienes Nacionales, incendios, pendiente, curvas propias.
3. Planificador de rutas con ajuste a senderos y rutas sin conexión (Valhalla).
4. Cuentas, sincronización y plan Premium (`isPremium()` en `src/lib/settings.ts`).

El nombre "Senda" y el paquete `cl.senda.app` son provisorios: cámbialos en `app.json`.
