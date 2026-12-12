/** Período que se elige en los filtros. */
export type ProfitGranularity = 'day' | 'week' | 'month' | 'year';

/** Agrupación de la serie que devuelve el back (date_trunc). */
export type ProfitGroupBy = ProfitGranularity;

/** Tramos de atraso del capital en la calle. */
export type AgingBucket = 'CURRENT' | '1_30' | '31_60' | '61_90' | '90_PLUS';

export interface ProfitDateRange {
  dateFrom: string;
  dateTo: string;
}

export interface LoansProfitabilityAging {
  bucket: AgingBucket;
  loans: number;
  capital: number;
}

export interface LoansProfitabilitySeriesRow {
  /** Inicio del período de la fila, 'YYYY-MM-DD'. */
  periodStart: string;
  disbursedCount: number;
  disbursed: number;
  capital: number;
  interest: number;
  penalty: number;
  renewals: number;
}

/**
 * Rentabilidad de préstamos (vpsClaudio). Los cobros se reparten en capital e
 * interés por prorrateo; la mora y las renovaciones son ganancia aparte.
 */
export interface LoansProfitabilityReport {
  dateFrom: string;
  dateTo: string;
  groupBy: ProfitGroupBy;
  /** Lo que pasó en el período elegido. */
  period: {
    disbursed: { count: number; amount: number; expectedInterest: number };
    collected: {
      capital: number;
      interest: number;
      penalty: number;
      renewals: number;
      total: number;
    };
    profit: { interest: number; penalty: number; renewals: number; total: number };
    writeOffs: { count: number; balance: number; capitalLost: number };
  };
  /** Préstamos activos a hoy (no depende del período). */
  portfolio: {
    activeLoans: number;
    capitalLent: number;
    capitalRecovered: number;
    capitalOutstanding: number;
    interestExpected: number;
    interestCollected: number;
    interestPending: number;
    penaltyPending: number;
    overduePending: number;
    upcoming30Days: number;
    aging: LoansProfitabilityAging[];
  };
  series: LoansProfitabilitySeriesRow[];
}

export interface LoansProfitabilityReportRaw {
  date_from: string;
  date_to: string;
  group_by: ProfitGroupBy;
  period: {
    disbursed: { count: number; amount: number; expected_interest: number };
    collected: {
      capital: number;
      interest: number;
      penalty: number;
      renewals: number;
      total: number;
    };
    profit: { interest: number; penalty: number; renewals: number; total: number };
    write_offs: { count: number; balance: number; capital_lost: number };
  };
  portfolio: {
    active_loans: number;
    capital_lent: number;
    capital_recovered: number;
    capital_outstanding: number;
    interest_expected: number;
    interest_collected: number;
    interest_pending: number;
    penalty_pending: number;
    overdue_pending: number;
    upcoming_30_days: number;
    aging: LoansProfitabilityAging[];
  };
  series: {
    period_start: string;
    disbursed_count: number;
    disbursed: number;
    capital: number;
    interest: number;
    penalty: number;
    renewals: number;
  }[];
}
