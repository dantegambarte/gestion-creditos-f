import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { PortalCreditDetail, PortalInstallment } from '../../models/portal.models';
import { PortalService } from '../../portal.service';
import { PortalCreditDetailComponent } from './portal-credit-detail.component';

/**
 * Devuelve la fecha local desplazada `offset` días en formato yyyy-mm-dd.
 * @param offset - días respecto de hoy (negativo = pasado)
 */
function localIso(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Arma una cuota de prueba.
 * @param over - campos a sobreescribir
 */
function inst(over: Partial<PortalInstallment>): PortalInstallment {
  return {
    id: 'i',
    installmentNumber: 1,
    dueDate: localIso(10),
    amountDue: 1000,
    amountPaid: 0,
    penaltyAmount: 0,
    status: 'PENDING',
    ...over,
  };
}

/**
 * Arma un detalle de crédito con las cuotas y totales del backend indicados.
 * @param installments - cronograma
 * @param over - campos a sobreescribir
 */
function detail(
  installments: PortalInstallment[],
  over: Partial<PortalCreditDetail> = {},
): PortalCreditDetail {
  return {
    id: 'cr-1',
    type: 'LOAN',
    name: null,
    totalAmount: 3000,
    totalToReturn: 3000,
    installmentsCount: installments.length,
    installmentAmount: 1000,
    paymentFrequency: 'MONTHLY',
    status: 'ACTIVE',
    createdAt: '2026-01-01',
    approvedAt: null,
    settledAt: null,
    totalInstallments: installments.length,
    paidInstallments: 0,
    nextDueDate: null,
    nextDueAmount: null,
    // El endpoint de detalle no envía pending_penalty: el mapper lo deja undefined.
    pendingPenalty: undefined as unknown as number,
    hasOverdue: false,
    overdueInstallmentsCount: 0,
    remainingAmount: null,
    amountPaid: null,
    installments,
    downPayment: 0,
    downPaymentMethod: null,
    prepaidInstallments: 0,
    interestRate: null,
    ...over,
  };
}

describe('PortalCreditDetailComponent — totales del backend (#138)', () => {
  /**
   * Crea el componente con el detalle dado.
   * @param data - detalle que devuelve el PortalService
   */
  function create(data: PortalCreditDetail): PortalCreditDetailComponent {
    TestBed.configureTestingModule({
      imports: [PortalCreditDetailComponent],
      providers: [
        { provide: PortalService, useValue: { getCreditById: () => of(data) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'cr-1' }) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(PortalCreditDetailComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  const afterPlanChange = [
    inst({ id: 'a', status: 'PAID', amountPaid: 1000 }),
    inst({ id: 'b', status: 'PLAN_CHANGE_CANCELLED', amountDue: 1000, amountPaid: 200 }),
    inst({ id: 'c', status: 'PENDING', amountDue: 1500 }),
  ];

  it('tras un cambio de plan el saldo es el remaining_amount del backend', () => {
    const cmp = create(detail(afterPlanChange, { remainingAmount: 1500, amountPaid: 1200 }));

    expect(cmp.pendingBalance).toBe(1500);
    expect(cmp.totalPaid).toBe(1200);
  });

  it('sin remaining_amount aplica la regla del backend y no suma la cuota cancelada', () => {
    const cmp = create(detail(afterPlanChange));

    expect(cmp.pendingBalance).toBe(1500);
    expect(cmp.nextInstallment?.id).toBe('c');
  });

  it('la mora solo suma cuotas vencidas derivadas', () => {
    const cmp = create(
      detail([
        inst({ id: 'x', dueDate: localIso(-5), penaltyAmount: 50 }),
        inst({ id: 'y', dueDate: localIso(5), penaltyAmount: 30 }),
        inst({
          id: 'z',
          status: 'PAID',
          amountPaid: 1000,
          dueDate: localIso(-9),
          penaltyAmount: 20,
        }),
      ]),
    );

    expect(cmp.totalPenalty).toBe(50);
  });
});
