// Envío de avisos a los contactos. Correo con Resend; SMS con Twilio solo si está configurado (pagado).
import type { Message, TripRow } from './alerts';

export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  RESEND_API_KEY?: string;
  ALERT_FROM?: string;
  SHARE_URL?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM?: string;
};

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

/** Link público de seguimiento. Por defecto, la página /seguir del mismo Worker. */
export const shareUrl = (env: Env, base: string | null, token: string) => {
  base = env.SHARE_URL || base;
  return base ? `${base}#${token}` : null;
};

export type SendResult = { to: string; channel: 'email' | 'sms'; ok: boolean; status?: number; error?: string };

/** Envía un correo con Resend. Devuelve el resultado con el error de Resend si lo rechaza. */
export async function sendEmail(env: Env, to: string, m: Message): Promise<SendResult> {
  if (!env.RESEND_API_KEY) return { to, channel: 'email', ok: false, error: 'Falta RESEND_API_KEY en el servidor' };
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.ALERT_FROM || 'Senda <onboarding@resend.dev>', to: [to], subject: m.subject, text: m.text }),
    });
    if (r.ok) return { to, channel: 'email', ok: true, status: r.status };
    const body = await r.text().catch(() => '');
    let msg = body;
    try {
      msg = (JSON.parse(body) as { message?: string }).message ?? body;
    } catch {
      // texto plano
    }
    return { to, channel: 'email', ok: false, status: r.status, error: msg.slice(0, 300) };
  } catch (e) {
    return { to, channel: 'email', ok: false, error: String(e).slice(0, 300) };
  }
}

async function sendSms(env: Env, to: string, m: Message): Promise<SendResult | null> {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = env;
  if (!sid || !token || !from) return null; // SMS no configurado (es pagado)
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: from, Body: m.sms }),
  }).catch(() => null);
  return { to, channel: 'sms', ok: !!r?.ok, status: r?.status };
}

/** Envía a todos los contactos por los canales disponibles y devuelve el detalle de cada envío. */
export async function notifyContacts(env: Env, t: TripRow, m: Message): Promise<SendResult[]> {
  const out: SendResult[] = [];
  for (const c of t.contacts ?? []) {
    if (c.email) out.push(await sendEmail(env, c.email, m));
    if (c.phone) {
      const r = await sendSms(env, c.phone, m);
      if (r) out.push(r);
    }
  }
  if (!out.length) out.push({ to: '-', channel: 'email', ok: false, error: 'Ningún contacto tiene correo' });
  return out;
}

export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes: number): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
