/**
 * Texto apto para las fuentes estándar del PDF (WinAnsi). Un solo carácter fuera de
 * ellas hace que jsPDF escriba toda la línea ilegible.
 */

/** Todo lo que WinAnsi puede escribir. */
const SUPPORTED = /^[\u0020-\u007e\u00a0-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]$/;
/** Variantes tipográficas y su forma simple. */
const VARIANTS: [RegExp, string][] = [
  [/[\u2010-\u2012\u2015\u2212]/g, '-'],
  [/[\u02b9\u02bc\u2032\u2035\u201b\uff07]/g, "'"],
  [/[\u2033\u201f\u301d\u301e\uff02]/g, '"'],
  [/[\t\n\r\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, ' '],
];
/** Emoji y lo que los acompaña (uniones, selectores de variación, banderas, tonos). */
const INVISIBLE =
  /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u00ad\u200b-\u200f\u2060\u20e3\ufe00-\ufe0f\ufeff\u{e0000}-\u{e007f}]$/u;

/**
 * @param {string} text - texto a dibujar
 * @returns {string} el texto con caracteres soportados; "-" si no queda ninguno
 */
export function pdfText(text: string): string {
  const plain = VARIANTS.reduce(
    (value, [pattern, to]) => value.replace(pattern, to),
    text.normalize('NFC'),
  );
  const clean = Array.from(plain, (char) => {
    if (SUPPORTED.test(char)) return char;
    return INVISIBLE.test(char) ? '' : '?';
  })
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
  return clean || '-';
}
