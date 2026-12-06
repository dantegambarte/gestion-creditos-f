import { isCancelledByCollector } from './payment.model';

describe('isCancelledByCollector (#204)', () => {
  it('un rechazo hecho por el mismo cobrador que la cargó es una anulación', () => {
    expect(
      isCancelledByCollector({ status: 'REJECTED', approvedBy: 'u-col', collectorId: 'u-col' }),
    ).toBeTrue();
  });

  it('un rechazo del admin no es una anulación', () => {
    expect(
      isCancelledByCollector({ status: 'REJECTED', approvedBy: 'u-admin', collectorId: 'u-col' }),
    ).toBeFalse();
  });

  it('pendiente o sin cobrador no es una anulación', () => {
    expect(
      isCancelledByCollector({ status: 'PENDING', approvedBy: null, collectorId: 'u-col' }),
    ).toBeFalse();
    expect(
      isCancelledByCollector({ status: 'REJECTED', approvedBy: null, collectorId: null }),
    ).toBeFalse();
  });
});
