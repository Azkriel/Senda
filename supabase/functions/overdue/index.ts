// Revisión periódica (pg_cron cada 5 min): avisa a los contactos de las salidas atrasadas.
// No depende del teléfono: funciona aunque la persona esté sin señal o sin batería.
import { isOverdue, overdueMessage, type TripRow } from '../_shared/alerts.ts';
import { db, json, notifyContacts, shareUrl } from '../_shared/send.ts';

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ error: 'no autorizado' }, 403);

  const now = Date.now();
  // Candidatas: activas, sin alerta, con hora de regreso ya pasada (el margen se revisa abajo).
  const { data, error } = await db
    .from('trips')
    .select('*')
    .eq('status', 'active')
    .is('alerted_at', null)
    .lt('return_by', new Date(now).toISOString())
    .limit(200);
  if (error) return json({ error: error.message }, 500);

  const results: { id: string; sent: number }[] = [];
  for (const t of (data ?? []) as TripRow[]) {
    if (!isOverdue(t, now)) continue;
    // Marcar primero evita avisos duplicados si dos ejecuciones se cruzan.
    const { data: claimed } = await db
      .from('trips')
      .update({ alerted_at: new Date().toISOString() })
      .eq('id', t.id)
      .is('alerted_at', null)
      .select('id');
    if (!claimed?.length) continue;
    const sent = await notifyContacts(t, overdueMessage(t, shareUrl(t.share_token)));
    results.push({ id: t.id, sent });
  }
  return json({ checked: data?.length ?? 0, alerted: results });
});
