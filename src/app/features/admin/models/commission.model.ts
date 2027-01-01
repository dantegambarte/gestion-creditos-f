export type CommissionStatus = 'PENDING' | 'PAID' | 'REVERSED';

const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  PENDING: 'Pendiente',
  PAID: 'Pagada',
  REVERSED: 'Revertida',
};

const COMMISSION_STATUS_SEVERITY: Record<CommissionStatus, 'warning' | 'success' | 'danger'> = {
  PENDING: 'warning',
  PAID: 'success',
  REVERSED: 'danger',
};

/**
 * Opciones del filtro por estado de "Mis comisiones". Sin REVERSED: la falta de
 * pago de un crédito no afecta las comisiones (back #149), ninguna llega a ese estado.
 */
export const COMMISSION_STATUS_FILTER_OPTIONS: { label: string; value: CommissionStatus }[] = [
  { label: 'Pendiente', value: 'PENDING' },
  { label: 'Pagada', value: 'PAID' },
];

/**
 * Etiqueta legible del estado de una comisión; devuelve el valor crudo si es desconocido.
 * @param status - Estado de la comisión.
 */
export function commissionStatusLabel(status: string): string {
  return COMMISSION_STATUS_LABELS[status as CommissionStatus] ?? status;
}

/**
 * Color del tag de estado de una comisión (desconocido: warning).
 * @param status - Estado de la comisión.
 */
export function commissionStatusSeverity(status: string): 'warning' | 'success' | 'danger' {
  return COMMISSION_STATUS_SEVERITY[status as CommissionStatus] ?? 'warning';
}
export type PaymentMethod = 'CASH' | 'TRANSFER';
export type CreditType = 'SALE' | 'LOAN';

const LIQUIDATION_STATUS: Record<
  LiquidationStatus,
  { label: string; severity: 'warning' | 'success' | 'danger' }
> = {
  PENDING: { label: 'Pendiente', severity: 'warning' },
  PAID: { label: 'Liquidada', severity: 'success' },
  CANCELLED: { label: 'Cancelada', severity: 'danger' },
};

/**
 * Etiqueta legible del estado de una liquidación; devuelve el valor crudo si es desconocido.
 * @param status - Estado de la liquidación.
 */
export function liquidationStatusLabel(status: string): string {
  return LIQUIDATION_STATUS[status as LiquidationStatus]?.label ?? status;
}

/**
 * Color del tag de estado de una liquidación (desconocido: warning).
 * @param status - Estado de la liquidación.
 */
export function liquidationStatusSeverity(status: string): 'warning' | 'success' | 'danger' {
  return LIQUIDATION_STATUS[status as LiquidationStatus]?.severity ?? 'warning';
}

/** Producto vendido en la venta que generó la comisión (#202). */
export interface CommissionProduct {
  title: string;
  color: string | null;
  size: string | null;
  capacity: string | null;
  quantity: number;
}

export interface Commission {
  id: string;
  userId: string;
  creditId: string;
  amount: number;
  status: CommissionStatus;
  weekStart: string;
  weekEnd: string;
  createdAt: string;
  userName: string;
  userRole: string;
  creditType: CreditType;
  creditAmount: number;
  /** Total de la venta sobre el que se calculó la comisión (#206); es lo que se muestra como "Venta". */
  saleAmount: number;
  customerName: string;
  /** Qué se vendió; vacío si el back no lo manda. */
  products: CommissionProduct[];
  /** Liquidación que ya la incluye, si tiene. */
  liquidationId: string | null;
  /** Cuotas cobradas y totales del crédito; null si el back no las manda. */
  installmentsPaid: number | null;
  installmentsTotal: number | null;
}

export interface CommissionListFilters {
  userId?: string;
  status?: CommissionStatus;
  weekStart?: string;
  /** Solo las comisiones que todavía se pueden liquidar. */
  available?: boolean;
}

export interface Liquidation {
  id: string;
  userId: string;
  weekStart: string;
  weekEnd: string;
  commissionsTotal: number;
  salaryAmount: number;
  totalPaid: number;
  paymentMethod: PaymentMethod;
  transferReference: string | null;
  paidAt: string;
  paidBy: string;
  userName: string;
  paidByName: string;
  /** Lunes de la semana a la que corresponde el sueldo; null si no tiene. */
  salaryWeekStart?: string | null;
}

export type LiquidationStatus = 'PENDING' | 'PAID' | 'CANCELLED';

/** Liquidación vista por el Admin: en una pendiente, `totalPaid` es el total a pagar. */
export interface AdminLiquidation extends Omit<
  Liquidation,
  'paymentMethod' | 'transferReference' | 'paidAt' | 'paidBy' | 'paidByName'
> {
  userRole: string;
  status: LiquidationStatus;
  commissionsCount: number;
  salaryWeekStart: string | null;
  paymentMethod: PaymentMethod | null;
  transferReference: string | null;
  paidAt: string | null;
  paidByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** Solo viene en el detalle. */
  commissions?: Commission[];
}

export interface AdminLiquidationList {
  items: AdminLiquidation[];
  totalToPay: number;
}

export interface LiquidationPayment {
  paymentMethod: PaymentMethod;
  transferReference?: string;
  /** Total que se mostró al confirmar; el back rechaza el pago si cambió. */
  expectedTotal: number;
}

export interface CreateLiquidationPayload {
  salaryWeekStart?: string;
  userId: string;
  commissionIds: string[];
  includeSalary: boolean;
  payment?: LiquidationPayment;
}

export interface UpdateLiquidationPayload {
  salaryWeekStart?: string;
  commissionIds: string[];
  includeSalary: boolean;
}

export interface PayLiquidationPayload extends LiquidationPayment {
  includeSalary?: boolean;
  salaryWeekStart?: string;
}

export interface Salary {
  userId: string;
  weeklyAmount: number;
  active: boolean;
}

export interface CommissionRaw {
  id: string;
  user_id: string;
  credit_id: string;
  amount: number;
  status: string;
  week_start: string;
  week_end: string;
  created_at: string;
  user_name: string;
  user_role: string;
  credit_type: string;
  credit_amount: number;
  sale_amount?: number | null;
  customer_name: string;
  products?: CommissionProduct[];
  liquidation_id?: string | null;
  installments_paid?: number | null;
  installments_total?: number | null;
}

export interface LiquidationRaw {
  id: string;
  user_id: string;
  week_start: string;
  week_end: string;
  commissions_total: number;
  salary_amount: number;
  total_paid: number;
  payment_method: string;
  transfer_reference: string | null;
  paid_at: string;
  paid_by: string;
  user_name: string;
  paid_by_name: string;
  salary_week_start?: string | null;
}

export interface AdminLiquidationRaw extends Omit<
  LiquidationRaw,
  'payment_method' | 'transfer_reference' | 'paid_at' | 'paid_by' | 'paid_by_name'
> {
  user_role: string;
  status: LiquidationStatus;
  commissions_count: number;
  salary_week_start: string | null;
  payment_method: PaymentMethod | null;
  transfer_reference: string | null;
  paid_at: string | null;
  paid_by_name: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  commissions?: CommissionRaw[];
}

export interface SalaryRaw {
  user_id: string;
  weekly_amount: number;
  active: boolean;
}
