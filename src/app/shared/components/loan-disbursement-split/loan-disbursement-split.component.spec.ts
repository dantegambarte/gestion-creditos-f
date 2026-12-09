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

  it('al pasar a mixto muestra los montos vacíos y avisa cuánto falta', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    fixture.detectChanges();

    expect(el('cash')).not.toBeNull();
    expect(el('transfer')).not.toBeNull();
    expect(el('reference')).not.toBeNull();
    expect(group.controls.cash.value).toBeNull();
    expect(group.controls.transfer.value).toBeNull();
    expect(el('balance')?.textContent).toContain('Faltan');
  });

  it('en mixto con un monto en 0 pide cargar los dos aunque sume el total', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(400000);
    fixture.detectChanges();

    expect(group.controls.transfer.value).toBe(0);
    expect(el('balance')?.textContent).toContain('Para mixto cargá efectivo y transferencia');

    group.controls.transfer.setValue(100000);
    fixture.detectChanges();
    expect(el('balance')?.textContent).toContain('Suma el total');
  });

  it('en mixto sin monto total pide cargarlo en vez de decir que suma', async () => {
    await render(0);
    group.controls.method.setValue('MIXED');
    fixture.detectChanges();

    expect(el('balance')?.textContent).toContain('Cargá el monto total');
    expect(el('balance')?.textContent).not.toContain('Suma el total');
  });

  it('en mixto sin monto total no autocompleta: cargar un monto no borra el otro', async () => {
    await render(0);
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(12000);
    group.controls.transfer.setValue(5000);

    expect(group.controls.cash.value).toBe(12000);
    expect(group.controls.transfer.value).toBe(5000);
  });

  it('en mixto sin monto total los montos quedan deshabilitados', async () => {
    await render(0);
    group.controls.method.setValue('MIXED');
    fixture.detectChanges();

    expect((el('amounts') as HTMLFieldSetElement).disabled).toBeTrue();

    setTotal(50000);
    expect((el('amounts') as HTMLFieldSetElement).disabled).toBeFalse();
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

  it('si el total baja por debajo del efectivo, conserva el efectivo y avisa que sobra', async () => {
    await render(400000);
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(300000);
    setTotal(200000);

    expect(group.controls.cash.value).toBe(300000);
    expect(group.controls.transfer.value).toBe(0);
    expect(el('balance')?.textContent).toContain('Sobran');
  });

  it('sin reparto propio, escribir el total tecla por tecla deja los montos vacíos', async () => {
    await render(0);
    group.controls.method.setValue('MIXED');
    [5, 50, 500, 5000, 50000].forEach((t) => setTotal(t));

    expect(group.controls.cash.value).toBeNull();
    expect(group.controls.transfer.value).toBeNull();
  });

  it('escribir el total tecla por tecla no recorta el efectivo', async () => {
    await render(50000);
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(12000);
    [7, 70, 700, 7000, 70000].forEach((t) => setTotal(t));

    expect(group.controls.cash.value).toBe(12000);
    expect(group.controls.transfer.value).toBe(58000);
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
    expect(next.controls.cash.value).toBeNull();
    next.controls.cash.setValue(100000);
    expect(next.controls.transfer.value).toBe(300000);

    // El grupo anterior ya no se toca.
    group.controls.method.setValue('MIXED');
    group.controls.cash.setValue(100000);
    expect(group.controls.transfer.value).toBeNull();
  });
  describe('volver a mixto recupera el reparto', () => {
    const declaredMixed = () =>
      createLoanDisbursementGroup({
        method: 'MIXED',
        cash: 100000,
        transfer: 300000,
        reference: null,
      });

    it('si el admin toca efectivo y vuelve a mixto, quedan los montos del vendedor', async () => {
      await render(400000, declaredMixed());

      group.controls.method.setValue('CASH');
      group.controls.method.setValue('MIXED');

      expect(group.controls.cash.value).toBe(100000);
      expect(group.controls.transfer.value).toBe(300000);
    });

    it('pasando por efectivo y transferencia también los recupera', async () => {
      await render(400000, declaredMixed());

      group.controls.method.setValue('CASH');
      group.controls.method.setValue('TRANSFER');
      group.controls.method.setValue('MIXED');

      expect(group.controls.cash.value).toBe(100000);
      expect(group.controls.transfer.value).toBe(300000);
    });

    it('el reparto recuperado sigue autocompletando', async () => {
      await render(400000, declaredMixed());
      group.controls.method.setValue('CASH');
      group.controls.method.setValue('MIXED');

      group.controls.cash.setValue(150000);
      expect(group.controls.transfer.value).toBe(250000);
    });

    it('si el total cambió mientras no era mixto, arranca vacío', async () => {
      await render(400000, declaredMixed());
      group.controls.method.setValue('CASH');
      setTotal(500000);

      group.controls.method.setValue('MIXED');

      expect(group.controls.cash.value).toBeNull();
      expect(group.controls.transfer.value).toBeNull();
    });
  });
});
