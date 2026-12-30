import { formatIsoDate } from '../../../shared/utils/date-format.util';

const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * @param {string | null} instant - fecha y hora de la API (pago, cancelación)
 * @returns {string} día en Argentina, YYYY-MM-DD; vacío si no hay
 */
export function argentinaDay(instant: string | null): string {
  return instant ? day.format(new Date(instant)) : '';
}

/** El mismo día como DD/MM/YYYY, o `—` si no hay. */
export function formatArgentinaDay(instant: string | null): string {
  return formatIsoDate(argentinaDay(instant));
}
