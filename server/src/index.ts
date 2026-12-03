// Servidor de seguridad de Senda en Cloudflare Workers (plan gratuito) + D1.
//   POST /api/trip  {action:'start'|'ping'|'update'|'checkin', ...}  → desde la app
//   GET  /api/trip?t=<share_token>                                   → página /seguir
//   cron cada 5 min → avisa a los contactos de las salidas atrasadas; una vez al día borra las antiguas.
// La página /seguir es un archivo estático (public/seguir/index.html), servido gratis por Cloudflare.
import { batteryMessage, extendedMessage, isOverdue, overdueMessage, publicView, safeMessage, type TripRow } from './alerts';
import { cors, json, notifyContacts, randomToken, sendEmail, sha256, shareUrl, type Env, type SendResult } from './send';

const BATTERY_ALERT = 0.15;
const KEEP_DAYS = 30;
type Row = Omit<TripRow, 'contacts'> & { contacts: string; owner_secret_hash: string; started_at: string; share_base: string | null };

const isNum = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const iso = (ms: number = Date.now()) => new Date(ms).toISOString();
const parse = (r: Row): TripRow & Row => ({ ...r, contacts: JSON.parse(r.contacts || '[]') }) as unknown as TripRow & Row;

/** Guarda el resultado del envío en la salida (se ve con diagnostico-servidor.bat y en la app). */
async function notifyAndLog(env: Env, t: TripRow & { id: string }, m: Parameters<typeof notifyContacts>[2], kind: string) {
  const results = await notifyContacts(env, t, m);
  const log = JSON.stringify({ kind, at: iso(), results });
  await env.DB.prepare('UPDATE trips SET alert_log = ? WHERE id = ?').bind(log, t.id).run().catch(() => {});
  return results;
}

async function owned(env: Env, id: unknown, secret: unknown) {
  if (typeof id !== 'string' || typeof secret !== 'string') return null;
  const r = await env.DB.prepare('SELECT * FROM trips WHERE id = ?').bind(id).first<Row>();
  if (!r || r.owner_secret_hash !== (await sha256(secret))) return null;
  return parse(r);
}

async function api(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const token = url.searchParams.get('t') ?? '';
    if (!/^[\w-]{16,64}$/.test(token)) return json({ error: 'link inválido' }, 400);
    const r = await env.DB.prepare('SELECT * FROM trips WHERE share_token = ?').bind(token).first<Row>();
    if (!r) return json({ error: 'salida no encontrada' }, 404);
    const { results } = await env.DB.prepare('SELECT lat, lon, at FROM trip_positions WHERE trip_id = ? ORDER BY at LIMIT 5000')
      .bind(r.id).all<{ lat: number; lon: number; at: string }>();
    return json(publicView(parse(r), results ?? []));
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
      if (typeof b.id !== 'string' || !/^[\w-]{8,64}$/.test(b.id) || typeof b.name !== 'string' ||
          !isNum(b.returnBy, Date.now() - 86_400_000, Date.now() + 14 * 86_400_000) || !isNum(b.graceMin, 0, 24 * 60)) {
        return json({ error: 'datos de la salida inválidos' }, 400);
      }
      const ownerSecret = randomToken(24);
      const shareToken = randomToken(16);
      const clean = contacts.map((c: Record<string, unknown>) => ({
        name: String(c?.name ?? '').slice(0, 80),
        phone: String(c?.phone ?? '').slice(0, 20),
        email: typeof c?.email === 'string' ? c.email.slice(0, 120) : null,
      }));
      try {
        await env.DB.prepare(
          `INSERT INTO trips (id, name, notes, return_by, grace_min, contacts, share_token, owner_secret_hash, started_at, share_base)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(b.id, b.name.slice(0, 120), typeof b.notes === 'string' ? b.notes.slice(0, 500) : null, iso(b.returnBy), Math.round(b.graceMin),
          JSON.stringify(clean), shareToken, await sha256(ownerSecret), iso(), `${url.origin}/seguir/`).run();
      } catch (e) {
        return json({ error: String(e).includes('UNIQUE') ? 'la salida ya existe' : 'no se pudo guardar' }, 400);
      }
      return json({ shareToken, ownerSecret, shareUrl: shareUrl(env, `${url.origin}/seguir/`, shareToken) });
    }

    case 'ping': {
      const t = await owned(env, b.id, b.ownerSecret);
      if (!t) return json({ error: 'no autorizado' }, 403);
      if (!isNum(b.lat, -90, 90) || !isNum(b.lon, -180, 180)) return json({ error: 'posición inválida' }, 400);
      const at = iso(isNum(b.at, 0, Date.now() + 60_000) ? b.at : Date.now());
      const battery = isNum(b.battery, 0, 1) ? b.battery : null;
      const upd = {
        last_lat: b.lat, last_lon: b.lon, last_ele: isNum(b.ele, -500, 9000) ? b.ele : null,
        last_acc: isNum(b.accuracy, 0, 10000) ? b.accuracy : null, last_at: at, last_battery: battery,
      };
      const alertBattery = t.status === 'active' && battery != null && battery <= BATTERY_ALERT && !t.battery_alerted_at;
      await env.DB.batch([
        env.DB.prepare(`UPDATE trips SET last_lat = ?, last_lon = ?, last_ele = ?, last_acc = ?, last_at = ?, last_battery = ?
                        ${alertBattery ? ', battery_alerted_at = ?' : ''} WHERE id = ?`)
          .bind(upd.last_lat, upd.last_lon, upd.last_ele, upd.last_acc, upd.last_at, upd.last_battery, ...(alertBattery ? [iso()] : []), t.id),
        env.DB.prepare('INSERT INTO trip_positions (trip_id, lat, lon, at) VALUES (?, ?, ?, ?)').bind(t.id, b.lat, b.lon, at),
      ]);
      if (alertBattery) {
        const tt = { ...t, ...upd } as TripRow;
        ctx.waitUntil(notifyAndLog(env, { ...tt, id: t.id }, batteryMessage(tt, shareUrl(env, t.share_base, t.share_token)), 'battery'));
      }
      return json({ ok: true });
    }

    case 'update': {
      const t = await owned(env, b.id, b.ownerSecret);
      if (!t) return json({ error: 'no autorizado' }, 403);
      if (!isNum(b.returnBy, Date.now() - 3_600_000, Date.now() + 14 * 86_400_000)) return json({ error: 'hora inválida' }, 400);
      const return_by = iso(b.returnBy);
      const grace = isNum(b.graceMin, 0, 24 * 60) ? Math.round(b.graceMin) : t.grace_min;
      await env.DB.prepare('UPDATE trips SET return_by = ?, grace_min = ?, alerted_at = NULL WHERE id = ?').bind(return_by, grace, t.id).run();
      // Si los contactos ya habían recibido la alerta, se les avisa que está bien.
      if (t.alerted_at) ctx.waitUntil(notifyAndLog(env, t, extendedMessage({ name: t.name, return_by }), 'extended'));
      return json({ ok: true });
    }

    case 'checkin': {
      const t = await owned(env, b.id, b.ownerSecret);
      if (!t) return json({ error: 'no autorizado' }, 403);
      await env.DB.prepare("UPDATE trips SET status = 'closed', closed_at = ? WHERE id = ?").bind(iso(), t.id).run();
      if (t.alerted_at && t.status === 'active') ctx.waitUntil(notifyAndLog(env, t, safeMessage(t), 'safe'));
      return json({ ok: true });
    }

    case 'status': {
      // Para la app: si ya se avisó y cómo salió cada envío.
      const t = await owned(env, b.id, b.ownerSecret);
      if (!t) return json({ error: 'no autorizado' }, 403);
      const r = await env.DB.prepare('SELECT alerted_at, alert_log FROM trips WHERE id = ?').bind(t.id).first<{ alerted_at: string | null; alert_log: string | null }>();
      return json({ alertedAt: r?.alerted_at ?? null, log: r?.alert_log ? JSON.parse(r.alert_log) : null });
    }

    case 'test': {
      // Correo de prueba a un contacto. Límite: 3 por correo cada hora y 30 al día en total.
      const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) return json({ error: 'correo inválido' }, 400);
      const hour = iso(Date.now() - 3_600_000), day = iso(Date.now() - 86_400_000);
      const c = await env.DB.prepare('SELECT SUM(email = ?1 AND at > ?2) AS mine, COUNT(*) AS total FROM test_emails WHERE at > ?3')
        .bind(email, hour, day).first<{ mine: number | null; total: number }>();
      if ((c?.mine ?? 0) >= 3 || (c?.total ?? 0) >= 30) return json({ error: 'Demasiadas pruebas seguidas; espera un rato.' }, 429);
      await env.DB.prepare('INSERT INTO test_emails (email, at) VALUES (?, ?)').bind(email, iso()).run();
      const name = typeof b.name === 'string' ? b.name.slice(0, 80) : 'tu contacto';
      const r = await sendEmail(env, email, {
        subject: 'Senda: correo de prueba',
        text: `Hola${name ? ' ' + name : ''}. Este es un correo de prueba de Senda: si te llega, recibirás aquí los avisos si alguien que te tiene como contacto de emergencia no vuelve a tiempo de una salida.`,
        sms: '',
      });
      return json(r, r.ok ? 200 : 502);
    }

    default:
      return json({ error: 'acción desconocida' }, 400);
  }
}

/** Avisa a los contactos de las salidas atrasadas. No depende del teléfono. */
export async function checkOverdue(env: Env, now = Date.now()) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM trips WHERE status = 'active' AND alerted_at IS NULL AND return_by < ? LIMIT 20",
  ).bind(iso(now)).all<Row>();
  const alerted: { id: string; results: SendResult[] }[] = [];
  for (const r of results ?? []) {
    const t = parse(r);
    if (!isOverdue(t, now)) continue;
    // Marcar primero evita avisos duplicados si dos ejecuciones se cruzan.
    const res = await env.DB.prepare('UPDATE trips SET alerted_at = ? WHERE id = ? AND alerted_at IS NULL').bind(iso(), t.id).run();
    if (!res.meta.changes) continue;
    alerted.push({ id: t.id, results: await notifyAndLog(env, t, overdueMessage(t, shareUrl(env, t.share_base, t.share_token)), 'overdue') });
  }
  return { checked: results?.length ?? 0, alerted };
}

/** Privacidad: borra las salidas cerradas hace más de 30 días (y las abandonadas hace más de 60). */
export async function purge(env: Env, now = Date.now()) {
  const old = iso(now - KEEP_DAYS * 86_400_000), older = iso(now - 2 * KEEP_DAYS * 86_400_000);
  const where = "(status = 'closed' AND closed_at < ?1) OR return_by < ?2";
  await env.DB.prepare('DELETE FROM test_emails WHERE at < ?').bind(iso(now - 2 * 86_400_000)).run().catch(() => {});
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM trip_positions WHERE trip_id IN (SELECT id FROM trips WHERE ${where})`).bind(old, older),
    env.DB.prepare(`DELETE FROM trips WHERE ${where}`).bind(old, older),
  ]);
}

export default {
  async fetch(req, env, ctx) {
    const { pathname } = new URL(req.url);
    if (pathname === '/api/trip') return api(req, env, ctx).catch((e) => json({ error: 'error del servidor', detail: String(e) }, 500));
    if (pathname === '/' || pathname === '') return Response.redirect(new URL("/seguir/", req.url).toString(), 302);
    return env.ASSETS.fetch(req);
  },
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(checkOverdue(env, ev.scheduledTime));
    const d = new Date(ev.scheduledTime);
    if (d.getUTCHours() === 8 && d.getUTCMinutes() < 5) ctx.waitUntil(purge(env, ev.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
