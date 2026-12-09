import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { AuthServiceBase } from '../../../../../core/auth/auth-service.base';
import { UsersService } from '../../../../admin/users/users.service';
import { CreditDetail } from '../../../models/credit.model';
import { CreditsService } from '../../credits.service';
import { ApproveDialogComponent } from './approve-dialog.component';
import { CashSessionFundingDialogComponent } from '../../../../admin/cash-register/cash-session-funding-dialog/cash-session-funding-dialog.component';
import { Component, Input } from '@angular/core';

@Component({ selector: 'app-cash-session-funding-dialog', template: '' })
class FundingDialogStubComponent {
  @Input() visible = false;
  @Input() hint: string | null = null;
}

const loan = (overrides: Partial<CreditDetail> = {}): CreditDetail =>
  ({
    id: 'CR-LOAN',
    type: 'LOAN',
    totalAmount: 400000,
    installmentsCount: 4,
    createdById: 'seller-1',
    createdByName: 'Vendedor',
    disbursementMethod: 'MIXED',
    disbursementCash: 150000,
    disbursementTransfer: 250000,
    disbursementTransferReference: null,
    ...overrides,
  }) as CreditDetail;

describe('ApproveDialogComponent — entrega del préstamo (#215)', () => {
  let fixture: ComponentFixture<ApproveDialogComponent>;
  let component: ApproveDialogComponent;
  let creditsSvc: jasmine.SpyObj<CreditsService>;

  const open = (credit: CreditDetail) => {
    fixture.componentRef.setInput('credit', credit);
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    creditsSvc = jasmine.createSpyObj('CreditsService', ['approve', 'changeSeller']);
    creditsSvc.approve.and.returnValue(of({} as CreditDetail));

    await TestBed.configureTestingModule({
      imports: [ApproveDialogComponent],
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CreditsService, useValue: creditsSvc },
        { provide: UsersService, useValue: jasmine.createSpyObj('UsersService', ['list']) },
        {
          provide: AuthServiceBase,
          useValue: jasmine.createSpyObj('AuthServiceBase', ['patchCurrentUser'], {
            snapshot: null,
          }),
        },
      ],
    })
      .overrideComponent(ApproveDialogComponent, {
        remove: { imports: [CashSessionFundingDialogComponent] },
        add: { imports: [FundingDialogStubComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ApproveDialogComponent);
    component = fixture.componentInstance;
  });

  it('arranca con lo que declaró el vendedor y aprueba con eso', () => {
    open(loan());

    expect(component.disbursementGroup?.getRawValue()).toEqual({
      method: 'MIXED',
      cash: 150000,
      transfer: 250000,
      reference: null,
    });
    component.confirm();
    expect(creditsSvc.approve).toHaveBeenCalledWith('CR-LOAN', {
      disbursement: { method: 'MIXED', cash: 150000, transfer: 250000, reference: null },
    });
  });

  it('no aprueba si el mixto no suma el monto', () => {
    open(loan());
    component.disbursementGroup!.controls.cash.setValue(1000, { emitEvent: false });

    component.confirm();
    expect(creditsSvc.approve).not.toHaveBeenCalled();
  });

  it('INSUFFICIENT_TRANSFER ofrece traer fondos sin cerrar el diálogo', () => {
    creditsSvc.approve.and.returnValue(
      throwError(() => ({
        status: 409,
        code: 'INSUFFICIENT_TRANSFER',
        message:
          'La transferencia del préstamo supera la transferencia disponible en caja ($0.00).',
      })),
    );
    open(loan());

    component.confirm();

    expect(component.insufficientCashMessage).toContain('transferencia disponible');
  });

  it('una venta no lleva desglose de entrega', () => {
    open(loan({ type: 'SALE' }));

    expect(component.disbursementGroup).toBeNull();
    component.confirm();
    expect(creditsSvc.approve).toHaveBeenCalledWith('CR-LOAN', {});
  });
});
