import { formatIsoDate } from '../../../shared/utils/date-format.util';

const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Día en Argentina de un instante. Se arma con formatToParts: el texto de
 * format() depende de la versión de ICU del navegador, y para en-CA ya cambió
 * de YYYY-MM-DD a M/D/YYYY en algunas versiones.
 * @param {Date} instant - instante a evaluar
 * @returns {string} YYYY-MM-DD
 */
export function argentinaIsoDate(instant: Date): string {
  const parts = day.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/**
 * @param {string | null} instant - fecha y hora de la API (pago, cancelación)
 * @returns {string} día en Argentina, YYYY-MM-DD; vacío si no hay
 */
export function argentinaDay(instant: string | null): string {
  return instant ? argentinaIsoDate(new Date(instant)) : '';
}

/** El mismo día como DD/MM/YYYY, o `—` si no hay. */
export function formatArgentinaDay(instant: string | null): string {
  return formatIsoDate(argentinaDay(instant));
}
