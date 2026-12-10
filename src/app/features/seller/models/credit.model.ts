import { LoanDisbursement } from '../../../shared/utils/loan-disbursement.util';

export type CreditStatus =
  'PENDING_APPROVAL' | 'ACTIVE' | 'SETTLED' | 'REJECTED' | 'EXPIRED' | 'REFINANCED' | 'WRITTEN_OFF';
export type CreditType = 'SALE' | 'LOAN';
/** Condición de pago de una venta: financiada (cuotas) o contado (pago único). */
export type PaymentCondition = 'FINANCED' | 'CASH';
import type { PaymentFrequency } from '../../../shared/models/payment-frequency';
export type { PaymentFrequency };
export type IntakePaymentMethod = 'CASH' | 'TRANSFER' | 'MIXED';
import type { InstallmentStatus } from '../../../shared/models/installment-status';
export type { InstallmentStatus };

/** Resultado del castigo de un crédito (write off). */
export interface WriteOffResult {
  creditId: string;
  writtenOffBalance: number;
  writeOffId: string;
  executedAt: string;
  message: string;
}

export interface Credit {
  id: string;
  type: CreditType;
  /** 'CASH' = venta de contado; 'FINANCED' = venta financiada o préstamo. */
  paymentCondition?: PaymentCondition;
  totalAmount: number;
  installmentsCount: number;
  paymentFrequency: PaymentFrequency;
  interestRate: number | null;
  /**
   * Tasa efectiva para listados: interestRate (LOAN) o la tasa congelada por
   * producto (SALE financiada). null en contado y operaciones sin aprobar.
   */
  effectiveRate: number | null;
  /**
   * Total a devolver = plan contractual (suma de cuotas, sin punitorios).
   * null en operaciones sin cuotas todavía (pendientes de aprobación).
   */
  totalToReturn: number | null;
  status: CreditStatus;
  createdAt: string;
  approvedAt: string | null;
  customerId: string;
  customerName: string;
  customerDni: string;
  createdById: string | null;
  createdByName: string | null;
  /** Cobrador asignado al cliente. null si el cliente no tiene cobrador. */
  collectorName: string | null;
  downPayment?: number;
  prepaidInstallments?: number;
  downPaymentMethod?: string | null;
  prepaidInstallmentsMethod?: string | null;
}

export interface CreditInstallment {
  id: string;
  installmentNumber: number;
  dueDate: string;
  amountDue: number;
  amountPaid: number;
  penaltyAmount: number;
  status: InstallmentStatus;
  /** Fecha de cobro derivada del último pago aprobado (no es columna propia). */
  paidAt: string | null;
  /** Contexto de generación del pago que la canceló (ej. APPROVAL_PREPAYMENT). */
  generationType: string | null;
  /** Forma de pago del cobro (CASH / TRANSFER / MIXED). */
  paidMethod: string | null;
  /** Nombre de quien cobró la cuota, derivado del último pago aprobado. */
  paidByName: string | null;
  /** Fecha de próxima visita agendada (YYYY-MM-DD), derivada de la última gestión. */
  nextVisitDate: string | null;
  /** Nombre de quien programó esa visita (admin o cobrador). */
  nextVisitScheduledByName: string | null;
  /** Suma de las precargas de cobro que esperan aprobación (0 si no hay). */
  pendingPrecargaAmount: number;
}

export interface CreditProduct {
  id: string;
  quantity: number;
  historicalPrice: number;
  productId: string;
  productName: string;
  historicalRate: number | null;
}

export interface CreditUnit {
  id: string;
  historicalPrice: number;
  historicalRate: number | null;
  unitId: string;
  unitCode: string;
  unitStatus: string;
  variantId: string;
  color: string | null;
  size: string | null;
  capacity: string | null;
  productId: string;
  productName: string;
}

export interface RefinancingChainNode {
  id: string;
  status: CreditStatus;
  createdAt: string;
  depth: number;
}

export interface RefinancingChain {
  predecessorId: string | null;
  successorId: string | null;
  chainDepth: number;
  chain: RefinancingChainNode[];
  isRefinancing: boolean;
  isPredecessor: boolean;
}

export interface CreditDetail extends Credit {
  rejectionReason: string | null;
  notes: string | null;
  approvedBy: string | null;
  customerPhone: string | null;
  products?: CreditProduct[];
  units?: CreditUnit[];
  installments: CreditInstallment[];
  downPayment: number;
  financedAmount: number;
  downPaymentMethod: string | null;
  downPaymentTransferReference: string | null;
  prepaidInstallments: number;
  prepaidInstallmentsMethod: string | null;
  prepaidInstallmentsCash: number;
  prepaidInstallmentsTransfer: number;
  prepaidInstallmentsTransferReference: string | null;
  /** Cómo se entrega el préstamo (#215). Solo LOAN. */
  disbursementMethod: string | null;
  disbursementCash: number;
  disbursementTransfer: number;
  disbursementTransferReference: string | null;
  settledAt: string | null;
  settlementAmount: number | null;
  settlementType: string | null;
  refinancedFromCreditId: string | null;
  refinancingChain: RefinancingChain | null;
}

export interface CreditListFilters {
  status?: CreditStatus;
  type?: CreditType;
  customerId?: string;
}

export interface SimulatePayload {
  type: CreditType;
  totalAmount?: number;
  products?: Array<{
    variantId: string;
    quantity: number;
    installmentsCount?: number;
  }>;
  installmentsCount: number;
  paymentFrequency: PaymentFrequency;
  downPayment?: number;
  firstPaymentDate?: string;
}

export interface SimulateResultItem {
  productId: string;
  productName: string;
  variantId?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  rate: number;
  installmentContribution: number;
  installmentsCount?: number;
}

export interface SimulateScheduleRow {
  installmentNumber: number;
  dueDate: string;
  amount: number;
  capital?: number;
  interest?: number;
  remainingEstimated?: number;
}

export interface SimulateSummary {
  financedAmount: number;
  downPayment: number;
  interestAmount: number;
}

export interface SimulateResult {
  type: string;
  paymentFrequency: string;
  installmentsCount: number;
  totalAmount: number;
  installmentAmount: number;
  totalToReturn: number;
  note: string;
  rate?: number;
  items?: SimulateResultItem[];
  downPayment?: number;
  financedAmount?: number;
  interestAmount?: number;
  schedule?: SimulateScheduleRow[];
  summary?: SimulateSummary;
}

export interface SaleCreditPayload {
  customerId: string;
  type: 'SALE';
  installmentsCount: number;
  paymentFrequency: PaymentFrequency;
  /** Fecha de la primera cuota en formato 'YYYY-MM-DD' (sin TZ). */
  firstPaymentDate?: string;
  units: Array<{ unitId: string }>;
  notes?: string;
  /** Condición de pago. Si es 'CASH' se ignoran cuotas/frecuencia/enganche. */
  paymentCondition?: PaymentCondition;
  /** Venta de contado: monto pagado de una vez (efectivo y/o transferencia). */
  paymentAmount?: number;
  paymentMethod?: IntakePaymentMethod;
  paymentCash?: number;
  paymentTransfer?: number;
  transferReference?: string;
  downPayment?: number;
  downPaymentMethod?: IntakePaymentMethod;
  downPaymentCash?: number;
  downPaymentTransfer?: number;
  downPaymentTransferReference?: string;
  advancedInstallmentsCount?: number;
  advancedInstallmentsMethod?: IntakePaymentMethod;
  advancedInstallmentsCash?: number;
  advancedInstallmentsTransfer?: number;
  advancedInstallmentsTransferReference?: string;
}

export interface LoanCreditPayload {
  customerId: string;
  type: 'LOAN';
  totalAmount: number;
  installmentsCount: number;
  paymentFrequency: PaymentFrequency;
  /** Fecha de la primera cuota en formato 'YYYY-MM-DD' (sin TZ). */
  firstPaymentDate?: string;
  notes?: string;
  /** Cómo se entrega el préstamo (#215). Sin él, el back lo entrega en efectivo. */
  disbursement?: LoanDisbursement;
}

export type CreditCreatePayload = SaleCreditPayload | LoanCreditPayload;

export interface CreditRaw {
  id: string;
  type: CreditType;
  payment_condition?: PaymentCondition;
  total_amount: number;
  installments_count: number;
  payment_frequency: PaymentFrequency;
  interest_rate: number | null;
  effective_rate: number | null;
  total_to_return: number | null;
  status: CreditStatus;
  created_at: string;
  approved_at: string | null;
  customer_id: string;
  customer_name: string;
  customer_dni: string;
  created_by_id: string | null;
  created_by_name: string | null;
  collector_id?: string | null;
  collector_name: string | null;
}

export interface CreditInstallmentRaw {
  id: string;
  installment_number: number;
  due_date: string;
  amount_due: number;
  amount_paid: number;
  penalty_amount: number;
  status: InstallmentStatus;
  paid_at?: string | null;
  generation_type?: string | null;
  paid_method?: string | null;
  paid_by_name?: string | null;
  next_visit_date?: string | null;
  next_visit_scheduled_by_name?: string | null;
  pending_precarga_amount?: number;
}

export interface CreditProductRaw {
  id: string;
  quantity: number;
  historical_price: number;
  product_id: string;
  product_name: string;
  historical_rate: number | null;
}

export interface CreditUnitRaw {
  id: string;
  historical_price: number;
  historical_rate: number | null;
  unit_id: string;
  unit_code: string;
  unit_status: string;
  variant_id: string;
  color: string | null;
  size: string | null;
  capacity: string | null;
  product_id: string;
  product_name: string;
}

export interface CreditDetailRaw extends CreditRaw {
  rejection_reason: string | null;
  notes: string | null;
  approved_by: string | null;
  customer_phone: string | null;
  products?: CreditProductRaw[];
  units?: CreditUnitRaw[];
  installments: CreditInstallmentRaw[];
  down_payment: number;
  financed_amount?: number;
  down_payment_method: string | null;
  down_payment_transfer_reference: string | null;
  prepaid_installments: number;
  prepaid_installments_method: string | null;
  prepaid_installments_cash?: number;
  prepaid_installments_transfer?: number;
  prepaid_installments_transfer_reference: string | null;
  disbursement_method?: string | null;
  disbursement_cash?: number;
  disbursement_transfer?: number;
  disbursement_transfer_reference?: string | null;
  settled_at: string | null;
  settlement_amount: number | null;
  settlement_type: string | null;
  refinanced_from_credit_id: string | null;
  refinancing_chain?: {
    predecessor_id: string | null;
    successor_id: string | null;
    chain_depth: number;
    chain: { id: string; status: string; created_at: string; depth: number }[];
    is_refinancing: boolean;
    is_predecessor: boolean;
  } | null;
}

export interface ApprovePayload {
  installmentsCount?: number;
  /** Solo LOAN (#215): cómo se entrega; reemplaza lo que declaró el vendedor. */
  disbursement?: LoanDisbursement;
}

export interface RejectPayload {
  rejectionReason: string;
}

/**
 * Renovación de un préstamo de una sola cuota: se cobra el interés del período
 * (monto fijo, calculado en backend) y se extiende el vencimiento. Solo viaja el
 * medio de pago; en mixto, el split debe sumar el interés.
 */
export interface RenewPayload {
  paymentMethod: 'CASH' | 'TRANSFER' | 'MIXED';
  amountCash?: number;
  amountTransfer?: number;
  transferReference?: string;
}

/**
 * Cotización de renovación (GET /credits/:id/renewal-quote): si el préstamo es
 * renovable y cuánto se cobraría. interest/mora/total solo vienen si renewable.
 */
export interface RenewalQuote {
  renewable: boolean;
  interest?: number;
  mora?: number;
  total?: number;
}

export interface EarlySettlementPayload {
  paymentMethod?: IntakePaymentMethod;
  amountCash?: number;
  amountTransfer?: number;
  transferReference?: string;
}

export interface EarlySettlementResult {
  creditId: string;
  settlementAmount: number;
  paymentMethod: string;
}

export interface RefinancePayload {
  installmentsCount: number;
  paymentFrequency: PaymentFrequency;
  reason: string;
  extraCharges?: number;
  notes?: string;
}

// ── Cambio de plan ──────────────────────────────────────────────
export interface PlanChangePlan {
  installments: number;
  rate: number; // porcentaje (ej: 20 = 20%)
}

export interface PlanChangeSimulation {
  currentPlan: PlanChangePlan;
  newPlan: PlanChangePlan;
  totalPaid: number;
  newCreditTotal: number;
  newBalance: number;
  survivingInstallmentId: string | null;
  cancelledInstallments: number[];
  creditWillBeSettled: boolean;
  /** Monto pagado de más respecto del nuevo total (0 si no hay). */
  excessAmount: number;
  /** true si la ejecución exige elegir destino del excedente. */
  requiresExcessDisposition: boolean;
}

/** Destino del sobrepago en un cambio de plan: solo devolución en efectivo (back #136). */
export type ExcessDisposition = 'REFUND';

/**
 * Destino del sobrepago registrado en un cambio de plan. Incluye CREDIT_BALANCE
 * porque los cambios de plan anteriores a back #136 pudieron guardarlo.
 */
export type RecordedExcessDisposition = ExcessDisposition | 'CREDIT_BALANCE';

export interface PlanChangeResult extends PlanChangeSimulation {
  excessDisposition: RecordedExcessDisposition | null;
  planChangeId: string;
  executedAt: string;
  message: string;
}

export interface RefinanceResult {
  originalCreditId: string;
  newCredit: {
    id: string;
    type: string;
    totalAmount: number;
    installmentsCount: number;
    paymentFrequency: PaymentFrequency;
    status: CreditStatus;
    refinancedFromCreditId: string;
    createdAt: string;
  };
  pendingBalance: number;
  extraCharges: number;
  totalTransferred: number;
  message: string;
}

export interface RefinanceResultRaw {
  original_credit_id: string;
  new_credit: {
    id: string;
    type: string;
    total_amount: number;
    installments_count: number;
    payment_frequency: PaymentFrequency;
    status: CreditStatus;
    refinanced_from_credit_id: string;
    created_at: string;
  };
  pending_balance: number;
  extra_charges: number;
  total_transferred: number;
  message: string;
}

export interface CartUnit {
  unitId: string;
  unitCode: string;
  productName: string;
  variantLabel: string;
  price: number;
  variantId: string;
}

/** Cuota del plan que generaría la aprobación (#219). */
export interface ApprovalPreviewRow {
  installmentNumber: number;
  /** Vencimiento YYYY-MM-DD. */
  dueDate: string;
  amount: number;
  /** Adelantada: se cobra al aprobar (venta de contado o cuotas adelantadas). */
  prepaid: boolean;
}

/** Cómo quedaría un crédito pendiente si se aprueba ahora (GET /credits/:id/approval-preview). */
export interface ApprovalPreview {
  type: CreditType;
  paymentCondition: PaymentCondition | null;
  paymentFrequency: PaymentFrequency;
  totalAmount: number;
  downPayment: number;
  financedAmount: number;
  /** Productos de la venta, al precio con el que se cargó. Vacío en préstamos. */
  products: { title: string; amount: number }[];
  prepaidInstallments: number;
  installmentsCount: number;
  installmentAmount: number;
  totalToReturn: number;
  schedule: ApprovalPreviewRow[];
}

/** Respuesta cruda de GET /credits/:id/approval-preview (snake_case del back). */
export interface ApprovalPreviewRaw {
  type: CreditType;
  payment_condition: PaymentCondition | null;
  payment_frequency: PaymentFrequency;
  total_amount: number;
  down_payment: number;
  financed_amount: number;
  products: { title: string; amount: number }[];
  prepaid_installments: number;
  installments_count: number;
  installment_amount: number;
  total_to_return: number;
  schedule: { installment_number: number; due_date: string; amount: number; prepaid: boolean }[];
}
