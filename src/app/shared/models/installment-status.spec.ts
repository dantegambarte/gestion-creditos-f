import { installmentStatusLabel, installmentStatusSeverity } from './installment-status';

describe('installment-status', () => {
  it('etiqueta REFINANCED', () => expect(installmentStatusLabel('REFINANCED')).toBe('Refinanciada'));

  it('etiqueta PLAN_CHANGE_CANCELLED', () =>
    expect(installmentStatusLabel('PLAN_CHANGE_CANCELLED')).toBe('Anulada por cambio de plan'));

  it('etiqueta WRITTEN_OFF', () => expect(installmentStatusLabel('WRITTEN_OFF')).toBe('Castigada'));

  it('severidad de REFINANCED', () => expect(installmentStatusSeverity('REFINANCED')).toBe('secondary'));

  it('severidad de PLAN_CHANGE_CANCELLED', () =>
    expect(installmentStatusSeverity('PLAN_CHANGE_CANCELLED')).toBe('secondary'));

  it('severidad de WRITTEN_OFF', () => expect(installmentStatusSeverity('WRITTEN_OFF')).toBe('danger'));

  it('estado desconocido cae al valor crudo', () => {
    expect(installmentStatusLabel('FOO')).toBe('FOO');
    expect(installmentStatusSeverity('FOO')).toBe('secondary');
  });
});
