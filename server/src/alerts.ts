import { fitSms } from './sms.ts';

// Lógica pura del servidor (sin APIs de Cloudflare): quién está atrasado y qué se les escribe
// a los contactos. Se prueba en Node con tests/server.test.ts.

export type TripRow = {
  id: string;
  name: string;
  notes: string | null;
  status: 'active' | 'closed';
  return_by: string; // ISO
  grace_min: number;
  contacts: { name: string; phone: string; email: string | null }[];
  share_token: string;
  alerted_at: string | null;
  battery_alerted_at: string | null;
  last_lat: number | null;
  last_lon: number | null;
  last_ele: number | null;
  last_acc: number | null;
  last_at: string | null;
  last_battery: number | null;
};

export function isOverdue(t: Pick<TripRow, 'status' | 'return_by' | 'grace_min' | 'alerted_at'>, now: number): boolean {
  return t.status === 'active' && !t.alerted_at && now > Date.parse(t.return_by) + t.grace_min * 60_000;
}

const clock = (iso: string) =>
  new Date(iso).toLocaleString('es-CL', { timeZone: 'America/Santiago', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

const lastPos = (t: TripRow) =>
  t.last_lat != null && t.last_lon != null
    ? `Última posición recibida (${t.last_at ? clock(t.last_at) : 'hora desconocida'}): ${t.last_lat.toFixed(5)}, ${t.last_lon.toFixed(5)}` +
      `${t.last_ele != null ? ` · ${Math.round(t.last_ele)} m` : ''} — https://maps.google.com/?q=${t.last_lat.toFixed(6)},${t.last_lon.toFixed(6)}`
    : 'No se recibió ninguna posición durante la salida.';

export type Message = { subject: string; text: string; sms: string };

export function overdueMessage(t: TripRow, shareUrl: string | null): Message {
  const who = 'Tu contacto';
  return {
    subject: `⚠️ ${t.name}: no ha marcado su regreso`,
    text: [
      `${who} salió a "${t.name}" con regreso previsto para ${clock(t.return_by)} y un margen de ${t.grace_min} minutos.`,
      'Ese plazo se cumplió y no ha marcado "Llegué bien" en Senda.',
      '',
      lastPos(t),
      t.last_battery != null ? `Batería en el último aviso: ${Math.round(t.last_battery * 100)} %.` : '',
      t.notes ? `Detalle que dejó: ${t.notes}` : '',
      shareUrl ? `Recorrido en vivo: ${shareUrl}` : '',
      '',
      'Qué hacer: intenta llamarle. Puede ser solo un atraso o falta de señal.',
      'Si no logras comunicarte y te preocupa, llama al 136 (Socorro Andino) o al 133 (Carabineros) y entrega esta información.',
    ]
      .filter((l) => l !== null)
      .join('\n'),
    sms: fitSms([
      { text: `Senda: tu contacto no marcó su regreso de "${t.name}" (previsto ${clock(t.return_by)}).`, required: true },
      { text: t.last_lat != null ? `Última posición: maps.google.com/?q=${t.last_lat.toFixed(5)},${t.last_lon!.toFixed(5)}` : null, required: true },
      { text: 'Llámale; si no responde, 136 Socorro Andino.', required: true },
    ], 306),
  };
}

export function batteryMessage(t: TripRow, shareUrl: string | null): Message {
  return {
    subject: `🔋 ${t.name}: batería baja`,
    text: [
      `El teléfono de tu contacto quedó con ${Math.round((t.last_battery ?? 0) * 100)} % de batería durante la salida a "${t.name}".`,
      'Es posible que deje de enviar su posición. No es una emergencia por sí sola.',
      '',
      lastPos(t),
      `Regreso previsto: ${clock(t.return_by)}.`,
      shareUrl ? `Recorrido: ${shareUrl}` : '',
    ].join('\n'),
    sms: fitSms([
      { text: `Senda: batería baja en la salida a "${t.name}".`, required: true },
      { text: t.last_lat != null ? `Última posición: maps.google.com/?q=${t.last_lat.toFixed(5)},${t.last_lon!.toFixed(5)}` : null },
    ]),
  };
}

export function safeMessage(t: Pick<TripRow, 'name'>): Message {
  return {
    subject: `✅ ${t.name}: llegó bien`,
    text: `Tu contacto marcó "Llegué bien" en la salida a "${t.name}". Ya no hay motivo de alerta.`,
    sms: fitSms([{ text: `Senda: tu contacto llegó bien de "${t.name}".`, required: true }]),
  };
}

export function extendedMessage(t: Pick<TripRow, 'name' | 'return_by'>): Message {
  return {
    subject: `🕒 ${t.name}: extendió su hora de regreso`,
    text: `Tu contacto está bien y extendió su hora de regreso de "${t.name}" a ${clock(t.return_by)}.`,
    sms: fitSms([{ text: `Senda: tu contacto extendió su regreso de "${t.name}" a ${clock(t.return_by)}.`, required: true }]),
  };
}

/** Vista pública: nunca expone contactos ni secretos. */
export function publicView(t: TripRow & { started_at: string }, positions: { lat: number; lon: number; at: string }[]) {
  const now = Date.now();
  const due = Date.parse(t.return_by);
  const status =
    t.status === 'closed' ? 'safe' : t.alerted_at ? 'alerted' : now > due ? 'overdue' : 'active';
  return {
    name: t.name,
    status,
    startedAt: t.started_at,
    returnBy: t.return_by,
    graceMin: t.grace_min,
    last: t.last_lat != null ? { lat: t.last_lat, lon: t.last_lon, ele: t.last_ele, accuracy: t.last_acc, at: t.last_at, battery: t.last_battery } : null,
    track: thin(positions, 1500).map((p) => [p.lon, p.lat]),
  };
}

export function thin<T>(arr: T[], max: number): T[] {
  if (arr.length <= max) return arr;
  const step = arr.length / max;
  const out: T[] = [];
  for (let i = 0; i < max - 1; i++) out.push(arr[Math.floor(i * step)]);
  out.push(arr[arr.length - 1]);
  return out;
}
