// Entrega del préstamo en efectivo, transferencia o mixto (#215). Reglas puras,
// sin Angular: las usan el wizard de alta, las dos pantallas de aprobación y el
// mapeo a la API.

/** Medio con el que se entrega el préstamo. */
export type DisbursementMethod = 'CASH' | 'TRANSFER' | 'MIXED';

/**
 * Cómo se entrega un préstamo. Los montos solo cuentan en MIXED: con CASH o
 * TRANSFER todo el monto va a ese medio.
 */
export interface LoanDisbursement {
  method: DisbursementMethod | null;
  cash: number | null;
  transfer: number | null;
  reference: string | null;
}

/** Desglose de entrega tal como lo guarda el crédito (detalle). */
export interface StoredLoanDisbursement {
  disbursementMethod: string | null;
  disbursementCash: number;
  disbursementTransfer: number;
  disbursementTransferReference: string | null;
}

const toCents = (n: number | null | undefined): number => Math.round((n ?? 0) * 100);

/**
 * Lo que falta de `part` para llegar a `total`, en pesos con centavos y nunca negativo.
 * @param {number} total - monto del préstamo
 * @param {number | null} part - monto ya cargado en uno de los medios
 * @returns {number} resto para el otro medio
 */
export function remainderOf(total: number, part: number | null): number {
  return Math.max(toCents(total) - toCents(part), 0) / 100;
}

/**
 * Cuánto falta (positivo) o sobra (negativo) en un desglose mixto. Fuera de mixto es 0.
 * @param {LoanDisbursement} value - desglose elegido
 * @param {number} total - monto del préstamo
 * @returns {number} diferencia contra el total
 */
export function disbursementDifference(value: LoanDisbursement, total: number): number {
  if (value.method !== 'MIXED') return 0;
  return (toCents(total) - toCents(value.cash) - toCents(value.transfer)) / 100;
}

/**
 * Indica si el desglose se puede enviar: hay total y método y, si es mixto, los
 * montos son mayores a 0 y suman exactamente el total (comparado en centavos):
 * con un monto en 0 no es mixto.
 * @param {LoanDisbursement} value - desglose elegido
 * @param {number} total - monto del préstamo
 * @returns {boolean} true si se puede enviar
 */
export function isLoanDisbursementValid(value: LoanDisbursement, total: number): boolean {
  if (!(total > 0) || !value.method) return false;
  if (value.method !== 'MIXED') return true;
  return (
    (value.cash ?? 0) > 0 && (value.transfer ?? 0) > 0 && disbursementDifference(value, total) === 0
  );
}

/**
 * Arma los campos `disbursement_*` del body. Con CASH o TRANSFER manda solo el
 * método (el back pone todo el monto en ese medio); con MIXED, los dos montos.
 * El comprobante va solo si hay transferencia y no está vacío.
 * @param {LoanDisbursement} value - desglose elegido
 * @returns {Record<string, unknown>} campos para POST /credits o PATCH /credits/:id/approve
 */
export function toDisbursementBody(value: LoanDisbursement): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (value.method === 'MIXED') {
    body['disbursement_cash'] = value.cash ?? 0;
    body['disbursement_transfer'] = value.transfer ?? 0;
  } else if (value.method) {
    body['disbursement_method'] = value.method;
  }
  const reference = value.reference?.trim();
  if (value.method && value.method !== 'CASH' && reference) {
    body['disbursement_transfer_reference'] = reference;
  }
  return body;
}

/**
 * Desglose inicial para aprobar: lo que declaró el vendedor. Sin desglose
 * guardado (préstamos anteriores a #215) arranca en efectivo.
 * @param {StoredLoanDisbursement} credit - detalle del crédito
 * @returns {LoanDisbursement} valor para el formulario
 */
export function disbursementFromCredit(credit: StoredLoanDisbursement): LoanDisbursement {
  const method = credit.disbursementMethod as DisbursementMethod | null;
  if (method !== 'CASH' && method !== 'TRANSFER' && method !== 'MIXED') {
    return { method: 'CASH', cash: null, transfer: null, reference: null };
  }
  const mixed = method === 'MIXED';
  return {
    method,
    cash: mixed ? credit.disbursementCash : null,
    transfer: mixed ? credit.disbursementTransfer : null,
    reference: credit.disbursementTransferReference ?? null,
  };
}
