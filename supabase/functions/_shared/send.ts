// Envío de avisos a los contactos (Deno). Correo con Resend; SMS con Twilio si está configurado.
import { createClient } from 'npm:@supabase/supabase-js@2';
import type { Message, TripRow } from './alerts.ts';

const env = (k: string) => Deno.env.get(k) ?? '';

function serviceKey(): string {
  const legacy = env('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  try {
    return JSON.parse(env('SUPABASE_SECRET_KEYS')).default ?? '';
  } catch {
    return '';
  }
}

export const db = createClient(env('SUPABASE_URL'), serviceKey(), { auth: { persistSession: false } });

export const shareUrl = (token: string) => (env('SHARE_URL') ? `${env('SHARE_URL')}#${token}` : null);

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function sendEmail(to: string, m: Message) {
  const key = env('RESEND_API_KEY');
  if (!key) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env('ALERT_FROM') || 'Senda <onboarding@resend.dev>', to: [to], subject: m.subject, text: m.text }),
  });
  return r.ok;
}

async function sendSms(to: string, m: Message) {
  const sid = env('TWILIO_ACCOUNT_SID');
  const token = env('TWILIO_AUTH_TOKEN');
  const from = env('TWILIO_FROM');
  if (!sid || !token || !from) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: from, Body: m.sms }),
  });
  return r.ok;
}

/** Envía a todos los contactos por los canales disponibles. Devuelve cuántos envíos salieron. */
export async function notifyContacts(t: TripRow, m: Message): Promise<number> {
  let sent = 0;
  for (const c of t.contacts ?? []) {
    if (c.email && (await sendEmail(c.email, m).catch(() => false))) sent++;
    if (c.phone && (await sendSms(c.phone, m).catch(() => false))) sent++;
  }
  return sent;
}

export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes: number): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
