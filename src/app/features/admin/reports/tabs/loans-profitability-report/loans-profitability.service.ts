import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiHttpService } from '../../../../../core/http/api-http.service';
import {
  LoansProfitabilityReport,
  LoansProfitabilityReportRaw,
  ProfitDateRange,
  ProfitGroupBy,
} from './loans-profitability.model';

/**
 * Pasa el reporte del back a camelCase.
 * @param r - reporte tal como lo devuelve GET /reports/loans-profitability
 */
function toReport(r: LoansProfitabilityReportRaw): LoansProfitabilityReport {
  const { disbursed, collected, profit, write_offs } = r.period;
  const p = r.portfolio;
  return {
    dateFrom: r.date_from,
    dateTo: r.date_to,
    groupBy: r.group_by,
    period: {
      disbursed: {
        count: disbursed.count,
        amount: disbursed.amount,
        expectedInterest: disbursed.expected_interest,
      },
      collected: { ...collected },
      profit: { ...profit },
      writeOffs: {
        count: write_offs.count,
        balance: write_offs.balance,
        capitalLost: write_offs.capital_lost,
      },
    },
    portfolio: {
      activeLoans: p.active_loans,
      capitalLent: p.capital_lent,
      capitalRecovered: p.capital_recovered,
      capitalOutstanding: p.capital_outstanding,
      interestExpected: p.interest_expected,
      interestCollected: p.interest_collected,
      interestPending: p.interest_pending,
      penaltyPending: p.penalty_pending,
      overduePending: p.overdue_pending,
      upcoming30Days: p.upcoming_30_days,
      aging: p.aging.map((a) => ({ ...a })),
    },
    series: r.series.map((s) => ({
      periodStart: s.period_start,
      disbursedCount: s.disbursed_count,
      disbursed: s.disbursed,
      capital: s.capital,
      interest: s.interest,
      penalty: s.penalty,
      renewals: s.renewals,
    })),
  };
}

/** Reporte de rentabilidad de préstamos (solo ADMIN). */
@Injectable({ providedIn: 'root' })
export class LoansProfitabilityService {
  private readonly api = inject(ApiHttpService);

  /**
   * Pide el reporte de un período.
   * @param range - fechas 'YYYY-MM-DD' del período
   * @param groupBy - agrupación de la serie
   */
  getReport(range: ProfitDateRange, groupBy: ProfitGroupBy): Observable<LoansProfitabilityReport> {
    return this.api
      .get<LoansProfitabilityReportRaw>('reports/loans-profitability', {
        date_from: range.dateFrom,
        date_to: range.dateTo,
        group_by: groupBy,
      })
      .pipe(map(toReport));
  }
}
