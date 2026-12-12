import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiHttpService } from '../../../core/http/api-http.service';
import { CashRegisterService } from './cash-register.service';

describe('CashRegisterService', () => {
  let service: CashRegisterService;
  let apiSpy: jasmine.SpyObj<ApiHttpService>;

  beforeEach(() => {
    apiSpy = jasmine.createSpyObj('ApiHttpService', ['get', 'post']);
    TestBed.configureTestingModule({
      providers: [CashRegisterService, { provide: ApiHttpService, useValue: apiSpy }],
    });
    service = TestBed.inject(CashRegisterService);
  });

  it('getSessionMovements mapea credit_id a creditId (null si falta)', (done) => {
    const base = {
      concepto: 'x',
      fecha_hora: '2026-11-29T10:00:00Z',
      responsable: 'A',
      monto: 40000,
      metodo_pago: 'EFECTIVO',
    };
    apiSpy.get.and.returnValue(
      of([
        { ...base, id: 'c1', tipo: 'EGRESO', credit_id: 'c1' },
        { ...base, id: 'e1', tipo: 'EGRESO' },
        { ...base, id: 'p1', tipo: 'INGRESO', credit_id: 'c2', payment_id: 'p1' },
      ]),
    );
    service.getSessionMovements('cs-1').subscribe((rows) => {
      expect(rows[0].creditId).toBe('c1');
      expect(rows[1].creditId).toBeNull();
      // #227: solo los cobros traen payment_id; el resto queda en null.
      expect(rows[0].paymentId).toBeNull();
      expect(rows[1].paymentId).toBeNull();
      expect(rows[2].paymentId).toBe('p1');
      expect(apiSpy.get).toHaveBeenCalledWith('cash-sessions/cs-1/movements');
      done();
    });
  });

  it('createManualIncome sends mixed split amounts without legacy payment_method', () => {
    apiSpy.post.and.returnValue(
      of({
        id: 'income-1',
        cash_session_id: 'session-1',
        amount: 5000,
        payment_method: 'MIXED',
        description: 'Ingreso mixto test',
        receipt_reference: 'MIX-INC-001',
        created_by: 'Admin',
        created_at: '2026-04-24T10:00:00Z',
      }),
    );

    service
      .createManualIncome('session-1', {
        amount: 5000,
        amountCash: 2000,
        amountTransfer: 3000,
        description: 'Ingreso mixto test',
        receiptReference: 'MIX-INC-001',
      })
      .subscribe(() => {});

    const [path, body] = apiSpy.post.calls.mostRecent().args;
    expect(path).toBe('cash-sessions/session-1/manual-incomes');
    expect((body as Record<string, unknown>)['amount']).toBe(5000);
    expect((body as Record<string, unknown>)['amount_cash']).toBe(2000);
    expect((body as Record<string, unknown>)['amount_transfer']).toBe(3000);
    expect((body as Record<string, unknown>)['payment_method']).toBeUndefined();
    expect((body as Record<string, unknown>)['receipt_reference']).toBe('MIX-INC-001');
  });

  it('createManualIncomeCompany resuelve la Caja General y posta el movimiento MANUAL_INCOME', () => {
    apiSpy.get.and.returnValue(
      of([
        {
          id: 'acc-general',
          name: 'Caja General',
          type: 'GENERAL_CASH',
          is_active: true,
          current_balance: 5000,
          created_at: '2026-06-15T00:00:00Z',
        },
      ]),
    );
    apiSpy.post.and.returnValue(of({}));

    service
      .createManualIncomeCompany({
        amount: 1200,
        description: 'Aporte de capital',
        receiptReference: 'REF-001',
      })
      .subscribe(() => {});

    const [path, body] = apiSpy.post.calls.mostRecent().args;
    expect(path).toBe('cash-accounts/acc-general/movements');
    expect((body as Record<string, unknown>)['movement_type']).toBe('MANUAL_INCOME');
    expect((body as Record<string, unknown>)['amount']).toBe(1200);
    expect((body as Record<string, unknown>)['description']).toBe(
      'Aporte de capital (Ref: REF-001)',
    );
  });

  it('createManualIncomeCompany envía el split efectivo/transferencia cuando se provee', () => {
    apiSpy.get.and.returnValue(
      of([
        {
          id: 'acc-general',
          name: 'Caja General',
          type: 'GENERAL_CASH',
          is_active: true,
          current_balance: 5000,
          created_at: '2026-06-15T00:00:00Z',
        },
      ]),
    );
    apiSpy.post.and.returnValue(of({}));

    service
      .createManualIncomeCompany({
        amount: 500,
        amountCash: 300,
        amountTransfer: 200,
        description: 'Ingreso mixto',
      })
      .subscribe(() => {});

    const [, body] = apiSpy.post.calls.mostRecent().args;
    expect((body as Record<string, unknown>)['amount_cash']).toBe(300);
    expect((body as Record<string, unknown>)['amount_transfer']).toBe(200);
  });

  it('createManualIncomeCompany falla si no existe Caja General activa', (done) => {
    apiSpy.get.and.returnValue(of([]));

    service.createManualIncomeCompany({ amount: 100, description: 'x' }).subscribe({
      error: (err) => {
        expect(err.status).toBe(409);
        done();
      },
    });
  });

  it('openSession envía solo opening_amount y observations (sin shift_label)', () => {
    apiSpy.post.and.returnValue(of({}));
    service.openSession({ opening_amount: 5000, observations: 'Inicio' }).subscribe();
    expect(apiSpy.post).toHaveBeenCalledWith('cash-sessions', {
      opening_amount: 5000,
      observations: 'Inicio',
    });
  });

  it('createConversion posta a cash-sessions/conversions sin register_date', () => {
    apiSpy.post.and.returnValue(of({}));
    service.createConversion({ criteria: 'DAILY', sourceMethod: 'CASH', amount: 100 }).subscribe();
    expect(apiSpy.post.calls.mostRecent().args[0]).toBe('cash-sessions/conversions');
    const body = apiSpy.post.calls.mostRecent().args[1] as Record<string, unknown>;
    expect(body).toEqual({ criteria: 'DAILY', source_method: 'CASH', amount: 100 });
  });
});
