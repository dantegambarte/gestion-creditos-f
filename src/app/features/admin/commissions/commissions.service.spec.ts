import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiHttpService } from '../../../core/http/api-http.service';
import { CommissionsService } from './commissions.service';

describe('CommissionsService', () => {
  let service: CommissionsService;
  let apiSpy: jasmine.SpyObj<ApiHttpService>;

  beforeEach(() => {
    apiSpy = jasmine.createSpyObj('ApiHttpService', ['get', 'post', 'put', 'patch']);
    TestBed.configureTestingModule({
      providers: [
        CommissionsService,
        { provide: ApiHttpService, useValue: apiSpy },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(CommissionsService);
  });

  it('setSalary sends weekly_amount as snake_case', () => {
    apiSpy.put.and.returnValue(of({ user_id: 'u1', weekly_amount: 2000, active: true }));
    service.setSalary('u1', 2000).subscribe(() => {});
    const [, body] = apiSpy.put.calls.mostRecent().args;
    expect((body as Record<string, unknown>)['weekly_amount']).toBe(2000);
  });
  describe('getCommissions — qué se vendió (#202)', () => {
    const raw = {
      id: 'c1',
      user_id: 'u1',
      credit_id: 'cr1',
      amount: 12000,
      status: 'PENDING',
      week_start: '2026-12-07',
      week_end: '2026-12-12',
      created_at: '2026-12-07T10:00:00Z',
      user_name: 'Ana García',
      user_role: 'SELLER',
      credit_type: 'SALE',
      credit_amount: 100000,
      customer_name: 'Juan Pérez',
    };

    it('mapea los productos de la venta', (done) => {
      const products = [
        { title: 'Bicicleta R29', color: 'Roja', size: null, capacity: null, quantity: 1 },
      ];
      apiSpy.get.and.returnValue(of([{ ...raw, products }]));

      service.getCommissions().subscribe((items) => {
        expect(items[0].products).toEqual(products);
        done();
      });
    });

    it('sin productos en la respuesta (back viejo) queda una lista vacía', (done) => {
      apiSpy.get.and.returnValue(of([raw]));

      service.getCommissions().subscribe((items) => {
        expect(items[0].products).toEqual([]);
        done();
      });
    });

    it('mapea el total de la venta sobre el que se calculó la comisión (#206)', (done) => {
      apiSpy.get.and.returnValue(of([{ ...raw, sale_amount: 150000 }]));

      service.getCommissions().subscribe((items) => {
        expect(items[0].saleAmount).toBe(150000);
        done();
      });
    });

    it('sin total de la venta (back viejo) usa el precio del crédito', (done) => {
      apiSpy.get.and.returnValue(of([raw]));

      service.getCommissions().subscribe((items) => {
        expect(items[0].saleAmount).toBe(100000);
        done();
      });
    });
  });

  describe('liquidaciones (#243)', () => {
    const raw = {
      id: 'l1',
      user_id: 'u1',
      user_name: 'Vera Ruiz',
      user_role: 'SELLER',
      status: 'PENDING',
      week_start: '2026-12-07',
      week_end: '2026-12-12',
      commissions_total: 5000,
      salary_amount: 0,
      total_paid: 5000,
      commissions_count: 2,
      payment_method: null,
    };

    it('pide las comisiones disponibles del empleado', () => {
      apiSpy.get.and.returnValue(of([]));
      service.getCommissions({ available: true, userId: 'u1' }).subscribe();
      expect(apiSpy.get).toHaveBeenCalledWith('commissions', { user_id: 'u1', available: 'true' });
    });

    it('crea con el pago en snake_case y sin otros montos que expected_total', () => {
      apiSpy.post.and.returnValue(of(raw));
      service
        .createLiquidation({
          userId: 'u1',
          commissionIds: ['c1'],
          includeSalary: true,
          payment: { paymentMethod: 'TRANSFER', transferReference: 'R1', expectedTotal: 10.5 },
        })
        .subscribe();
      expect(apiSpy.post).toHaveBeenCalledWith('commissions/liquidations', {
        user_id: 'u1',
        commission_ids: ['c1'],
        include_salary: true,
        payment: { payment_method: 'TRANSFER', expected_total: 10.5, transfer_reference: 'R1' },
      });
    });

    it('guarda sin bloque de pago', () => {
      apiSpy.post.and.returnValue(of(raw));
      service
        .createLiquidation({ userId: 'u1', commissionIds: [], includeSalary: true })
        .subscribe();
      expect(apiSpy.post).toHaveBeenCalledWith('commissions/liquidations', {
        user_id: 'u1',
        commission_ids: [],
        include_salary: true,
      });
    });

    it('manda la semana del sueldo al crear, editar y pagar, y la lee de la respuesta', () => {
      apiSpy.put.and.returnValue(of(raw));
      apiSpy.post.and.returnValue(of({ ...raw, salary_week_start: '2026-12-14' }));
      const week = { includeSalary: true, salaryWeekStart: '2026-12-14' };
      let read: string | null | undefined;
      service
        .createLiquidation({ userId: 'u1', commissionIds: [], ...week })
        .subscribe((l) => (read = l.salaryWeekStart));
      service.updateLiquidation('l1', { commissionIds: [], ...week }).subscribe();
      service
        .payLiquidation('l1', { paymentMethod: 'CASH', expectedTotal: 1, ...week })
        .subscribe();
      const sent = jasmine.objectContaining({ salary_week_start: '2026-12-14' });
      expect(apiSpy.post.calls.argsFor(0)[1]).toEqual(sent);
      expect(apiSpy.put.calls.argsFor(0)[1]).toEqual(sent);
      expect(apiSpy.post.calls.argsFor(1)[1]).toEqual(sent);
      expect(read).toBe('2026-12-14');
    });

    it('edita, paga y cancela con las rutas del contrato', () => {
      apiSpy.put.and.returnValue(of(raw));
      apiSpy.post.and.returnValue(of(raw));
      apiSpy.patch.and.returnValue(of(raw));
      service.updateLiquidation('l1', { commissionIds: ['c2'], includeSalary: false }).subscribe();
      service.payLiquidation('l1', { paymentMethod: 'CASH', expectedTotal: 5000 }).subscribe();
      service.cancelLiquidation('l1', 'Error de carga').subscribe();
      expect(apiSpy.put).toHaveBeenCalledWith('commissions/liquidations/l1', {
        commission_ids: ['c2'],
        include_salary: false,
      });
      expect(apiSpy.post).toHaveBeenCalledWith('commissions/liquidations/l1/pay', {
        payment_method: 'CASH',
        expected_total: 5000,
      });
      expect(apiSpy.patch).toHaveBeenCalledWith('commissions/liquidations/l1/cancel', {
        reason: 'Error de carga',
      });
    });

    it('lista con el total a pagar que viene fuera de data', () => {
      const http = TestBed.inject(HttpTestingController);
      let result: unknown;
      service
        .getAdminLiquidations({ status: 'PENDING', userId: 'u1' })
        .subscribe((r) => (result = [r.items[0].userName, r.items[0].status, r.totalToPay]));
      const req = http.expectOne(
        `${environment.apiBaseUrl}/commissions/liquidations?status=PENDING&user_id=u1`,
      );
      req.flush({ ok: true, data: [raw], summary: { total_to_pay: 7500 } });
      expect(result).toEqual(['Vera Ruiz', 'PENDING', 7500]);
      http.verify();
    });

    it('filtra por fecha de pago y pide las comisiones para exportar', () => {
      const http = TestBed.inject(HttpTestingController);
      service
        .getAdminLiquidations({
          status: 'PAID',
          userId: 'u1',
          dateFrom: '2026-12-01',
          dateTo: '2026-12-31',
          includeCommissions: true,
        })
        .subscribe();
      const req = http.expectOne(
        `${environment.apiBaseUrl}/commissions/liquidations?status=PAID&user_id=u1` +
          '&date_from=2026-12-01&date_to=2026-12-31&include_commissions=true',
      );
      req.flush({ ok: true, data: [] });
      http.verify();
    });

    it('getLiquidations sin argumentos no cambia para vendedor y cobrador', () => {
      apiSpy.get.and.returnValue(of([]));
      service.getLiquidations().subscribe();
      expect(apiSpy.get).toHaveBeenCalledWith('commissions/liquidations', {});
    });
  });
});
