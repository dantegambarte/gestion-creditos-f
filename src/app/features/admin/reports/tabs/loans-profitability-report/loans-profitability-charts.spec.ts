import {
  PieSlice,
  agingSlices,
  collectedSlices,
  debtSlices,
  legendItems,
  profitSlices,
} from './loans-profitability-charts';
import { LoansProfitabilityReport } from './loans-profitability.model';

const REPORT: LoansProfitabilityReport = {
  dateFrom: '2026-03-01',
  dateTo: '2026-03-31',
  groupBy: 'week',
  period: {
    disbursed: { count: 3, amount: 4000, expectedInterest: 900 },
    collected: { capital: 1540, interest: 385, penalty: 50, renewals: 400, total: 2375 },
    profit: { interest: 385, penalty: 50, renewals: 400, total: 835 },
    writeOffs: { count: 1, balance: 625, capitalLost: 500 },
  },
  portfolio: {
    activeLoans: 4,
    capitalLent: 4300,
    capitalRecovered: 1540,
    capitalOutstanding: 2760,
    interestExpected: 960,
    interestCollected: 385,
    interestPending: 575,
    penaltyPending: 40,
    overduePending: 975,
    upcoming30Days: 2400,
    aging: [
      { bucket: 'CURRENT', loans: 1, capital: 2000 },
      { bucket: '1_30', loans: 1, capital: 260 },
      { bucket: '31_60', loans: 1, capital: 300 },
      { bucket: '61_90', loans: 1, capital: 200 },
      { bucket: '90_PLUS', loans: 0, capital: 0 },
    ],
  },
  series: [],
};

const SLICES: PieSlice[] = [
  { label: 'Capital', value: 750, color: '#3b82f6' },
  { label: 'Interés', value: 250, color: '#22c55e' },
];

describe('loans-profitability-charts', () => {
  it('legendItems calcula el porcentaje de cada parte', () => {
    expect(legendItems(SLICES)).toEqual([
      { label: 'Capital', value: 750, color: '#3b82f6', percent: 75 },
      { label: 'Interés', value: 250, color: '#22c55e', percent: 25 },
    ]);
  });

  it('legendItems con total en cero deja todo en 0%', () => {
    const items = legendItems([{ label: 'A', value: 0, color: '#000' }]);
    expect(items[0].percent).toBe(0);
  });

  it('cobrado del período: capital, interés, renovaciones y mora', () => {
    expect(collectedSlices(REPORT).map((s) => [s.label, s.value])).toEqual([
      ['Capital recuperado', 1540],
      ['Interés', 385],
      ['Renovaciones', 400],
      ['Mora', 50],
    ]);
  });

  it('lo que te deben hoy: capital en la calle, interés y mora pendientes', () => {
    expect(debtSlices(REPORT).map((s) => [s.label, s.value])).toEqual([
      ['Capital en la calle', 2760],
      ['Interés por cobrar', 575],
      ['Mora por cobrar', 40],
    ]);
  });

  it('interés pactado de los préstamos activos: cobrado y por cobrar', () => {
    // Es solo interés: la mora y las renovaciones van en la ganancia del período.
    expect(profitSlices(REPORT).map((s) => [s.label, s.value])).toEqual([
      ['Interés cobrado', 385],
      ['Interés por cobrar', 575],
    ]);
  });

  it('capital en la calle por días de atraso, con los 5 tramos', () => {
    expect(agingSlices(REPORT).map((s) => [s.label, s.value])).toEqual([
      ['Al día', 2000],
      ['1 a 30 días', 260],
      ['31 a 60 días', 300],
      ['61 a 90 días', 200],
      ['Más de 90 días', 0],
    ]);
  });
});
