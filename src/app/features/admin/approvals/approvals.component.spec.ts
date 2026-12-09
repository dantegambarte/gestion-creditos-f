import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { CreditDetail } from '../../seller/models/credit.model';
import { MessageService } from 'primeng/api';
import { ApprovalsComponent } from './approvals.component';
import { CashRegisterService } from '../cash-register/cash-register.service';
import { CashStatusService } from '../cash-register/cash-status.service';
import { CreditsService } from '../../seller/operations/credits.service';
import { DateService } from '../../../core/services/date.service';
import { RouterTestingModule } from '@angular/router/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Credit } from '../../seller/models/credit.model';
import { AuthServiceBase } from '../../../core/auth/auth-service.base';

const MOCK_CREDITS: Credit[] = [
  {
    id: 'CR001',
    type: 'SALE',
    totalAmount: 35000,
    installmentsCount: 12,
    paymentFrequency: 'MONTHLY',
    interestRate: 5,
    effectiveRate: 5,
    totalToReturn: null,
    collectorName: null,
    status: 'PENDING_APPROVAL',
    createdAt: '2026-04-15T10:00:00Z',
    approvedAt: null,
    customerId: 'cust-1',
    customerName: 'Juan Pérez',
    customerDni: '12345678',
    createdById: 'seller-1',
    createdByName: 'María S.',
  },
  {
    id: 'CR002',
    type: 'LOAN',
    totalAmount: 15000,
    installmentsCount: 6,
    paymentFrequency: 'MONTHLY',
    interestRate: 5,
    effectiveRate: 5,
    totalToReturn: null,
    collectorName: null,
    status: 'PENDING_APPROVAL',
    createdAt: '2026-04-13T10:00:00Z',
    approvedAt: null,
    customerId: 'cust-2',
    customerName: 'María López',
    customerDni: '87654321',
    createdById: 'seller-2',
    createdByName: 'Carlos L.',
  },
];

describe('ApprovalsComponent', () => {
  let component: ApprovalsComponent;
  let fixture: ComponentFixture<ApprovalsComponent>;
  let creditsSvc: jasmine.SpyObj<CreditsService>;
  let authSpy: jasmine.SpyObj<AuthServiceBase>;
  let cashStatusSpy: jasmine.SpyObj<CashStatusService>;

  beforeEach(async () => {
    creditsSvc = jasmine.createSpyObj('CreditsService', ['list', 'getById', 'approve', 'reject']);
    authSpy = jasmine.createSpyObj('AuthServiceBase', ['patchCurrentUser'], {
      snapshot: { pending_approvals_count: 2 },
    });
    const cashRegisterSpy = {};
    creditsSvc.list.and.returnValue(of([...MOCK_CREDITS]));
    creditsSvc.getById.and.callFake((id: string) =>
      of((MOCK_CREDITS.find((credit) => credit.id === id) ?? MOCK_CREDITS[0]) as any),
    );
    creditsSvc.approve.and.returnValue(of({} as any));
    creditsSvc.reject.and.returnValue(of(undefined as any));
    cashStatusSpy = jasmine.createSpyObj('CashStatusService', ['resolve', 'unknownMessage']);
    cashStatusSpy.resolve.and.returnValue(of('OPEN'));
    cashStatusSpy.unknownMessage.and.callFake((action: string) => ({
      severity: 'error',
      summary: 'Estado de caja desconocido',
      detail: `No se pudo verificar el estado de la caja. No puedes ${action}.`,
      life: 6000,
    }));

    await TestBed.configureTestingModule({
      imports: [ApprovalsComponent, RouterTestingModule, NoopAnimationsModule],
      providers: [
        { provide: CreditsService, useValue: creditsSvc },
        { provide: CashRegisterService, useValue: cashRegisterSpy },
        { provide: CashStatusService, useValue: cashStatusSpy },
        { provide: AuthServiceBase, useValue: authSpy },
        MessageService,
        DateService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    })
      .overrideComponent(ApprovalsComponent, { set: { providers: [] } })
      .compileComponents();

    fixture = TestBed.createComponent(ApprovalsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('carga aprobaciones en ngOnInit', () => {
    expect(creditsSvc.list).toHaveBeenCalledWith({ status: 'PENDING_APPROVAL' });
    expect(component.approvals.length).toBe(2);
    expect(component.loading).toBeFalse();
  });

  it('loading=true antes de que lleguen datos', () => {
    const f = TestBed.createComponent(ApprovalsComponent);
    expect(f.componentInstance.loading).toBeTrue();
  });

  it('maneja error en carga y desactiva loading', () => {
    creditsSvc.list.and.returnValue(throwError(() => new Error('500')));
    const f = TestBed.createComponent(ApprovalsComponent);
    f.detectChanges();
    expect(f.componentInstance.loading).toBeFalse();
    expect(f.componentInstance.approvals.length).toBe(0);
  });

  it('processingId null al inicio', () => {
    expect(component.processingId).toBeNull();
  });

  it('limpia la búsqueda desde el botón del input', () => {
    component.searchTerm = 'Juan';
    fixture.detectChanges();

    const clearButton: HTMLButtonElement = fixture.nativeElement.querySelector(
      '[data-cy="admin-approvals-search-clear"]',
    );
    clearButton.click();
    fixture.detectChanges();

    expect(component.searchTerm).toBe('');
    expect(
      fixture.nativeElement.querySelector('[data-cy="admin-approvals-search-clear"]'),
    ).toBeNull();
  });

  it('onApprove ignora clic si processingId activo', () => {
    component.processingId = 'CR001';
    component.onApprove(MOCK_CREDITS[0]);
    expect(component.showApproveDialog).toBeFalse();
  });

  it('onReject ignora clic si processingId activo', () => {
    component.processingId = 'CR001';
    component.onReject(MOCK_CREDITS[0]);
    expect(component.showRejectDialog).toBeFalse();
  });

  it('confirmApprove quita la fila aprobada del array', () => {
    component.approvingRow = MOCK_CREDITS[0];
    component.confirmApprove();
    expect(creditsSvc.approve).toHaveBeenCalledWith('CR001', {});
    expect(component.approvals.find((a) => a.id === 'CR001')).toBeUndefined();
  });

  it('confirmApprove bloquea y avisa si falla la consulta de caja', () => {
    const addSpy = spyOn(TestBed.inject(MessageService), 'add');
    cashStatusSpy.resolve.and.returnValue(of('UNKNOWN'));
    component.refresh();
    component.approvingRow = MOCK_CREDITS[0];

    component.confirmApprove();

    expect(creditsSvc.approve).not.toHaveBeenCalled();
    expect(addSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ summary: 'Estado de caja desconocido' }),
    );
  });

  it('confirmApprove bloquea si no hay caja operativa abierta', () => {
    const addSpy = spyOn(TestBed.inject(MessageService), 'add');
    cashStatusSpy.resolve.and.returnValue(of('CLOSED'));
    component.refresh();
    component.approvingRow = MOCK_CREDITS[0];

    component.confirmApprove();

    expect(creditsSvc.approve).not.toHaveBeenCalled();
    expect(addSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', summary: 'Caja Cerrada' }),
    );
  });

  it('confirmApprove revalida en vivo: si el backend se recupera, aprueba sin recargar', () => {
    cashStatusSpy.resolve.and.returnValue(of('UNKNOWN'));
    component.refresh();
    expect(component.isCashUnknown).toBeTrue();

    cashStatusSpy.resolve.and.returnValue(of('OPEN'));
    component.approvingRow = MOCK_CREDITS[0];
    component.confirmApprove();

    expect(component.isCashUnknown).toBeFalse();
    expect(creditsSvc.approve).toHaveBeenCalledWith('CR001', {});
  });

  it('confirmApprove muestra toast de éxito al aprobar', () => {
    const addSpy = spyOn(TestBed.inject(MessageService), 'add');
    component.approvingRow = MOCK_CREDITS[0];

    component.confirmApprove();

    expect(addSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        severity: 'success',
        summary: 'Aprobado',
      }),
    );
  });

  it('confirmReject no envía si rejectReason menor a 5 chars', () => {
    component.rejectingRow = MOCK_CREDITS[1];
    component.rejectReason = 'abc';
    component.confirmReject();
    expect(creditsSvc.reject).not.toHaveBeenCalled();
  });

  it('doble confirmApprove dispara una sola aprobación mientras está en curso', () => {
    const pending = new Subject<any>();
    creditsSvc.approve.and.returnValue(pending.asObservable());
    component.approvingRow = MOCK_CREDITS[0];
    component.confirmApprove();
    component.confirmApprove();
    expect(creditsSvc.approve).toHaveBeenCalledTimes(1);
    expect(component.processingId).toBe('CR001');
    pending.next({});
    pending.complete();
    expect(component.processingId).toBeNull();
  });

  it('libera processingId si la aprobación falla', () => {
    creditsSvc.approve.and.returnValue(throwError(() => ({ status: 500 })));
    component.approvingRow = MOCK_CREDITS[0];
    component.confirmApprove();
    expect(component.processingId).toBeNull();
  });

  it('INSUFFICIENT_CASH al aprobar un préstamo: no cierra el diálogo y ofrece traer fondos (back #128)', () => {
    creditsSvc.approve.and.returnValue(
      throwError(() => ({
        status: 409,
        code: 'INSUFFICIENT_CASH',
        message: 'El monto del préstamo supera el efectivo disponible en caja ($100.00).',
      })),
    );
    component.approvingRow = MOCK_CREDITS[0];
    component.showApproveDialog = true;

    component.confirmApprove();

    expect(component.showApproveDialog).toBeTrue();
    expect(component.insufficientCashMessage).toContain('supera el efectivo disponible');
    expect(component.processingId).toBeNull();

    component.onFunded();
    expect(component.insufficientCashMessage).toBeNull();
  });

  describe('préstamo en efectivo, transferencia o mixto (#215)', () => {
    const LOAN_DETAIL = {
      ...MOCK_CREDITS[1],
      disbursementMethod: 'MIXED',
      disbursementCash: 5000,
      disbursementTransfer: 10000,
      disbursementTransferReference: 'OP-1',
    };

    beforeEach(() => {
      creditsSvc.getById.and.returnValue(of(LOAN_DETAIL as any));
      component.onApprove(MOCK_CREDITS[1]);
    });

    it('el diálogo arranca con lo que declaró el vendedor', () => {
      expect(component.disbursementGroup?.getRawValue()).toEqual({
        method: 'MIXED',
        cash: 5000,
        transfer: 10000,
        reference: 'OP-1',
      });
    });

    it('aprueba con el desglose del diálogo', () => {
      component.confirmApprove();

      expect(creditsSvc.approve).toHaveBeenCalledWith('CR002', {
        disbursement: { method: 'MIXED', cash: 5000, transfer: 10000, reference: 'OP-1' },
      });
    });

    it('si el admin lo cambia, manda el cambio', () => {
      component.disbursementGroup!.controls.method.setValue('TRANSFER');
      component.confirmApprove();

      expect(creditsSvc.approve).toHaveBeenCalledWith(
        'CR002',
        jasmine.objectContaining({
          disbursement: jasmine.objectContaining({ method: 'TRANSFER' }),
        }),
      );
    });

    it('no deja confirmar si el mixto no suma el monto', () => {
      expect(component.isDisbursementValid).toBeTrue();
      component.disbursementGroup!.controls.cash.setValue(1000, { emitEvent: false });

      expect(component.isDisbursementValid).toBeFalse();
      component.confirmApprove();
      expect(creditsSvc.approve).not.toHaveBeenCalled();
    });

    it('INSUFFICIENT_TRANSFER: no cierra el diálogo y ofrece traer fondos', () => {
      creditsSvc.approve.and.returnValue(
        throwError(() => ({
          status: 409,
          code: 'INSUFFICIENT_TRANSFER',
          message:
            'La transferencia del préstamo supera la transferencia disponible en caja ($0.00).',
        })),
      );

      component.confirmApprove();

      expect(component.showApproveDialog).toBeTrue();
      expect(component.insufficientCashMessage).toContain('transferencia disponible');
    });

    it('una venta no lleva desglose de entrega', () => {
      creditsSvc.getById.and.returnValue(of(MOCK_CREDITS[0] as any));
      component.onApprove(MOCK_CREDITS[0]);

      expect(component.disbursementGroup).toBeNull();
      component.confirmApprove();
      expect(creditsSvc.approve).toHaveBeenCalledWith('CR001', {});
    });
  });

  it('confirmReject bloquea un motivo de solo espacios', () => {
    component.rejectingRow = MOCK_CREDITS[1];
    component.rejectReason = '     ';
    component.confirmReject();
    expect(creditsSvc.reject).not.toHaveBeenCalled();
    expect(component.rejectCharCount()).toBe(0);
  });

  it('doble confirmReject dispara un solo rechazo y envía el motivo recortado', () => {
    const pending = new Subject<any>();
    creditsSvc.reject.and.returnValue(pending.asObservable());
    component.rejectingRow = MOCK_CREDITS[1];
    component.rejectReason = '  Falta documentación  ';
    component.confirmReject();
    component.confirmReject();
    expect(creditsSvc.reject).toHaveBeenCalledTimes(1);
    expect(creditsSvc.reject).toHaveBeenCalledWith('CR002', {
      rejectionReason: 'Falta documentación',
    });
    pending.next(undefined);
    pending.complete();
    expect(component.processingId).toBeNull();
  });

  it('desuscribe en ngOnDestroy', () => {
    const spy = spyOn(component['destroy$'], 'next').and.callThrough();
    fixture.destroy();
    expect(spy).toHaveBeenCalled();
  });

  it('con 500 muestra estado de error con reintento y con 200 vuelve a la lista', () => {
    creditsSvc.list.and.returnValue(throwError(() => ({ status: 500 })));
    const f = TestBed.createComponent(ApprovalsComponent);
    f.detectChanges();
    expect(f.componentInstance.loadError).toBeTrue();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-cy="admin-approvals-error"]')).not.toBeNull();
    creditsSvc.list.and.returnValue(of([...MOCK_CREDITS]));
    (el.querySelector('[data-cy="error-state-retry"] button') as HTMLButtonElement).click();
    f.detectChanges();
    expect(f.componentInstance.loadError).toBeFalse();
    expect(f.componentInstance.approvals.length).toBe(2);
    expect(el.querySelector('[data-cy="admin-approvals-error"]')).toBeNull();
  });
  describe('préstamo: mientras el detalle no llega o si falla (#215)', () => {
    const LOAN_DETAIL = {
      ...MOCK_CREDITS[1],
      disbursementMethod: 'TRANSFER',
      disbursementCash: 0,
      disbursementTransfer: 15000,
      disbursementTransferReference: null,
    } as unknown as CreditDetail;

    it('no deja confirmar hasta tener lo que declaró el vendedor', () => {
      const detail$ = new Subject<CreditDetail>();
      creditsSvc.getById.and.returnValue(detail$);
      component.onApprove(MOCK_CREDITS[1]);

      expect(component.isDisbursementValid).toBeFalse();
      component.confirmApprove();
      expect(creditsSvc.approve).not.toHaveBeenCalled();

      detail$.next(LOAN_DETAIL);
      expect(component.isDisbursementValid).toBeTrue();
      expect(component.disbursementGroup?.controls.method.value).toBe('TRANSFER');
    });

    it('el grupo es uno solo desde que llega el detalle (no se reemplaza)', () => {
      const detail$ = new Subject<CreditDetail>();
      creditsSvc.getById.and.returnValue(detail$);
      component.onApprove(MOCK_CREDITS[1]);
      detail$.next(LOAN_DETAIL);
      const group = component.disbursementGroup;

      detail$.next(LOAN_DETAIL);
      expect(component.disbursementGroup).toBe(group);
    });

    it('si el detalle falla, aprueba sin desglose y el back conserva lo declarado', () => {
      creditsSvc.getById.and.returnValue(throwError(() => ({ status: 500 })));
      component.onApprove(MOCK_CREDITS[1]);

      expect(component.disbursementGroup).toBeNull();
      expect(component.disbursementUnavailable).toBeTrue();
      component.confirmApprove();
      expect(creditsSvc.approve).toHaveBeenCalledWith('CR002', {});
    });
  });
});
