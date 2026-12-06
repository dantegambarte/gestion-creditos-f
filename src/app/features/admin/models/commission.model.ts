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
}

export interface CommissionListFilters {
  userId?: string;
  status?: CommissionStatus;
  weekStart?: string;
}

export interface WeeklySummaryEmployee {
  userId: string;
  fullName: string;
  role: string;
  commissionsTotal: number;
  earliestWeek: string | null;
  latestWeek: string | null;
  salaryAmount: number;
  totalNet: number;
}

export interface WeeklySummary {
  employees: WeeklySummaryEmployee[];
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
}

export interface LiquidatePayload {
  userId: string;
  paymentMethod: PaymentMethod;
  transferReference?: string;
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
}

export interface WeeklySummaryEmployeeRaw {
  user_id: string;
  full_name: string;
  role: string;
  commissions_total: number;
  earliest_week: string | null;
  latest_week: string | null;
  salary_amount: number;
  total_net: number;
}

export interface WeeklySummaryRaw {
  employees: WeeklySummaryEmployeeRaw[];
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
}

export interface SalaryRaw {
  user_id: string;
  weekly_amount: number;
  active: boolean;
}
