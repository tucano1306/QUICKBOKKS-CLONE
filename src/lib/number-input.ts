/**
 * Lectura de numeros tecleados a mano en un formulario.
 *
 * En español el punto separa los millares y la coma los decimales; en ingles es
 * al reves. Un `<input type="number">` solo entiende el punto como decimal, asi
 * que el odometro escrito como se escribe en español, "147.701", llegaba como
 * 147,701 millas -- 148 al redondear -- y el servidor lo rechazaba diciendo que
 * el odometro no retrocede, sin relacion aparente con lo que se veia escrito.
 *
 * Por eso los campos numericos son de texto y pasan por aqui. Que significa
 * cada separador depende de lo que se esta pidiendo:
 *
 *   - `integer` (millas, meses): un separador seguido de tres cifras es de
 *     millares. "147.701", "147,701" y "147701" son lo mismo.
 *   - `amount` (dinero): igual, y uno seguido de una o dos cifras es decimal.
 *     "186,48" y "186.48" son 186.48; "1.500" son mil quinientos.
 *   - `decimal` (tasas, precios por galon): un separador suelto es siempre
 *     decimal, porque "3.459" el galon no son tres mil dolares.
 *
 * Si aparecen los dos separadores, el ultimo es el decimal, como en
 * "1.234,56" o "1,234.56".
 */

export type NumberKind = 'integer' | 'amount' | 'decimal';

/** Grupos de millares bien formados: "1", "147.701", "1.234.567". */
function isGrouped(text: string, sep: string): boolean {
  const parts = text.split(sep);
  if (parts.length === 1) return /^\d+$/.test(parts[0]);
  // "0.125" no es ciento veinticinco: nadie escribe un millar empezando en 0.
  return /^[1-9]\d{0,2}$/.test(parts[0]) && parts.slice(1).every((p) => /^\d{3}$/.test(p));
}

/**
 * El numero que el usuario quiso escribir, o null si no se puede saber.
 *
 * Null tambien para el texto vacio: el formulario decide si el campo era
 * obligatorio.
 */
export function parseNumberInput(raw: string, kind: NumberKind = 'decimal'): number | null {
  const text = raw.trim().replace(/[\s $€]/g, '');
  if (text === '') return null;

  const negative = text.startsWith('-');
  const body = negative ? text.slice(1) : text;
  if (!/^[\d.,]+$/.test(body) || !/\d/.test(body)) return null;

  const lastDot = body.lastIndexOf('.');
  const lastComma = body.lastIndexOf(',');
  let intPart = body;
  let fracPart = '';

  if (lastDot >= 0 && lastComma >= 0) {
    const at = Math.max(lastDot, lastComma);
    const decimalSep = body[at];
    const groupSep = decimalSep === '.' ? ',' : '.';
    const head = body.slice(0, at);
    if (head.includes(decimalSep) || !isGrouped(head, groupSep)) return null;
    intPart = head.split(groupSep).join('');
    fracPart = body.slice(at + 1);
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ',';
    const parts = body.split(sep);
    const grouped = isGrouped(body, sep);

    if (parts.length > 2) {
      // Dos separadores iguales solo pueden ser millares.
      if (!grouped) return null;
      intPart = parts.join('');
    } else if (kind !== 'decimal' && grouped) {
      intPart = parts.join('');
    } else {
      [intPart, fracPart] = parts;
    }
  }

  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(fracPart)) return null;
  if (intPart === '' && fracPart === '') return null;

  const value = Number(`${intPart || '0'}.${fracPart || '0'}`) * (negative ? -1 : 1);
  if (!Number.isFinite(value)) return null;
  return kind === 'integer' ? Math.round(value) : value;
}

/** Como se rellena un campo con un valor ya guardado. */
export function formatNumberInput(value: number, kind: NumberKind = 'decimal'): string {
  if (!Number.isFinite(value)) return '';
  if (kind === 'integer') return Math.round(value).toLocaleString('es');
  return String(value);
}
