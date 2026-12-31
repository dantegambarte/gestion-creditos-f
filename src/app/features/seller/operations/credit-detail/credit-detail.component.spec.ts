import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { HeaderService } from '../../../../core/services/header.service';
import { CashStatus, CashStatusService } from '../../../admin/cash-register/cash-status.service';
import { PaymentsService } from '../../../collector/payments.service';
import { CreditsService } from '../credits.service';
import { CreditDetailComponent } from './credit-detail.component';

describe('CreditDetailComponent — estado de caja', () => {
  /** Crea el componente (sin template) con el estado de caja indicado. */
  function create(status: CashStatus): CreditDetailComponent {
    const creditsSpy = jasmine.createSpyObj('CreditsService', ['getById', 'getPayments']);
    creditsSpy.getById.and.returnValue(NEVER);
    creditsSpy.getPayments.and.returnValue(of([]));
    TestBed.configureTestingModule({
      imports: [CreditDetailComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({})),
            snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) },
          },
        },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: CreditsService, useValue: creditsSpy },
        { provide: PaymentsService, useValue: {} },
        {
          provide: HeaderService,
          useValue: jasmine.createSpyObj('HeaderService', ['set', 'reset']),
        },
        { provide: AuthServiceBase, useValue: { hasRole: () => true, hasAnyRole: () => false } },
        { provide: CashStatusService, useValue: { resolve: () => of(status) } },
      ],
    }).overrideComponent(CreditDetailComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(CreditDetailComponent);
    fixture.componentInstance.ngOnInit();
    return fixture.componentInstance;
  }

  it('un error de consulta queda como estado desconocido, no como caja cerrada', () => {
    const c = create('UNKNOWN');
    expect(c.isCashUnknown).toBeTrue();
    expect(c.isCashClosed).toBeFalse();
    expect(c.isApproveBlocked).toBeTrue();
  });

  it('sin caja abierta queda como caja cerrada', () => {
    const c = create('CLOSED');
    expect(c.isCashClosed).toBeTrue();
    expect(c.isCashUnknown).toBeFalse();
    expect(c.isApproveBlocked).toBeTrue();
  });

  it('con caja abierta no bloquea', () => {
    const c = create('OPEN');
    expect(c.isApproveBlocked).toBeFalse();
  });
});

describe('CreditDetailComponent — etiquetas y totales', () => {
  let c: CreditDetailComponent;

  beforeEach(() => {
    const creditsSpy = jasmine.createSpyObj('CreditsService', ['getById']);
    creditsSpy.getById.and.returnValue(NEVER);
    TestBed.configureTestingModule({
      imports: [CreditDetailComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})) } },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: CreditsService, useValue: creditsSpy },
        { provide: PaymentsService, useValue: {} },
        { provide: HeaderService, useValue: jasmine.createSpyObj('HeaderService', ['set']) },
        {
          provide: AuthServiceBase,
          useValue: { hasRole: () => true, hasAnyRole: () => true },
        },
        { provide: CashStatusService, useValue: { resolve: () => of('OPEN') } },
      ],
    }).overrideComponent(CreditDetailComponent, { set: { template: '' } });
    c = TestBed.createComponent(CreditDetailComponent).componentInstance;
  });

  it('traduce estados, frecuencias y medios de pago', () => {
    expect(c.statusLabel('ACTIVE')).toBe('Activo');
    expect(c.statusSeverity('REJECTED')).toBe('danger');
    expect(c.frequencyLabel('WEEKLY')).toBe('Semanal');
    expect(c.frequencyLabel('OTHER')).toBe('OTHER');
    expect(c.frequencyUnitLabel('MONTHLY')).toBe('mes');
    expect(c.frequencyUnitLabel('OTHER')).toBe('');
    expect(c.paymentMethodLabel('MIXED')).toBe('Efectivo + Transferencia');
    expect(c.paymentMethodLabel(null)).toBe('Sin especificar');
    expect(c.variantLabel({ color: 'Rojo', size: 'M' } as never)).toBe('Rojo / M');
    expect(c.variantLabel({} as never)).toBe('—');
  });

  it('abre los diálogos de acción y actualiza cuotas en la lista', () => {
    c.openApproveDialog();
    c.openRejectDialog();
    c.openRefinanceDialog();
    c.openRenewDialog();
    c.openPlanChangeDialog();
    c.openWriteOffDialog();
    expect(c.showApproveDialog && c.showRejectDialog && c.showRefinanceDialog).toBeTrue();
    expect(c.showRenewDialog && c.showPlanChangeDialog && c.showWriteOffDialog).toBeTrue();

    c.credit = { installments: [{ id: 'i1', status: 'PENDING' }] } as never;
    c.updateInstallmentInList({ id: 'i1', status: 'PAID' } as never);
    const after = c.credit as unknown as { installments: { status: string }[] };
    expect(after.installments[0].status).toBe('PAID');
    expect(c.planAlreadyChanged).toBeFalse();
  });

  it('sin crédito cargado los totales y la cadena quedan vacíos', () => {
    expect(c.settlementTotalAmount).toBe(0);
    expect(c.totalToReturn).toBe(0);
    expect(c.totalInterest).toBe(0);
    expect(c.effectiveRate).toBeNull();
    expect(c.predecessorCreditId).toBeNull();
    expect(c.successorCreditId).toBeNull();
    expect(c.hasPendingPayments).toBeFalse();
    expect(c.installmentAmount).toBeNull();
  });

  it('calcula totales e interés con cuotas vigentes', () => {
    c.credit = {
      status: 'ACTIVE',
      financedAmount: 1000,
      interestRate: 0.5,
      installments: [
        { status: 'PENDING', amountDue: 600, amountPaid: 100 },
        { status: 'PAID', amountDue: 600, amountPaid: 600 },
        { status: 'WRITTEN_OFF', amountDue: 600, amountPaid: 0 },
      ],
    } as never;
    expect(c.totalToReturn).toBe(1200);
    expect(c.totalInterest).toBe(200);
    expect(c.settlementTotalAmount).toBe(500);
    expect(c.effectiveRate).toBe(0.5);
    expect(c.canActOnInstallments).toBeTrue();
    expect(c.canScheduleVisits).toBeTrue();
  });

  describe('total pagado (#234)', () => {
    /** Carga en el componente un crédito aprobado, sin anticipo ni cuotas salvo que se indique. */
    function load(data: Record<string, unknown>): void {
      c.credit = {
        status: 'ACTIVE',
        approvedAt: '2026-11-01T00:00:00Z',
        downPayment: 0,
        installments: [],
        ...data,
      } as never;
    }

    it('sin crédito cargado es 0', () => {
      expect(c.paidTotalAmount).toBe(0);
    });

    it('sin cobros es 0', () => {
      load({ installments: [{ status: 'PENDING', amountDue: 600, amountPaid: 0 }] });
      expect(c.paidTotalAmount).toBe(0);
    });

    it('suma lo pagado de todas las cuotas, sea cual sea su estado', () => {
      load({
        installments: [
          { status: 'PAID', amountDue: 600, amountPaid: 600 },
          { status: 'PARTIAL', amountDue: 600, amountPaid: 250 },
          { status: 'OVERDUE', amountDue: 600, amountPaid: 100 },
          { status: 'WRITTEN_OFF', amountDue: 600, amountPaid: 50 },
          { status: 'PENDING', amountDue: 600, amountPaid: 0 },
        ],
      });
      expect(c.paidTotalAmount).toBe(1000);
    });

    it('suma el anticipo de un crédito aprobado', () => {
      load({
        downPayment: 5000,
        installments: [{ status: 'PAID', amountDue: 600, amountPaid: 600 }],
      });
      expect(c.paidTotalAmount).toBe(5600);
    });

    it('no suma el anticipo si el crédito no fue aprobado', () => {
      load({ approvedAt: null, downPayment: 5000 });
      expect(c.paidTotalAmount).toBe(0);
    });

    it('no suma el anticipo de un crédito rechazado, aunque tenga approvedAt', () => {
      load({ status: 'REJECTED', downPayment: 5000 });
      expect(c.paidTotalAmount).toBe(0);
    });

    it('no suma el anticipo de un crédito vencido sin aprobar', () => {
      load({ status: 'EXPIRED', approvedAt: null, downPayment: 5000 });
      expect(c.paidTotalAmount).toBe(0);
    });

    it('cuenta una sola vez las cuotas adelantadas', () => {
      load({
        prepaidInstallments: 2,
        installments: [
          { installmentNumber: 1, status: 'PAID', amountDue: 600, amountPaid: 600 },
          { installmentNumber: 2, status: 'PAID', amountDue: 600, amountPaid: 600 },
          { installmentNumber: 3, status: 'PENDING', amountDue: 600, amountPaid: 0 },
        ],
      });
      expect(c.paidTotalAmount).toBe(1200);
    });

    it('no cuenta las precargas pendientes de rendir', () => {
      load({
        installments: [
          { status: 'PARTIAL', amountDue: 600, amountPaid: 100, pendingPrecargaAmount: 500 },
        ],
      });
      expect(c.paidTotalAmount).toBe(100);
    });

    it('suma en centavos, sin error de punto flotante', () => {
      load({
        downPayment: 0.1,
        installments: [{ status: 'PARTIAL', amountDue: 600, amountPaid: 0.2 }],
      });
      expect(c.paidTotalAmount).toBe(0.3);
    });
  });
});

describe('CreditDetailComponent — cliente y pagado en el template real (#234)', () => {
  const CUSTOMER = 'María Fernanda de los Ángeles Etchegaray Villanueva Rodríguez';

  /** Cuota de 60.000 con lo pagado y el estado indicados. */
  const installment = (n: number, amountPaid: number, status: string) => ({
    id: `i${n}`,
    installmentNumber: n,
    dueDate: `2026-1${n - 1}-01`,
    amountDue: 60000,
    amountPaid,
    penaltyAmount: 0,
    status,
    pendingPrecargaAmount: 0,
  });

  /** Renderiza el componente con su template real y una venta con anticipo de 20.000. */
  function render(): HTMLElement {
    const creditsSpy = jasmine.createSpyObj('CreditsService', ['getById', 'getPayments']);
    creditsSpy.getById.and.returnValue(
      of({
        id: 'c1',
        type: 'SALE',
        paymentCondition: 'FINANCED',
        status: 'ACTIVE',
        createdAt: '2026-10-01T00:00:00Z',
        approvedAt: '2026-10-01T00:00:00Z',
        customerId: 'cust-1',
        customerName: CUSTOMER,
        createdByName: 'Vendedor Demo',
        totalAmount: 200000,
        financedAmount: 180000,
        downPayment: 20000,
        prepaidInstallments: 0,
        installmentsCount: 3,
        paymentFrequency: 'MONTHLY',
        interestRate: 0,
        units: [],
        installments: [
          installment(1, 60000, 'PAID'),
          installment(2, 30000, 'PARTIAL'),
          installment(3, 0, 'PENDING'),
        ],
      }),
    );
    TestBed.configureTestingModule({
      imports: [CreditDetailComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 'c1' })),
            snapshot: {
              paramMap: convertToParamMap({ id: 'c1' }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
        { provide: CreditsService, useValue: creditsSpy },
        { provide: PaymentsService, useValue: { listByCredit: () => of([]) } },
        {
          provide: HeaderService,
          useValue: jasmine.createSpyObj('HeaderService', ['set', 'reset']),
        },
        { provide: AuthServiceBase, useValue: { hasRole: () => true, hasAnyRole: () => true } },
        {
          provide: CashStatusService,
          useValue: { resolve: () => of('OPEN'), checkAction: () => of(null) },
        },
      ],
    });
    const fixture = TestBed.createComponent(CreditDetailComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  /** Texto de un elemento con los espacios normalizados (el ARS usa espacio duro). */
  const textOf = (root: HTMLElement, selector: string): string =>
    (root.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('el encabezado muestra solo el nombre, en un h1 antes de las métricas', () => {
    const root = render();
    const name = root.querySelector<HTMLElement>('[data-cy="credit-detail-customer"]')!;

    expect(textOf(root, '[data-cy="credit-detail-customer"]')).toBe(CUSTOMER);
    expect(name.tagName).toBe('H1');
    const metrics = Array.from(root.querySelectorAll<HTMLElement>('.ud-label')).find(
      (label) => label.textContent?.trim() === 'Monto total a devolver',
    )!;
    expect(name.compareDocumentPosition(metrics) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(name.classList).toContain('text-3xl');
    expect(name.classList).toContain('lg:text-4xl');
    expect(name.classList).toContain('font-extrabold');
    expect(name.classList).toContain('break-words');
    expect(name.classList).not.toContain('truncate');
  });

  it('la columna del cronograma puede encogerse para que la tabla no desborde la página', () => {
    const panel = render().querySelector('app-credit-schedule-panel')!;

    expect(panel.parentElement!.classList).toContain('min-w-0');
  });

  it('la franja recibe el total pagado y lo que falta pagar en su lugar', () => {
    const root = render();

    expect(textOf(root, '[data-cy="credit-schedule-paid"]')).toBe('Pagado $ 110.000');
    expect(textOf(root, '[data-cy="credit-schedule-owed"]')).toBe('Falta pagar $ 90.000');
  });
});

describe('CreditDetailComponent — cobrar como precarga (#195)', () => {
  /** Crea el componente (sin template) con el rol indicado. */
  function create(role: string): CreditDetailComponent {
    const creditsSpy = jasmine.createSpyObj('CreditsService', ['getById']);
    creditsSpy.getById.and.returnValue(NEVER);
    TestBed.configureTestingModule({
      imports: [CreditDetailComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})) } },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: CreditsService, useValue: creditsSpy },
        { provide: PaymentsService, useValue: {} },
        {
          provide: HeaderService,
          useValue: jasmine.createSpyObj('HeaderService', ['set', 'reset']),
        },
        {
          provide: AuthServiceBase,
          useValue: {
            hasRole: (r: string) => r === role,
            hasAnyRole: (rs: string[]) => rs.includes(role),
          },
        },
        { provide: CashStatusService, useValue: { resolve: () => of('OPEN') } },
      ],
    }).overrideComponent(CreditDetailComponent, { set: { template: '' } });
    return TestBed.createComponent(CreditDetailComponent).componentInstance;
  }

  it('el vendedor-cobrador puede cobrar en un crédito activo', () => {
    const c = create('SELLER_COLLECTOR');
    c.credit = { status: 'ACTIVE', installments: [] } as never;
    expect(c.canPreloadPayments).toBeTrue();
  });

  it('no en un crédito que no está activo', () => {
    const c = create('SELLER_COLLECTOR');
    c.credit = { status: 'SETTLED', installments: [] } as never;
    expect(c.canPreloadPayments).toBeFalse();
  });

  it('ni el vendedor, ni el cobrador puro, ni el admin (que tiene su cobro directo)', () => {
    for (const role of ['SELLER', 'COLLECTOR', 'ADMIN']) {
      TestBed.resetTestingModule();
      const c = create(role);
      c.credit = { status: 'ACTIVE', installments: [] } as never;
      expect(c.canPreloadPayments).withContext(role).toBeFalse();
    }
  });
});

describe('CreditDetailComponent — cancelación anticipada', () => {
  /** Crea el componente con la lista de pagos respondiendo según `list$`. */
  function create(list$: Observable<unknown>): CreditDetailComponent {
    const creditsSpy = jasmine.createSpyObj('CreditsService', ['getById']);
    creditsSpy.getById.and.returnValue(NEVER);
    TestBed.configureTestingModule({
      imports: [CreditDetailComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})) } },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: CreditsService, useValue: creditsSpy },
        { provide: PaymentsService, useValue: { listByCredit: () => list$ } },
        { provide: HeaderService, useValue: jasmine.createSpyObj('HeaderService', ['set']) },
        { provide: AuthServiceBase, useValue: { hasRole: () => true, hasAnyRole: () => true } },
        { provide: CashStatusService, useValue: { resolve: () => of('OPEN') } },
      ],
    }).overrideComponent(CreditDetailComponent, { set: { template: '' } });
    const c = TestBed.createComponent(CreditDetailComponent).componentInstance;
    c.credit = { id: 'c1' } as never;
    return c;
  }

  it('no abre el diálogo si no se pudieron cargar los pagos', () => {
    const c = create(throwError(() => new Error('500')));
    c.openSettlementDialog();
    expect(c.showSettlementDialog).toBeFalse();
  });

  it('abre el diálogo cuando los pagos cargan', () => {
    const c = create(of([]));
    c.openSettlementDialog();
    expect(c.showSettlementDialog).toBeTrue();
  });
});

describe('CreditDetailComponent — vista previa antes de aprobar (#219)', () => {
  function create(role: string): CreditDetailComponent {
    const creditsSpy = jasmine.createSpyObj('CreditsService', ['getById']);
    creditsSpy.getById.and.returnValue(NEVER);
    TestBed.configureTestingModule({
      imports: [CreditDetailComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})) } },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: CreditsService, useValue: creditsSpy },
        { provide: PaymentsService, useValue: {} },
        {
          provide: HeaderService,
          useValue: jasmine.createSpyObj('HeaderService', ['set', 'reset']),
        },
        {
          provide: AuthServiceBase,
          useValue: {
            hasRole: (r: string) => r === role,
            hasAnyRole: (rs: string[]) => rs.includes(role),
          },
        },
        { provide: CashStatusService, useValue: { resolve: () => of('OPEN') } },
      ],
    }).overrideComponent(CreditDetailComponent, { set: { template: '' } });
    return TestBed.createComponent(CreditDetailComponent).componentInstance;
  }

  it('el admin la ve en un crédito pendiente de aprobación', () => {
    const c = create('ADMIN');
    c.credit = { status: 'PENDING_APPROVAL', installments: [] } as never;
    expect(c.showApprovalPreview).toBeTrue();
  });

  it('el admin no la ve en un crédito ya aprobado (vuelve el cronograma real)', () => {
    const c = create('ADMIN');
    c.credit = { status: 'ACTIVE', installments: [] } as never;
    expect(c.showApprovalPreview).toBeFalse();
  });

  it('los demás roles no la ven, aunque el crédito esté pendiente', () => {
    for (const role of ['SELLER', 'SELLER_COLLECTOR', 'COLLECTOR']) {
      TestBed.resetTestingModule();
      const c = create(role);
      c.credit = { status: 'PENDING_APPROVAL', installments: [] } as never;
      expect(c.showApprovalPreview).withContext(role).toBeFalse();
    }
  });
});

describe('CreditDetailComponent — vista del cobrador (#239)', () => {
  /** Crea el componente (sin template) con el rol indicado y carga un préstamo. */
  function create(role: string) {
    const creditsSpy = jasmine.createSpyObj('CreditsService', ['getById']);
    creditsSpy.getById.and.returnValue(
      of({ type: 'LOAN', customerName: 'Cliente De Prueba', installments: [] }),
    );
    const header = jasmine.createSpyObj<HeaderService>('HeaderService', ['set', 'reset']);
    TestBed.configureTestingModule({
      imports: [CreditDetailComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 'c1' })),
            snapshot: { paramMap: convertToParamMap({ id: 'c1' }) },
          },
        },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: CreditsService, useValue: creditsSpy },
        { provide: PaymentsService, useValue: {} },
        { provide: HeaderService, useValue: header },
        {
          provide: AuthServiceBase,
          useValue: {
            hasRole: (r: string) => r === role,
            hasAnyRole: (rs: string[]) => rs.includes(role),
          },
        },
        { provide: CashStatusService, useValue: { resolve: () => of('OPEN') } },
      ],
    }).overrideComponent(CreditDetailComponent, { set: { template: '' } });
    const c = TestBed.createComponent(CreditDetailComponent).componentInstance;
    c.ngOnInit();
    return { c, header };
  }

  const detail = { label: 'Préstamo — Cliente De Prueba' };
  const operations = { label: 'Operaciones', route: '/seller/operations' };

  it('el cobrador no tiene el breadcrumb hacia el listado de operaciones', () => {
    const { header } = create('COLLECTOR');

    expect(header.set.calls.allArgs()).toEqual([[[{ label: 'Detalle' }]], [[detail]]]);
  });

  it('los demás roles lo conservan', () => {
    for (const role of ['ADMIN', 'SELLER', 'SELLER_COLLECTOR']) {
      TestBed.resetTestingModule();
      const { header } = create(role);
      expect(header.set.calls.allArgs())
        .withContext(role)
        .toEqual([[[operations, { label: 'Detalle' }]], [[operations, detail]]]);
    }
  });

  it('el cobrador no ve datos financieros', () => {
    expect(create('COLLECTOR').c.canViewFinancialData).toBeFalse();
  });

  it('el admin sí ve datos financieros', () => {
    expect(create('ADMIN').c.canViewFinancialData).toBeTrue();
  });
});
