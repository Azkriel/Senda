// Grabación de tracks en segundo plano (equivalente al TrackRecordingService de Gaia).
// La tarea se define a nivel de módulo: este archivo debe importarse al arrancar la app
// (lo hace src/app/_layout.tsx) para que el sistema pueda despertarla con la app cerrada.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { appendPoints, createTrack, finishTrack, kvGet, kvSet, recomputeStats } from './db';
import { haversine, type Pt } from './geo';
import { maybePing } from './safety';

export const TRACK_TASK = 'senda-track-recording';
const KEY_ACTIVE = 'recording.trackId';
const KEY_LAST = 'recording.lastPoint';

const MAX_ACCURACY_M = 35; // se descartan fijaciones peores (ruido en quebradas / bosque)
const MIN_STEP_M = 3; // evita acumular puntos estando detenido

type LocData = { locations: Location.LocationObject[] };

TaskManager.defineTask<LocData>(TRACK_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const trackId = activeTrackId();
  if (trackId == null) return;
  let last: Pt | null = (() => {
    const s = kvGet(KEY_LAST);
    return s ? (JSON.parse(s) as Pt) : null;
  })();
  const accepted: (Pt & { acc: number | null })[] = [];
  for (const l of data.locations) {
    const acc = l.coords.accuracy ?? null;
    if (acc != null && acc > MAX_ACCURACY_M) continue;
    const p = { lat: l.coords.latitude, lon: l.coords.longitude, ele: l.coords.altitude ?? null, ts: l.timestamp, acc };
    if (last && haversine(last, p) < MIN_STEP_M) continue;
    accepted.push(p);
    last = p;
  }
  if (accepted.length) {
    appendPoints(trackId, accepted);
    kvSet(KEY_LAST, JSON.stringify(last));
    recomputeStats(trackId);
    const p = accepted[accepted.length - 1];
    await maybePing({ lat: p.lat, lon: p.lon, ele: p.ele ?? null, accuracy: p.acc, at: p.ts ?? Date.now() }); // posición en vivo (si hay salida activa)
  }
});

export function activeTrackId(): number | null {
  const v = kvGet(KEY_ACTIVE);
  return v ? Number(v) : null;
}

export async function ensurePermissions(background: boolean): Promise<{ ok: boolean; reason?: string }> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return { ok: false, reason: 'Sin permiso de ubicación.' };
  if (!background) return { ok: true };
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') {
    return { ok: false, reason: 'Para grabar con la pantalla apagada, permite la ubicación "Todo el tiempo" en los ajustes del sistema.' };
  }
  return { ok: true };
}

export async function startRecording(name?: string): Promise<number> {
  const perm = await ensurePermissions(true);
  if (!perm.ok) throw new Error(perm.reason);
  const existing = activeTrackId();
  if (existing != null) return existing;
  const now = Date.now();
  const label = name ?? `Recorrido ${new Date(now).toLocaleDateString('es-CL')} ${new Date(now).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
  const id = createTrack(label, now);
  kvSet(KEY_ACTIVE, String(id));
  kvSet(KEY_LAST, null);
  await startUpdates();
  return id;
}

async function startUpdates() {
  await Location.startLocationUpdatesAsync(TRACK_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    activityType: Location.ActivityType.Fitness,
    distanceInterval: MIN_STEP_M,
    timeInterval: 2000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Senda está grabando tu recorrido',
      notificationBody: 'Toca para volver al mapa',
      notificationColor: '#2E7D4F',
      killServiceOnDestroy: false,
    },
  });
}

export async function stopRecording(): Promise<number | null> {
  const id = activeTrackId();
  if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) {
    await Location.stopLocationUpdatesAsync(TRACK_TASK);
  }
  if (id != null) finishTrack(id, Date.now());
  kvSet(KEY_ACTIVE, null);
  kvSet(KEY_LAST, null);
  return id;
}

/** Si la app murió durante una grabación, re-engancha la tarea al volver. */
export async function resumeIfNeeded() {
  const id = activeTrackId();
  if (id == null) return;
  const running = await Location.hasStartedLocationUpdatesAsync(TRACK_TASK).catch(() => false);
  if (running) return;
  const perm = await ensurePermissions(true);
  if (perm.ok) {
    await startUpdates(); // continúa el mismo track
  } else {
    finishTrack(id, Date.now());
    kvSet(KEY_ACTIVE, null);
  }
}
