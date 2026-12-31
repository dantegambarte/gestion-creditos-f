import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Observable, Subject, of, throwError } from 'rxjs';

import { AdminLiquidation, Commission, Salary } from '../models/commission.model';
import { UsersService } from '../users/users.service';
import { AvailableCommissionsFacade } from './available-commissions.facade';
import { CommissionEmployeesStore } from './commission-employees.store';
import { CommissionsService } from './commissions.service';
import { LiquidationActionsFacade } from './liquidation-actions.facade';
import { LiquidationsFacade } from './liquidations.facade';
import { currentSalaryWeek } from './salary-week';

const commission = (id: string, userId: string, amount: number) =>
  ({ id, userId, userName: 'Vera ' + userId, amount, liquidationId: null }) as Commission;

const pending = {
  id: 'l1',
  userId: 'u1',
  userName: 'Vera u1',
  status: 'PENDING',
  commissionsTotal: 300,
  salaryAmount: 0,
  totalPaid: 300,
  commissionsCount: 2,
} as AdminLiquidation;

describe('Liquidaciones: selección, pago y errores (#243)', () => {
  let api: jasmine.SpyObj<CommissionsService>;
  let msg: jasmine.SpyObj<MessageService>;
  let available: AvailableCommissionsFacade;
  let actions: LiquidationActionsFacade;
  let list: LiquidationsFacade;
  let changed: number;
  let users: jasmine.SpyObj<UsersService>;

  const salary = (userId: string): Observable<Salary> =>
    of({ userId, weeklyAmount: 1000, active: true });

  beforeEach(() => {
    api = jasmine.createSpyObj<CommissionsService>('CommissionsService', [
      'getCommissions',
      'getSalary',
      'createLiquidation',
      'updateLiquidation',
      'payLiquidation',
      'cancelLiquidation',
      'getAdminLiquidations',
      'getLiquidation',
    ]);
    api.getCommissions.and.callFake((f) =>
      of(
        f?.userId === 'u2'
          ? [commission('c3', 'u2', 50)]
          : [commission('c1', 'u1', 100.105), commission('c2', 'u1', 200.2)],
      ),
    );
    api.getSalary.and.callFake(salary);
    // Por defecto el detalle coincide con la fila que se abre.
    api.getLiquidation.and.returnValue(of({} as AdminLiquidation));
    api.getAdminLiquidations.and.returnValue(of({ items: [pending], totalToPay: 300 }));
    msg = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    users = jasmine.createSpyObj<UsersService>('UsersService', ['list']);
    TestBed.configureTestingModule({
      providers: [
        AvailableCommissionsFacade,
        LiquidationActionsFacade,
        LiquidationsFacade,
        CommissionEmployeesStore,
        { provide: CommissionsService, useValue: api },
        { provide: UsersService, useValue: users },
        { provide: MessageService, useValue: msg },
      ],
    });
    available = TestBed.inject(AvailableCommissionsFacade);
    actions = TestBed.inject(LiquidationActionsFacade);
    list = TestBed.inject(LiquidationsFacade);
    changed = 0;
    actions.changed$.subscribe(() => changed++);
  });

  const selectAll = () => {
    available.setEmployee('u1');
    available.toggleAll(true);
  };

  it('cambiar de empleado limpia la selección y el sueldo', () => {
    selectAll();
    available.setIncludeSalary(true);
    available.setEmployee('u2');
    expect(available.selectedIds().size).toBe(0);
    expect(available.includeSalary()).toBeFalse();
    expect(available.total()).toBe(0);
    expect(available.canSubmit()).toBeFalse();
  });

  it('una respuesta atrasada del empleado anterior no pisa la lista nueva', () => {
    const slow = new Subject<Commission[]>();
    api.getCommissions.and.callFake((f) =>
      f?.userId === 'u1' ? slow : of([commission('c3', 'u2', 50)]),
    );
    available.setEmployee('u1');
    available.setEmployee('u2');
    slow.next([commission('c1', 'u1', 100)]);
    expect(available.commissions().map((c) => c.id)).toEqual(['c3']);
  });

  it('guarda con los ids elegidos y sin montos, una sola vez con doble clic', () => {
    const response = new Subject<AdminLiquidation>();
    api.createLiquidation.and.returnValue(response);
    selectAll();
    available.save();
    available.save();
    expect(api.createLiquidation).toHaveBeenCalledOnceWith({
      userId: 'u1',
      commissionIds: ['c1', 'c2'],
      includeSalary: false,
    });
  });

  it('permite liquidar solo sueldo', () => {
    available.setEmployee('u1');
    available.setIncludeSalary(true);
    expect(available.total()).toBe(1000);
    expect(available.canSubmit()).toBeTrue();
  });

  it('liquidar ahora manda como expected_total el total mostrado, redondeado', () => {
    api.createLiquidation.and.returnValue(of(pending));
    selectAll();
    actions.openPayNew(available.snapshot()!);
    expect(actions.total()).toBe(300.31);
    actions.confirm();
    expect(api.createLiquidation).toHaveBeenCalledOnceWith({
      userId: 'u1',
      commissionIds: ['c1', 'c2'],
      includeSalary: false,
      payment: { paymentMethod: 'CASH', expectedTotal: 300.31 },
    });
    expect(changed).toBe(1);
    expect(actions.request()).toBeNull();
  });

  it('al pagar una pendiente sin sueldo se puede agregar y recalcula el total', () => {
    api.payLiquidation.and.returnValue(of(pending));
    actions.openPay(pending);
    expect(actions.salaryOffer()).toBe(1000);
    actions.setAddSalary(true);
    actions.setPaymentMethod('TRANSFER');
    actions.setTransferReference(' R-9 ');
    actions.confirm();
    expect(api.payLiquidation).toHaveBeenCalledOnceWith('l1', {
      paymentMethod: 'TRANSFER',
      transferReference: 'R-9',
      expectedTotal: 1300,
      includeSalary: true,
      salaryWeekStart: currentSalaryWeek(),
    });
  });

  it('cancelar exige motivo', () => {
    api.cancelLiquidation.and.returnValue(of(pending));
    actions.openCancel(pending);
    actions.confirm();
    expect(api.cancelLiquidation).not.toHaveBeenCalled();
    actions.setReason('  Duplicada  ');
    actions.confirm();
    expect(api.cancelLiquidation).toHaveBeenCalledOnceWith('l1', 'Duplicada');
  });

  for (const code of ['TOTAL_CHANGED', 'COMMISSION_NOT_AVAILABLE', 'LIQUIDATION_NOT_PENDING']) {
    it(`409 ${code}: muestra el mensaje, recarga y no vuelve a pagar`, () => {
      api.payLiquidation.and.returnValue(
        throwError(() => ({ status: 409, code, message: 'Mensaje del back' })),
      );
      actions.openPay(pending);
      actions.confirm();
      expect(msg.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ severity: 'warn', detail: 'Mensaje del back' }),
      );
      expect(changed).toBe(1);
      expect(actions.request()).toBeNull();
      expect(api.payLiquidation).toHaveBeenCalledTimes(1);
    });
  }

  for (const code of [
    'NOTHING_TO_LIQUIDATE',
    'SALARY_NOT_AVAILABLE',
    'SALARY_ALREADY_PAID',
    'INSUFFICIENT_BALANCE',
  ]) {
    it(`409 ${code}: muestra el mensaje y deja la confirmación abierta`, () => {
      api.payLiquidation.and.returnValue(
        throwError(() => ({ status: 409, code, message: 'Mensaje del back' })),
      );
      actions.openPay(pending);
      actions.confirm();
      expect(msg.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: 'Mensaje del back' }),
      );
      expect(changed).toBe(0);
      expect(actions.request()).not.toBeNull();
    });
  }

  for (const status of [0, 500, undefined]) {
    it(`pago incierto (status ${status}): avisa que se verifique, recarga y no reintenta`, () => {
      api.payLiquidation.and.returnValue(throwError(() => ({ status, message: 'x' })));
      actions.openPay(pending);
      actions.confirm();
      expect(msg.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: jasmine.stringContaining('Verificá en Liquidaciones') }),
      );
      expect(changed).toBe(1);
      expect(actions.request()).toBeNull();
      expect(api.payLiquidation).toHaveBeenCalledTimes(1);
    });
  }

  it('editar marca las suyas, suma las disponibles y guarda la selección', () => {
    api.getLiquidation.and.returnValue(
      of({ ...pending, commissions: [commission('c9', 'u1', 10)] }),
    );
    api.updateLiquidation.and.returnValue(of(pending));
    list.openEdit(pending);
    expect(list.editCommissions().map((c) => c.id)).toEqual(['c9', 'c1', 'c2']);
    expect([...list.editSelectedIds()]).toEqual(['c9']);
    list.toggleEdit('c2');
    list.saveEdit();
    expect(api.updateLiquidation).toHaveBeenCalledOnceWith('l1', {
      commissionIds: ['c9', 'c2'],
      includeSalary: false,
    });
  });

  it('las pendientes son el filtro por defecto y traen el total a pagar', () => {
    list.load();
    expect(api.getAdminLiquidations).toHaveBeenCalledWith({ status: 'PENDING', userId: null });
    expect(list.totalToPay()).toBe(300);
  });

  describe('pendiente con sueldo guardado: se confirma con el sueldo actual', () => {
    const saved = { ...pending, salaryAmount: 800, totalPaid: 1100 };

    it('si cambió, usa el nuevo total y lo avisa', () => {
      api.payLiquidation.and.returnValue(of(pending));
      actions.openPay(saved);
      expect(actions.request()?.salaryChange).toEqual({ before: 800, now: 1000 });
      expect(actions.salaryAmount()).toBe(1000);
      actions.confirm();
      expect(api.payLiquidation).toHaveBeenCalledOnceWith('l1', {
        paymentMethod: 'CASH',
        expectedTotal: 1300,
        salaryWeekStart: currentSalaryWeek(),
      });
    });

    it('si no cambió, no hay aviso', () => {
      actions.openPay({ ...saved, salaryAmount: 1000, totalPaid: 1300 });
      expect(actions.request()?.salaryChange).toBeUndefined();
      expect(actions.total()).toBe(1300);
    });

    it('no deja confirmar hasta leer el sueldo', () => {
      api.getSalary.and.returnValue(new Subject<Salary>());
      actions.openPay(saved);
      expect(actions.canConfirm()).toBeFalse();
    });

    it('si la lectura falla, conserva el total guardado', () => {
      api.getSalary.and.returnValue(throwError(() => ({ status: 0, message: 'x' })));
      actions.openPay(saved);
      expect(actions.total()).toBe(1100);
      expect(actions.request()?.salaryChange).toBeUndefined();
      expect(actions.request()?.salaryDropped).toBeUndefined();
      expect(actions.canConfirm()).toBeTrue();
    });

    // El back respondería SALARY_NOT_AVAILABLE en cada intento (#244).
    const withoutSalary: [string, () => Observable<Salary>][] = [
      ['empleado inactivo o sin sueldo (404)', () => throwError(() => ({ status: 404 }))],
      ['sueldo dado de baja', () => of({ userId: 'u1', weeklyAmount: 1000, active: false })],
    ];
    for (const [why, read] of withoutSalary) {
      it(`sin sueldo vigente (${why}) paga sin el guardado y lo avisa`, () => {
        api.getSalary.and.callFake(read);
        api.payLiquidation.and.returnValue(of(pending));
        actions.openPay(saved);
        expect(actions.request()?.salaryDropped).toBe(800);
        expect(actions.request()?.salaryChange).toBeUndefined();
        expect(actions.salaryAmount()).toBe(0);
        expect(actions.total()).toBe(300);
        actions.confirm();
        expect(api.payLiquidation).toHaveBeenCalledOnceWith('l1', {
          paymentMethod: 'CASH',
          expectedTotal: 300,
          includeSalary: false,
        });
      });
    }

    it('si era solo de sueldo y ya no tiene, no deja pagar', () => {
      api.getSalary.and.returnValue(throwError(() => ({ status: 404 })));
      actions.openPay({ ...saved, commissionsTotal: 0, commissionsCount: 0, totalPaid: 800 });
      expect(actions.request()?.salaryDropped).toBe(800);
      expect(actions.total()).toBe(0);
      expect(actions.canConfirm()).toBeFalse();
    });

    it('ignora la respuesta atrasada si se cerró o se abrió otra', () => {
      const slow = new Subject<Salary>();
      api.getSalary.and.returnValue(slow);
      actions.openPay(saved);
      actions.close();
      slow.next({ userId: 'u1', weeklyAmount: 1000, active: true });
      expect(actions.request()).toBeNull();

      const first = new Subject<Salary>();
      api.getSalary.and.returnValues(first, new Subject<Salary>());
      actions.openPay(saved);
      actions.openPay({ ...saved, id: 'l2' });
      first.next({ userId: 'u1', weeklyAmount: 1000, active: true });
      expect(actions.request()?.liquidationId).toBe('l2');
      expect(actions.total()).toBe(1100);
      expect(actions.canConfirm()).toBeFalse();
    });

    it('al editar muestra el sueldo actual', () => {
      api.getLiquidation.and.returnValue(of({ ...saved, commissions: [] }));
      list.openEdit(saved);
      expect(list.editSalary()).toBe(1000);
      expect(list.editSalaryDropped()).toBe(0);
    });

    it('al editar sin sueldo vigente lo avisa, lo desmarca y guarda sin sueldo', () => {
      api.getSalary.and.returnValue(throwError(() => ({ status: 404 })));
      api.getLiquidation.and.returnValue(
        of({ ...saved, commissions: [commission('c9', 'u1', 10)] }),
      );
      api.updateLiquidation.and.returnValue(of(pending));
      list.openEdit(saved);
      expect(list.editSalaryDropped()).toBe(800);
      expect(list.editSalary()).toBe(0);
      expect(list.editIncludeSalary()).toBeFalse();
      list.saveEdit();
      expect(api.updateLiquidation).toHaveBeenCalledOnceWith('l1', {
        commissionIds: ['c9'],
        includeSalary: false,
      });
    });
  });

  describe('después de crear no queda nada para volver a mandar', () => {
    const select = () => {
      selectAll();
      available.setIncludeSalary(true);
    };
    const expectCleared = () => {
      expect(available.selectedIds().size).toBe(0);
      expect(available.includeSalary()).toBeFalse();
      expect(available.canSubmit()).toBeFalse();
    };
    const create = {
      guardar: () => available.save(),
      'liquidar ahora': () => {
        available.payNow();
        actions.confirm();
      },
    };

    for (const [name, run] of Object.entries(create)) {
      it(`${name}: con éxito limpia selección y sueldo`, () => {
        api.createLiquidation.and.returnValue(of(pending));
        select();
        run();
        expectCleared();
        available.save();
        expect(api.createLiquidation).toHaveBeenCalledTimes(1);
      });

      it(`${name}: con resultado incierto también limpia`, () => {
        api.createLiquidation.and.returnValue(throwError(() => ({ status: 500, message: 'x' })));
        select();
        run();
        expectCleared();
      });

      it(`${name}: con error conserva lo elegido`, () => {
        api.createLiquidation.and.returnValue(
          throwError(() => ({ status: 409, code: 'INSUFFICIENT_BALANCE', message: 'x' })),
        );
        select();
        run();
        expect(available.selectedIds().size).toBe(2);
        expect(available.includeSalary()).toBeTrue();
      });
    }
  });

  describe('sueldo que no se pudo leer', () => {
    const fails = (status: number) => throwError(() => ({ status, message: 'x' }));
    const saved = { ...pending, salaryAmount: 800, totalPaid: 1100 };

    it('en la pestaña distingue error de "sin sueldo"', () => {
      api.getSalary.and.returnValue(fails(500));
      selectAll();
      expect(available.salaryUnknown()).toBeTrue();
      expect(available.canSubmit()).toBeTrue();
      api.getSalary.and.returnValue(fails(404));
      available.reloadSalary();
      expect(available.salaryUnknown()).toBeFalse();
    });

    it('no deja guardar ni liquidar hasta que responde, y permite reintentar', () => {
      const slow = new Subject<Salary>();
      api.getSalary.and.returnValue(slow);
      selectAll();
      expect(available.canSubmit()).toBeFalse();
      slow.error({ status: 0 });
      expect(available.canSubmit()).toBeTrue();
      api.getSalary.and.callFake(salary);
      available.reloadSalary();
      expect(available.salaryUnknown()).toBeFalse();
      expect(available.salary()).toBe(1000);
    });

    it('al liquidar ahora la confirmación lo sabe y permite reintentar', () => {
      api.getSalary.and.returnValue(fails(0));
      selectAll();
      available.payNow();
      expect(actions.salaryUnknown()).toBeTrue();
      api.getSalary.and.callFake(salary);
      actions.retrySalary();
      expect(actions.salaryUnknown()).toBeFalse();
      expect(actions.salaryOffer()).toBe(1000);
    });

    for (const [name, liq] of [
      ['con sueldo', saved],
      ['sin sueldo', pending],
    ] as const) {
      it(`al pagar una guardada ${name} avisa y reintenta`, () => {
        api.getSalary.and.returnValue(fails(503));
        actions.openPay(liq);
        expect(actions.salaryUnknown()).toBeTrue();
        expect(actions.total()).toBe(liq.totalPaid);
        api.getSalary.and.callFake(salary);
        actions.retrySalary();
        expect(actions.salaryUnknown()).toBeFalse();
        expect(liq.salaryAmount ? actions.total() : actions.salaryOffer()).toBe(
          liq.salaryAmount ? 1300 : 1000,
        );
      });
    }
  });

  describe('edición', () => {
    it('si la carga falla muestra el error y permite reintentar', () => {
      api.getLiquidation.and.returnValue(throwError(() => ({ status: 500, message: 'Caído' })));
      list.openEdit(pending);
      expect(list.editing()).not.toBeNull();
      expect(list.editError()).toBe('Caído');
      expect(list.canSaveEdit()).toBeFalse();
      api.getLiquidation.and.returnValue(of({ ...pending, commissions: [] }));
      list.retryEdit();
      expect(list.editError()).toBeNull();
      expect(list.editCommissions().length).toBe(2);
    });

    it('mientras guarda no se puede cerrar ni abrir otra', () => {
      const response = new Subject<AdminLiquidation>();
      api.getLiquidation.and.returnValue(of({ ...pending, commissions: [] }));
      api.updateLiquidation.and.returnValue(response);
      list.openEdit(pending);
      list.toggleEdit('c1');
      list.saveEdit();
      list.closeEdit();
      list.openEdit({ ...pending, id: 'l2' });
      expect(list.editing()?.id).toBe('l1');
      response.next(pending);
      expect(list.editing()).toBeNull();
    });
  });

  it('mientras guarda no se puede liquidar ahora', () => {
    api.createLiquidation.and.returnValue(new Subject<AdminLiquidation>());
    selectAll();
    available.save();
    available.payNow();
    expect(actions.request()).toBeNull();
  });

  it('si falla la lista de empleados lo informa y permite reintentar', () => {
    const store = TestBed.inject(CommissionEmployeesStore);
    users.list.and.returnValue(throwError(() => ({ status: 500 })));
    store.load();
    expect(store.error()).toBeTrue();
    users.list.and.returnValue(of([]));
    store.load();
    expect(store.error()).toBeFalse();
  });

  describe('edición con el sueldo sin leer', () => {
    const fails = (status: number) => throwError(() => ({ status, message: 'x' }));
    const saved = { ...pending, salaryAmount: 800, totalPaid: 810 };
    const own = [commission('c9', 'u1', 10)];
    const open = (liq: AdminLiquidation) => {
      api.getLiquidation.and.returnValue(of({ ...liq, commissions: own }));
      list.openEdit(liq);
    };

    it('avisa y bloquea guardar mientras el sueldo esté marcado', () => {
      api.getSalary.and.returnValue(fails(500));
      open(saved);
      expect(list.editSalaryUnknown()).toBeTrue();
      expect(list.canSaveEdit()).toBeFalse();
      list.setEditIncludeSalary(false);
      expect(list.canSaveEdit()).toBeTrue();
    });

    it('al reintentar usa el vigente y conserva la selección', () => {
      api.getSalary.and.returnValue(fails(0));
      open(saved);
      list.toggleEdit('c1');
      api.getSalary.and.callFake(salary);
      list.retryEditSalary();
      expect(list.editSalaryUnknown()).toBeFalse();
      expect(list.editSalary()).toBe(1000);
      expect([...list.editSelectedIds()]).toEqual(['c9', 'c1']);
      expect(list.canSaveEdit()).toBeTrue();
    });

    it('si al reintentar ya no tiene sueldo, lo avisa y lo desmarca', () => {
      api.getSalary.and.returnValue(fails(0));
      open(saved);
      expect(list.editIncludeSalary()).toBeTrue();
      api.getSalary.and.returnValue(fails(404));
      list.retryEditSalary();
      expect(list.editSalaryUnknown()).toBeFalse();
      expect(list.editSalaryDropped()).toBe(800);
      expect(list.editIncludeSalary()).toBeFalse();
      expect(list.canSaveEdit()).toBeTrue();
    });

    it('sin sueldo guardado también avisa; 404 no es un error', () => {
      api.getSalary.and.returnValue(fails(503));
      open(pending);
      expect(list.editSalaryUnknown()).toBeTrue();
      expect(list.canSaveEdit()).toBeTrue();
      api.getSalary.and.returnValue(fails(404));
      open(pending);
      expect(list.editSalaryUnknown()).toBeFalse();
    });

    it('ignora la lectura atrasada de una edición ya cerrada', () => {
      api.getSalary.and.returnValue(fails(500));
      open(saved);
      const slow = new Subject<Salary>();
      api.getSalary.and.returnValue(slow);
      list.retryEditSalary();
      list.closeEdit();
      slow.next({ userId: 'u1', weeklyAmount: 1000, active: true });
      expect(list.editSalary()).not.toBe(1000);
    });
  });

  it('mientras guarda la edición no cambia la selección ni el sueldo', () => {
    api.getLiquidation.and.returnValue(of({ ...pending, commissions: [] }));
    api.updateLiquidation.and.returnValue(new Subject<AdminLiquidation>());
    list.openEdit(pending);
    list.toggleEdit('c1');
    list.saveEdit();
    list.toggleEdit('c2');
    list.toggleAllEdit(false);
    list.setEditIncludeSalary(true);
    expect([...list.editSelectedIds()]).toEqual(['c1']);
    expect(list.editIncludeSalary()).toBeFalse();
  });

  for (const status of [0, undefined]) {
    it(`sin conexión (status ${status}) la edición muestra el error en español`, () => {
      api.getLiquidation.and.returnValue(
        throwError(() => ({ status, message: 'Failed to fetch' })),
      );
      list.openEdit(pending);
      expect(list.editError()).toBe(
        'No se pudo conectar con el servidor. Revisá tu conexión y reintentá.',
      );
    });
  }

  describe('semana del sueldo', () => {
    const CURRENT = '2026-12-28';
    const LATE = '2026-12-14';
    const saved = { ...pending, salaryAmount: 1000, totalPaid: 1300, salaryWeekStart: LATE };
    const taken = () =>
      throwError(() => ({ status: 409, code: 'SALARY_WEEK_TAKEN', message: 'Semana tomada' }));
    const paid = (code: string) =>
      throwError(() => ({ status: 409, code, message: 'Semana pagada' }));

    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date('2026-12-30T12:00:00-03:00'));
      api.createLiquidation.and.returnValue(of(pending));
      api.updateLiquidation.and.returnValue(of(pending));
      api.payLiquidation.and.returnValue(of(pending));
      api.getLiquidation.and.returnValue(of({ ...saved, commissions: [] }));
    });
    afterEach(() => jasmine.clock().uninstall());

    const created = () => api.createLiquidation.calls.mostRecent().args[0];

    it('por defecto es la actual y sin sueldo no se manda', () => {
      selectAll();
      expect(available.salaryWeek()).toBe(CURRENT);
      available.save();
      expect('salaryWeekStart' in created()).toBeFalse();
    });

    it('guardar manda la atrasada y después vuelve a la actual', () => {
      selectAll();
      available.setIncludeSalary(true);
      available.setSalaryWeek(LATE);
      available.save();
      expect(created().salaryWeekStart).toBe(LATE);
      expect(available.salaryWeek()).toBe(CURRENT);
    });

    it('cambiar de empleado vuelve a la actual', () => {
      selectAll();
      available.setSalaryWeek(LATE);
      available.setEmployee('u2');
      expect(available.salaryWeek()).toBe(CURRENT);
    });

    it('liquidar ahora la muestra y la manda', () => {
      selectAll();
      available.setIncludeSalary(true);
      available.setSalaryWeek(LATE);
      available.payNow();
      expect(actions.salaryWeek()).toBe(LATE);
      actions.confirm();
      expect(created().salaryWeekStart).toBe(LATE);
      expect(available.salaryWeek()).toBe(CURRENT);
    });

    it('liquidar ahora agregando el sueldo manda la elegida', () => {
      selectAll();
      available.payNow();
      actions.setAddSalary(true);
      actions.setSalaryWeek(LATE);
      actions.confirm();
      expect(created().salaryWeekStart).toBe(LATE);
    });

    it('pagar un borrador conserva su semana', () => {
      actions.openPay(saved);
      expect(actions.salaryWeek()).toBe(LATE);
      actions.confirm();
      expect(api.payLiquidation.calls.mostRecent().args[1].salaryWeekStart).toBe(LATE);
    });

    it('pagar sin sueldo no manda la semana', () => {
      api.getLiquidation.and.returnValue(of({} as AdminLiquidation));
      actions.openPay(pending);
      actions.confirm();
      expect('salaryWeekStart' in api.payLiquidation.calls.mostRecent().args[1]).toBeFalse();
    });

    it('editar arranca con la guardada y manda la elegida', () => {
      list.openEdit(saved);
      expect(list.editSalaryWeek()).toBe(LATE);
      list.setEditSalaryWeek('2026-12-07');
      list.toggleEdit('c1');
      list.saveEdit();
      expect(api.updateLiquidation.calls.mostRecent().args[1].salaryWeekStart).toBe('2026-12-07');
    });

    it('editar sin semana guardada usa la actual; sin sueldo no la manda', () => {
      api.getLiquidation.and.returnValue(of({ ...pending, commissions: [] }));
      list.openEdit(pending);
      expect(list.editSalaryWeek()).toBe(CURRENT);
      list.toggleEdit('c1');
      list.saveEdit();
      expect('salaryWeekStart' in api.updateLiquidation.calls.mostRecent().args[1]).toBeFalse();
    });

    it('mientras guarda no cambia la semana', () => {
      api.updateLiquidation.and.returnValue(new Subject<AdminLiquidation>());
      api.payLiquidation.and.returnValue(new Subject<AdminLiquidation>());
      list.openEdit(saved);
      list.saveEdit();
      list.setEditSalaryWeek(CURRENT);
      expect(list.editSalaryWeek()).toBe(LATE);
      actions.openPay(saved);
      actions.confirm();
      actions.setSalaryWeek(CURRENT);
      expect(actions.salaryWeek()).toBe(LATE);
    });

    for (const code of ['SALARY_WEEK_TAKEN', 'SALARY_ALREADY_PAID']) {
      it(`${code} muestra el mensaje y conserva la selección y el diálogo`, () => {
        const response = code === 'SALARY_WEEK_TAKEN' ? taken() : paid(code);
        api.createLiquidation.and.returnValue(response);
        api.updateLiquidation.and.returnValue(response);
        api.payLiquidation.and.returnValue(response);
        selectAll();
        available.setIncludeSalary(true);
        available.setSalaryWeek(LATE);
        available.save();
        expect(available.selectedIds().size).toBe(2);
        expect(available.salaryWeek()).toBe(LATE);
        list.openEdit(saved);
        list.saveEdit();
        expect(list.editing()).not.toBeNull();
        expect(list.editSalaryWeek()).toBe(LATE);
        actions.openPay(saved);
        actions.confirm();
        expect(actions.request()).not.toBeNull();
        expect(actions.salaryWeek()).toBe(LATE);
        expect(changed).toBe(0);
        expect(msg.add).toHaveBeenCalledWith(
          jasmine.objectContaining({
            detail: code === 'SALARY_WEEK_TAKEN' ? 'Semana tomada' : 'Semana pagada',
          }),
        );
      });
    }
  });

  describe('semana por defecto al pasar el lunes y datos frescos', () => {
    const BEFORE = '2026-12-28';
    const AFTER = '2027-01-04';
    const PICKED = '2026-12-14';
    const row = { ...pending, salaryAmount: 1000, totalPaid: 1300, salaryWeekStart: PICKED };
    const fresh = { ...row, salaryWeekStart: '2026-12-07', commissions: [] };
    const nextMonday = () => jasmine.clock().mockDate(new Date('2027-01-04T00:30:00-03:00'));

    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date('2027-01-03T23:30:00-03:00'));
      api.createLiquidation.and.returnValue(of(pending));
      api.updateLiquidation.and.returnValue(of(pending));
      api.payLiquidation.and.returnValue(of(pending));
    });
    afterEach(() => jasmine.clock().uninstall());

    const sent = () => api.createLiquidation.calls.mostRecent().args[0].salaryWeekStart;

    it('al tildar el sueldo toma la semana vigente', () => {
      selectAll();
      nextMonday();
      available.setIncludeSalary(true);
      expect(available.salaryWeek()).toBe(AFTER);
    });

    for (const [name, run] of Object.entries({
      guardar: () => available.save(),
      'liquidar ahora': () => {
        available.payNow();
        expect(actions.salaryWeek()).toBe(AFTER);
        actions.confirm();
      },
    })) {
      it(`${name} recalcula la semana que no se eligió`, () => {
        selectAll();
        available.setIncludeSalary(true);
        expect(available.salaryWeek()).toBe(BEFORE);
        nextMonday();
        run();
        expect(sent()).toBe(AFTER);
      });
    }

    it('la semana elegida a mano no se cambia', () => {
      selectAll();
      available.setSalaryWeek(BEFORE);
      nextMonday();
      available.setIncludeSalary(true);
      available.payNow();
      actions.confirm();
      expect(sent()).toBe(BEFORE);
    });

    it('al agregar el sueldo en la confirmación toma la vigente y manda la mostrada', () => {
      selectAll();
      available.payNow();
      nextMonday();
      actions.setAddSalary(true);
      expect(actions.salaryWeek()).toBe(AFTER);
      jasmine.clock().mockDate(new Date('2027-01-11T00:30:00-03:00'));
      actions.confirm();
      expect(sent()).toBe(AFTER);
    });

    it('la edición toma semana y sueldo del detalle, no de la fila vieja', () => {
      api.getLiquidation.and.returnValue(of(fresh));
      list.openEdit({ ...row, salaryAmount: 0 });
      expect(list.editIncludeSalary()).toBeTrue();
      expect(list.editSalaryWeek()).toBe('2026-12-07');
      expect(list.editing()?.salaryWeekStart).toBe('2026-12-07');
    });

    it('editar sin semana guardada recalcula al guardar', () => {
      api.getLiquidation.and.returnValue(of({ ...pending, commissions: [] }));
      list.openEdit(pending);
      list.setEditIncludeSalary(true);
      nextMonday();
      list.saveEdit();
      expect(api.updateLiquidation.calls.mostRecent().args[1].salaryWeekStart).toBe(AFTER);
    });

    it('pagar una guardada usa la semana fresca y no confirma hasta tenerla', () => {
      const detail = new Subject<AdminLiquidation>();
      const amount = new Subject<Salary>();
      api.getLiquidation.and.returnValue(detail);
      api.getSalary.and.returnValue(amount);
      actions.openPay(row);
      detail.next(fresh);
      detail.complete();
      amount.next({ userId: 'u1', weeklyAmount: 1000, active: true });
      amount.complete();
      expect(actions.salaryWeek()).toBe('2026-12-07');
      expect(actions.request()?.savedSalaryWeek).toBe('2026-12-07');
      api.getLiquidation.and.returnValue(of(fresh));
      actions.confirm();
      expect(api.payLiquidation.calls.mostRecent().args[1].salaryWeekStart).toBe('2026-12-07');

      api.getLiquidation.and.returnValue(new Subject<AdminLiquidation>());
      api.getSalary.and.callFake(salary);
      actions.openPay(row);
      expect(actions.canConfirm()).toBeFalse();
    });

    it('si no puede leer la semana vigente cierra la confirmación y avisa', () => {
      api.getLiquidation.and.returnValue(throwError(() => ({ status: 0 })));
      actions.openPay(row);
      expect(actions.request()).toBeNull();
      expect(msg.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });
  });

  describe('pagar una guardada: manda lo que dice el detalle fresco', () => {
    const row = { ...pending, salaryAmount: 0, totalPaid: 300 };
    const added = {
      ...row,
      salaryAmount: 1000,
      totalPaid: 1300,
      salaryWeekStart: '2026-12-14',
    };
    const detail = (liq: object) => api.getLiquidation.and.returnValue(of(liq as AdminLiquidation));
    const paid = () => api.payLiquidation.calls.mostRecent().args[1];
    const warned = (text: RegExp) =>
      expect(msg.add).toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: jasmine.stringMatching(text) }),
      );

    beforeEach(() => api.payLiquidation.and.returnValue(of(pending)));

    it('muestra el sueldo y la semana que otro Admin agregó', () => {
      detail(added);
      actions.openPay(row);
      expect(actions.salaryAmount()).toBe(1000);
      expect(actions.total()).toBe(1300);
      expect(actions.salaryOffer()).toBe(0);
      expect(actions.salaryWeek()).toBe('2026-12-14');
      actions.confirm();
      expect(paid().salaryWeekStart).toBe('2026-12-14');
      expect(paid().expectedTotal).toBe(1300);
    });

    it('muestra las comisiones y el total frescos', () => {
      detail({ ...row, commissionsTotal: 450, totalPaid: 450, commissionsCount: 3 });
      actions.openPay(row);
      expect(actions.request()?.commissionsTotal).toBe(450);
      expect(actions.request()?.commissionsCount).toBe(3);
      expect(actions.total()).toBe(450);
    });

    it('si ya no está pendiente cierra, avisa y recarga', () => {
      detail({ ...row, status: 'PAID' });
      actions.openPay(row);
      expect(actions.request()).toBeNull();
      expect(changed).toBe(1);
      warned(/ya no está pendiente/);
    });

    for (const [name, now] of [
      ['cambió la semana con el mismo total', { ...added, salaryWeekStart: '2026-12-21' }],
      ['quitaron el sueldo', { ...added, salaryAmount: 0, totalPaid: 300, salaryWeekStart: null }],
    ] as const) {
      it(`no paga si antes de confirmar ${name}: avisa y muestra lo nuevo`, () => {
        detail(added);
        actions.openPay(row);
        detail(now);
        actions.confirm();
        expect(api.payLiquidation).not.toHaveBeenCalled();
        expect(actions.total()).toBe(now.totalPaid);
        expect(actions.request()?.savedSalaryWeek ?? null).toBe(now.salaryWeekStart);
        warned(/cambió desde que la abriste/);
        actions.confirm();
        expect(paid().salaryWeekStart).toBe(now.salaryWeekStart ?? undefined);
      });
    }

    const list = (...ids: string[]) => ids.map((id) => commission(id, 'u1', 150));

    it('no paga si cambiaron las comisiones con la misma cantidad y total', () => {
      detail({ ...added, commissions: list('c1', 'c2') });
      actions.openPay(row);
      detail({ ...added, commissions: list('c1', 'c3') });
      actions.confirm();
      expect(api.payLiquidation).not.toHaveBeenCalled();
      warned(/cambió desde que la abriste/);
    });

    it('el mismo conjunto de comisiones en otro orden paga', () => {
      detail({ ...added, commissions: list('c1', 'c2') });
      actions.openPay(row);
      detail({ ...added, commissions: list('c2', 'c1') });
      actions.confirm();
      expect(api.payLiquidation).toHaveBeenCalledTimes(1);
    });

    for (const status of ['PAID', 'CANCELLED']) {
      it(`si al confirmar está ${status} avisa solo que ya no está pendiente`, () => {
        detail(added);
        actions.openPay(row);
        detail({ ...added, status });
        actions.confirm();
        expect(api.payLiquidation).not.toHaveBeenCalled();
        expect(actions.request()).toBeNull();
        expect(msg.add).toHaveBeenCalledTimes(1);
        warned(/ya no está pendiente/);
      });
    }

    it('si no puede verificar antes de confirmar no paga y deja el diálogo', () => {
      detail(added);
      actions.openPay(row);
      api.getLiquidation.and.returnValue(throwError(() => ({ status: 0 })));
      actions.confirm();
      expect(api.payLiquidation).not.toHaveBeenCalled();
      expect(actions.request()).not.toBeNull();
      expect(actions.busy()).toBeFalse();
    });

    const rejectWeek = () =>
      api.payLiquidation.and.returnValue(
        throwError(() => ({
          status: 400,
          message: 'salary_week_start solo se puede enviar si la liquidación incluye sueldo.',
        })),
      );
    const raw = () =>
      expect(msg.add).not.toHaveBeenCalledWith(
        jasmine.objectContaining({ detail: jasmine.stringMatching(/salary_week_start/) }),
      );

    it('400 de la semana con el detalle igual: pide otra y conserva el sueldo agregado', () => {
      detail(row);
      actions.openPay(row);
      actions.setAddSalary(true);
      actions.setSalaryWeek('2026-12-07');
      rejectWeek();
      actions.confirm();
      expect(actions.addSalary()).toBeTrue();
      expect(actions.salaryWeek()).toBe('2026-12-07');
      expect(actions.busy()).toBeFalse();
      expect(changed).toBe(0);
      warned(/no es válida/);
      expect(msg.add).toHaveBeenCalledTimes(1);
      raw();
    });

    it('400 de la semana con el detalle distinto: dice que cambió y recarga', () => {
      detail(added);
      actions.openPay(row);
      api.payLiquidation.and.callFake(() => {
        detail(row);
        return throwError(() => ({ status: 400, message: 'salary_week_start no corresponde' }));
      });
      actions.confirm();
      expect(actions.total()).toBe(300);
      expect(changed).toBe(1);
      warned(/cambió desde que la abriste/);
      raw();
    });

    it('si cambió y sigue pendiente recarga el listado sin cerrar el diálogo', () => {
      detail(added);
      actions.openPay(row);
      detail({ ...added, totalPaid: 1400, commissionsTotal: 400 });
      actions.confirm();
      expect(changed).toBe(1);
      expect(actions.request()).not.toBeNull();
    });
  });

  describe('rechazo real de la semana (express-validator)', () => {
    const rejected = () =>
      throwError(() => ({
        status: 400,
        message: 'Datos inválidos. Revisá los campos marcados.',
        errors: [
          {
            field: 'salary_week_start',
            message: 'salary_week_start debe ser un lunes y no posterior a la semana actual.',
          },
        ],
      }));
    const shown = () => msg.add.calls.allArgs().map(([m]) => m.detail);
    const invalid = ['La semana del sueldo elegida no es válida. Elegí otra.'];
    const select = () => {
      selectAll();
      available.setIncludeSalary(true);
    };
    const expectKept = () => {
      expect(available.selectedIds().size).toBe(2);
      expect(available.includeSalary()).toBeTrue();
      expect(shown()).toEqual(invalid);
    };

    it('al guardar conserva la selección y el sueldo', () => {
      api.createLiquidation.and.returnValue(rejected());
      select();
      available.save();
      expectKept();
    });

    it('al liquidar ahora deja la confirmación abierta', () => {
      api.createLiquidation.and.returnValue(rejected());
      select();
      available.payNow();
      actions.confirm();
      expect(actions.request()).not.toBeNull();
      expectKept();
    });

    it('al editar deja la edición como estaba', () => {
      api.getLiquidation.and.returnValue(of({ ...pending, commissions: [] }));
      api.updateLiquidation.and.returnValue(rejected());
      list.openEdit(pending);
      list.toggleEdit('c1');
      list.setEditIncludeSalary(true);
      list.saveEdit();
      expect(list.editing()).not.toBeNull();
      expect(list.editIncludeSalary()).toBeTrue();
      expect([...list.editSelectedIds()]).toEqual(['c1']);
      expect(shown()).toEqual(invalid);
    });

    it('al pagar una guardada conserva el sueldo agregado', () => {
      api.payLiquidation.and.returnValue(rejected());
      actions.openPay(pending);
      actions.setAddSalary(true);
      actions.confirm();
      expect(actions.addSalary()).toBeTrue();
      expect(actions.busy()).toBeFalse();
      expect(shown()).toEqual(invalid);
    });
  });
});
