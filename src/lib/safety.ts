// Salidas seguras: plan, recordatorios locales, SMS, batería baja y envío de posición.
import * as Battery from 'expo-battery';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import * as SMS from 'expo-sms';
import { kvGet, kvSet, listContacts } from './db';
import { checkinRemote, pingRemote, serverEnabled, shareUrl, startTripRemote, updateRemote } from './server';
import { fmtClock, lowBatteryMessage, safeMessage, startMessage, type Trip } from './trip';

const KEY_TRIP = 'trip.active';
const KEY_SECRET = 'trip.ownerSecret';
const KEY_NOTIFS = 'trip.notifIds';
const KEY_LASTPING = 'trip.lastPingAt';
const KEY_LASTPOS = 'trip.lastPos';
const KEY_BATT = 'trip.batteryWarned';
export const PING_EVERY_MS = 5 * 60_000;

type Pos = { lat: number; lon: number; ele: number | null; accuracy: number | null; at: number };

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export function getTrip(): Trip | null {
  const s = kvGet(KEY_TRIP);
  if (!s) return null;
  try {
    const t = JSON.parse(s) as Trip;
    return t.status === 'active' ? t : null;
  } catch {
    return null;
  }
}
function saveTrip(t: Trip | null) {
  kvSet(KEY_TRIP, t ? JSON.stringify(t) : null);
}
export function getLastPos(): Pos | null {
  const s = kvGet(KEY_LASTPOS);
  return s ? (JSON.parse(s) as Pos) : null;
}
export const tripShareUrl = (t: Trip | null) => shareUrl(t?.shareToken ?? null);

// --- recordatorios locales (funcionan sin señal) ---
async function scheduleReminders(t: Trip) {
  await cancelReminders();
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return;
  const at = (ms: number) => ({ type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(ms) }) as const;
  const now = Date.now();
  const before = t.remindBeforeMin ?? 30;
  const plan: [number, string, string][] = [
    ...(before > 0 ? [[t.returnBy - before * 60_000, '¿Llegas a tiempo?', `Tu regreso es a las ${fmtClock(t.returnBy)}. Si te vas a atrasar, cambia la hora en Senda.`] as [number, string, string]] : []),
    [t.returnBy, 'Es tu hora de regreso', 'Marca "Llegué bien" o extiende la hora para que no se alarme nadie.'],
    [t.returnBy + t.graceMin * 60_000, 'Se cumplió el margen', serverEnabled() ? 'Senda está avisando a tus contactos. Si estás bien, marca "Llegué bien".' : 'Avisa a tus contactos que estás bien, o pide ayuda al 136.'],
  ];
  const ids: string[] = [];
  for (const [ms, title, body] of plan) {
    if (ms <= now) continue;
    ids.push(await Notifications.scheduleNotificationAsync({ content: { title, body, data: { url: '/salida' } }, trigger: at(ms) }));
  }
  kvSet(KEY_NOTIFS, JSON.stringify(ids));
}
async function cancelReminders() {
  const ids: string[] = JSON.parse(kvGet(KEY_NOTIFS) ?? '[]');
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
  kvSet(KEY_NOTIFS, null);
}

// --- SMS (los abre el sistema; el usuario toca Enviar) ---
export async function smsTo(phones: string[], message: string): Promise<boolean> {
  if (!(await SMS.isAvailableAsync())) return false;
  const r = await SMS.sendSMSAsync(phones, message);
  return r.result !== 'cancelled';
}

// --- ciclo de una salida ---
export async function startTrip(plan: Omit<Trip, 'id' | 'startedAt' | 'shareToken' | 'status' | 'contacts'> & { contactIds: number[] }, startPos: Pos | null): Promise<{ trip: Trip; remoteError: string | null }> {
  const contacts = listContacts().filter((c) => plan.contactIds.includes(c.id));
  const trip: Trip = {
    id: Crypto.randomUUID(),
    name: plan.name,
    routeTrackId: plan.routeTrackId,
    startedAt: Date.now(),
    returnBy: plan.returnBy,
    graceMin: plan.graceMin,
    contacts,
    notes: plan.notes,
    shareToken: null,
    status: 'active',
    start: startPos ? { lat: startPos.lat, lon: startPos.lon } : null,
    departAt: plan.departAt ?? null,
    remindBeforeMin: plan.remindBeforeMin ?? 30,
  };
  let remoteError: string | null = null;
  if (serverEnabled()) {
    try {
      const r = await startTripRemote({ id: trip.id, name: trip.name, notes: trip.notes, returnBy: trip.returnBy, graceMin: trip.graceMin, contacts });
      trip.shareToken = r.shareToken;
      kvSet(KEY_SECRET, r.ownerSecret);
    } catch (e) {
      remoteError = (e as Error).message; // sin señal: la salida sigue, solo sin link en vivo
    }
  }
  saveTrip(trip);
  kvSet(KEY_BATT, null);
  kvSet(KEY_LASTPING, null);
  if (startPos) kvSet(KEY_LASTPOS, JSON.stringify(startPos));
  await scheduleReminders(trip);
  if (startPos) void maybePing(startPos, true);
  return { trip, remoteError };
}

export async function sendStartSms(trip: Trip) {
  return smsTo(trip.contacts.map((c) => c.phone), startMessage(trip, getLastPos(), tripShareUrl(trip)));
}

export async function extendTrip(minutes: number): Promise<Trip | null> {
  const t = getTrip();
  if (!t) return null;
  return updateTripTiming({ returnBy: Math.max(Date.now(), t.returnBy) + minutes * 60_000 });
}

/** Cambia a mano la hora de regreso, el margen o el aviso previo de la salida en curso. */
export async function updateTripTiming(ch: { returnBy?: number; graceMin?: number; remindBeforeMin?: number }): Promise<Trip | null> {
  const t = getTrip();
  if (!t) return null;
  if (ch.returnBy != null) t.returnBy = ch.returnBy;
  if (ch.graceMin != null) t.graceMin = ch.graceMin;
  if (ch.remindBeforeMin != null) t.remindBeforeMin = ch.remindBeforeMin;
  saveTrip(t);
  await scheduleReminders(t);
  const secret = kvGet(KEY_SECRET);
  if (serverEnabled() && secret) updateRemote(t.id, secret, t.returnBy, t.graceMin).catch(() => {});
  return t;
}

export async function finishTrip(): Promise<Trip | null> {
  const t = getTrip();
  if (!t) return null;
  await cancelReminders();
  const secret = kvGet(KEY_SECRET);
  if (serverEnabled() && secret) await checkinRemote(t.id, secret).catch(() => {});
  saveTrip({ ...t, status: 'closed' });
  kvSet(KEY_SECRET, null);
  return t;
}

export async function sendSafeSms(t: Trip) {
  return smsTo(t.contacts.map((c) => c.phone), safeMessage(t));
}

// --- posición y batería (lo llama la tarea de grabación, también en segundo plano) ---
export async function maybePing(p: Pos, force = false) {
  const t = getTrip();
  if (!t) return;
  kvSet(KEY_LASTPOS, JSON.stringify(p));
  const secret = kvGet(KEY_SECRET);
  if (!serverEnabled() || !secret) return;
  const last = Number(kvGet(KEY_LASTPING) ?? 0);
  if (!force && Date.now() - last < PING_EVERY_MS) return;
  const battery = await Battery.getBatteryLevelAsync().catch(() => -1);
  try {
    await pingRemote(t.id, secret, { ...p, battery: battery >= 0 ? battery : null });
    kvSet(KEY_LASTPING, String(Date.now()));
  } catch {
    // sin señal: se reintenta con la siguiente posición
  }
}

/** Avisa una sola vez por salida cuando la batería baja del 15 %. */
export function watchBattery(onLow: (trip: Trip, level: number) => void) {
  const sub = Battery.addBatteryLevelListener(({ batteryLevel }) => {
    const t = getTrip();
    if (!t || batteryLevel < 0 || batteryLevel > 0.15 || kvGet(KEY_BATT)) return;
    kvSet(KEY_BATT, '1');
    const p = getLastPos();
    if (p) void maybePing(p, true); // el servidor reenvía la última posición a los contactos
    void Notifications.scheduleNotificationAsync({
      content: { title: `Batería al ${Math.round(batteryLevel * 100)} %`, body: 'Toca para enviar tu última posición por SMS a tus contactos.', data: { url: '/salida' } },
      trigger: null,
    });
    onLow(t, batteryLevel);
  });
  return () => sub.remove();
}

export function lowBatterySms(t: Trip, level: number) {
  return smsTo(t.contacts.map((c) => c.phone), lowBatteryMessage(t, getLastPos(), level));
}
