import {
  COMMISSION_STATUS_FILTER_OPTIONS,
  commissionStatusLabel,
  commissionStatusSeverity,
  liquidationStatusLabel,
  liquidationStatusSeverity,
} from './commission.model';

describe('commissionStatusLabel / commissionStatusSeverity', () => {
  it('PENDING: Pendiente / warning', () => {
    expect(commissionStatusLabel('PENDING')).toBe('Pendiente');
    expect(commissionStatusSeverity('PENDING')).toBe('warning');
  });

  it('PAID: Pagada / success', () => {
    expect(commissionStatusLabel('PAID')).toBe('Pagada');
    expect(commissionStatusSeverity('PAID')).toBe('success');
  });

  it('REVERSED: Revertida / danger', () => {
    expect(commissionStatusLabel('REVERSED')).toBe('Revertida');
    expect(commissionStatusSeverity('REVERSED')).toBe('danger');
  });

  it('estado desconocido: valor crudo / warning', () => {
    expect(commissionStatusLabel('OTRO')).toBe('OTRO');
    expect(commissionStatusSeverity('OTRO')).toBe('warning');
  });
});

describe('COMMISSION_STATUS_FILTER_OPTIONS (#160)', () => {
  // REVERSED no se usa (back #149): la falta de pago no afecta las comisiones.
  it('ofrece solo Pendiente y Pagada', () => {
    expect(COMMISSION_STATUS_FILTER_OPTIONS).toEqual([
      { label: 'Pendiente', value: 'PENDING' },
      { label: 'Pagada', value: 'PAID' },
    ]);
  });
});

describe('estado de liquidación (#243)', () => {
  it('una sola etiqueta y color por estado', () => {
    expect(
      ['PENDING', 'PAID', 'CANCELLED'].map((s) => [
        liquidationStatusLabel(s),
        liquidationStatusSeverity(s),
      ]),
    ).toEqual([
      ['Pendiente', 'warning'],
      ['Liquidada', 'success'],
      ['Cancelada', 'danger'],
    ]);
  });
});
