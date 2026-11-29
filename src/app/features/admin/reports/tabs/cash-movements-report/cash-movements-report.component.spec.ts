import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CashRegisterService } from '../../../cash-register/cash-register.service';
import { BusinessDayListItem } from '../../../models/business-day.model';
import { CashSessionListItem } from '../../../models/cash-session.model';
import { CashMovementReport, GeneralCashMovementReport } from '../../report.models';
import { ReportsService } from '../../reports.service';
import { CashMovementsReportComponent } from './cash-movements-report.component';

const mockBusinessDay: BusinessDayListItem = {
  id: 'bd-1',
  business_date: '2026-06-10',
  branch_id: 'branch-1',
  branch_name: 'Sucursal Centro',
  status: 'CLOSED',
  opened_at: '2026-06-10T08:00:00.000Z',
};

const mockSession: CashSessionListItem = {
  id: 'cs-1',
  business_day_id: 'bd-1',
  owner_user_id: 'user-1',
  opened_at: '2026-06-10T08:00:00.000Z',
  opened_by: 'user-1',
  opening_amount: 1000,
  status: 'CLOSED',
  summary: null,
};

const mockReport: CashMovementReport = {
  summary: {
    totalMovements: 2,
    totalCollections: 5000,
    totalDownPayments: 1000,
    totalExpenses: 300,
    totalDrops: 2000,
    totalLoans: 0,
    totalManualIncomes: 0,
    totalRefunds: 0,
  },
  rows: [
    {
      id: 'm1',
      type: 'COBRO',
      occurredAt: '2026-06-10T10:00:00.000Z',
      cashSessionId: 'cs-1',
      businessDate: '2026-06-10',
      branchName: 'Sucursal Centro',
      shiftLabel: null,
      amount: 5000,
      paymentMethod: 'MIXED',
      description: 'Cobro cuota #1 · Juan Pérez',
      performedByName: 'Admin',
      transferReference: 'TR-1',
      customerId: 'cust-1',
      customerName: 'Juan Pérez',
      customerDni: '30111222',
      creditId: 'credit-1',
      creditType: 'SALE',
      installmentId: 'inst-1',
      installmentNumber: 1,
      expenseCategoryId: null,
      expenseCategoryName: null,
      expenseSource: null,
      dropDestination: null,
      dropReason: null,
      dropStatus: null,
      receiptReference: null,
      conversionSourceMethod: null,
      conversionTargetMethod: null,
      conversionCriteria: null,
      productSummary: 'Moto 110 · U-001',
    },
  ],
};

const mockGeneralReport: GeneralCashMovementReport = {
  summary: { totalMovements: 2, totalIn: 1200, totalOut: 500 },
  rows: [
    {
      id: 'gm-1',
      movementType: 'MANUAL_INCOME',
      direction: 'IN',
      amount: 1200,
      amountCash: 1200,
      amountTransfer: 0,
      description: 'Aporte de capital',
      beneficiaryName: null,
      referenceType: null,
      referenceId: null,
      createdAt: '2026-06-17T10:00:00.000Z',
      performedByName: 'Admin',
    },
    {
      id: 'gm-2',
      movementType: 'EXPENSE',
      direction: 'OUT',
      amount: 500,
      amountCash: 500,
      amountTransfer: 0,
      description: 'Gasto a Caja General',
      beneficiaryName: null,
      referenceType: 'EXPENSE',
      referenceId: 'exp-1',
      createdAt: '2026-06-17T11:00:00.000Z',
      performedByName: 'Admin',
    },
  ],
  conversions: [],
};

describe('CashMovementsReportComponent', () => {
  let component: CashMovementsReportComponent;
  let fixture: ComponentFixture<CashMovementsReportComponent>;
  let cashRegisterSpy: jasmine.SpyObj<CashRegisterService>;
  let reportsSpy: jasmine.SpyObj<ReportsService>;
  let routerSpy: jasmine.SpyObj<Router>;
  let routeStub: {
    snapshot: { queryParamMap: ReturnType<typeof convertToParamMap> };
  };

  beforeEach(async () => {
    cashRegisterSpy = jasmine.createSpyObj('CashRegisterService', [
      'listBusinessDays',
      'listSessionsByBusinessDay',
    ]);
    reportsSpy = jasmine.createSpyObj('ReportsService', [
      'getCashMovementsReport',
      'getGeneralCashMovementsReport',
    ]);
    routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    routeStub = { snapshot: { queryParamMap: convertToParamMap({}) } };

    cashRegisterSpy.listBusinessDays.and.returnValue(of([mockBusinessDay]));
    cashRegisterSpy.listSessionsByBusinessDay.and.returnValue(of([mockSession]));
    reportsSpy.getCashMovementsReport.and.returnValue(of(mockReport));
    reportsSpy.getGeneralCashMovementsReport.and.returnValue(of(mockGeneralReport));

    await TestBed.configureTestingModule({
      imports: [CashMovementsReportComponent],
      providers: [
        { provide: CashRegisterService, useValue: cashRegisterSpy },
        { provide: ReportsService, useValue: reportsSpy },
        { provide: Router, useValue: routerSpy },
        { provide: ActivatedRoute, useValue: routeStub },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CashMovementsReportComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  describe('rangeValid', () => {
    it('es true cuando dateFrom <= dateTo', () => {
      component.dateFrom = '2026-06-01';
      component.dateTo = '2026-06-10';
      expect(component.rangeValid).toBeTrue();
    });

    it('es false cuando dateFrom > dateTo', () => {
      component.dateFrom = '2026-06-15';
      component.dateTo = '2026-06-01';
      expect(component.rangeValid).toBeFalse();
    });

    it('es false cuando falta alguna fecha', () => {
      component.dateFrom = '';
      component.dateTo = '2026-06-10';
      expect(component.rangeValid).toBeFalse();
    });
  });

  describe('consult', () => {
    it('marca dateError y no consulta jornadas si el rango es inválido', () => {
      component.dateFrom = '2026-06-15';
      component.dateTo = '2026-06-01';
      cashRegisterSpy.listBusinessDays.calls.reset();

      component.consult();

      expect(component.dateError).toBeTruthy();
      expect(cashRegisterSpy.listBusinessDays).not.toHaveBeenCalled();
    });

    it('carga las jornadas del rango cuando es válido', () => {
      component.dateFrom = '2026-06-01';
      component.dateTo = '2026-06-10';

      component.consult();

      expect(cashRegisterSpy.listBusinessDays).toHaveBeenCalledWith({
        dateFrom: '2026-06-01',
        dateTo: '2026-06-10',
      });
      expect(component.businessDays).toEqual([mockBusinessDay]);
      expect(component.dateError).toBe('');
    });

    it('expone el error cuando falla la consulta de jornadas', () => {
      const err = { status: 500, message: 'boom' } as any;
      cashRegisterSpy.listBusinessDays.and.returnValue(throwError(() => err));

      component.consult();

      expect(component.daysError).toBe(err);
    });
  });

  describe('businessDayOptions', () => {
    it('mapea jornadas a opciones con label legible', () => {
      component.businessDays = [mockBusinessDay];
      const options = component.businessDayOptions;
      expect(options.length).toBe(1);
      expect(options[0].value).toBe('bd-1');
      expect(options[0].label).toBe('10/06/2026');
    });
  });

  describe('onSelectBusinessDay', () => {
    it('resetea el estado cuando se deselecciona la jornada', () => {
      component.sessions = [mockSession];
      component.selectedSessionId = 'cs-1';
      component.report = mockReport;

      component.onSelectBusinessDay(null);

      expect(component.selectedBusinessDayId).toBeNull();
      expect(component.sessions).toEqual([]);
      expect(component.selectedSessionId).toBeNull();
      expect(component.report).toBeNull();
    });

    it('carga la caja de la jornada y dispara el reporte de movimientos', () => {
      component.onSelectBusinessDay('bd-1');

      expect(cashRegisterSpy.listSessionsByBusinessDay).toHaveBeenCalledWith('bd-1');
      expect(component.sessions).toEqual([mockSession]);
      expect(component.selectedSessionId).toBe('cs-1');
      expect(reportsSpy.getCashMovementsReport).toHaveBeenCalledWith('cs-1');
      expect(component.report).toEqual(mockReport);
    });

    it('expone el error cuando falla la consulta del reporte', () => {
      const err = { status: 500, message: 'boom' } as any;
      reportsSpy.getCashMovementsReport.and.returnValue(throwError(() => err));

      component.onSelectBusinessDay('bd-1');

      expect(component.reportError).toBe(err);
    });

    it('no dispara el reporte si la jornada no tiene cajas', () => {
      cashRegisterSpy.listSessionsByBusinessDay.and.returnValue(of([]));

      component.onSelectBusinessDay('bd-1');

      expect(component.sessions).toEqual([]);
      expect(component.selectedSessionId).toBeNull();
      expect(reportsSpy.getCashMovementsReport).not.toHaveBeenCalled();
    });
  });

  describe('etiquetas y estilos', () => {
    it('typeLabel traduce los tipos conocidos', () => {
      expect(component.typeLabel('COBRO')).toBe('Cobro');
      expect(component.typeLabel('ENGANCHE')).toBe('Enganche');
      expect(component.typeLabel('GASTO')).toBe('Gasto');
      expect(component.typeLabel('DROP')).toBe('Drop');
      expect(component.typeLabel('CONVERSION')).toBe('Conversión');
      expect(component.typeLabel('PRESTAMO')).toBe('Préstamo');
      expect(component.typeLabel('REINTEGRO')).toBe('Reintegro');
      expect(component.typeLabel('INGRESO_MANUAL')).toBe('Ingreso manual');
    });

    it('amountPrefix marca en negativo préstamos y reintegros', () => {
      expect(component.amountPrefix('PRESTAMO')).toBe('−');
      expect(component.amountPrefix('REINTEGRO')).toBe('−');
      expect(component.amountPrefix('COBRO')).toBe('');
    });

    it('methodLabel traduce métodos conocidos y combinaciones de conversión', () => {
      expect(component.methodLabel('CASH')).toBe('Efectivo');
      expect(component.methodLabel('TRANSFER')).toBe('Transferencia');
      expect(component.methodLabel('MIXED')).toBe('Mixto');
      expect(component.methodLabel('CASH_TRANSFER')).toBe('Efectivo → Transferencia');
      expect(component.methodLabel('TRANSFER_CASH')).toBe('Transferencia → Efectivo');
    });

    it('methodLabel devuelve el valor crudo si no hay traducción', () => {
      expect(component.methodLabel('OTRO')).toBe('OTRO');
    });

    it('methodLabel muestra guion cuando no hay método', () => {
      expect(component.methodLabel('')).toBe('—');
    });

    it('typeBadgeClasses asigna colores según el tipo', () => {
      expect(component.typeBadgeClasses('COBRO')).toContain('emerald');
      expect(component.typeBadgeClasses('ENGANCHE')).toContain('emerald');
      expect(component.typeBadgeClasses('GASTO')).toContain('red');
      expect(component.typeBadgeClasses('DROP')).toContain('amber');
      expect(component.typeBadgeClasses('CONVERSION')).toContain('--ff-secondary');
    });
  });

  describe('formateo', () => {
    it('formatCurrency delega en FormatService', () => {
      expect(component.formatCurrency(1000)).toBe(component.format.currency(1000));
    });

    it('formatDateTime delega en DateService con formato dd/MM/yyyy HH:mm', () => {
      const iso = '2026-06-10T10:00:00.000Z';
      expect(component.formatDateTime(iso)).toContain('10/06/2026');
    });
  });

  describe('detalle de movimiento', () => {
    it('abre y cierra el movimiento seleccionado', () => {
      const row = mockReport.rows[0];

      component.openMovementDetail(row);

      expect(component.selectedMovement).toBe(row);

      component.closeMovementDetail();

      expect(component.selectedMovement).toBeNull();
    });

    it('detecta contexto comercial cuando hay cliente, crédito o producto', () => {
      expect(component.hasCommercialContext(mockReport.rows[0])).toBeTrue();
    });

    it('traduce el tipo de crédito visible en el detalle', () => {
      expect(component.creditTypeLabel('SALE')).toBe('Venta');
      expect(component.creditTypeLabel('LOAN')).toBe('Préstamo');
      expect(component.creditTypeLabel(null)).toBe('—');
    });

    it('permite ir a la operación cuando el movimiento tiene crédito', () => {
      const row = mockReport.rows[0];
      component.selectedMovement = row;
      component.dateFrom = '2026-06-01';
      component.dateTo = '2026-06-10';
      component.selectedBusinessDayId = 'bd-1';
      component.selectedSessionId = 'cs-1';

      expect(component.canOpenOperation(row)).toBeTrue();

      component.openOperation(row);

      expect(component.selectedMovement).toBeNull();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/admin/operations', 'credit-1'], {
        queryParams: {
          returnTo: 'admin-reports',
          tab: 'cashMovements',
          dateFrom: '2026-06-01',
          dateTo: '2026-06-10',
          businessDayId: 'bd-1',
          cashSessionId: 'cs-1',
        },
      });
    });

    it('no navega a operación si el movimiento no tiene crédito', () => {
      const row = { ...mockReport.rows[0], creditId: null };

      expect(component.canOpenOperation(row)).toBeFalse();

      component.openOperation(row);

      expect(routerSpy.navigate).not.toHaveBeenCalled();
    });
  });

  describe('ngOnInit', () => {
    it('dispara consult() al inicializar el componente', () => {
      fixture.detectChanges();
      expect(cashRegisterSpy.listBusinessDays).toHaveBeenCalled();
    });

    it('restaura rango, jornada y caja desde query params', () => {
      routeStub.snapshot.queryParamMap = convertToParamMap({
        dateFrom: '2026-06-01',
        dateTo: '2026-06-10',
        businessDayId: 'bd-1',
        cashSessionId: 'cs-1',
      });

      fixture.detectChanges();

      expect(cashRegisterSpy.listBusinessDays).toHaveBeenCalledWith({
        dateFrom: '2026-06-01',
        dateTo: '2026-06-10',
      });
      expect(component.selectedBusinessDayId).toBe('bd-1');
      expect(component.selectedSessionId).toBe('cs-1');
      expect(reportsSpy.getCashMovementsReport).toHaveBeenCalledWith('cs-1');
    });
  });

  describe('ámbito Caja General', () => {
    beforeEach(() => {
      component.dateFrom = '2026-06-01';
      component.dateTo = '2026-06-17';
    });

    it('onScopeChange a GENERAL limpia el estado de jornada y consulta el reporte general', () => {
      component.businessDays = [mockBusinessDay];
      component.selectedBusinessDayId = 'bd-1';
      component.report = mockReport;

      component.onScopeChange('GENERAL');

      expect(component.scope).toBe('GENERAL');
      expect(component.businessDays).toEqual([]);
      expect(component.selectedBusinessDayId).toBeNull();
      expect(component.report).toBeNull();
      expect(reportsSpy.getGeneralCashMovementsReport).toHaveBeenCalledWith({
        dateFrom: '2026-06-01',
        dateTo: '2026-06-17',
      });
      expect(component.generalReport).toEqual(mockGeneralReport);
    });

    it('onScopeChange a JORNADA limpia el estado general y vuelve a buscar jornadas', () => {
      component.onScopeChange('GENERAL');
      cashRegisterSpy.listBusinessDays.calls.reset();

      component.onScopeChange('JORNADA');

      expect(component.scope).toBe('JORNADA');
      expect(component.generalReport).toBeNull();
      expect(cashRegisterSpy.listBusinessDays).toHaveBeenCalled();
    });

    it('consult() respeta el scope activo al disparar la búsqueda', () => {
      component.scope = 'GENERAL';
      cashRegisterSpy.listBusinessDays.calls.reset();

      component.consult();

      expect(cashRegisterSpy.listBusinessDays).not.toHaveBeenCalled();
      expect(reportsSpy.getGeneralCashMovementsReport).toHaveBeenCalled();
    });

    it('expone el error cuando falla la consulta del reporte general', () => {
      const err = { status: 500, message: 'boom' } as any;
      reportsSpy.getGeneralCashMovementsReport.and.returnValue(throwError(() => err));

      component.onScopeChange('GENERAL');

      expect(component.generalReportError).toBe(err);
    });

    it('generalTypeLabel traduce los tipos conocidos de Caja General', () => {
      expect(component.generalTypeLabel('MANUAL_INCOME')).toBe('Ingreso manual');
      expect(component.generalTypeLabel('EXPENSE')).toBe('Gasto');
      expect(component.generalTypeLabel('ADJUSTMENT')).toBe('Ajuste');
      expect(component.generalTypeLabel('DROP_IN')).toBe('Drop');
      expect(component.generalTypeLabel('SUPPLIER_PAYMENT')).toBe('Pago a proveedor');
      expect(component.generalTypeLabel('SALARY_PAYMENT')).toBe('Pago de sueldo');
    });

    it('directionBadgeClasses distingue IN (verde) de OUT (rojo)', () => {
      expect(component.directionBadgeClasses('IN')).toContain('emerald');
      expect(component.directionBadgeClasses('OUT')).toContain('red');
    });
  });
});
