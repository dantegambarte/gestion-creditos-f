import { customerDebtText, groupItemsByCustomer } from './collection.model';

const item = (installmentId: string, customerId: string | null) => ({ installmentId, customerId });

describe('groupItemsByCustomer', () => {
  it('agrupa los créditos de un cliente en un solo grupo', () => {
    const groups = groupItemsByCustomer([item('i1', 'c1'), item('i2', 'c1')]);
    expect(groups.length).toBe(1);
    expect(groups[0].items.map((i) => i.installmentId)).toEqual(['i1', 'i2']);
  });

  it('agrupa aunque el back mande los créditos del cliente separados', () => {
    const groups = groupItemsByCustomer([item('i1', 'c1'), item('i2', 'c2'), item('i3', 'c1')]);
    expect(groups.map((g) => g.key)).toEqual(['c1', 'c2']);
    expect(groups[0].items.map((i) => i.installmentId)).toEqual(['i1', 'i3']);
  });

  it('deja solo a cada item sin customerId', () => {
    const groups = groupItemsByCustomer([item('i1', null), item('i2', null)]);
    expect(groups.length).toBe(2);
  });
});

describe('customerDebtText', () => {
  it('muestra el total de vencidas del cliente', () =>
    expect(
      customerDebtText({ customerOverdueInstallmentsCount: 7, additionalInstallmentsCount: 1 }),
    ).toBe('Tiene 7 cuotas vencidas'));

  it('usa singular con 1 vencida', () =>
    expect(
      customerDebtText({ customerOverdueInstallmentsCount: 1, additionalInstallmentsCount: 0 }),
    ).toBe('Tiene 1 cuota vencida'));

  it('oculta el aviso con 0 vencidas', () =>
    expect(
      customerDebtText({ customerOverdueInstallmentsCount: 0, additionalInstallmentsCount: 3 }),
    ).toBeNull());

  it('cae al "adeuda N más" si el back no manda el total', () =>
    expect(
      customerDebtText({ customerOverdueInstallmentsCount: null, additionalInstallmentsCount: 2 }),
    ).toBe('Además adeuda 2 cuotas más.'));
});
