/**
 * Semana del sueldo (#243), según la hora de Argentina. Empieza el lunes y un
 * domingo cuenta en la semana que empezó el lunes anterior. Se muestra de lunes
 * a sábado, como el ciclo semanal de las comisiones.
 */

import { argentinaIsoDate } from './argentina-day';

const DAY = 86_400_000;
/** Semanas anteriores a la actual que se pueden elegir. */
const PAST_WEEKS = 11;

const toIso = (time: number): string => new Date(time).toISOString().slice(0, 10);

/**
 * @param {Date} now - instante a evaluar
 * @returns {string} lunes de la semana en curso, YYYY-MM-DD
 */
export function currentSalaryWeek(now = new Date()): string {
  // El día ya es el de Argentina: desde acá se calcula en UTC para no mezclar husos.
  const today = Date.parse(`${argentinaIsoDate(now)}T00:00:00Z`);
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  return toIso(today - sinceMonday * DAY);
}

/**
 * @param {string} monday - lunes de la semana, YYYY-MM-DD
 * @returns {string} "28/12/2026 al 02/01/2027"
 */
export function salaryWeekLabel(monday: string): string {
  const start = Date.parse(`${monday.slice(0, 10)}T00:00:00Z`);
  const format = (time: number) => toIso(time).split('-').reverse().join('/');
  return `${format(start)} al ${format(start + 5 * DAY)}`;
}

/**
 * Semana actual y anteriores, más las indicadas que queden fuera (la guardada).
 * @param {(string | null)[]} extra - semanas que tienen que estar en la lista
 */
export function salaryWeekOptions(
  extra: (string | null)[] = [],
  now = new Date(),
): { value: string; label: string }[] {
  const current = currentSalaryWeek(now);
  const start = Date.parse(`${current}T00:00:00Z`);
  const weeks = Array.from({ length: PAST_WEEKS + 1 }, (_, i) => toIso(start - i * 7 * DAY));
  for (const week of extra) {
    if (week && !weeks.includes(week)) weeks.push(week);
  }
  return weeks.map((value) => ({
    value,
    label: (value === current ? 'Actual: ' : '') + salaryWeekLabel(value),
  }));
}
