import { commissionStatusLabel, commissionStatusSeverity } from './commission.model';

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
