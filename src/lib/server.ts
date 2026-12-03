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
