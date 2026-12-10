import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { CashStatusService } from '../../admin/cash-register/cash-status.service';
import { DirectPaymentDialogComponent } from '../../seller/operations/credit-detail/direct-payment-dialog/direct-payment-dialog.component';
import { ScheduleVisitDialogComponent } from '../../seller/operations/credit-detail/schedule-visit-dialog/schedule-visit-dialog.component';
import { AttemptDialogComponent } from '../collection-sheet-detail/attempt-dialog/attempt-dialog.component';
import { PaymentDialogComponent } from '../collection-sheet-detail/payment-dialog/payment-dialog.component';
import { CollectionAttemptsService } from '../collection-attempts.service';
import { PaymentsService } from '../payments.service';
import { VisitCoverageNoticeComponent } from './visit-coverage-notice.component';

// #224 — el aviso de cobertura aparece debajo de la fecha de visita en los
// cuatro lugares donde se carga una próxima visita, con la cuota y la fecha.
describe('Aviso de cobertura en los diálogos de visita (#224)', () => {
  const DATE = '2026-12-15';

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        MessageService,
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: CollectionAttemptsService,
          useValue: {
            getVisitCoverage: () =>
              of({
                visitDate: DATE,
                overdueInstallments: 0,
                creditsCount: 0,
              }),
          },
        },
        { provide: PaymentsService, useValue: jasmine.createSpyObj('PaymentsService', ['create']) },
        {
          provide: CashStatusService,
          useValue: { checkAction: () => of(null), resolve: () => of('OPEN') },
        },
      ],
    });
  });

  function render<T>(type: Type<T>, setup: (c: T) => void): ComponentFixture<T> {
    const fixture = TestBed.createComponent(type);
    setup(fixture.componentInstance);
    fixture.detectChanges();
    return fixture;
  }

  function notice<T>(fixture: ComponentFixture<T>): VisitCoverageNoticeComponent | null {
    const el = fixture.debugElement.query(By.directive(VisitCoverageNoticeComponent));
    return el ? (el.componentInstance as VisitCoverageNoticeComponent) : null;
  }

  it('Programar visita (detalle del crédito)', () => {
    const fixture = render(ScheduleVisitDialogComponent, (c) => {
      c.visible = true;
      c.installment = {
        id: 'inst-1',
        installmentNumber: 3,
        dueDate: '2026-12-20',
        amountDue: 1000,
        amountPaid: 0,
      } as never;
      c.visitDate = DATE;
    });

    expect(notice(fixture)?.installmentId).toBe('inst-1');
    expect(notice(fixture)?.visitDate).toBe(DATE);
  });

  it('No pagó (planilla del cobrador), sin el texto fijo repetido', () => {
    const fixture = render(AttemptDialogComponent, (c) => {
      c.visible = true;
      c.attemptType = 'NO_PAYMENT';
      c.item = { installmentId: 'inst-1', installmentNumber: 1, customerName: 'Cliente' } as never;
      c.attemptNextVisitDate = DATE;
    });

    expect(notice(fixture)?.installmentId).toBe('inst-1');
    expect(notice(fixture)?.visitDate).toBe(DATE);
    // Un solo texto: el aviso reemplaza a "Esta fecha aplica a todas las cuotas vencidas".
    expect(
      fixture.nativeElement.querySelector('[data-cy="attempt-visit-customer-info"]'),
    ).toBeNull();
  });

  it('No encontrado no muestra el aviso (la visita es mañana, automática)', () => {
    const fixture = render(AttemptDialogComponent, (c) => {
      c.visible = true;
      c.attemptType = 'NOT_FOUND';
      c.item = { installmentId: 'inst-1', installmentNumber: 1, customerName: 'Cliente' } as never;
    });

    expect(notice(fixture)).toBeNull();
  });

  it('cobro parcial (planilla del cobrador)', () => {
    const fixture = render(PaymentDialogComponent, (c) => {
      c.visible = true;
      c.item = {
        installmentId: 'inst-1',
        installmentNumber: 1,
        customerName: 'Cliente',
        amountDue: 1000,
        amountPaid: 0,
        pendingAmount: 0,
        creditPendingBalance: 1000,
      } as never;
      spyOn(c, 'isPartialPayment').and.returnValue(true);
      c.paymentNextVisitDate = DATE;
    });

    expect(notice(fixture)?.installmentId).toBe('inst-1');
    expect(notice(fixture)?.visitDate).toBe(DATE);
  });

  it('pre-carga parcial (detalle del crédito)', () => {
    const fixture = render(DirectPaymentDialogComponent, (c) => {
      c.visible = true;
      c.installment = {
        id: 'inst-1',
        installmentNumber: 1,
        dueDate: '2026-12-01',
        amountDue: 1000,
        amountPaid: 0,
        penaltyAmount: 0,
        pendingPrecargaAmount: 0,
      } as never;
      c.registerMode = 'PRE_CARGA';
      Object.defineProperty(c, 'isPartial', { get: () => true });
      c.nextVisitDate = DATE;
    });

    expect(notice(fixture)?.installmentId).toBe('inst-1');
    expect(notice(fixture)?.visitDate).toBe(DATE);
  });
});
