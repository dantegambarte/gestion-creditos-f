import { CommissionProductsPipe } from './commission-products.pipe';

describe('CommissionProductsPipe (#202)', () => {
  const pipe = new CommissionProductsPipe();

  it('muestra título y variante de cada producto, con la cantidad si es más de uno', () => {
    expect(
      pipe.transform([
        { title: 'Bicicleta R29', color: 'Roja', size: null, capacity: null, quantity: 2 },
        { title: 'Celular X', color: null, size: null, capacity: '128 GB', quantity: 1 },
      ]),
    ).toBe('Bicicleta R29 Roja ×2, Celular X 128 GB');
  });

  it('sin productos devuelve un guion', () => {
    expect(pipe.transform([])).toBe('—');
    expect(pipe.transform(undefined)).toBe('—');
  });
});
