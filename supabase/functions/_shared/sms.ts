// Copia de src/lib/sms.ts (las Edge Functions solo empaquetan esta carpeta). tests/sms.test.ts verifica que sean iguales.
// SMS que llegan aunque la señal sea mala.
// Un SMS con un solo carácter fuera del alfabeto GSM-7 (á, í, ó, ú, °, ±, ·, —, emojis…)
// pasa a UCS-2: cada parte admite 70 caracteres en vez de 160 y el mensaje se divide en
// más partes, cada una con su propia oportunidad de perderse. Lógica pura, probada en Node.

const GSM7_BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
// Estos valen 2 (van con carácter de escape) pero siguen siendo GSM-7.
const GSM7_EXT = '^{}\\[~]|€';

const REPLACE: Record<string, string> = {
  á: 'a', í: 'i', ó: 'o', ú: 'u', Á: 'A', Í: 'I', Ó: 'O', Ú: 'U', ê: 'e', â: 'a', ô: 'o', ç: 'c',
  '°': ' ', '±': '+-', '·': '-', '—': '-', '–': '-', '…': '...', '“': '"', '”': '"', '‘': "'", '’': "'",
  ' ': ' ', ' ': ' ', '\t': ' ',
};

export function isGsm7(s: string): boolean {
  return [...s].every((c) => GSM7_BASIC.includes(c) || GSM7_EXT.includes(c));
}

/** Convierte a GSM-7: quita tildes que no existen en el alfabeto, cambia símbolos y elimina el resto. */
export function toGsm7(s: string): string {
  let out = '';
  for (const c of s) {
    if (GSM7_BASIC.includes(c) || GSM7_EXT.includes(c)) out += c;
    else if (c in REPLACE) out += REPLACE[c];
    else {
      const base = c.normalize('NFD').replace(/[̀-ͯ]/g, '');
      if (base.length === 1 && (GSM7_BASIC.includes(base) || GSM7_EXT.includes(base))) out += base;
      // cualquier otro carácter (emoji, etc.) se omite
    }
  }
  return out.replace(/ {2,}/g, ' ');
}

/** Largo en "septetos" GSM-7 (los caracteres extendidos cuentan doble). */
export function gsm7Length(s: string): number {
  let n = 0;
  for (const c of s) n += GSM7_EXT.includes(c) ? 2 : 1;
  return n;
}

/** Cantidad de SMS que ocupará el texto. */
export function smsSegments(s: string): number {
  if (isGsm7(s)) {
    const n = gsm7Length(s);
    return n <= 160 ? 1 : Math.ceil(n / 153);
  }
  const n = [...s].length;
  return n <= 70 ? 1 : Math.ceil(n / 67);
}

/**
 * Arma un SMS con partes en orden de prioridad. Las `required` siempre van; las demás se
 * agregan de mayor a menor prioridad solo si caben en `max` caracteres GSM-7.
 * El texto final conserva el orden original de las partes.
 */
export function fitSms(parts: { text: string | null | undefined; required?: boolean }[], max = 160, sep = ' '): string {
  const clean = parts.map((p) => (p.text ? { text: toGsm7(p.text), required: !!p.required } : null));
  const keep = clean.map((p) => !!p?.required);
  const len = () => gsm7Length(clean.filter((p, i) => p && keep[i]).map((p) => p!.text).join(sep));
  clean.forEach((p, i) => {
    if (!p || p.required) return;
    keep[i] = true;
    if (len() > max) keep[i] = false;
  });
  return clean.filter((p, i) => p && keep[i]).map((p) => p!.text).join(sep);
}
