import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { CashRegisterService } from '../cash-register.service';
import { CashSessionFundingDialogComponent } from './cash-session-funding-dialog.component';

describe('CashSessionFundingDialogComponent (back #128)', () => {
  let fixture: ComponentFixture<CashSessionFundingDialogComponent>;
  let component: CashSessionFundingDialogComponent;
  let service: jasmine.SpyObj<CashRegisterService>;

  const balance = {
    id: 'gen',
    name: 'Caja General',
    type: 'GENERAL_CASH',
    current_balance: 6000,
    cash_balance: 5000,
    transfer_balance: 1000,
  };
  const income = {
    id: 'inc-1',
    cashSessionId: 'cs-1',
    amount: 3000,
    paymentMethod: 'CASH' as const,
    description: 'Fondeo desde Caja General',
    receiptReference: null,
    createdBy: 'admin',
    createdAt: '2026-11-30T10:00:00Z',
  };

  function open(sessionId: string | null = 'cs-1'): void {
    component.sessionId = sessionId;
    component.visible = true;
    component.ngOnChanges({
      visible: {
        currentValue: true,
        previousValue: false,
        firstChange: false,
        isFirstChange: () => false,
      },
    });
  }

  beforeEach(() => {
    service = jasmine.createSpyObj<CashRegisterService>('CashRegisterService', [
      'getGeneralCashBalance',
      'getActiveSession',
      'fundSession',
    ]);
    service.getGeneralCashBalance.and.returnValue(of(balance));

    TestBed.configureTestingModule({
      imports: [CashSessionFundingDialogComponent, NoopAnimationsModule],
      providers: [{ provide: CashRegisterService, useValue: service }, MessageService],
    });
    fixture = TestBed.createComponent(CashSessionFundingDialogComponent);
    component = fixture.componentInstance;
  });

  it('al abrir carga el saldo de Caja General por medio', () => {
    open();
    expect(component.available).toEqual({ CASH: 5000, TRANSFER: 1000 });
    expect(component.targetSessionId).toBe('cs-1');
    expect(service.getActiveSession).not.toHaveBeenCalled();
  });

  it('sin sessionId usa la caja activa de la jornada', () => {
    service.getActiveSession.and.returnValue(of({ id: 'cs-activa' } as never));
    open(null);
    expect(component.targetSessionId).toBe('cs-activa');
  });

  it('sin caja activa avisa y no deja enviar', () => {
    service.getActiveSession.and.returnValue(of(null));
    open(null);
    component.amount = 100;
    expect(component.errorMessage).toContain('No hay caja abierta');
    expect(component.canSubmit()).toBeFalse();
  });

  it('al reabrir, si falla la carga no deja enviar con la caja y el saldo de antes', () => {
    open();
    component.amount = 100;
    expect(component.canSubmit()).toBeTrue();
    service.getGeneralCashBalance.and.returnValue(throwError(() => ({ message: 'boom' })));
    open();
    component.amount = 100;
    expect(component.available).toBeNull();
    expect(component.targetSessionId).toBeNull();
    expect(component.canSubmit()).toBeFalse();
  });

  it('no deja enviar un monto mayor al saldo del medio elegido', () => {
    open();
    component.selectMethod('TRANSFER');
    component.amount = 1500;
    expect(component.exceedsAvailable).toBeTrue();
    expect(component.canSubmit()).toBeFalse();
    component.selectMethod('CASH');
    expect(component.canSubmit()).toBeTrue();
  });

  it('envía monto, medio, notas y clave de idempotencia; al terminar emite y cierra', () => {
    service.fundSession.and.returnValue(of(income));
    const funded = spyOn(component.funded, 'emit');
    const visible = spyOn(component.visibleChange, 'emit');
    open();
    component.amount = 3000;
    component.notes = '  para préstamos ';

    component.submit();

    const [sessionId, payload] = service.fundSession.calls.mostRecent().args;
    expect(sessionId).toBe('cs-1');
    expect(payload).toEqual(
      jasmine.objectContaining({ amount: 3000, paymentMethod: 'CASH', notes: 'para préstamos' }),
    );
    expect(payload.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(funded).toHaveBeenCalledWith(income);
    expect(visible).toHaveBeenCalledWith(false);
  });

  it('409 INSUFFICIENT_CASH: muestra el error sin cerrar y relee el saldo', () => {
    service.fundSession.and.returnValue(
      throwError(() => ({
        status: 409,
        code: 'INSUFFICIENT_CASH',
        message: 'Caja General: Saldo insuficiente en efectivo.',
      })),
    );
    const visible = spyOn(component.visibleChange, 'emit');
    open();
    component.amount = 3000;

    component.submit();

    expect(component.errorMessage).toContain('Saldo insuficiente');
    expect(visible).not.toHaveBeenCalled();
    expect(service.getGeneralCashBalance).toHaveBeenCalledTimes(2);
  });
});
