import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiHttpService } from '../../../../../core/http/api-http.service';
import { LoansProfitabilityService } from './loans-profitability.service';

const RAW = {
  date_from: '2026-03-01',
  date_to: '2026-03-31',
  group_by: 'week',
  period: {
    disbursed: { count: 3, amount: 4000, expected_interest: 900 },
    collected: { capital: 1540, interest: 385, penalty: 50, renewals: 400, total: 2375 },
    profit: { interest: 385, penalty: 50, renewals: 400, total: 835 },
    write_offs: { count: 1, balance: 625, capital_lost: 500 },
  },
  portfolio: {
    active_loans: 4,
    capital_lent: 4300,
    capital_recovered: 1540,
    capital_outstanding: 2760,
    interest_expected: 960,
    interest_collected: 385,
    interest_pending: 575,
    penalty_pending: 40,
    overdue_pending: 975,
    upcoming_30_days: 2400,
    aging: [{ bucket: 'CURRENT', loans: 1, capital: 2000 }],
  },
  series: [
    {
      period_start: '2026-03-09',
      disbursed_count: 1,
      disbursed: 1000,
      capital: 1300,
      interest: 325,
      penalty: 50,
      renewals: 400,
    },
  ],
};

describe('LoansProfitabilityService', () => {
  let api: jasmine.SpyObj<ApiHttpService>;
  let service: LoansProfitabilityService;

  beforeEach(() => {
    api = jasmine.createSpyObj('ApiHttpService', ['get']);
    TestBed.configureTestingModule({
      providers: [LoansProfitabilityService, { provide: ApiHttpService, useValue: api }],
    });
    service = TestBed.inject(LoansProfitabilityService);
  });

  it('pide el reporte con el rango y la agrupación, y lo pasa a camelCase', (done) => {
    api.get.and.returnValue(of(RAW));

    service
      .getReport({ dateFrom: '2026-03-01', dateTo: '2026-03-31' }, 'week')
      .subscribe((report) => {
        expect(api.get).toHaveBeenCalledWith('reports/loans-profitability', {
          date_from: '2026-03-01',
          date_to: '2026-03-31',
          group_by: 'week',
        });
        expect(report.period.disbursed.expectedInterest).toBe(900);
        expect(report.period.writeOffs.capitalLost).toBe(500);
        expect(report.portfolio.capitalOutstanding).toBe(2760);
        expect(report.portfolio.upcoming30Days).toBe(2400);
        expect(report.portfolio.aging[0]).toEqual({ bucket: 'CURRENT', loans: 1, capital: 2000 });
        expect(report.series[0]).toEqual({
          periodStart: '2026-03-09',
          disbursedCount: 1,
          disbursed: 1000,
          capital: 1300,
          interest: 325,
          penalty: 50,
          renewals: 400,
        });
        done();
      });
  });
});
