// Cliente del servidor de seguridad (Cloudflare Worker, carpeta server/).
// Es opcional: sin esta variable la app funciona igual, solo que sin link en vivo
// ni alerta automática a los contactos (quedan las notificaciones locales y los SMS).
//
//   EXPO_PUBLIC_SENDA_API        https://senda.<tu-subdominio>.workers.dev
//   EXPO_PUBLIC_SENDA_SHARE_URL  (opcional) otra dirección para la página de seguimiento

const API = (process.env.EXPO_PUBLIC_SENDA_API ?? '').replace(/\/+$/, '');
const SHARE = process.env.EXPO_PUBLIC_SENDA_SHARE_URL || (API ? `${API}/seguir/` : '');

export const serverEnabled = () => !!API;
export const shareUrl = (token: string | null) => (token && SHARE ? `${SHARE}#${token}` : null);

async function call<T>(body: Record<string, unknown>, timeoutMs = 15000): Promise<T> {
  const ctrl = new AbortController();
  const h = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}/api/trip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((json as { error?: string }).error ?? `HTTP ${r.status}`);
    return json as T;
  } finally {
    clearTimeout(h);
  }
}

export type ServerContact = { name: string; phone: string; email: string | null };

export function startTripRemote(t: {
  id: string; name: string; notes: string | null; returnBy: number; graceMin: number; contacts: ServerContact[];
}) {
  return call<{ shareToken: string; ownerSecret: string }>({ action: 'start', ...t });
}

export function pingRemote(id: string, ownerSecret: string, p: { lat: number; lon: number; ele: number | null; accuracy: number | null; at: number; battery: number | null }) {
  return call<{ ok: true }>({ action: 'ping', id, ownerSecret, ...p }, 10000);
}

export function updateRemote(id: string, ownerSecret: string, returnBy: number, graceMin?: number) {
  return call<{ ok: true }>({ action: 'update', id, ownerSecret, returnBy, graceMin });
}

export function checkinRemote(id: string, ownerSecret: string) {
  return call<{ ok: true }>({ action: 'checkin', id, ownerSecret });
}

export type SendResult = { to: string; channel: 'email' | 'sms'; ok: boolean; status?: number; error?: string };

/** Correo de prueba a un contacto (para comprobar que la alerta automática le llegará). */
export async function testEmailRemote(email: string, name: string): Promise<SendResult> {
  const r = await fetch(`${API}/api/trip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'test', email, name }),
  });
  const j = (await r.json().catch(() => ({}))) as SendResult & { error?: string };
  return { to: email, channel: 'email', ok: r.ok && !!j.ok, status: j.status ?? r.status, error: j.error };
}

export function statusRemote(id: string, ownerSecret: string) {
  return call<{ alertedAt: string | null; log: { kind: string; at: string; results: SendResult[] } | null }>({ action: 'status', id, ownerSecret });
}

/** Explica en palabras simples por qué Resend rechazó un correo. */
export function explainSendError(err: string | undefined): string {
  const e = (err ?? '').toLowerCase();
  if (e.includes('own email') || e.includes('testing emails') || e.includes('verify a domain')) {
    const own = err?.match(/\(([^)]+@[^)]+)\)/)?.[1];
    return `Sin un dominio verificado, Resend solo envía al correo con que creaste la cuenta de Resend${own ? ` (${own})` : ''}. Para avisar a otros correos hay que verificar un dominio en Resend.`;
  }
  if (e.includes('api key') || e.includes('unauthorized') || e.includes('restricted')) return 'La clave de Resend no es válida o no tiene permiso para enviar. Vuelve a configurarla con configurar-correo.bat.';
  if (e.includes('falta resend')) return 'El servidor no tiene la clave de Resend configurada.';
  if (e.includes('demasiadas')) return err!;
  return err ? `Resend respondió: ${err}` : 'No se pudo enviar.';
}
