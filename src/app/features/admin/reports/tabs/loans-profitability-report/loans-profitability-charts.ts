import { AgingBucket, LoansProfitabilityReport } from './loans-profitability.model';

/** Una porción de torta. */
export interface PieSlice {
  label: string;
  value: number;
  color: string;
}

/** Porción con su porcentaje sobre el total, para la leyenda. */
export interface LegendItem extends PieSlice {
  /** 0 a 100, con un decimal. */
  percent: number;
}

export const PIE_COLORS = {
  capital: '#3b82f6',
  interest: '#22c55e',
  penalty: '#f59e0b',
  renewals: '#a855f7',
  pending: '#64748b',
} as const;

/**
 * Tramos de atraso en orden. "Al día" va en gris (no hay problema) y el resto
 * sube de amarillo a magenta; la paleta pasa daltonismo, visión normal y
 * contraste sobre el fondo oscuro.
 */
const AGING: { bucket: AgingBucket; label: string; color: string }[] = [
  { bucket: 'CURRENT', label: 'Al día', color: '#64748b' },
  { bucket: '1_30', label: '1 a 30 días', color: '#fde047' },
  { bucket: '31_60', label: '31 a 60 días', color: '#fb923c' },
  { bucket: '61_90', label: '61 a 90 días', color: '#f43f5e' },
  { bucket: '90_PLUS', label: 'Más de 90 días', color: '#c026d3' },
];

const total = (slices: PieSlice[]): number => slices.reduce((acc, s) => acc + (s.value || 0), 0);

/**
 * Porcentaje de cada porción sobre el total (0 si el total es 0).
 * @param slices - porciones de la torta
 */
export function legendItems(slices: PieSlice[]): LegendItem[] {
  const sum = total(slices);
  return slices.map((s) => ({
    ...s,
    percent: sum > 0 ? Math.round((s.value / sum) * 1000) / 10 : 0,
  }));
}

/**
 * Lo cobrado en el período: capital, interés, renovaciones y mora. La mora va
 * última para que su ámbar no quede pegado al verde del interés en la barra.
 */
export function collectedSlices(r: LoansProfitabilityReport): PieSlice[] {
  const c = r.period.collected;
  return [
    { label: 'Capital recuperado', value: c.capital, color: PIE_COLORS.capital },
    { label: 'Interés', value: c.interest, color: PIE_COLORS.interest },
    { label: 'Renovaciones', value: c.renewals, color: PIE_COLORS.renewals },
    { label: 'Mora', value: c.penalty, color: PIE_COLORS.penalty },
  ];
}

/** Lo que deben hoy los préstamos activos. */
export function debtSlices(r: LoansProfitabilityReport): PieSlice[] {
  const p = r.portfolio;
  return [
    { label: 'Capital en la calle', value: p.capitalOutstanding, color: PIE_COLORS.capital },
    { label: 'Interés por cobrar', value: p.interestPending, color: PIE_COLORS.interest },
    { label: 'Mora por cobrar', value: p.penaltyPending, color: PIE_COLORS.penalty },
  ];
}

/**
 * Interés pactado de los préstamos activos: cuánto ya se cobró. Es solo interés;
 * la mora y las renovaciones están en la ganancia del período.
 */
export function profitSlices(r: LoansProfitabilityReport): PieSlice[] {
  const p = r.portfolio;
  return [
    { label: 'Interés cobrado', value: p.interestCollected, color: PIE_COLORS.interest },
    { label: 'Interés por cobrar', value: p.interestPending, color: PIE_COLORS.pending },
  ];
}

/** Capital en la calle según los días de atraso, con los 5 tramos siempre. */
export function agingSlices(r: LoansProfitabilityReport): PieSlice[] {
  return AGING.map(({ bucket, label, color }) => ({
    label,
    color,
    value: r.portfolio.aging.find((a) => a.bucket === bucket)?.capital ?? 0,
  }));
}
