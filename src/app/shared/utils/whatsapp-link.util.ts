/**
 * Convierte un teléfono cargado a mano en el número internacional que espera wa.me,
 * tomando Argentina (celular, 549) como país por defecto. Un número de otro país se
 * respeta solo si empieza con "+" o "00". Si no reconoce el formato (por ejemplo, con
 * el 15) devuelve una cadena vacía, sin adivinar el destinatario.
 * @param {string} phone - teléfono tal como está guardado
 * @returns {string} número solo con dígitos, o cadena vacía
 */
export function toWhatsAppNumber(phone: string): string {
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, '');
  const international = trimmed.startsWith('+') || trimmed.startsWith('00');
  if (trimmed.startsWith('00')) digits = digits.slice(2);
  if (international && !digits.startsWith('54')) return digits;

  const hasCountryCode = digits.startsWith('54') && (international || digits.length >= 12);
  let national = (hasCountryCode ? digits.slice(2) : digits).replace(/^0+/, '');
  if (national.length === 11 && national.startsWith('9')) national = national.slice(1);

  return national.length === 10 ? `549${national}` : '';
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
