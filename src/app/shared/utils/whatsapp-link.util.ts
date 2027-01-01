/** Las características argentinas empiezan con 11, 2 o 3. */
const ARGENTINE_AREA_CODE = /^(11|2|3)/;

/**
 * Convierte un teléfono cargado a mano en el número internacional que espera wa.me,
 * como celular de Argentina (549). Si no es un número argentino reconocido (con el 15,
 * sin característica o de otro país) devuelve una cadena vacía, sin adivinar el
 * destinatario.
 * @param {string} phone - teléfono tal como está guardado
 * @returns {string} número solo con dígitos, o cadena vacía
 */
export function toWhatsAppNumber(phone: string): string {
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, '');
  const international = trimmed.startsWith('+') || trimmed.startsWith('00');
  if (trimmed.startsWith('00')) digits = digits.slice(2);
  // Con otro código de país no se manda: los clientes son de acá, y "+381 15 512-3456"
  // es una característica argentina con el "+" de más, que wa.me lee como Serbia (#237).
  if (international && !digits.startsWith('54')) return '';

  const hasCountryCode = digits.startsWith('54') && (international || digits.length >= 12);
  let national = (hasCountryCode ? digits.slice(2) : digits).replace(/^0+/, '');
  if (national.length === 11 && national.startsWith('9')) national = national.slice(1);

  return national.length === 10 && ARGENTINE_AREA_CODE.test(national) ? `549${national}` : '';
}

/**
 * Arma el link de WhatsApp de un cliente con el saludo pre-cargado. Si no reconoce el
 * número, el link va sin destinatario para elegir el contacto en WhatsApp.
 * @param {string} phone - teléfono del cliente
 * @param {string} name - nombre que va en el saludo
 * @returns {string} URL de wa.me
 */
export function buildWhatsAppUrl(phone: string, name: string): string {
  const message = encodeURIComponent(`Hola ${name}! `);
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${message}`;
}
