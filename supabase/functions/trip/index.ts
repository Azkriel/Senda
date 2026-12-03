// API de salidas.
//   POST {action:'start'|'ping'|'update'|'checkin', ...}  → desde la app
//   GET  ?t=<share_token>                                  → página pública de seguimiento
import { batteryMessage, extendedMessage, publicView, safeMessage, type TripRow } from '../_shared/alerts.ts';
import { cors, db, json, notifyContacts, randomToken, sha256, shareUrl } from '../_shared/send.ts';

const BATTERY_ALERT = 0.15;
const isNum = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

async function owned(id: unknown, secret: unknown): Promise<TripRow | null> {
  if (typeof id !== 'string' || typeof secret !== 'string') return null;
  const { data } = await db.from('trips').select('*').eq('id', id).maybeSingle();
  if (!data || data.owner_secret_hash !== (await sha256(secret))) return null;
  return data as TripRow;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  if (req.method === 'GET') {
    const token = new URL(req.url).searchParams.get('t') ?? '';
    if (!/^[\w-]{16,64}$/.test(token)) return json({ error: 'link inválido' }, 400);
    const { data: t } = await db.from('trips').select('*').eq('share_token', token).maybeSingle();
    if (!t) return json({ error: 'salida no encontrada' }, 404);
    const { data: pos } = await db.from('trip_positions').select('lat, lon, at').eq('trip_id', t.id).order('at').limit(5000);
    return json(publicView(t, pos ?? []));
  }

  if (req.method !== 'POST') return json({ error: 'método no permitido' }, 405);
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: 'JSON inválido' }, 400);
  }

  switch (b.action) {
    case 'start': {
      const contacts = Array.isArray(b.contacts) ? b.contacts.slice(0, 10) : [];
      if (typeof b.id !== 'string' || typeof b.name !== 'string' || !isNum(b.returnBy, Date.now() - 86_400_000, Date.now() + 14 * 86_400_000) || !isNum(b.graceMin, 0, 24 * 60)) {
        return json({ error: 'datos de la salida inválidos' }, 400);
      }
      const ownerSecret = randomToken(24);
      const shareToken = randomToken(16);
      const { error } = await db.from('trips').insert({
        id: b.id,
        name: b.name.slice(0, 120),
        notes: typeof b.notes === 'string' ? b.notes.slice(0, 500) : null,
        return_by: new Date(b.returnBy as number).toISOString(),
        grace_min: b.graceMin,
        contacts: contacts.map((c: Record<string, unknown>) => ({
          name: String(c.name ?? '').slice(0, 80),
          phone: String(c.phone ?? '').slice(0, 20),
          email: typeof c.email === 'string' ? c.email.slice(0, 120) : null,
        })),
        share_token: shareToken,
        owner_secret_hash: await sha256(ownerSecret),
      });
      if (error) return json({ error: error.code === '23505' ? 'la salida ya existe' : 'no se pudo guardar' }, 400);
      return json({ shareToken, ownerSecret });
    }

    case 'ping': {
      const t = await owned(b.id, b.ownerSecret);
      if (!t) return json({ error: 'no autorizado' }, 403);
      if (!isNum(b.lat, -90, 90) || !isNum(b.lon, -180, 180)) return json({ error: 'posición inválida' }, 400);
      const at = new Date(isNum(b.at, 0, Date.now() + 60_000) ? (b.at as number) : Date.now()).toISOString();
      const battery = isNum(b.battery, 0, 1) ? (b.battery as number) : null;
      const upd = {
        last_lat: b.lat, last_lon: b.lon, last_ele: isNum(b.ele, -500, 9000) ? b.ele : null,
        last_acc: isNum(b.accuracy, 0, 10000) ? b.accuracy : null, last_at: at, last_battery: battery,
      };
      await db.from('trips').update(upd).eq('id', t.id);
      await db.from('trip_positions').insert({ trip_id: t.id, lat: b.lat, lon: b.lon, at });
      if (t.status === 'active' && battery != null && battery <= BATTERY_ALERT && !t.battery_alerted_at) {
        await db.from('trips').update({ battery_alerted_at: new Date().toISOString() }).eq('id', t.id);
        await notifyContacts({ ...t, ...upd } as TripRow, batteryMessage({ ...t, ...upd } as TripRow, shareUrl(t.share_token)));
      }
      return json({ ok: true });
    }

    case 'update': {
      const t = await owned(b.id, b.ownerSecret);
      if (!t) return json({ error: 'no autorizado' }, 403);
      if (!isNum(b.returnBy, Date.now() - 3_600_000, Date.now() + 14 * 86_400_000)) return json({ error: 'hora inválida' }, 400);
      const return_by = new Date(b.returnBy as number).toISOString();
      await db.from('trips').update({ return_by, alerted_at: null }).eq('id', t.id);
      // Si los contactos ya habían recibido la alerta, se les avisa que está bien.
      if (t.alerted_at) await notifyContacts(t, extendedMessage({ name: t.name, return_by }));
      return json({ ok: true });
    }

    case 'checkin': {
      const t = await owned(b.id, b.ownerSecret);
      if (!t) return json({ error: 'no autorizado' }, 403);
      await db.from('trips').update({ status: 'closed', closed_at: new Date().toISOString() }).eq('id', t.id);
      if (t.alerted_at) await notifyContacts(t, safeMessage(t));
      return json({ ok: true });
    }

    default:
      return json({ error: 'acción desconocida' }, 400);
  }
});
