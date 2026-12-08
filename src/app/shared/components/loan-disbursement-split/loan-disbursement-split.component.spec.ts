import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  createLoanDisbursementGroup,
  LoanDisbursementGroup,
  LoanDisbursementSplitComponent,
} from './loan-disbursement-split.component';

describe('LoanDisbursementSplitComponent (#215)', () => {
  let fixture: ComponentFixture<LoanDisbursementSplitComponent>;
  let group: LoanDisbursementGroup;

  const el = (cy: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-cy="loan-disbursement-${cy}"]`);

  const render = async (total: number, initial = createLoanDisbursementGroup()) => {
    group = initial;
    await TestBed.configureTestingModule({
      imports: [LoanDisbursementSplitComponent],
      providers: [provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(LoanDisbursementSplitComponent);
    fixture.componentRef.setInput('group', group);
    fixture.componentRef.setInput('total', total);
    fixture.detectChanges();
  };

  const setTotal = (total: number) => {
    fixture.componentRef.setInput('total', total);
    fixture.detectChanges();
  };

  it('arranca en efectivo, sin montos ni comprobante', async () => {
    await render(400000);

    expect(group.controls.method.value).toBe('CASH');
    expect(el('cash')).toBeNull();
    expect(el('transfer')).toBeNull();
    expect(el('reference')).toBeNull();
  });

  it('con transferencia muestra el comprobante pero no los montos', async () => {
    await render(400000);
    group.controls.method.setValue('TRANSFER');
    fixture.detectChanges();

    expect(el('reference')).not.toBeNull();
    expect(el('cash')).toBeNull();
  });

  it('al pasar a mixto muestra los montos con todo en efectivo y la suma cerrada', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    fixture.detectChanges();

    expect(el('cash')).not.toBeNull();
    expect(el('transfer')).not.toBeNull();
    expect(el('reference')).not.toBeNull();
    expect(group.controls.cash.value).toBe(400000);
    expect(group.controls.transfer.value).toBe(0);
    expect(el('balance')?.textContent).toContain('Suma el total');
  });

  it('en mixto sin monto total pide cargarlo en vez de decir que suma', async () => {
    await render(0);
    group.controls.method.setValue('MIXED');
    fixture.detectChanges();

    expect(el('balance')?.textContent).toContain('Cargá el monto total');
    expect(el('balance')?.textContent).not.toContain('Suma el total');
  });

  it('cargar el efectivo completa la transferencia con el resto', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(150000);

    expect(group.controls.transfer.value).toBe(250000);
  });

  it('cargar la transferencia completa el efectivo con el resto', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    group.controls.transfer.setValue(100000);

    expect(group.controls.cash.value).toBe(300000);
  });

  it('si cambia el total recalcula la transferencia y mantiene el efectivo', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(150000);
    setTotal(500000);

    expect(group.controls.cash.value).toBe(150000);
    expect(group.controls.transfer.value).toBe(350000);
  });

  it('si el total baja por debajo del efectivo, todo queda en efectivo', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(300000);
    setTotal(200000);

    expect(group.controls.cash.value).toBe(200000);
    expect(group.controls.transfer.value).toBe(0);
  });

  it('avisa cuánto falta cuando el vendedor corrige un monto y la suma no cierra', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(150000);
    // Corrige la transferencia a mano sin tocar el efectivo: queda en 250.000 → 230.000.
    group.controls.transfer.setValue(230000, { emitEvent: false });
    fixture.detectChanges();

    expect(el('balance')?.textContent).toContain('Faltan');
  });

  it('respeta lo que ya traía el grupo (aprobación de un préstamo mixto)', async () => {
    await render(
      400000,
      createLoanDisbursementGroup({
        method: 'MIXED',
        cash: 100000,
        transfer: 300000,
        reference: 'OP-1',
      }),
    );

    expect(group.controls.cash.value).toBe(100000);
    expect(group.controls.transfer.value).toBe(300000);
    expect(group.controls.reference.value).toBe('OP-1');
  });
  it('si le cambian el grupo, el autocompletado sigue andando sobre el nuevo', async () => {
    await render(400000);
    const next = createLoanDisbursementGroup();
    fixture.componentRef.setInput('group', next);
    fixture.detectChanges();

    next.controls.method.setValue('MIXED');
    expect(next.controls.cash.value).toBe(400000);
    next.controls.cash.setValue(100000);
    expect(next.controls.transfer.value).toBe(300000);

    // El grupo anterior ya no se toca.
    group.controls.method.setValue('MIXED');
    expect(group.controls.cash.value).toBeNull();
  });
});
