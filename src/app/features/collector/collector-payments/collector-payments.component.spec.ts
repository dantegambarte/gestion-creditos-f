import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { Payment } from '../models/payment.model';
import { PaymentsService } from '../payments.service';
import { CollectorPaymentsComponent } from './collector-payments.component';

const payment = (overrides: Partial<Payment> = {}): Payment => ({
  id: 'pay-1',
  installmentId: 'inst-1',
  amountReceived: 340000,
  paymentMethod: 'CASH',
  amountCash: 340000,
  amountTransfer: 0,
  transferReference: null,
  status: 'PENDING',
  rejectionReason: null,
  notes: null,
  createdAt: '2026-12-06T10:00:00Z',
  approvedAt: null,
  approvedBy: null,
  collectorId: 'u-col',
  installmentNumber: 1,
  amountDue: 34000,
  dueDate: '2026-12-06',
  creditId: 'cr-1',
  creditType: 'LOAN',
  customerName: 'Juan Pérez',
  customerDni: '30111222',
  collectorName: 'Cobrador',
  isReversal: false,
  adminDirect: false,
  parentPaymentId: null,
  reversalPaymentId: null,
  concepto: 'Cobro de cuota',
  ...overrides,
});

describe('CollectorPaymentsComponent — anular pre-carga (#204)', () => {
  let fixture: ComponentFixture<CollectorPaymentsComponent>;
  let component: CollectorPaymentsComponent;
  let paymentsSpy: jasmine.SpyObj<PaymentsService>;
  let messages: MessageService;

  beforeEach(async () => {
    paymentsSpy = jasmine.createSpyObj<PaymentsService>('PaymentsService', ['list', 'cancel']);
    paymentsSpy.list.and.returnValue(
      of([payment(), payment({ id: 'pay-2', status: 'APPROVED', approvedBy: 'u-admin' })]),
    );
    paymentsSpy.cancel.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [CollectorPaymentsComponent],
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: PaymentsService, useValue: paymentsSpy },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CollectorPaymentsComponent);
    component = fixture.componentInstance;
    messages = TestBed.inject(MessageService);
    fixture.detectChanges();
  });

  it('muestra "Anular" solo en los cobros pendientes', () => {
    const buttons = fixture.nativeElement.querySelectorAll(
      '[data-cy="collector-payments-table"] [data-cy="collector-payment-cancel"]',
    );
    expect(buttons.length).toBe(1);
  });

  it('confirmar anula con el motivo escrito, avisa y recarga la lista', () => {
    spyOn(messages, 'add');
    component.openCancel(component.payments[0]);
    component.cancelReason = 'Puse un cero de más';

    component.confirmCancel();

    expect(paymentsSpy.cancel).toHaveBeenCalledWith('pay-1', 'Puse un cero de más');
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
    expect(paymentsSpy.list).toHaveBeenCalledTimes(2);
    expect(component.cancelTarget).toBeNull();
  });

  it('si el back rechaza (ya aprobado), muestra el error y recarga', () => {
    spyOn(messages, 'add');
    paymentsSpy.cancel.and.returnValue(
      throwError(() => ({
        status: 409,
        message: 'Solo se pueden rechazar cobros en estado PENDIENTE.',
      })),
    );
    component.openCancel(component.payments[0]);

    component.confirmCancel();

    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    expect(paymentsSpy.list).toHaveBeenCalledTimes(2);
    expect(component.cancelTarget).toBeNull();
  });

  it('un cobro anulado por el cobrador se muestra como "Anulado"', () => {
    const cancelled = payment({ status: 'REJECTED', approvedBy: 'u-col' });
    const rejected = payment({ status: 'REJECTED', approvedBy: 'u-admin' });

    expect(component.paymentStatusLabel(cancelled)).toBe('Anulado');
    expect(component.paymentStatusLabel(rejected)).toBe('Rechazado');
  });
});
