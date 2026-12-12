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

export interface PieChartConfig {
  data: object;
  options: object;
}

/** Porción mínima (en %) para escribir el porcentaje encima: más chica no entra. */
const MIN_LABEL_PERCENT = 5;

/**
 * Color del texto que se lee sobre un fondo: oscuro sobre los colores claros
 * (como el amarillo) y blanco sobre el resto. Usa la luminancia relativa.
 * @param background - color '#rrggbb' de la porción
 */
export function labelColorFor(background: string | undefined): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(background ?? '')?.[1];
  if (!hex) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.5 ? '#0f172a' : '#ffffff';
}

export const PIE_COLORS = {
  capital: '#3b82f6',
  interest: '#22c55e',
  penalty: '#f59e0b',
  renewals: '#a855f7',
  pending: '#64748b',
} as const;

const AGING: { bucket: AgingBucket; label: string; color: string }[] = [
  { bucket: 'CURRENT', label: 'Al día', color: '#22c55e' },
  { bucket: '1_30', label: '1 a 30 días', color: '#facc15' },
  { bucket: '31_60', label: '31 a 60 días', color: '#f97316' },
  { bucket: '61_90', label: '61 a 90 días', color: '#ef4444' },
  { bucket: '90_PLUS', label: 'Más de 90 días', color: '#991b1b' },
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
 * Plugin de Chart.js que escribe el porcentaje sobre cada porción de la torta,
 * en un color que se lea sobre la porción. Las de menos del 5 % no lo muestran:
 * el texto no entra.
 */
export const percentLabelsPlugin = {
  id: 'lpPercentLabels',
  afterDatasetsDraw(chart: {
    ctx: CanvasRenderingContext2D;
    data: { datasets: { data: number[]; backgroundColor?: string[] }[] };
    getDatasetMeta: (i: number) => { data: { tooltipPosition: () => { x: number; y: number } }[] };
  }): void {
    const values = chart.data.datasets[0]?.data ?? [];
    const colors = chart.data.datasets[0]?.backgroundColor ?? [];
    const sum = values.reduce((acc, v) => acc + (Number(v) || 0), 0);
    if (sum <= 0) return;
    const points = chart.getDatasetMeta(0).data;
    const { ctx } = chart;
    ctx.save();
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    values.forEach((value, i) => {
      const percent = (Number(value) / sum) * 100;
      if (percent < MIN_LABEL_PERCENT || !points[i]) return;
      const { x, y } = points[i].tooltipPosition();
      ctx.fillStyle = labelColorFor(colors[i]);
      ctx.fillText(`${Math.round(percent)}%`, x, y);
    });
    ctx.restore();
  },
};

/**
 * Configuración de Chart.js para una torta con un color por porción. La leyenda
 * va aparte, en HTML, con los montos y porcentajes.
 * @param slices - porciones
 * @param formatValue - formato del monto en el tooltip
 */
export function buildPieChart(
  slices: PieSlice[],
  formatValue: (v: number) => string = (v) => String(v),
): PieChartConfig {
  const items = legendItems(slices);
  return {
    data: {
      labels: slices.map((s) => s.label),
      datasets: [
        {
          data: slices.map((s) => s.value),
          backgroundColor: slices.map((s) => s.color),
          borderColor: 'rgba(15, 23, 42, 0.6)',
          borderWidth: 2,
          hoverOffset: 8,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx: { dataIndex: number; label: string }) => {
              const item = items[ctx.dataIndex];
              return ` ${ctx.label}: ${formatValue(item.value)} (${item.percent}%)`;
            },
          },
        },
      },
    },
  };
}

/** Lo cobrado en el período: capital, interés, mora y renovaciones. */
export function collectedSlices(r: LoansProfitabilityReport): PieSlice[] {
  const c = r.period.collected;
  return [
    { label: 'Capital recuperado', value: c.capital, color: PIE_COLORS.capital },
    { label: 'Interés', value: c.interest, color: PIE_COLORS.interest },
    { label: 'Mora', value: c.penalty, color: PIE_COLORS.penalty },
    { label: 'Renovaciones', value: c.renewals, color: PIE_COLORS.renewals },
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
