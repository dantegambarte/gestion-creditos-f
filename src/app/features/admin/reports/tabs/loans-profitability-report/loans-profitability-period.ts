import { ProfitDateRange, ProfitGranularity, ProfitGroupBy } from './loans-profitability.model';

const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const pad = (n: number): string => String(n).padStart(2, '0');

/** Fecha local → 'YYYY-MM-DD'. */
const iso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Fecha local → 'dd/mm'. */
const shortDay = (d: Date): string => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;

/** Lunes de la semana de la fecha (la semana va de lunes a domingo). */
const monday = (d: Date): Date => {
  const offset = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
};

/** 'YYYY-MM-DD' → fecha local, sin corrimiento de zona horaria. */
const parseIso = (value: string): Date => {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/**
 * Rango de fechas del período que contiene a la fecha de referencia.
 * @param granularity - día, semana (lunes a domingo), mes o año
 * @param anchor - fecha de referencia
 */
export function rangeFor(granularity: ProfitGranularity, anchor: Date): ProfitDateRange {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  switch (granularity) {
    case 'day':
      return { dateFrom: iso(anchor), dateTo: iso(anchor) };
    case 'week': {
      const start = monday(anchor);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      return { dateFrom: iso(start), dateTo: iso(end) };
    }
    case 'month':
      return { dateFrom: iso(new Date(y, m, 1)), dateTo: iso(new Date(y, m + 1, 0)) };
    case 'year':
      return { dateFrom: `${y}-01-01`, dateTo: `${y}-12-31` };
  }
}

/**
 * Corre la fecha de referencia uno o más períodos, sin modificar la recibida.
 * En mes y año arranca del día 1: desde el 31/3, el mes anterior es febrero.
 * @param granularity - unidad del salto
 * @param anchor - fecha de referencia
 * @param step - cantidad de períodos (negativo hacia atrás)
 */
export function shiftAnchor(granularity: ProfitGranularity, anchor: Date, step: number): Date {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  const d = anchor.getDate();
  switch (granularity) {
    case 'day':
      return new Date(y, m, d + step);
    case 'week':
      return new Date(y, m, d + 7 * step);
    case 'month':
      return new Date(y, m + step, 1);
    case 'year':
      return new Date(y + step, 0, 1);
  }
}

/**
 * Agrupación de la serie: un nivel más abajo que el período elegido
 * (el año por meses, el mes por semanas, la semana y el día por días).
 */
export function seriesGroupBy(granularity: ProfitGranularity): ProfitGroupBy {
  return ({ day: 'day', week: 'day', month: 'week', year: 'month' } as const)[granularity];
}

/** Título del período elegido, por ejemplo "Diciembre 2026". */
export function periodLabel(granularity: ProfitGranularity, anchor: Date): string {
  switch (granularity) {
    case 'day':
      return `${shortDay(anchor)}/${anchor.getFullYear()}`;
    case 'week': {
      const { dateFrom, dateTo } = rangeFor('week', anchor);
      return `Semana del ${shortDay(parseIso(dateFrom))} al ${shortDay(parseIso(dateTo))}`;
    }
    case 'month':
      return `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
    case 'year':
      return String(anchor.getFullYear());
  }
}

/**
 * Nombre de una fila de la serie.
 * @param groupBy - agrupación de la serie
 * @param periodStart - inicio del período de la fila, 'YYYY-MM-DD'
 */
export function bucketLabel(groupBy: ProfitGroupBy, periodStart: string): string {
  const d = parseIso(periodStart);
  switch (groupBy) {
    case 'day':
      return shortDay(d);
    case 'week':
      return `Semana del ${shortDay(d)}`;
    case 'month':
      return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    case 'year':
      return String(d.getFullYear());
  }
}
