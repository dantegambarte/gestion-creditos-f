import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { CashRegisterComponent } from './cash-register.component';
import { CashRegisterService } from './cash-register.service';
import { CashStatusService } from './cash-status.service';
import { CashRegisterMovement, CashSessionManualIncome } from '../models/cash-register.model';
import { ExpenseCategoriesService } from '../expenses/expense-categories.service';
import { PaymentDetailDialogComponent } from '../payments/payment-detail-dialog/payment-detail-dialog.component';

describe('CashRegisterComponent', () => {
  let component: CashRegisterComponent;
  let fixture: ComponentFixture<CashRegisterComponent>;
  let cashRegisterServiceSpy: jasmine.SpyObj<CashRegisterService>;

  beforeEach(async () => {
    cashRegisterServiceSpy = jasmine.createSpyObj<CashRegisterService>('CashRegisterService', [
      'refreshJornadaState',
      'getGeneralCashBalance',
      'createConversion',
      'getSessionMovements',
      'getActiveSession',
      'getSessionSnapshot',
      'createManualIncome',
      'createManualIncomeCompany',
    ]);
    const activeSession = {
      id: 'sess-1',
      business_day_id: 'bd-1',
      owner_user_id: 'u-1',
      opened_at: '2026-06-15T00:00:00Z',
      opened_by: 'u-1',
      opening_amount: 0,
      status: 'OPEN' as const,
    };
    cashRegisterServiceSpy.getActiveSession.and.returnValue(of(activeSession));
    cashRegisterServiceSpy.getSessionMovements.and.returnValue(of([]));
    cashRegisterServiceSpy.getSessionSnapshot.and.returnValue(
      of({
        session_id: 'sess-1',
        status: 'OPEN',
        owner_user_id: 'u-1',
        opened_at: '2026-06-15T00:00:00Z',
        opening: { cash: 0, transfer: 0 },
        collections: {
          payments: { cash: 0, transfer: 0 },
          down_payments: { cash: 0, transfer: 0 },
          manual_incomes: { cash: 0, transfer: 0 },
        },
        outflows: {
          expenses: { cash: 0, transfer: 0 },
          commissions: { cash: 0, transfer: 0 },
          loans: { cash: 0, transfer: 0 },
        },
        conversions: { cash_delta: 0, transfer_delta: 0 },
        drops: { cash: 0, transfer: 0, items: [] },
        // disponible en la caja del día (lo que antes simulaba dashboard.cashAmount/transferAmount)
        expected: { cash: 1000, transfer: 500 },
      }),
    );
    cashRegisterServiceSpy.refreshJornadaState.and.returnValue(
      of({ businessDay: null, activeSession }),
    );
    cashRegisterServiceSpy.getGeneralCashBalance.and.returnValue(
      of({
        id: 'acc-general',
        name: 'Caja General',
        type: 'GENERAL_CASH',
        current_balance: 5000,
        cash_balance: 3500,
        transfer_balance: 1500,
      }),
    );

    const expenseCategoriesSpy = jasmine.createSpyObj<ExpenseCategoriesService>(
      'ExpenseCategoriesService',
      ['getAll'],
    );
    expenseCategoriesSpy.getAll.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [CashRegisterComponent],
      providers: [
        {
          provide: CashStatusService,
          useValue: { checkAction: () => of(null), resolve: () => of('OPEN') },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        // El toast de error (saldo no disponible) usa animaciones.
        provideNoopAnimations(),
        { provide: CashRegisterService, useValue: cashRegisterServiceSpy },
        { provide: ExpenseCategoriesService, useValue: expenseCategoriesSpy },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CashRegisterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('"Ver cobro" en los movimientos (#227)', () => {
    const movement = {
      concepto: 'Cobro de cuota',
      fechaHora: '2026-06-15T10:00:00Z',
      responsable: 'Admin',
      monto: 25000,
      metodoPago: 'EFECTIVO',
    };
    const payment = {
      ...movement,
      id: 'pay-1',
      tipo: 'INGRESO',
      creditId: 'cr-1',
      paymentId: 'pay-1',
    };
    const downPayment = {
      ...movement,
      id: 'dp-1',
      concepto: 'Anticipo / venta',
      tipo: 'INGRESO',
      creditId: 'cr-2',
      paymentId: null,
    };
    const first = (cy: string): HTMLElement | null =>
      fixture.nativeElement.querySelector(`[data-cy="${cy}"]`);
    const dialog = () =>
      fixture.debugElement.query(By.directive(PaymentDetailDialogComponent))
        .componentInstance as PaymentDetailDialogComponent;

    beforeEach(() => {
      component.movements.set([payment, downPayment] as CashRegisterMovement[]);
      fixture.detectChanges();
    });

    it('un cobro muestra "Ver cobro"; un anticipo sigue con "Ver operación"', () => {
      const all = (cy: string) =>
        Array.from(fixture.nativeElement.querySelectorAll(`[data-cy="${cy}"]`)) as HTMLElement[];
      expect(all('movement-payment-link').length).toBeGreaterThan(0);
      expect(
        all('movement-payment-link').every((b) => b.textContent?.trim() === 'Ver cobro'),
      ).toBeTrue();
      // Cada fila tiene un solo link: el anticipo no muestra "Ver cobro" ni el cobro "Ver operación".
      expect(
        all('movement-credit-link').every((b) => b.textContent?.trim() === 'Ver operación'),
      ).toBeTrue();
      expect(all('movement-credit-link').length).toBe(all('movement-payment-link').length);
    });

    it('"Ver cobro" abre el detalle del cobro sin salir de Caja', () => {
      const router = TestBed.inject(Router);
      spyOn(router, 'navigate');
      expect(dialog().visible).toBeFalse();

      first('movement-payment-link')!.click();
      fixture.detectChanges();

      expect(dialog().visible).toBeTrue();
      expect(dialog().paymentId).toBe('pay-1');
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('"Ver operación" de un anticipo sigue llevando al crédito', () => {
      const router = TestBed.inject(Router);
      spyOn(router, 'navigate');
      first('movement-credit-link')!.click();
      expect(router.navigate).toHaveBeenCalledWith(['/admin/operations', 'cr-2']);
    });

    it('al revertir el cobro desde el detalle, recarga la caja', () => {
      cashRegisterServiceSpy.refreshJornadaState.calls.reset();
      dialog().reloaded.emit();
      expect(cashRegisterServiceSpy.refreshJornadaState).toHaveBeenCalled();
    });

    it('cerrar el detalle lo oculta', () => {
      first('movement-payment-link')!.click();
      fixture.detectChanges();
      dialog().visibleChange.emit(false);
      fixture.detectChanges();
      expect(dialog().visible).toBeFalse();
    });
  });

  describe('conversión: selector de Origen (DAILY/COMPANY)', () => {
    it('openConversionDialog resetea criteria a DAILY y carga el saldo de Caja General', () => {
      component.openConversionDialog();

      expect(component.conversionCriteria()).toBe('DAILY');
      expect(component.generalCashBalance()).toBe(5000);
    });

    it('conversionSourceAvailable usa el disponible de la caja activa cuando criteria es DAILY', () => {
      component.openConversionDialog();
      component.conversionSourceMethod.set('CASH');

      expect(component.conversionSourceAvailable()).toBe(1000);
    });

    it('conversionSourceAvailable usa el saldo por medio del backend cuando criteria es COMPANY', () => {
      component.openConversionDialog();
      component.conversionCriteria.set('COMPANY');

      component.conversionSourceMethod.set('CASH');
      expect(component.conversionSourceAvailable()).toBe(3500);
      component.conversionSourceMethod.set('TRANSFER');
      expect(component.conversionSourceAvailable()).toBe(1500);
    });

    it('conversionSourceAvailable COMPANY es 0 si el saldo por medio es desconocido', () => {
      cashRegisterServiceSpy.getGeneralCashBalance.and.returnValue(
        throwError(() => new Error('boom')),
      );
      component.openConversionDialog();
      component.conversionCriteria.set('COMPANY');

      expect(component.generalCashByMethod()).toBeNull();
      expect(component.conversionSourceAvailable()).toBe(0);
    });

    it('conversionExceedsAvailable es true cuando el monto supera el disponible', () => {
      component.openConversionDialog();
      component.conversionSourceMethod.set('CASH');
      component.conversionAmount.set(1500);

      expect(component.conversionExceedsAvailable()).toBe(true);
    });

    it('conversionExceedsAvailable es false cuando el monto está dentro del disponible', () => {
      component.openConversionDialog();
      component.conversionSourceMethod.set('CASH');
      component.conversionAmount.set(500);

      expect(component.conversionExceedsAvailable()).toBe(false);
    });

    it('submitConversion envía el criteria seleccionado en el payload', () => {
      cashRegisterServiceSpy.createConversion.and.returnValue(
        of({
          id: 'conv-001',
          registerDate: '2026-06-15',
          criteria: 'COMPANY',
          sourceMethod: 'CASH',
          targetMethod: 'TRANSFER',
          amount: 100,
          notes: null,
          createdBy: 'admin-001',
          createdAt: '2026-06-15T00:00:00Z',
        }),
      );

      component.openConversionDialog();
      component.conversionCriteria.set('COMPANY');
      component.conversionAmount.set(100);

      component.submitConversion();

      expect(cashRegisterServiceSpy.createConversion).toHaveBeenCalledWith(
        jasmine.objectContaining({ criteria: 'COMPANY' }),
      );
      expect(cashRegisterServiceSpy.createConversion.calls.mostRecent().args[0]).not.toEqual(
        jasmine.objectContaining({ registerDate: jasmine.anything() }),
      );
    });
  });

  describe('operaciones a Caja General sin caja activa (jornada cerrada)', () => {
    it('openConversionDialog defaultea criteria a COMPANY cuando no hay caja activa', () => {
      component.activeSession.set(null);

      component.openConversionDialog();

      expect(component.conversionCriteria()).toBe('COMPANY');
    });

    it('openManualIncomeDialog defaultea criteria a COMPANY cuando no hay caja activa', () => {
      component.activeSession.set(null);

      component.openManualIncomeDialog();

      expect(component.manualIncomeCriteria()).toBe('COMPANY');
    });

    it('openManualIncomeDialog defaultea criteria a DAILY cuando hay caja activa', () => {
      component.openManualIncomeDialog();

      expect(component.manualIncomeCriteria()).toBe('DAILY');
    });

    it('submitManualIncome con criteria COMPANY no exige caja activa y llama createManualIncomeCompany', () => {
      cashRegisterServiceSpy.createManualIncomeCompany.and.returnValue(of({}));
      component.activeSession.set(null);

      component.openManualIncomeDialog();
      component.manualIncomeAmount.set(1000);
      component.manualIncomeDescription.set('Aporte de capital');

      component.submitManualIncome();

      expect(cashRegisterServiceSpy.createManualIncomeCompany).toHaveBeenCalledWith(
        jasmine.objectContaining({
          amount: 1000,
          description: 'Aporte de capital',
        }),
      );
      expect(cashRegisterServiceSpy.createManualIncome).not.toHaveBeenCalled();
    });

    it('submitManualIncome DAILY y COMPANY envían el mismo split por método', () => {
      cashRegisterServiceSpy.createManualIncome.and.returnValue(of({} as CashSessionManualIncome));
      cashRegisterServiceSpy.createManualIncomeCompany.and.returnValue(of({}));
      component.activeSession.set({ id: 'S1' } as never);

      component.openManualIncomeDialog();
      component.manualIncomeCriteria.set('DAILY');
      component.manualIncomeAmount.set(500);
      component.manualIncomePaymentMethod.set('TRANSFER');
      component.manualIncomeReference.set('REF-1');
      component.manualIncomeDescription.set('Ingreso día');
      component.submitManualIncome();

      component.openManualIncomeDialog();
      component.manualIncomeCriteria.set('COMPANY');
      component.manualIncomeAmount.set(500);
      component.manualIncomePaymentMethod.set('TRANSFER');
      component.manualIncomeReference.set('REF-1');
      component.manualIncomeDescription.set('Ingreso general');
      component.submitManualIncome();

      const split = jasmine.objectContaining({ amountCash: 0, amountTransfer: 500 });
      expect(cashRegisterServiceSpy.createManualIncome).toHaveBeenCalledWith('S1', split);
      expect(cashRegisterServiceSpy.createManualIncomeCompany).toHaveBeenCalledWith(split);
    });

    it('submitManualIncome con criteria DAILY y sin caja activa muestra error de validación', () => {
      component.activeSession.set(null);
      component.manualIncomeCriteria.set('DAILY');
      component.manualIncomeAmount.set(1000);
      component.manualIncomeDescription.set('Intento sin caja');

      component.submitManualIncome();

      expect(component.manualIncomeValidationError()).toBeTruthy();
      expect(cashRegisterServiceSpy.createManualIncome).not.toHaveBeenCalled();
      expect(cashRegisterServiceSpy.createManualIncomeCompany).not.toHaveBeenCalled();
    });
  });

  describe('desglose del día (#177)', () => {
    const snapshotWith = () => ({
      session_id: 'sess-1',
      status: 'OPEN' as const,
      owner_user_id: 'u-1',
      opened_at: '2026-06-15T00:00:00Z',
      opening: { cash: 100000, transfer: 0 },
      collections: {
        payments: { cash: 3000, transfer: 1500 },
        down_payments: { cash: 0, transfer: 0 },
        manual_incomes: { cash: 320000, transfer: 0 },
      },
      outflows: {
        expenses: { cash: 1200, transfer: 300 },
        commissions: { cash: 0, transfer: 0 },
        loans: { cash: 420000, transfer: 0 },
      },
      conversions: { cash_delta: -500, transfer_delta: 500 },
      drops: { cash: 1000, transfer: 0, items: [] },
      expected: { cash: 300, transfer: 1700 },
    });

    beforeEach(() => component.sessionSnapshot.set(snapshotWith()));

    it('Egresos del día incluye los préstamos desembolsados', () => {
      expect(component.dailyOutflowTotals()).toEqual({ cash: 421200, transfer: 300 });
    });

    it('expone los envíos a Caja General por separado', () => {
      expect(component.dailyDrops()).toEqual({ cash: 1000, transfer: 0 });
    });

    it('expone la apertura de la caja', () => {
      expect(component.dailyOpening()).toEqual({ cash: 100000, transfer: 0 });
    });

    /**
     * Suma de las filas del desglose con el signo que muestra la pantalla
     * (ingresos suman; egresos y envíos restan; conversiones van con su signo).
     */
    const signedRowsTotal = (m: 'cash' | 'transfer'): number =>
      component.dailyOpening()[m] +
      component.dailyCollectionTotals()[m] +
      component.dailyManualIncomes()[m] +
      component.dailyFundings()[m] -
      component.dailyOutflowTotals()[m] +
      component.dailyConversions()[m] -
      component.dailyDrops()[m];

    type Snap = ReturnType<typeof snapshotWith> & {
      collections: { fundings?: { cash: number; transfer: number } };
    };

    // #187: en vez de comparar contra un `expected` calculado a mano, sube en 1
    // cada rubro del snapshot y mira cuánto se mueve la suma de las filas. Así se
    // prueba que ningún rubro queda fuera del desglose y que cada uno entra con el
    // signo con que el back lo suma al esperado (cashSessions.calculations
    // computeAvailableCash / computeExpectedTransfer; el fondeo va dentro de los
    // ingresos manuales del back y el snapshot lo separa, #128).
    type Method = 'cash' | 'transfer';
    const bumps: Array<[string, (s: Snap, m: Method) => void, 1 | -1]> = [
      ['apertura', (s, m) => (s.opening[m] += 1), 1],
      ['cobros', (s, m) => (s.collections.payments[m] += 1), 1],
      ['enganches', (s, m) => (s.collections.down_payments[m] += 1), 1],
      ['ingresos manuales', (s, m) => (s.collections.manual_incomes[m] += 1), 1],
      [
        'fondeo desde Caja General',
        (s, m) => (s.collections.fundings = { cash: 0, transfer: 0, [m]: 1 }),
        1,
      ],
      ['gastos', (s, m) => (s.outflows.expenses[m] += 1), -1],
      ['comisiones', (s, m) => (s.outflows.commissions[m] += 1), -1],
      ['préstamos', (s, m) => (s.outflows.loans[m] += 1), -1],
      [
        'conversiones',
        (s, m) => (s.conversions[m === 'cash' ? 'cash_delta' : 'transfer_delta'] += 1),
        1,
      ],
      ['envíos a Caja General', (s, m) => (s.drops[m] += 1), -1],
    ];

    bumps.forEach(([label, bump, sign]) => {
      (['cash', 'transfer'] as const).forEach((m) => {
        it(`${label} (${m}): entra en el desglose y mueve la suma de las filas en ${sign > 0 ? '+' : ''}${sign}`, () => {
          const other: Method = m === 'cash' ? 'transfer' : 'cash';
          const before = { [m]: signedRowsTotal(m), [other]: signedRowsTotal(other) };
          const snap: Snap = snapshotWith();
          bump(snap, m);
          component.sessionSnapshot.set(snap);
          expect(signedRowsTotal(m) - before[m]).toBe(sign);
          expect(signedRowsTotal(other)).toBe(before[other]);
        });
      });
    });

    it('separa los ingresos manuales de los cobros y enganches (#183)', () => {
      component.sessionSnapshot.set({
        ...snapshotWith(),
        collections: {
          payments: { cash: 3000, transfer: 1500 },
          down_payments: { cash: 200, transfer: 0 },
          manual_incomes: { cash: 320000, transfer: 0 },
        },
      });
      expect(component.dailyCollectionTotals()).toEqual({ cash: 3200, transfer: 1500 });
      expect(component.dailyManualIncomes()).toEqual({ cash: 320000, transfer: 0 });
    });

    it('muestra los ingresos manuales en su propia fila del desglose (#183)', () => {
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      const cell = (row: string, method: 'cash' | 'transfer'): string =>
        el
          .querySelector(`[data-cy="${row}"] [data-cy="cash-breakdown-${method}"]`)
          ?.textContent?.replace(/\s+/g, ' ')
          .trim() ?? '';

      expect(el.querySelector('[data-cy="cash-breakdown-collections"]')?.textContent).toContain(
        'Cobros y enganches',
      );
      expect(cell('cash-breakdown-collections', 'cash')).toContain('3.000');
      expect(cell('cash-breakdown-collections', 'cash')).not.toContain('323.000');
      expect(el.querySelector('[data-cy="cash-breakdown-manual-incomes"]')?.textContent).toContain(
        'Ingresos manuales',
      );
      expect(cell('cash-breakdown-manual-incomes', 'cash')).toContain('320.000');
      expect(cell('cash-breakdown-mobile-manual-incomes', 'cash')).toContain('320.000');
      expect(el.querySelector('[data-cy="cash-breakdown-income"]')).toBeNull();
    });

    it('sin snapshot, apertura y envíos quedan en 0', () => {
      component.sessionSnapshot.set(null);
      expect(component.dailyOpening()).toEqual({ cash: 0, transfer: 0 });
      expect(component.dailyDrops()).toEqual({ cash: 0, transfer: 0 });
    });
  });

  describe('fondeo desde Caja General en el desglose (#180)', () => {
    beforeEach(() =>
      component.sessionSnapshot.set({
        session_id: 'sess-1',
        status: 'OPEN' as const,
        owner_user_id: 'u-1',
        opened_at: '2026-06-15T00:00:00Z',
        opening: { cash: 0, transfer: 0 },
        collections: {
          payments: { cash: 0, transfer: 0 },
          down_payments: { cash: 0, transfer: 0 },
          manual_incomes: { cash: 0, transfer: 800 },
          fundings: { cash: 40000, transfer: 0 },
        },
        outflows: {
          expenses: { cash: 0, transfer: 0 },
          commissions: { cash: 0, transfer: 0 },
          loans: { cash: 30000, transfer: 0 },
        },
        conversions: { cash_delta: 0, transfer_delta: 0 },
        drops: { cash: 0, transfer: 0, items: [] },
        expected: { cash: 10000, transfer: 800 },
      }),
    );

    it('expone el fondeo aparte de los ingresos', () => {
      expect(component.dailyFundings()).toEqual({ cash: 40000, transfer: 0 });
      expect(component.dailyManualIncomes()).toEqual({ cash: 0, transfer: 800 });
      expect(component.dailyCollectionTotals()).toEqual({ cash: 0, transfer: 0 });
    });

    it('sin fondeo en el snapshot, la fila queda en 0', () => {
      component.sessionSnapshot.set(null);
      expect(component.dailyFundings()).toEqual({ cash: 0, transfer: 0 });
    });
  });

  describe('badge de jornada post-medianoche', () => {
    afterEach(() => jasmine.clock().uninstall());

    /**
     * Fija el reloj a una hora local y carga una jornada activa con la fecha dada.
     * @param {Date} now - instante local simulado
     * @param {string} date - fecha YYYY-MM-DD de la jornada activa
     */
    function setNowAndBusinessDay(now: Date, date: string): void {
      jasmine.clock().install();
      jasmine.clock().mockDate(now);
      component.activeBusinessDay.set({ business_date: date } as never);
    }

    it('no marca post-medianoche la jornada de hoy a las 22:30 hora local', () => {
      // A las 22:30 en UTC-3, toISOString() ya devuelve el día siguiente.
      setNowAndBusinessDay(new Date(2026, 10, 26, 22, 30), '2026-11-26');
      expect(component.isPostMidnightJornada()).toBeFalse();
    });

    it('marca post-medianoche una jornada de ayer', () => {
      setNowAndBusinessDay(new Date(2026, 10, 27, 0, 30), '2026-11-26');
      expect(component.isPostMidnightJornada()).toBeTrue();
    });
  });
  describe('tarjeta Saldo Total Empresa: desglose efectivo/transferencia (#209)', () => {
    const companyCard = () => component.summaryCards().find((c) => c.kind === 'company');
    const el = (cy: string): HTMLElement | null =>
      fixture.nativeElement.querySelector(`[data-cy="${cy}"]`);

    it('la tarjeta de Caja General trae el desglose del backend y el total sin cambios', () => {
      expect(companyCard()?.value).toBe(5000);
      expect(companyCard()?.breakdown).toEqual({ cash: 3500, transfer: 1500 });
    });

    it('las tarjetas del día no traen desglose (ya son por medio)', () => {
      const others = component.summaryCards().filter((c) => c.kind !== 'company');
      expect(others.every((c) => c.breakdown === null)).toBeTrue();
    });

    it('muestra efectivo y transferencia debajo del total', () => {
      fixture.detectChanges();
      const cash = el('admin-cash-register-kpi-company-cash');
      const transfer = el('admin-cash-register-kpi-company-transfer');

      expect(cash?.textContent).toContain('Efectivo');
      expect(cash?.textContent).toContain(component.formatCurrency(3500));
      expect(transfer?.textContent).toContain('Transferencia');
      expect(transfer?.textContent).toContain(component.formatCurrency(1500));
    });

    it('si el saldo no se pudo cargar, no muestra el desglose', () => {
      cashRegisterServiceSpy.getGeneralCashBalance.and.returnValue(
        throwError(() => new Error('boom')),
      );
      component.loadGeneralCashBalance();
      fixture.detectChanges();

      expect(companyCard()?.breakdown).toBeNull();
      expect(el('admin-cash-register-kpi-company-cash')).toBeNull();
      expect(el('admin-cash-register-kpi-company-transfer')).toBeNull();
    });

    it('efectivo más transferencia da el total de la tarjeta', () => {
      const card = companyCard();
      expect((card?.breakdown?.cash ?? 0) + (card?.breakdown?.transfer ?? 0)).toBe(
        card?.value ?? NaN,
      );
    });

    it('si el saldo no se pudo cargar, el total muestra "—" y no $ 0', () => {
      cashRegisterServiceSpy.getGeneralCashBalance.and.returnValue(
        throwError(() => new Error('boom')),
      );
      component.loadGeneralCashBalance();
      fixture.detectChanges();

      expect(companyCard()?.value).toBeNull();
      const total = el('admin-cash-register-kpi-company')?.querySelector(
        '[data-cy="admin-cash-register-kpi-value"]',
      );
      expect(total?.textContent?.trim()).toBe('—');
    });
  });
});
