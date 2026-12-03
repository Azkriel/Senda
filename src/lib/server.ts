// Cliente del servidor de seguridad (Supabase Edge Functions, carpeta supabase/).
// Es opcional: sin estas variables la app funciona igual, solo que sin link en vivo
// ni alerta automática a los contactos (quedan las notificaciones locales y los SMS).
//
//   EXPO_PUBLIC_SENDA_API        https://<proyecto>.supabase.co/functions/v1
//   EXPO_PUBLIC_SENDA_ANON_KEY   clave pública (anon / publishable) del proyecto
//   EXPO_PUBLIC_SENDA_SHARE_URL  dónde publicaste web/seguir.html, ej. https://senda.cl/seguir

const API = process.env.EXPO_PUBLIC_SENDA_API ?? '';
const KEY = process.env.EXPO_PUBLIC_SENDA_ANON_KEY ?? '';
const SHARE = process.env.EXPO_PUBLIC_SENDA_SHARE_URL ?? '';

export const serverEnabled = () => !!(API && KEY);
export const shareUrl = (token: string | null) => (token && SHARE ? `${SHARE}#${token}` : null);

async function call<T>(body: Record<string, unknown>, timeoutMs = 15000): Promise<T> {
  const ctrl = new AbortController();
  const h = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}/trip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}`, apikey: KEY },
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

export function updateRemote(id: string, ownerSecret: string, returnBy: number) {
  return call<{ ok: true }>({ action: 'update', id, ownerSecret, returnBy });
}

export function checkinRemote(id: string, ownerSecret: string) {
  return call<{ ok: true }>({ action: 'checkin', id, ownerSecret });
}
