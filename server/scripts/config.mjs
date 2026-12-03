// Ayudas para desplegar-servidor.bat (Windows), sin depender de PowerShell.
//   node scripts/config.mjs d1     → pone en wrangler.jsonc el id de la base "senda" (lee `wrangler d1 list --json` por stdin)
//   node scripts/config.mjs url U  → guarda la dirección del Worker en ../eas.json para que la app la use al compilar
import { readFileSync, writeFileSync } from 'node:fs';

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'd1') {
  const raw = readFileSync(0, 'utf8');
  const list = JSON.parse(raw.slice(raw.indexOf('[')));
  const db = list.find((d) => d.name === 'senda');
  if (!db) { console.error('No encontré la base de datos "senda" en tu cuenta.'); process.exit(1); }
  const cfg = readFileSync('wrangler.jsonc', 'utf8').replace(/"database_id": "[^"]*"/, `"database_id": "${db.uuid}"`);
  writeFileSync('wrangler.jsonc', cfg);
  console.log(`Base de datos D1 "senda": ${db.uuid}`);
} else if (cmd === 'url') {
  const url = (arg ?? '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[\w.-]+\.workers\.dev$|^https:\/\/[\w.-]+\.[a-z]{2,}$/.test(url)) { console.error(`Dirección no válida: "${url}"`); process.exit(1); }
  const eas = JSON.parse(readFileSync('../eas.json', 'utf8'));
  for (const p of ['development', 'preview', 'production']) {
    eas.build[p] ??= {};
    eas.build[p].env = { ...(eas.build[p].env ?? {}), EXPO_PUBLIC_SENDA_API: url };
  }
  writeFileSync('../eas.json', JSON.stringify(eas, null, 2) + '\n');
  console.log(`La app usará ${url} desde el próximo build (eas.json actualizado).`);
} else {
  console.error('uso: node scripts/config.mjs d1 | url <dirección>');
  process.exit(1);
}
