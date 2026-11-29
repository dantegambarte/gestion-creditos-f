import { DECLARED_PAYMENT_METHODS, DECLARED_PAYMENT_METHOD_LABELS } from './cash-session.model';

describe('métodos declarables al cerrar caja (#151)', () => {
  it('el cierre ofrece solo efectivo y transferencia', () => {
    expect(DECLARED_PAYMENT_METHODS.map((m) => m.value)).toEqual(['CASH', 'TRANSFER']);
  });

  it('los cierres históricos siguen mostrando la etiqueta de MP, QR, cheque y otro', () => {
    expect(DECLARED_PAYMENT_METHOD_LABELS['MP']).toBe('Mercado Pago');
    expect(DECLARED_PAYMENT_METHOD_LABELS['QR']).toBe('QR');
    expect(DECLARED_PAYMENT_METHOD_LABELS['CHECK']).toBe('Cheque');
    expect(DECLARED_PAYMENT_METHOD_LABELS['OTHER']).toBe('Otro');
  });
});
