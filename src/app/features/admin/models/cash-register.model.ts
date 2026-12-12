export interface CashConversionPayload {
  criteria: 'DAILY' | 'COMPANY';
  sourceMethod: 'CASH' | 'TRANSFER';
  amount: number;
  notes?: string;
}

export interface CashSessionManualIncomePayload {
  amount: number;
  paymentMethod?: 'CASH' | 'TRANSFER' | 'MIXED';
  amountCash?: number;
  amountTransfer?: number;
  description: string;
  receiptReference?: string;
}

export interface CashSessionManualIncome {
  id: string;
  cashSessionId: string;
  amount: number;
  paymentMethod: 'CASH' | 'TRANSFER';
  description: string;
  receiptReference: string | null;
  createdBy: string;
  createdAt: string;
}

/** Fondeo de la caja del día desde Caja General (back #128). */
export interface CashSessionFundingPayload {
  amount: number;
  paymentMethod: 'CASH' | 'TRANSFER';
  notes?: string;
  /** UUID por intento: un reintento no duplica el fondeo. */
  clientRequestId?: string;
}

export interface CashConversion {
  id: string;
  registerDate: string;
  criteria: 'DAILY' | 'COMPANY';
  sourceMethod: 'CASH' | 'TRANSFER';
  targetMethod: 'CASH' | 'TRANSFER';
  amount: number;
  notes: string | null;
  createdBy: string;
  createdAt: string;
}

export type CashRegisterMovementType = 'INGRESO' | 'EGRESO' | 'CONVERSION';

export interface CashRegisterMovement {
  id: string;
  concepto: string;
  fechaHora: string;
  responsable: string;
  tipo: CashRegisterMovementType;
  monto: number;
  metodoPago: string;
  /** Crédito asociado (cobros, anticipos y desembolsos de préstamo). */
  creditId: string | null;
  /** Cobro de la fila (#227): con él, Caja abre su detalle. null si no es un cobro. */
  paymentId: string | null;
}

export interface CashRegisterMovementRaw {
  id: string;
  concepto: string;
  fecha_hora: string;
  responsable: string;
  tipo: CashRegisterMovementType;
  monto: number;
  metodo_pago: string;
  credit_id?: string | null;
  payment_id?: string | null;
}
