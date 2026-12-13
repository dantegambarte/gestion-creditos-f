import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';
import { FormatService } from '../../../../../core/services/format.service';
import { LoansProfitabilityReportComponent } from './loans-profitability-report.component';
import { LoansProfitabilityReport } from './loans-profitability.model';
import { LoansProfitabilityService } from './loans-profitability.service';

const REPORT: LoansProfitabilityReport = {
  dateFrom: '2026-12-01',
  dateTo: '2026-12-31',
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
  series: [
    {
      periodStart: '2026-11-30',
      disbursedCount: 1,
      disbursed: 1000,
      capital: 500,
      interest: 125,
      penalty: 50,
      renewals: 0,
    },
    {
      periodStart: '2026-12-07',
      disbursedCount: 2,
      disbursed: 3000,
      capital: 1040,
      interest: 260,
      penalty: 0,
      renewals: 400,
    },
  ],
};

describe('LoansProfitabilityReportComponent', () => {
  let fixture: ComponentFixture<LoansProfitabilityReportComponent>;
  let component: LoansProfitabilityReportComponent;
  let service: jasmine.SpyObj<LoansProfitabilityService>;
  let fmt: FormatService;

  const el = (cy: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-cy="${cy}"]`);
  const all = (cy: string): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll(`[data-cy="${cy}"]`));
  const lastCall = () => service.getReport.calls.mostRecent().args;

  beforeEach(async () => {
    // Sábado 12/12/2026.
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 12, 10, 0, 0));

    service = jasmine.createSpyObj<LoansProfitabilityService>('LoansProfitabilityService', [
      'getReport',
    ]);
    service.getReport.and.returnValue(of(REPORT));

    await TestBed.configureTestingModule({
      imports: [LoansProfitabilityReportComponent],
      providers: [
        provideNoopAnimations(),
        { provide: LoansProfitabilityService, useValue: service },
      ],
    }).compileComponents();

    fmt = TestBed.inject(FormatService);
    fixture = TestBed.createComponent(LoansProfitabilityReportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => jasmine.clock().uninstall());

  it('al abrir pide el mes actual, agrupado por semana', () => {
    expect(lastCall()).toEqual([{ dateFrom: '2026-12-01', dateTo: '2026-12-31' }, 'week']);
    expect(el('lp-period-label')?.textContent).toContain('Diciembre 2026');
  });

  it('muestra lo prestado, la ganancia esperada, la obtenida y el total', () => {
    expect(el('lp-kpi-capital-lent')?.textContent).toContain(fmt.currency(4300));
    expect(el('lp-kpi-interest-expected')?.textContent).toContain(fmt.currency(960));
    expect(el('lp-kpi-interest-collected')?.textContent).toContain(fmt.currency(385));
    // Total = prestado + ganancia esperada.
    expect(el('lp-kpi-total')?.textContent).toContain(fmt.currency(5260));
  });

  it('muestra el período: prestado, cobrado, ganancia y castigos', () => {
    expect(el('lp-kpi-period-disbursed')?.textContent).toContain(fmt.currency(4000));
    expect(el('lp-kpi-period-collected')?.textContent).toContain(fmt.currency(2375));
    expect(el('lp-kpi-period-profit')?.textContent).toContain(fmt.currency(835));
    expect(el('lp-kpi-write-offs')?.textContent).toContain(fmt.currency(500));
  });

  it('dibuja las cuatro tortas con su leyenda y porcentajes', () => {
    for (const pie of ['collected', 'debt', 'profit', 'aging']) {
      expect(el(`lp-pie-${pie}`))
        .withContext(pie)
        .not.toBeNull();
    }
    const debt = el('lp-pie-debt')!;
    const items = Array.from(debt.querySelectorAll('[data-cy="lp-legend-item"]'));
    expect(items.length).toBe(3);
    // 2760 de 3375 = 81,8 %.
    expect(items[0].textContent).toContain('Capital en la calle');
    expect(items[0].textContent).toContain('81,8%');
    expect(items[0].textContent).toContain(fmt.currency(2760));
  });

  it('cobrado y deuda se ven como una barra apilada, una parte por monto distinto de cero', () => {
    for (const pie of ['collected', 'debt']) {
      const bar = el(`lp-pie-${pie}`)!.querySelector('[data-cy="lp-stacked-bar"]');
      expect(bar).withContext(pie).not.toBeNull();
      expect(el(`lp-pie-${pie}`)!.querySelector('canvas')).withContext(pie).toBeNull();
    }
    const segments = el('lp-pie-debt')!.querySelectorAll('[data-cy="lp-stacked-segment"]');
    expect(segments.length).toBe(3);
    expect((segments[0] as HTMLElement).style.width).toBe('81.8%');
  });

  it('el interés de los préstamos activos se ve como barra de progreso de lo cobrado', () => {
    const meter = el('lp-pie-profit')!.querySelector('[data-cy="lp-meter"]') as HTMLElement;
    expect(meter).not.toBeNull();
    expect(meter.getAttribute('role')).toBe('progressbar');
    expect(meter.getAttribute('aria-valuenow')).toBe('40.1');
    expect(el('lp-pie-profit')!.textContent).toContain('40,1% cobrado');
  });

  it('el atraso se ve como barras en orden de tramo, medidas contra el tramo más grande', () => {
    const rows = Array.from(
      el('lp-pie-aging')!.querySelectorAll('[data-cy="lp-legend-item"]'),
    ) as HTMLElement[];
    expect(rows.map((r) => r.querySelector('p')!.textContent!.trim())).toEqual([
      'Al día',
      '1 a 30 días',
      '31 a 60 días',
      '61 a 90 días',
      'Más de 90 días',
    ]);
    const fills = el('lp-pie-aging')!.querySelectorAll('[data-cy="lp-bar-fill"]');
    // Al día (2000) es el más grande: llena la barra; 1 a 30 (260) llega al 13 %.
    expect((fills[0] as HTMLElement).style.width).toBe('100%');
    expect((fills[1] as HTMLElement).style.width).toBe('13%');
    expect(el('lp-pie-aging')!.querySelector('canvas')).toBeNull();
  });

  it('elegir "Año" pide el año completo, agrupado por mes', () => {
    el('lp-granularity-year')!.click();
    fixture.detectChanges();
    expect(lastCall()).toEqual([{ dateFrom: '2026-01-01', dateTo: '2026-12-31' }, 'month']);
    expect(el('lp-period-label')?.textContent).toContain('2026');
  });

  it('"Día" y "Semana" agrupan por día', () => {
    el('lp-granularity-day')!.click();
    expect(lastCall()).toEqual([{ dateFrom: '2026-12-12', dateTo: '2026-12-12' }, 'day']);
    el('lp-granularity-week')!.click();
    expect(lastCall()).toEqual([{ dateFrom: '2026-12-07', dateTo: '2026-12-13' }, 'day']);
  });

  it('las flechas recorren los períodos y "Hoy" vuelve al actual', () => {
    el('lp-prev')!.click();
    expect(lastCall()[0]).toEqual({ dateFrom: '2026-11-01', dateTo: '2026-11-30' });
    el('lp-next')!.click();
    el('lp-next')!.click();
    expect(lastCall()[0]).toEqual({ dateFrom: '2027-01-01', dateTo: '2027-01-31' });
    el('lp-today')!.click();
    expect(lastCall()[0]).toEqual({ dateFrom: '2026-12-01', dateTo: '2026-12-31' });
  });

  it('lista la evolución del período, una fila por semana', () => {
    const rows = all('lp-series-row');
    expect(rows.length).toBe(2);
    expect(rows[1].textContent).toContain('Semana del 07/12');
    // Ganancia de la fila = interés + mora + renovaciones.
    expect(rows[1].textContent).toContain(fmt.currency(660));
  });

  it('sin movimientos en el período lo avisa en vez de mostrar tortas vacías', () => {
    service.getReport.and.returnValue(
      of({
        ...REPORT,
        period: {
          ...REPORT.period,
          collected: { capital: 0, interest: 0, penalty: 0, renewals: 0, total: 0 },
        },
        series: [],
      }),
    );
    component.goToday();
    fixture.detectChanges();
    expect(el('lp-pie-collected-empty')).not.toBeNull();
    expect(el('lp-series-empty')).not.toBeNull();
  });

  it('aclara que la ganancia de los activos es el interés pactado', () => {
    expect(el('lp-portfolio')?.textContent).toContain('interés pactado, sin mora ni renovaciones');
    const legend = el('lp-pie-profit')!.querySelectorAll('[data-cy="lp-legend-item"]');
    expect(legend[0].textContent).toContain('Interés cobrado');
    expect(legend[1].textContent).toContain('Interés por cobrar');
  });

  it('mientras carga otro período atenúa los números y avisa que se está actualizando', () => {
    const pending = new Subject<LoansProfitabilityReport>();
    service.getReport.and.returnValue(pending);

    el('lp-next')!.click();
    fixture.detectChanges();

    expect(el('lp-updating')).not.toBeNull();
    expect(el('lp-content')?.getAttribute('aria-busy')).toBe('true');
    expect(el('lp-content')?.classList).toContain('opacity-50');

    pending.next(REPORT);
    fixture.detectChanges();

    expect(el('lp-updating')).toBeNull();
    expect(el('lp-content')?.getAttribute('aria-busy')).toBe('false');
    expect(el('lp-content')?.classList).not.toContain('opacity-50');
  });

  it('si falla muestra el mensaje del back', () => {
    service.getReport.and.returnValue(
      throwError(() => ({ status: 400, message: 'date_from no puede ser posterior a date_to.' })),
    );
    component.goToday();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-error-state')?.textContent).toContain(
      'date_from no puede ser posterior a date_to.',
    );
  });

  it('si falla la consulta muestra el error', () => {
    service.getReport.and.returnValue(throwError(() => ({ status: 500, message: 'boom' })));
    component.goToday();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-error-state')).not.toBeNull();
  });
});
