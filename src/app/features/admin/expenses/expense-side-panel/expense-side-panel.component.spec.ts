import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { CashRegisterService } from '../../cash-register/cash-register.service';
import { CashStatusService } from '../../cash-register/cash-status.service';
import { ExpensesService } from '../expenses.service';
import {
  CANCEL_REASON_MAX,
  CANCEL_REASON_MIN,
  ExpenseSidePanelComponent,
} from './expense-side-panel.component';

describe('ExpenseSidePanelComponent', () => {
  let component: ExpenseSidePanelComponent;
  let fixture: ComponentFixture<ExpenseSidePanelComponent>;
  let cashRegisterSpy: jasmine.SpyObj<CashRegisterService>;
  let expensesSpy: jasmine.SpyObj<ExpensesService>;
  let cashStatusSpy: jasmine.SpyObj<CashStatusService>;

  /** Crea el mock del servicio de estado de caja con el bloqueo indicado. */
  function mockCashStatus(block: unknown = null): void {
    cashStatusSpy = jasmine.createSpyObj('CashStatusService', ['checkAction']);
    cashStatusSpy.checkAction.and.returnValue(of(block as never));
  }

  const mockSession = {
    id: 'sess-1',
    business_day_id: 'bd-1',
    owner_user_id: 'u-1',
    opened_at: '2026-06-15T00:00:00Z',
    opened_by: 'u-1',
    opening_amount: 0,
    status: 'OPEN' as const,
  };

  const mockSnapshot = {
    session_id: 'sess-1',
    status: 'OPEN' as const,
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
    expected: { cash: 1000, transfer: 500 },
  };

  const mockGeneralAccount = {
    id: 'acc-general',
    name: 'Caja General',
    type: 'GENERAL_CASH' as const,
    is_active: true,
    current_balance: 5000,
    created_at: '2026-06-15T00:00:00Z',
  };

  function setup(hasActiveSession: boolean, block: unknown = null): void {
    mockCashStatus(block);
    cashRegisterSpy = jasmine.createSpyObj<CashRegisterService>('CashRegisterService', [
      'getActiveSession',
      'getSessionSnapshot',
      'getCashAccounts',
    ]);
    cashRegisterSpy.getActiveSession.and.returnValue(of(hasActiveSession ? mockSession : null));
    cashRegisterSpy.getSessionSnapshot.and.returnValue(of(mockSnapshot));
    cashRegisterSpy.getCashAccounts.and.returnValue(of([mockGeneralAccount]));

    expensesSpy = jasmine.createSpyObj<ExpensesService>('ExpensesService', [
      'create',
      'update',
      'cancel',
    ]);

    TestBed.configureTestingModule({
      imports: [ExpenseSidePanelComponent],
      providers: [
        { provide: CashRegisterService, useValue: cashRegisterSpy },
        { provide: CashStatusService, useValue: cashStatusSpy },
        { provide: ExpensesService, useValue: expensesSpy },
        MessageService,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ExpenseSidePanelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  describe('con caja activa', () => {
    beforeEach(() => setup(true));

    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('hasActiveSession queda true y createSource defaultea a DAILY', () => {
      expect(component.hasActiveSession).toBeTrue();
      expect(component.createSource).toBe('DAILY');
    });

    it('resetForm mantiene DAILY como default cuando hay caja activa', () => {
      component.createSource = 'COMPANY';
      component.resetForm();
      expect(component.createSource).toBe('DAILY');
    });
    describe('anular gasto (baja lógica con motivo, back #172)', () => {
      beforeEach(() => {
        component.editingExpenseId = 'exp-1';
        component.openCancelDialog();
      });

      it('abre el diálogo con el motivo vacío y no deja confirmar sin motivo', () => {
        expect(component.showConfirmCancel).toBeTrue();
        expect(component.cancelReason).toBe('');
        expect(component.canConfirmCancel).toBeFalse();
        component.cancelReason = '  ab ';
        expect(component.canConfirmCancel).toBeFalse();
        component.confirmCancel();
        expect(expensesSpy.cancel).not.toHaveBeenCalled();
      });

      it('el motivo admite hasta CANCEL_REASON_MAX caracteres, sin contar espacios de los bordes', () => {
        component.cancelReason = ` ${'x'.repeat(CANCEL_REASON_MAX)} `;
        expect(component.canConfirmCancel).toBeTrue();
        component.cancelReason = 'x'.repeat(CANCEL_REASON_MAX + 1);
        expect(component.canConfirmCancel).toBeFalse();
        component.cancelReason = 'x'.repeat(CANCEL_REASON_MIN);
        expect(component.canConfirmCancel).toBeTrue();
      });

      it('con motivo anula el gasto enviando el motivo sin espacios de más', () => {
        expensesSpy.cancel.and.returnValue(of(undefined));
        const cancelledSpy = spyOn(component.cancelled, 'emit');
        component.cancelReason = '  cargado dos veces ';
        expect(component.canConfirmCancel).toBeTrue();

        component.confirmCancel();

        expect(expensesSpy.cancel).toHaveBeenCalledWith('exp-1', 'cargado dos veces');
        expect(component.showConfirmCancel).toBeFalse();
        expect(cancelledSpy).toHaveBeenCalled();
      });

      it('si el back rechaza la anulación, el diálogo queda abierto con el motivo', () => {
        expensesSpy.cancel.and.returnValue(
          throwError(() => ({ status: 409, message: 'La caja ya tiene el arqueo declarado.' })),
        );
        const cancelledSpy = spyOn(component.cancelled, 'emit');
        component.cancelReason = 'cargado dos veces';

        component.confirmCancel();

        expect(component.showConfirmCancel).toBeTrue();
        expect(component.cancelReason).toBe('cargado dos veces');
        expect(component.cancelling).toBeFalse();
        expect(cancelledSpy).not.toHaveBeenCalled();
      });
    });
  });

  describe('con caja activa pero falla la consulta de estado', () => {
    beforeEach(() =>
      setup(true, {
        severity: 'error',
        summary: 'Estado de caja desconocido',
        detail: 'x',
        life: 6000,
      }),
    );

    it('submitCreate DAILY bloquea y avisa', () => {
      const addSpy = spyOn(TestBed.inject(MessageService), 'add');
      component.createSource = 'DAILY';
      component.createAmount = 500;
      component.createDescription = 'Gasto del día';
      component.submitCreate();
      expect(expensesSpy.create).not.toHaveBeenCalled();
      expect(component.saving).toBeFalse();
      expect(addSpy).toHaveBeenCalledWith(
        jasmine.objectContaining({ summary: 'Estado de caja desconocido' }),
      );
    });

    it('submitCreate COMPANY no depende de la caja diaria', () => {
      expensesSpy.create.and.returnValue(of({ id: 'exp-2' }) as never);
      component.createSource = 'COMPANY';
      component.createAmount = 500;
      component.createDescription = 'Gasto general';
      component.submitCreate();
      expect(cashStatusSpy.checkAction).not.toHaveBeenCalled();
      expect(expensesSpy.create).toHaveBeenCalledWith(
        jasmine.objectContaining({ source: 'COMPANY' }),
      );
    });

    it('editar un gasto DAILY bloquea y avisa', () => {
      const addSpy = spyOn(TestBed.inject(MessageService), 'add');
      component.editingExpenseId = 'exp-9';
      component.createSource = 'DAILY';
      component.createAmount = 500;
      component.createDescription = 'Gasto del día editado';
      component.submitCreate();
      expect(cashStatusSpy.checkAction).toHaveBeenCalled();
      expect(expensesSpy.update).not.toHaveBeenCalled();
      expect(component.saving).toBeFalse();
      expect(addSpy).toHaveBeenCalledWith(
        jasmine.objectContaining({ summary: 'Estado de caja desconocido' }),
      );
    });

    it('editar un gasto COMPANY no consulta la caja diaria', () => {
      expensesSpy.update.and.returnValue(of({ id: 'exp-9' }) as never);
      component.editingExpenseId = 'exp-9';
      component.createSource = 'COMPANY';
      component.createAmount = 500;
      component.createDescription = 'Gasto general editado';
      component.submitCreate();
      expect(cashStatusSpy.checkAction).not.toHaveBeenCalled();
      expect(expensesSpy.update).toHaveBeenCalled();
    });
  });

  describe('sin caja activa (jornada cerrada)', () => {
    beforeEach(() => setup(false));

    it('hasActiveSession queda false y createSource fuerza a COMPANY', () => {
      expect(component.hasActiveSession).toBeFalse();
      expect(component.createSource).toBe('COMPANY');
    });

    it('resetForm defaultea a COMPANY cuando no hay caja activa', () => {
      component.createSource = 'DAILY';
      component.resetForm();
      expect(component.createSource).toBe('COMPANY');
    });

    it('submitCreate permite registrar un gasto con source COMPANY', () => {
      expensesSpy.create.and.returnValue(
        of({
          id: 'exp-1',
          amount: 750,
          description: 'Gasto a Caja General',
          paymentMethod: 'CASH',
          transferReference: null,
          categoryId: null,
          expenseDate: '2026-06-17',
          source: 'COMPANY',
          createdAt: '2026-06-17T00:00:00Z',
          createdByName: 'Admin',
        } as any),
      );

      component.createAmount = 750;
      component.createDescription = 'Gasto a Caja General';
      component.submitCreate();

      expect(expensesSpy.create).toHaveBeenCalledWith(
        jasmine.objectContaining({ source: 'COMPANY' }),
      );
    });
  });

  describe('con activeSessionOverride provisto por el padre (ej. cash-register page)', () => {
    function setupWithOverride(): void {
      mockCashStatus();
      cashRegisterSpy = jasmine.createSpyObj<CashRegisterService>('CashRegisterService', [
        'getActiveSession',
        'getSessionSnapshot',
        'getCashAccounts',
      ]);
      cashRegisterSpy.getActiveSession.and.returnValue(of(null));
      cashRegisterSpy.getSessionSnapshot.and.returnValue(of(mockSnapshot));
      cashRegisterSpy.getCashAccounts.and.returnValue(of([]));

      expensesSpy = jasmine.createSpyObj<ExpensesService>('ExpensesService', [
        'create',
        'update',
        'cancel',
      ]);

      TestBed.configureTestingModule({
        imports: [ExpenseSidePanelComponent],
        providers: [
          { provide: CashRegisterService, useValue: cashRegisterSpy },
          { provide: CashStatusService, useValue: cashStatusSpy },
          { provide: ExpensesService, useValue: expensesSpy },
          MessageService,
        ],
      }).compileComponents();

      fixture = TestBed.createComponent(ExpenseSidePanelComponent);
      component = fixture.componentInstance;
      component.activeSessionOverride = mockSession;
      component.sessionSnapshotOverride = mockSnapshot;
      component.generalCashBalanceOverride = 5000;
      fixture.detectChanges();
    }

    beforeEach(() => setupWithOverride());

    it('usa el override en vez de pedir su propia sesión/snapshot/cuentas', () => {
      expect(component.hasActiveSession).toBeTrue();
      expect(component.createSource).toBe('DAILY');
      expect(component.dailyAvailable).toBe(1000);
      expect(component.generalAvailable).toBe(5000);
      expect(cashRegisterSpy.getActiveSession).not.toHaveBeenCalled();
      expect(cashRegisterSpy.getSessionSnapshot).not.toHaveBeenCalled();
      expect(cashRegisterSpy.getCashAccounts).not.toHaveBeenCalled();
    });

    it('reacciona a un cambio de activeSessionOverride a null (cierre de jornada)', () => {
      component.activeSessionOverride = null;
      component.sessionSnapshotOverride = null;
      component.ngOnChanges({
        activeSessionOverride: {} as any,
        sessionSnapshotOverride: {} as any,
      });

      expect(component.hasActiveSession).toBeFalse();
      expect(component.createSource).toBe('COMPANY');
      expect(component.dailyAvailable).toBeNull();
    });
  });
});
