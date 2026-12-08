import {
  disbursementDifference,
  disbursementFromCredit,
  isLoanDisbursementValid,
  LoanDisbursement,
  remainderOf,
  toDisbursementBody,
} from './loan-disbursement.util';

const value = (overrides: Partial<LoanDisbursement> = {}): LoanDisbursement => ({
  method: 'CASH',
  cash: null,
  transfer: null,
  reference: null,
  ...overrides,
});

describe('loan-disbursement.util (#215)', () => {
  describe('remainderOf', () => {
    it('devuelve lo que falta para el total', () => {
      expect(remainderOf(400000, 150000)).toBe(250000);
    });

    it('nunca es negativo y redondea a centavos', () => {
      expect(remainderOf(1000, 1500)).toBe(0);
      expect(remainderOf(100.3, 0.1)).toBe(100.2);
    });

    it('sin parte cargada devuelve el total', () => {
      expect(remainderOf(1000, null)).toBe(1000);
    });
  });

  describe('isLoanDisbursementValid', () => {
    it('efectivo y transferencia solos son válidos con cualquier total', () => {
      expect(isLoanDisbursementValid(value({ method: 'CASH' }), 1000)).toBeTrue();
      expect(isLoanDisbursementValid(value({ method: 'TRANSFER' }), 1000)).toBeTrue();
    });

    it('mixto es válido solo si la suma da el total', () => {
      expect(
        isLoanDisbursementValid(value({ method: 'MIXED', cash: 400, transfer: 600 }), 1000),
      ).toBeTrue();
      expect(
        isLoanDisbursementValid(value({ method: 'MIXED', cash: 400, transfer: 500 }), 1000),
      ).toBeFalse();
    });

    it('mixto con un monto en 0 no es válido aunque sume el total', () => {
      expect(
        isLoanDisbursementValid(value({ method: 'MIXED', cash: 1000, transfer: 0 }), 1000),
      ).toBeFalse();
      expect(
        isLoanDisbursementValid(value({ method: 'MIXED', cash: 0, transfer: 1000 }), 1000),
      ).toBeFalse();
      expect(
        isLoanDisbursementValid(value({ method: 'MIXED', cash: null, transfer: null }), 1000),
      ).toBeFalse();
    });

    it('compara en centavos para no fallar por decimales', () => {
      expect(
        isLoanDisbursementValid(value({ method: 'MIXED', cash: 0.1, transfer: 0.2 }), 0.3),
      ).toBeTrue();
    });

    it('sin método o sin total no es válido', () => {
      expect(isLoanDisbursementValid(value({ method: null }), 1000)).toBeFalse();
      expect(isLoanDisbursementValid(value(), 0)).toBeFalse();
    });
  });

  describe('disbursementDifference', () => {
    it('en mixto devuelve cuánto falta (positivo) o sobra (negativo)', () => {
      expect(
        disbursementDifference(value({ method: 'MIXED', cash: 300, transfer: 500 }), 1000),
      ).toBe(200);
      expect(
        disbursementDifference(value({ method: 'MIXED', cash: 700, transfer: 500 }), 1000),
      ).toBe(-200);
    });

    it('fuera de mixto siempre es 0', () => {
      expect(disbursementDifference(value({ method: 'CASH' }), 1000)).toBe(0);
    });
  });

  describe('toDisbursementBody', () => {
    it('efectivo manda solo el método y no manda comprobante', () => {
      expect(toDisbursementBody(value({ method: 'CASH', reference: 'OP-1' }))).toEqual({
        disbursement_method: 'CASH',
      });
    });

    it('transferencia manda el método y el comprobante recortado', () => {
      expect(toDisbursementBody(value({ method: 'TRANSFER', reference: '  OP-1 ' }))).toEqual({
        disbursement_method: 'TRANSFER',
        disbursement_transfer_reference: 'OP-1',
      });
    });

    it('mixto manda los dos montos y omite un comprobante vacío', () => {
      expect(
        toDisbursementBody(
          value({ method: 'MIXED', cash: 150000, transfer: 250000, reference: ' ' }),
        ),
      ).toEqual({ disbursement_cash: 150000, disbursement_transfer: 250000 });
    });
  });

  describe('disbursementFromCredit', () => {
    it('toma lo que declaró el vendedor', () => {
      expect(
        disbursementFromCredit({
          disbursementMethod: 'MIXED',
          disbursementCash: 150000,
          disbursementTransfer: 250000,
          disbursementTransferReference: 'OP-1',
        }),
      ).toEqual({ method: 'MIXED', cash: 150000, transfer: 250000, reference: 'OP-1' });
    });

    it('sin desglose guardado arranca en efectivo', () => {
      expect(
        disbursementFromCredit({
          disbursementMethod: null,
          disbursementCash: 0,
          disbursementTransfer: 0,
          disbursementTransferReference: null,
        }),
      ).toEqual({ method: 'CASH', cash: null, transfer: null, reference: null });
    });
  });
});
