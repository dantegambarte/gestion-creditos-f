import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';

import { PaymentsService } from '../../../../collector/payments.service';
import { CreditDetail } from '../../../models/credit.model';
import { CreditSchedulePanelComponent } from './credit-schedule-panel.component';
import { CashStatusService } from '../../../../admin/cash-register/cash-status.service';

describe('CreditSchedulePanelComponent', () => {
  let fixture: ComponentFixture<CreditSchedulePanelComponent>;
  let component: CreditSchedulePanelComponent;

  const credit: CreditDetail = {
    id: 'credit-1',
    type: 'LOAN',
    totalAmount: 30000,
    totalToReturn: 57000,
    installmentsCount: 1,
    paymentFrequency: 'MONTHLY',
    interestRate: 0.89,
    effectiveRate: 0.89,
    status: 'ACTIVE',
    createdAt: '2026-07-07T00:00:00.000Z',
    approvedAt: '2026-07-07T00:00:00.000Z',
    customerId: 'customer-1',
    customerName: 'Cliente Demo',
    customerDni: '12345678',
    createdById: 'seller-1',
    createdByName: 'Vendedor Demo',
    collectorName: 'Cobrador Demo',
    rejectionReason: null,
    notes: null,
    approvedBy: 'Admin Demo',
    customerPhone: null,
    installments: [
      {
        id: 'installment-1',
        installmentNumber: 1,
        dueDate: '2026-08-07',
        amountDue: 57000,
        amountPaid: 0,
        penaltyAmount: 0,
        status: 'PENDING',
        paidAt: null,
        generationType: null,
        paidMethod: null,
        paidByName: null,
        nextVisitDate: null,
        nextVisitScheduledByName: null,
        pendingPrecargaAmount: 0,
      },
    ],
    downPayment: 0,
    financedAmount: 30000,
    downPaymentMethod: null,
    downPaymentTransferReference: null,
    prepaidInstallments: 0,
    prepaidInstallmentsMethod: null,
    prepaidInstallmentsCash: 0,
    prepaidInstallmentsTransfer: 0,
    prepaidInstallmentsTransferReference: null,
    disbursementMethod: 'CASH',
    disbursementCash: 0,
    disbursementTransfer: 0,
    disbursementTransferReference: null,
    settledAt: null,
    settlementAmount: null,
    settlementType: null,
    refinancedFromCreditId: null,
    refinancingChain: null,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CreditSchedulePanelComponent, NoopAnimationsModule],
      providers: [
        {
          provide: CashStatusService,
          useValue: { checkAction: () => of(null), resolve: () => of('OPEN') },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        MessageService,
        { provide: PaymentsService, useValue: { listByCredit: () => of([]) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CreditSchedulePanelComponent);
    component = fixture.componentInstance;
    component.credit = credit;
    component.canActOnInstallments = true;
    component.canScheduleVisits = true;
    fixture.detectChanges();
  });

  it('muestra el botón calendario en la card mobile de una cuota programable', () => {
    const scheduleButtons: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll(
      '[data-cy="installment-schedule-visit"]',
    );

    expect(scheduleButtons.length).toBeGreaterThan(0);
  });

  it('muestra acciones mobile con texto para distinguir cobro y visita', () => {
    const mobileCard: HTMLElement = fixture.nativeElement.querySelector(
      '[data-cy="credit-schedule-mobile-card"]',
    );
    const text = mobileCard.textContent ?? '';

    expect(text).toContain('Cobrar');
    expect(text).toContain('Visita');
  });

  it('abre el diálogo de programación desde la acción mobile', () => {
    const mobileCard: HTMLElement = fixture.nativeElement.querySelector(
      '[data-cy="credit-schedule-mobile-card"]',
    );
    const scheduleButton: HTMLElement = mobileCard.querySelector(
      '[data-cy="installment-schedule-visit"]',
    )!;

    scheduleButton.click();
    fixture.detectChanges();

    expect(component.showScheduleVisitDialog).toBeTrue();
    expect(component.scheduleVisitInstallment?.id).toBe('installment-1');
  });

  it('rol vendedor: ve "Programar visita" pero no las acciones admin (cobro/mora)', () => {
    // Vendedor/mixto: puede agendar visitas pero el crédito es solo lectura para él.
    component.canActOnInstallments = false;
    component.canScheduleVisits = true;
    fixture.detectChanges();

    const mobileCard: HTMLElement = fixture.nativeElement.querySelector(
      '[data-cy="credit-schedule-mobile-card"]',
    );
    const text = mobileCard.textContent ?? '';

    expect(mobileCard.querySelector('[data-cy="installment-schedule-visit"]')).toBeTruthy();
    expect(text).toContain('Visita');
    expect(text).not.toContain('Cobrar');
    expect(mobileCard.querySelector('[data-cy="installment-direct-payment"]')).toBeNull();
  });

  describe('visita con pre-carga pendiente (#222)', () => {
    type Inst = CreditDetail['installments'][number];

    /** Renderiza el crédito con una sola cuota modificada. */
    const withInstallment = (overrides: Partial<Inst>) => {
      component.credit = {
        ...credit,
        installments: [{ ...credit.installments[0], ...overrides }],
      };
      fixture.detectChanges();
    };
    /** Renderiza la cuota con pre-cargas pendientes por `amount` (el saldo es 57000). */
    const withPrecarga = (amount: number) => withInstallment({ pendingPrecargaAmount: amount });

    /** Botones "Programar visita" de la tabla y de la card mobile. */
    const listButtons = (): number =>
      fixture.nativeElement.querySelectorAll('[data-cy="installment-schedule-visit"]').length;

    /** Abre el detalle de la cuota y devuelve su botón "Programar visita". */
    const detailButton = (): HTMLElement | null => {
      component.selectInstallment(component.credit!.installments[0]);
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('[data-cy="installment-detail-schedule-visit"]');
    };

    it('no la ofrece en la tabla, la card ni el detalle si la pre-carga cubre todo el saldo', () => {
      withPrecarga(57000);

      expect(component.canScheduleVisit(component.credit!.installments[0])).toBeFalse();
      expect(listButtons()).toBe(0);
      expect(detailButton()).toBeNull();
    });

    it('la ofrece en la tabla, la card y el detalle con una pre-carga parcial', () => {
      withPrecarga(10000);

      expect(component.canScheduleVisit(component.credit!.installments[0])).toBeTrue();
      expect(listButtons()).toBe(2);
      expect(detailButton()).toBeTruthy();
    });

    it('la ofrece de nuevo cuando la pre-carga ya no está pendiente', () => {
      withPrecarga(0);

      expect(listButtons()).toBe(2);
      expect(detailButton()).toBeTruthy();
    });

    it('PARTIAL con pago previo y pre-carga igual a lo que falta: no la ofrece', () => {
      withInstallment({ status: 'PARTIAL', amountPaid: 20000, pendingPrecargaAmount: 37000 });

      expect(listButtons()).toBe(0);
      expect(detailButton()).toBeNull();
    });

    it('OVERDUE con pre-carga que cubre el saldo (mora incluida en amountDue): no la ofrece', () => {
      withInstallment({
        status: 'OVERDUE',
        amountDue: 59850,
        penaltyAmount: 2850,
        pendingPrecargaAmount: 59850,
      });

      expect(listButtons()).toBe(0);
      expect(detailButton()).toBeNull();
    });

    it('PAID con pre-carga: no la ofrece', () => {
      withInstallment({ status: 'PAID', amountPaid: 57000, pendingPrecargaAmount: 1000 });

      expect(listButtons()).toBe(0);
      expect(detailButton()).toBeNull();
    });

    it('compara en centavos: un resto de décimas de centavo no deja el botón visible', () => {
      withInstallment({ amountDue: 57000.004, pendingPrecargaAmount: 57000 });

      expect(component.canScheduleVisit(component.credit!.installments[0])).toBeFalse();
      expect(component.canPreload(component.credit!.installments[0])).toBeFalse();
    });
  });

  describe('cobro como precarga (vendedor-cobrador, #195)', () => {
    beforeEach(() => {
      component.canActOnInstallments = false;
      component.canScheduleVisits = true;
      component.canPreloadPayments = true;
      component.owedAmount = 57000;
      fixture.detectChanges();
    });

    it('muestra "Cobrar" como precarga y no el cobro directo del admin', () => {
      const mobileCard: HTMLElement = fixture.nativeElement.querySelector(
        '[data-cy="credit-schedule-mobile-card"]',
      );

      expect(mobileCard.querySelector('[data-cy="installment-preload-payment"]')).toBeTruthy();
      expect(mobileCard.querySelector('[data-cy="installment-direct-payment"]')).toBeNull();
      expect(mobileCard.textContent ?? '').toContain('Cobrar');
    });

    it('abre el diálogo de precarga con la cuota y el saldo del crédito como tope', () => {
      const button: HTMLElement = fixture.nativeElement.querySelector(
        '[data-cy="credit-schedule-mobile-card"] [data-cy="installment-preload-payment"]',
      );

      button.click();
      fixture.detectChanges();

      expect(component.showPreloadDialog).toBeTrue();
      expect(component.preloadItem?.installmentId).toBe('installment-1');
      expect(component.preloadItem?.customerName).toBe('Cliente Demo');
      expect(component.preloadItem?.collectionReference).toBe('Cuota 1 de 1');
      expect(component.preloadItem?.live?.creditPendingBalance).toBe(57000);
    });

    it('no ofrece cobrar una cuota pagada', () => {
      component.credit = {
        ...credit,
        installments: [{ ...credit.installments[0], status: 'PAID', amountPaid: 57000 }],
      };
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-cy="installment-preload-payment"]'),
      ).toBeNull();
    });

    it('sin el permiso no aparece el botón', () => {
      component.canPreloadPayments = false;
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-cy="installment-preload-payment"]'),
      ).toBeNull();
    });

    it('al registrar la precarga avisa con el toast y pide recargar el crédito', () => {
      const msg = TestBed.inject(MessageService);
      spyOn(msg, 'add');
      const reload = spyOn(component.reloadNeeded, 'emit');
      const toast = { severity: 'success' as const, summary: 'Pre-carga', detail: 'ok' };

      component.onPreloaded({ itemId: 'installment-1', toast });

      expect(msg.add).toHaveBeenCalledWith(toast);
      expect(reload).toHaveBeenCalled();
    });

    it('el tope del excedente descuenta las precargas pendientes del crédito', () => {
      const base = credit.installments[0];
      component.credit = {
        ...credit,
        installmentsCount: 2,
        installments: [
          { ...base, amountDue: 28500, pendingPrecargaAmount: 10000 },
          { ...base, id: 'installment-2', installmentNumber: 2, amountDue: 28500 },
        ],
      };

      component.openPreloadDialog(component.credit.installments[1]);

      expect(component.preloadItem?.live?.creditPendingBalance).toBe(47000);
    });
  });

  describe('cuota con precarga pendiente de aprobación', () => {
    const withPending = (amount: number) => ({
      ...credit,
      installments: [{ ...credit.installments[0], pendingPrecargaAmount: amount }],
    });

    beforeEach(() => {
      component.canActOnInstallments = false;
      component.canPreloadPayments = true;
    });

    it('distingue la fila, la card y muestra el monto precargado', () => {
      component.credit = withPending(20000);
      fixture.detectChanges();

      const card: HTMLElement = fixture.nativeElement.querySelector(
        '[data-cy="credit-schedule-mobile-card"]',
      );
      const row: HTMLElement = fixture.nativeElement.querySelector(
        '[data-cy="credit-schedule-table"] tbody tr',
      );
      expect(card.classList).toContain('inst-precarga');
      expect(row.classList).toContain('inst-precarga');
      expect(
        card.querySelector('[data-cy="installment-pending-precarga"]')?.textContent ?? '',
      ).toContain('20.000');
    });

    it('sin precarga pendiente la fila queda como siempre', () => {
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-cy="installment-pending-precarga"]'),
      ).toBeNull();
      expect(fixture.nativeElement.querySelector('.inst-precarga')).toBeNull();
    });

    it('si la precarga ya cubre la cuota no ofrece volver a cobrarla', () => {
      component.credit = withPending(57000);
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-cy="installment-preload-payment"]'),
      ).toBeNull();
    });

    it('con una precarga parcial se puede seguir cobrando la cuota', () => {
      component.credit = withPending(20000);
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-cy="installment-preload-payment"]'),
      ).toBeTruthy();
    });
  });

  it('las pestañas filtran las cuotas por estado y un segundo click vuelve a todas', () => {
    const base = credit.installments[0];
    component.credit = {
      ...credit,
      installments: [
        { ...base, id: 'p1', status: 'PAID' },
        { ...base, id: 'p2', status: 'PENDING' },
        { ...base, id: 'p3', status: 'PARTIAL' },
        { ...base, id: 'p4', status: 'OVERDUE' },
      ],
    };

    expect(component.visibleInstallments.length).toBe(4);
    component.toggleTab('paid');
    expect(component.visibleInstallments.map((i) => i.id)).toEqual(['p1']);
    component.toggleTab('pending');
    expect(component.visibleInstallments.map((i) => i.id)).toEqual(['p2', 'p3']);
    component.toggleTab('overdue');
    expect(component.visibleInstallments.map((i) => i.id)).toEqual(['p4']);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[data-cy="credit-schedule-mobile-card"]').length,
    ).toBe(1);
    component.toggleTab('overdue');
    expect(component.visibleInstallments.length).toBe(4);
  });

  describe('franja de contexto: vendedor y montos (#234)', () => {
    /** Texto de un elemento con los espacios normalizados (el ARS usa espacio duro). */
    const textOf = (selector: string): string =>
      (fixture.nativeElement.querySelector(selector)?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim();

    it('repite el nombre solo debajo de lg, sin la etiqueta "Cliente:"', () => {
      const name: HTMLElement | null = fixture.nativeElement.querySelector(
        '[data-cy="credit-schedule-customer"]',
      );
      expect(name).not.toBeNull();
      expect(name!.textContent?.trim()).toBe('Cliente Demo');
      expect(name!.classList).toContain('lg:hidden');
      expect(name!.classList).toContain('break-words');
      expect(textOf('[data-cy="credit-schedule-context"]')).not.toContain('Cliente:');
    });

    it('sin nombre de cliente no reserva la fila', () => {
      component.credit = { ...credit, customerName: '' };
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-cy="credit-schedule-customer"]'),
      ).toBeNull();
    });

    it('sin cobros muestra "Pagado $ 0" en verde', () => {
      const paid: HTMLElement = fixture.nativeElement.querySelector(
        '[data-cy="credit-schedule-paid"]',
      );
      expect(textOf('[data-cy="credit-schedule-paid"]')).toBe('Pagado $ 0');
      expect(paid.getAttribute('style')).toContain('var(--ff-success)');
    });

    it('muestra el total pagado al lado de "Falta pagar"', () => {
      component.owedAmount = 150000;
      component.paidAmount = 45000;
      fixture.detectChanges();

      expect(textOf('[data-cy="credit-schedule-owed"]')).toBe('Falta pagar $ 150.000');
      expect(textOf('[data-cy="credit-schedule-paid"]')).toBe('Pagado $ 45.000');
    });
  });
});
