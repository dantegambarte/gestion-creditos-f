import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { CashStatusService } from '../../../../admin/cash-register/cash-status.service';
import { PaymentCreateResult } from '../../../../collector/models/payment.model';
import { PaymentsService } from '../../../../collector/payments.service';
import { DirectPaymentDialogComponent } from './direct-payment-dialog.component';

describe('DirectPaymentDialogComponent', () => {
  let cashStatusSpy: jasmine.SpyObj<CashStatusService>;
  let msg: MessageService;

  beforeEach(() => {
    cashStatusSpy = jasmine.createSpyObj('CashStatusService', ['checkAction']);
    TestBed.configureTestingModule({
      imports: [DirectPaymentDialogComponent],
      providers: [
        MessageService,
        {
          provide: PaymentsService,
          useValue: jasmine.createSpyObj('PaymentsService', ['create']),
        },
        { provide: CashStatusService, useValue: cashStatusSpy },
      ],
    }).overrideComponent(DirectPaymentDialogComponent, {
      set: { template: '' },
    });
    msg = TestBed.inject(MessageService);
  });

  /** Crea el diálogo con formulario válido y el envío real espiado. */
  function create(): {
    c: DirectPaymentDialogComponent;
    processSpy: jasmine.Spy;
  } {
    const c = TestBed.createComponent(DirectPaymentDialogComponent).componentInstance;
    Object.defineProperty(c, 'formValid', { get: () => true });
    const processSpy = spyOn(c as never, 'processPayment');
    return { c, processSpy };
  }

  it('bloquea el cobro directo y avisa si falla la consulta de caja', () => {
    const addSpy = spyOn(msg, 'add');
    cashStatusSpy.checkAction.and.returnValue(
      of({
        severity: 'error',
        summary: 'Estado de caja desconocido',
        detail: 'x',
        life: 6000,
      }),
    );
    const { c, processSpy } = create();
    c.registerMode = 'DIRECT';

    c.confirm();

    expect(processSpy).not.toHaveBeenCalled();
    expect(c.processing).toBeFalse();
    expect(addSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ summary: 'Estado de caja desconocido' }),
    );
  });

  /** Crea el diálogo real (sin espiar formValid) con una cuota de 1000. */
  function createReal(): DirectPaymentDialogComponent {
    const c = TestBed.createComponent(DirectPaymentDialogComponent).componentInstance;
    c.installment = { id: 'i1', amountDue: 1000, amountPaid: 0 } as never;
    c.ngOnChanges();
    return c;
  }

  it('MIXED sin referencia de transferencia no es válido', () => {
    const c = createReal();
    c.method = 'MIXED';
    c.amountCash = 400;
    c.amountTransfer = 600;
    c.transferRef = '   ';
    expect(c.formValid).toBeFalse();
    c.transferRef = 'OP-123';
    expect(c.formValid).toBeTrue();
  });

  it('efectivo y transferencia simples siguen sin exigir referencia', () => {
    const c = createReal();
    c.method = 'CASH';
    expect(c.formValid).toBeTrue();
    c.method = 'TRANSFER';
    expect(c.formValid).toBeTrue();
  });

  it('el reintento de una pre-carga fallida reusa el client_request_id y un cobro nuevo usa otro', () => {
    const paymentsSpy = TestBed.inject(PaymentsService) as jasmine.SpyObj<PaymentsService>;
    paymentsSpy.create.and.returnValue(throwError(() => ({ status: 0, message: 'timeout' })));
    const c = createReal();
    c.confirm();
    c.confirm();
    const [first, second] = paymentsSpy.create.calls.allArgs().map((a) => a[0].clientRequestId);
    expect(first).toBeTruthy();
    expect(second).toBe(first);

    paymentsSpy.create.and.returnValue(
      of({ installmentId: 'i1' } as unknown as PaymentCreateResult),
    );
    c.confirm();
    c.ngOnChanges();
    c.confirm();
    const third = paymentsSpy.create.calls.mostRecent().args[0].clientRequestId;
    expect(third).not.toBe(first);
  });

  it('tras un timeout, editar notas o reabrir sobre la misma cuota conserva el client_request_id', () => {
    const paymentsSpy = TestBed.inject(PaymentsService) as jasmine.SpyObj<PaymentsService>;
    paymentsSpy.create.and.returnValue(throwError(() => ({ status: 504 })));
    const c = createReal();
    c.confirm();
    const first = paymentsSpy.create.calls.mostRecent().args[0].clientRequestId;

    c.notes = 'Pagó en la puerta';
    c.confirm();
    expect(paymentsSpy.create.calls.mostRecent().args[0].clientRequestId).toBe(first);

    // Otro input cambia (p. ej. creditPendingBalance) → ngOnChanges no debe rotar la clave.
    c.creditPendingBalance = 5000;
    c.ngOnChanges();
    c.confirm();
    expect(paymentsSpy.create.calls.mostRecent().args[0].clientRequestId).toBe(first);

    // Un diálogo nuevo para la misma cuota (cerrar y volver a abrir) también la conserva.
    const reopened = createReal();
    reopened.confirm();
    expect(paymentsSpy.create.calls.mostRecent().args[0].clientRequestId).toBe(first);
  });

  it('el cobro directo (admin-direct) no envía client_request_id: el backend no lo soporta', () => {
    const paymentsSpy = TestBed.inject(PaymentsService) as jasmine.SpyObj<PaymentsService>;
    (paymentsSpy as unknown as { adminDirect: jasmine.Spy }).adminDirect = jasmine
      .createSpy('adminDirect')
      .and.returnValue(of({}));
    const c = createReal();
    c.registerMode = 'DIRECT';
    (c as unknown as { processPayment: () => void }).processPayment();
    const args = (
      paymentsSpy as unknown as { adminDirect: jasmine.Spy }
    ).adminDirect.calls.mostRecent().args[0];
    expect('clientRequestId' in args).toBeFalse();
  });

  it('la pre-carga no consulta caja', () => {
    const { c, processSpy } = create();
    c.registerMode = 'PRE_CARGA';
    c.confirm();
    expect(cashStatusSpy.checkAction).not.toHaveBeenCalled();
    expect(processSpy).toHaveBeenCalled();
  });

  describe('reinicio del formulario (#148)', () => {
    /** Abre el diálogo sobre una cuota de 1000 y simula lo tipeado por el usuario. */
    function openAndType(): DirectPaymentDialogComponent {
      const c = TestBed.createComponent(DirectPaymentDialogComponent).componentInstance;
      c.installment = { id: 'i1', amountDue: 1000, amountPaid: 0 } as never;
      c.visible = true;
      c.ngOnChanges({
        installment: new SimpleChange(null, c.installment, true),
        visible: new SimpleChange(false, true, true),
      });
      c.amount = 400;
      c.registerMode = 'DIRECT';
      c.nextVisitDate = '2026-12-10';
      return c;
    }

    /** Verifica que el formulario quedó en los valores por defecto. */
    function expectDefaults(c: DirectPaymentDialogComponent, balance: number): void {
      expect(c.amount).toBe(balance);
      expect(c.registerMode).toBe('PRE_CARGA');
      expect(c.nextVisitDate).toBe('');
    }

    it('refrescar creditPendingBalance con el diálogo abierto conserva lo tipeado', () => {
      const c = openAndType();
      c.creditPendingBalance = 5000;
      c.ngOnChanges({ creditPendingBalance: new SimpleChange(0, 5000, false) });
      expect(c.amount).toBe(400);
      expect(c.registerMode).toBe('DIRECT');
      expect(c.nextVisitDate).toBe('2026-12-10');
    });

    it('cerrar no reinicia; abrir (visible false→true) reinicia a los valores por defecto', () => {
      const c = openAndType();
      c.ngOnChanges({ visible: new SimpleChange(true, false, false) });
      expect(c.amount).toBe(400);
      c.ngOnChanges({ visible: new SimpleChange(false, true, false) });
      expectDefaults(c, 1000);
    });

    it('cambiar a otra cuota reinicia con el saldo de la nueva cuota', () => {
      const c = openAndType();
      const prev = c.installment;
      c.installment = { id: 'i2', amountDue: 700, amountPaid: 200 } as never;
      c.ngOnChanges({ installment: new SimpleChange(prev, c.installment, false) });
      expectDefaults(c, 500);
    });
  });
});
