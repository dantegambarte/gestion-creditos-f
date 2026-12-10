import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { ApprovalPreview } from '../../../models/credit.model';
import { CreditsService } from '../../credits.service';
import { ApprovalPreviewComponent } from './approval-preview.component';

describe('ApprovalPreviewComponent (#219)', () => {
  let fixture: ComponentFixture<ApprovalPreviewComponent>;
  let credits: jasmine.SpyObj<CreditsService>;

  const LOAN: ApprovalPreview = {
    type: 'LOAN',
    paymentCondition: null,
    paymentFrequency: 'WEEKLY',
    totalAmount: 30000,
    downPayment: 0,
    financedAmount: 30000,
    products: [],
    prepaidInstallments: 0,
    installmentsCount: 3,
    installmentAmount: 11000,
    totalToReturn: 33000,
    schedule: [
      { installmentNumber: 1, dueDate: '2027-03-01', amount: 11000, prepaid: false },
      { installmentNumber: 2, dueDate: '2027-03-08', amount: 11000, prepaid: false },
      { installmentNumber: 3, dueDate: '2027-03-15', amount: 11000, prepaid: false },
    ],
  };

  const SALE: ApprovalPreview = {
    type: 'SALE',
    paymentCondition: 'FINANCED',
    paymentFrequency: 'MONTHLY',
    totalAmount: 100000,
    downPayment: 20000,
    financedAmount: 80000,
    products: [{ title: 'Heladera Blanca', amount: 100000 }],
    prepaidInstallments: 1,
    installmentsCount: 2,
    installmentAmount: 60000,
    totalToReturn: 120000,
    schedule: [
      { installmentNumber: 1, dueDate: '2026-12-09', amount: 60000, prepaid: true },
      { installmentNumber: 2, dueDate: '2027-03-01', amount: 60000, prepaid: false },
    ],
  };

  const el = (cy: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-cy="approval-preview-${cy}"]`);
  const text = (cy: string) => (el(cy)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const rows = () =>
    Array.from(
      fixture.nativeElement.querySelectorAll('[data-cy="approval-preview-row"]'),
    ) as HTMLElement[];

  const render = (preview$: ReturnType<CreditsService['getApprovalPreview']>) => {
    credits = jasmine.createSpyObj('CreditsService', ['getApprovalPreview']);
    credits.getApprovalPreview.and.returnValue(preview$);
    TestBed.configureTestingModule({
      imports: [ApprovalPreviewComponent],
      providers: [{ provide: CreditsService, useValue: credits }],
    });
    fixture = TestBed.createComponent(ApprovalPreviewComponent);
    fixture.componentRef.setInput('creditId', 'CR1');
    fixture.detectChanges();
  };

  it('pide la vista previa del crédito', () => {
    render(of(LOAN));
    expect(credits.getApprovalPreview).toHaveBeenCalledWith('CR1');
  });

  it('préstamo: operación, monto, cuotas y cada vencimiento con su monto', () => {
    render(of(LOAN));

    expect(text('operation')).toContain('Préstamo');
    expect(text('amount')).toContain('30.000');
    expect(text('installments')).toContain('3 cuotas semanales');
    expect(text('installments')).toContain('11.000');
    expect(text('total')).toContain('33.000');
    expect(rows().length).toBe(3);
    expect(rows()[0].textContent).toContain('01/03/2027');
    expect(rows()[0].textContent).toContain('11.000');
    expect(el('products')).toBeNull();
    expect(el('down-payment')).toBeNull();
  });

  it('venta: producto, enganche y la cuota adelantada marcada', () => {
    render(of(SALE));

    expect(text('operation')).toContain('Venta');
    expect(text('products')).toContain('Heladera Blanca');
    expect(text('down-payment')).toContain('20.000');
    expect(text('installments')).toContain('2 cuotas mensuales');
    expect(rows()[0].textContent).toContain('Adelantada');
    expect(rows()[1].textContent).not.toContain('Adelantada');
  });

  it('venta de contado: un solo pago hoy, sin hablar de cuotas', () => {
    render(
      of({
        ...SALE,
        paymentCondition: 'CASH',
        downPayment: 0,
        financedAmount: 100000,
        prepaidInstallments: 0,
        installmentsCount: 1,
        installmentAmount: 100000,
        totalToReturn: 100000,
        schedule: [{ installmentNumber: 1, dueDate: '2026-12-09', amount: 100000, prepaid: true }],
      }),
    );

    expect(text('operation')).toContain('Venta de contado');
    expect(text('installments')).toContain('Un pago de');
    expect(text('installments')).not.toContain('cuotas');
    expect(text('total')).toContain('100.000');
    expect(text('total')).not.toContain('cuotas');
  });

  it('dos productos con el mismo título se muestran los dos', () => {
    render(
      of({
        ...SALE,
        products: [
          { title: 'Silla Plástica', amount: 10000 },
          { title: 'Silla Plástica', amount: 10000 },
        ],
      }),
    );
    expect(el('products')?.querySelectorAll('dd').length ?? 0).toBe(2);
  });

  it('con el cronograma vacío no muestra una tabla sin filas', () => {
    render(of({ ...LOAN, schedule: [] }));
    expect(el('schedule')).toBeNull();
    expect(text('empty-schedule')).toBe('Sin cuotas para mostrar.');
  });

  it('si el error no trae mensaje, muestra uno por defecto', () => {
    render(throwError(() => ({ status: 500 })));
    expect(text('error')).toBe('No se pudo armar la vista previa.');
  });

  it('un error del servidor (5xx) no muestra el texto técnico de HTTP', () => {
    render(
      throwError(() => ({
        status: 500,
        message:
          'Http failure response for /api/credits/CR1/approval-preview: 500 Internal Server Error',
      })),
    );
    expect(text('error')).toBe('No se pudo armar la vista previa.');
  });

  it('mientras carga muestra el esqueleto', () => {
    render(new Subject<ApprovalPreview>());
    expect(el('loading')).not.toBeNull();
    expect(rows().length).toBe(0);
  });

  it('si el back no puede armarla (ej. sin tasa), muestra su mensaje', () => {
    render(
      throwError(() => ({
        status: 409,
        message: 'No existe tasa de interés activa para esta combinación y monto.',
      })),
    );
    expect(text('error')).toContain('No existe tasa de interés activa');
    expect(rows().length).toBe(0);
  });
});
