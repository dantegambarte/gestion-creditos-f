import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { jwtInterceptor } from '../../core/interceptors/jwt.interceptor';
import { isCancelledByCollector, Payment, PaymentRaw } from './models/payment.model';
import { PaymentsService } from './payments.service';

const BASE = environment.apiBaseUrl;

const mockPaymentRaw: PaymentRaw = {
  id: 'pay-1',
  installment_id: 'inst-1',
  amount_received: 500,
  payment_method: 'CASH',
  transfer_reference: null,
  status: 'PENDING',
  rejection_reason: null,
  notes: null,
  created_at: '2026-04-24T10:00:00Z',
  approved_at: null,
  approved_by: null,
  installment_number: 2,
  amount_due: 1000,
  due_date: '2026-04-30',
  credit_id: 'credit-1',
  credit_type: 'LOAN',
  customer_name: 'Juan Pérez',
  customer_dni: '12345678',
  collector_name: 'María G.',
  is_reversal: false,
  admin_direct: false,
  parent_payment_id: null,
  reversal_payment_id: null,
  concepto: 'Cobro de cuota',
};

describe('PaymentsService', () => {
  let service: PaymentsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        PaymentsService,
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(PaymentsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.removeItem(environment.tokenKey);
  });

  describe('list', () => {
    it('calls GET /payments without params when no filters', () => {
      service.list().subscribe();
      const req = httpMock.expectOne((r) => r.url === `${BASE}/payments`);
      expect(req.request.method).toBe('GET');
      req.flush({ ok: true, data: [mockPaymentRaw], message: '' });
    });

    it('sends installment_id as query param when filter provided', () => {
      service.list({ installmentId: 'inst-1' }).subscribe();
      const req = httpMock.expectOne(
        (r) => r.url === `${BASE}/payments` && r.params.get('installment_id') === 'inst-1',
      );
      expect(req.request.params.get('installment_id')).toBe('inst-1');
      req.flush({ ok: true, data: [mockPaymentRaw], message: '' });
    });

    it('envía created_from/created_to cuando se filtra por fecha de registro', () => {
      service.list({ createdFrom: '2026-11-25', createdTo: '2026-11-26' }).subscribe();
      const req = httpMock.expectOne((r) => r.url === `${BASE}/payments`);
      expect(req.request.params.get('created_from')).toBe('2026-11-25');
      expect(req.request.params.get('created_to')).toBe('2026-11-26');
      expect(req.request.params.has('date_from')).toBeFalse();
      req.flush({ ok: true, data: [mockPaymentRaw], message: '' });
    });

    it('maps snake_case to camelCase', () => {
      let result: any[] = [];
      service.list().subscribe((d) => (result = d));
      const req = httpMock.expectOne((r) => r.url === `${BASE}/payments`);
      req.flush({ ok: true, data: [mockPaymentRaw], message: '' });
      expect(result[0].installmentId).toBe('inst-1');
      expect(result[0].amountReceived).toBe(500);
      expect(result[0].customerName).toBe('Juan Pérez');
    });
  });

  describe('create', () => {
    it('envía client_request_id cuando el intento trae clave de idempotencia', () => {
      service
        .create({
          installmentId: 'inst-1',
          amountReceived: 500,
          paymentMethod: 'CASH',
          clientRequestId: '11111111-1111-4111-8111-111111111111',
        })
        .subscribe();
      const req = httpMock.expectOne(`${BASE}/payments`);
      expect(req.request.body.client_request_id).toBe('11111111-1111-4111-8111-111111111111');
      req.flush({ ok: true, data: { id: 'p', installment_id: 'inst-1' }, message: '' });
    });

    it('no envía client_request_id cuando no hay clave', () => {
      service
        .create({ installmentId: 'inst-1', amountReceived: 500, paymentMethod: 'CASH' })
        .subscribe();
      const req = httpMock.expectOne(`${BASE}/payments`);
      expect('client_request_id' in req.request.body).toBeFalse();
      req.flush({ ok: true, data: { id: 'p', installment_id: 'inst-1' }, message: '' });
    });

    it('maps warning field when present in response', () => {
      let result: any;
      service
        .create({
          installmentId: 'inst-1',
          amountReceived: 500,
          paymentMethod: 'CASH',
        })
        .subscribe((r) => (result = r));

      const req = httpMock.expectOne(`${BASE}/payments`);
      req.flush({
        ok: true,
        data: {
          id: 'pay-1',
          installment_id: 'inst-1',
          amount_received: 500,
          payment_method: 'CASH',
          status: 'PENDING',
          created_at: '2026-04-24T10:00:00Z',
          warning: 'El monto supera el 90% del saldo.',
        },
        message: '',
      });

      expect(result.warning).toBe('El monto supera el 90% del saldo.');
      expect(result.installmentId).toBe('inst-1');
    });

    it('warning is undefined when not in response', () => {
      let result: any;
      service
        .create({
          installmentId: 'inst-1',
          amountReceived: 500,
          paymentMethod: 'CASH',
        })
        .subscribe((r) => (result = r));

      const req = httpMock.expectOne(`${BASE}/payments`);
      req.flush({
        ok: true,
        data: {
          id: 'pay-1',
          installment_id: 'inst-1',
          amount_received: 500,
          payment_method: 'CASH',
          status: 'PENDING',
          created_at: '2026-04-24T10:00:00Z',
        },
        message: '',
      });

      expect(result.warning).toBeUndefined();
    });

    it('sends transfer_reference when payment_method is TRANSFER', () => {
      service
        .create({
          installmentId: 'inst-1',
          amountReceived: 500,
          paymentMethod: 'TRANSFER',
          transferReference: 'REF-ABC',
        })
        .subscribe();

      const req = httpMock.expectOne(`${BASE}/payments`);
      expect(req.request.body['payment_method']).toBe('TRANSFER');
      expect(req.request.body['transfer_reference']).toBe('REF-ABC');
      req.flush({
        ok: true,
        data: {
          id: 'pay-2',
          installment_id: 'inst-1',
          amount_received: 500,
          payment_method: 'TRANSFER',
          status: 'PENDING',
          created_at: '2026-04-24T10:00:00Z',
        },
        message: '',
      });
    });

    it('sends mixed split amounts without legacy amount_received/payment_method', () => {
      service
        .create({
          installmentId: 'inst-1',
          amountReceived: 500,
          paymentMethod: 'MIXED',
          amountCash: 200,
          amountTransfer: 300,
          transferReference: 'MIX-001',
        })
        .subscribe();

      const req = httpMock.expectOne(`${BASE}/payments`);
      expect(req.request.body['installment_id']).toBe('inst-1');
      expect(req.request.body['amount_cash']).toBe(200);
      expect(req.request.body['amount_transfer']).toBe(300);
      expect(req.request.body['amount_received']).toBeUndefined();
      expect(req.request.body['payment_method']).toBeUndefined();
      expect(req.request.body['transfer_reference']).toBe('MIX-001');
      req.flush({
        ok: true,
        data: {
          id: 'pay-3',
          installment_id: 'inst-1',
          amount_received: 500,
          amount_cash: 200,
          amount_transfer: 300,
          payment_method: 'MIXED',
          status: 'PENDING',
          created_at: '2026-04-24T10:00:00Z',
        },
        message: '',
      });
    });
  });

  describe('adminDirect', () => {
    it('sends mixed split amounts to admin-direct endpoint', () => {
      service
        .adminDirect({
          installmentId: 'inst-1',
          amountReceived: 500,
          paymentMethod: 'MIXED',
          amountCash: 125,
          amountTransfer: 375,
          transferReference: 'ADM-MIX-001',
        })
        .subscribe();

      const req = httpMock.expectOne(`${BASE}/payments/admin-direct`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body['installment_id']).toBe('inst-1');
      expect(req.request.body['amount_cash']).toBe(125);
      expect(req.request.body['amount_transfer']).toBe(375);
      expect(req.request.body['amount_received']).toBeUndefined();
      expect(req.request.body['payment_method']).toBeUndefined();
      expect(req.request.body['transfer_reference']).toBe('ADM-MIX-001');
      req.flush({
        ok: true,
        data: {
          ...mockPaymentRaw,
          amount_received: 500,
          amount_cash: 125,
          amount_transfer: 375,
          payment_method: 'MIXED',
          status: 'APPROVED',
          amount_paid: 500,
          penalty_amount: 0,
          customer_id: 'cust-1',
          collector_id: 'coll-1',
        },
        message: '',
      });
    });
  });

  describe('approve', () => {
    it('sends PATCH and maps PaymentDetail', () => {
      let result: any;
      service.approve('pay-1').subscribe((d) => (result = d));
      const req = httpMock.expectOne(`${BASE}/payments/pay-1/approve`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toBeNull();
      req.flush({
        ok: true,
        data: {
          ...mockPaymentRaw,
          amount_paid: 500,
          penalty_amount: 0,
          customer_id: 'cust-1',
          collector_id: 'coll-1',
        },
        message: '',
      });
      expect(result.amountPaid).toBe(500);
      expect(result.customerId).toBe('cust-1');
      expect(result.installmentId).toBe('inst-1');
    });
  });

  describe('reject', () => {
    it('sends rejection_reason in body', () => {
      service.reject('pay-1', 'Monto incorrecto').subscribe();
      const req = httpMock.expectOne(`${BASE}/payments/pay-1/reject`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body['rejection_reason']).toBe('Monto incorrecto');
      req.flush({ ok: true, data: null, message: '' });
    });
  });

  describe('cancel (#204)', () => {
    it('anula la pre-carga propia con el motivo escrito', () => {
      service.cancel('pay-1', 'Puse un cero de más').subscribe();
      const req = httpMock.expectOne(`${BASE}/payments/pay-1/cancel`);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ reason: 'Puse un cero de más' });
      req.flush({ ok: true, data: null, message: '' });
    });

    it('sin motivo manda el body vacío (el back pone el de por defecto)', () => {
      service.cancel('pay-1', '   ').subscribe();
      const req = httpMock.expectOne(`${BASE}/payments/pay-1/cancel`);
      expect(req.request.body).toEqual({});
      req.flush({ ok: true, data: null, message: '' });
    });

    it('el listado mapea collector_id', () => {
      let collectorId: string | null | undefined;
      service.list().subscribe((items) => (collectorId = items[0].collectorId));
      const req = httpMock.expectOne((r) => r.url === `${BASE}/payments`);
      req.flush({ ok: true, data: [{ ...mockPaymentRaw, collector_id: 'u-col' }], message: '' });
      expect(collectorId).toBe('u-col');
    });

    it('si el back no manda collector_id, queda null y la anulación se ve como rechazo', () => {
      let item: Payment | undefined;
      service.list().subscribe((items) => (item = items[0]));
      const req = httpMock.expectOne((r) => r.url === `${BASE}/payments`);
      const raw: PaymentRaw = { ...mockPaymentRaw, status: 'REJECTED', approved_by: 'u-col' };
      delete raw.collector_id;
      req.flush({ ok: true, data: [raw], message: '' });
      expect(item?.collectorId).toBeNull();
      expect(isCancelledByCollector(item!)).toBeFalse();
    });
  });
});
