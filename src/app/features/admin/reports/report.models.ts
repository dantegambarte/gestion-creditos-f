export interface CollectionSummary {
  grandTotal: number;
  totalCash: number;
  totalTransfer: number;
  paymentsCount: number;
  avgPayment: number;
}

export interface CollectionDailyRow {
  day: string;
  total: number;
  totalCash: number;
  totalTransfer: number;
  paymentsCount: number;
}

export interface CollectionReport {
  summary: CollectionSummary;
  daily: CollectionDailyRow[];
}

export interface PortfolioByStatusType {
  status: 'PENDING_APPROVAL' | 'ACTIVE' | 'SETTLED' | 'REJECTED';
  type: 'SALE' | 'LOAN';
  count: number;
  totalAmount: number;
}

export interface PortfolioReport {
  byStatusType: PortfolioByStatusType[];
  activePendingBalance: number;
}

export interface OverdueSummary {
  overdueInstallments: number;
  totalOverdueAmount: number;
  totalPenalties: number;
  avgDaysOverdue: number | null;
}

export interface OverdueByCustomer {
  customerId: string;
  customerName: string;
  phone: string | null;
  overdueCount: number;
  totalOverdue: number;
  maxDaysOverdue: number;
}

export interface OverdueReport {
  summary: OverdueSummary;
  byCustomer: OverdueByCustomer[];
}

export interface CollectorReportRow {
  collectorId: string;
  collectorName: string;
  totalPayments: number;
  approvedCount: number;
  rejectedCount: number;
  totalCollected: number;
  approvalRate: number | null;
}

export interface SellerReportRow {
  sellerId: string;
  sellerName: string;
  role: string;
  totalCredits: number;
  totalAmount: number;
}

export interface ProductReportRow {
  id: string;
  title: string;
  description: string;
  status: 'ACTIVE' | 'INACTIVE';
  minPrice: number;
  maxPrice: number;
  availableCount: number;
  timesSold: number;
  totalRevenue: number;
  avgSellingPrice: number;
}

export interface ReportDateRange {
  dateFrom: string;
  dateTo: string;
}

export interface SummaryReport {
  reportDate: string;
  todayCollected: number;
  todayCash: number;
  todayTransfer: number;
  todayPaymentsCount: number;
  todayDownPayments: number;
  todayDownPaymentsCount: number;
  todayTotal: number;
  pendingPaymentsCount: number;
  pendingCreditsCount: number;
  activePortfolioBalance: number;
  activeCreditsCount: number;
  overdueCount: number;
  overdueAmount: number;
  upcoming7dCount: number;
  upcoming7dAmount: number;
  refinancedMonthCount: number;
  refinancedMonthAmount: number;
}

export interface UpcomingByDay {
  dueDate: string;
  count: number;
  expectedAmount: number;
}

export interface UpcomingByCustomer {
  customerId: string;
  customerName: string;
  phone: string | null;
  assignedCollector: string | null;
  installmentsCount: number;
  expectedAmount: number;
  nextDueDate: string;
}

export interface UpcomingReport {
  days: number;
  summary: { installmentsCount: number; expectedAmount: number };
  byDay: UpcomingByDay[];
  byCustomer: UpcomingByCustomer[];
}

export interface SummaryReportRaw {
  report_date: string;
  today_collected: number;
  today_cash: number;
  today_transfer: number;
  today_payments_count: number;
  today_down_payments: number;
  today_down_payments_count: number;
  today_total: number;
  pending_payments_count: number;
  pending_credits_count: number;
  active_portfolio_balance: number;
  active_credits_count: number;
  overdue_count: number;
  overdue_amount: number;
  upcoming_7d_count: number;
  upcoming_7d_amount: number;
  refinanced_month_count: number;
  refinanced_month_amount: number;
}

export interface UpcomingByDayRaw {
  due_date: string;
  count: number;
  expected_amount: number;
}

export interface UpcomingByCustomerRaw {
  customer_id: string;
  customer_name: string;
  phone: string | null;
  assigned_collector: string | null;
  installments_count: number;
  expected_amount: number;
  next_due_date: string;
}

export interface UpcomingReportRaw {
  days: number;
  summary: { installments_count: number; expected_amount: number };
  by_day: UpcomingByDayRaw[];
  by_customer: UpcomingByCustomerRaw[];
}

export interface CashConversionReportSummary {
  totalConversions: number;
  totalAmount: number;
  cashToTransfer: number;
  transferToCash: number;
}

export interface CashConversionReportRow {
  id: string;
  registerDate: string;
  criteria: 'DAILY' | 'COMPANY';
  sourceMethod: 'CASH' | 'TRANSFER';
  targetMethod: 'CASH' | 'TRANSFER';
  amount: number;
  notes: string | null;
  createdByName: string;
  createdAt: string;
}

export interface CashConversionReport {
  summary: CashConversionReportSummary;
  rows: CashConversionReportRow[];
}

export interface CashConversionReportSummaryRaw {
  total_conversions: number;
  total_amount: number;
  cash_to_transfer: number;
  transfer_to_cash: number;
}

export interface CashConversionReportRowRaw {
  id: string;
  register_date: string;
  criteria: 'DAILY' | 'COMPANY';
  source_method: 'CASH' | 'TRANSFER';
  target_method: 'CASH' | 'TRANSFER';
  amount: number;
  notes: string | null;
  created_by_name: string;
  created_at: string;
}

export interface CashConversionReportRaw {
  summary: CashConversionReportSummaryRaw;
  rows: CashConversionReportRowRaw[];
}

export type ReportTab =
  | 'summary'
  | 'collection'
  | 'cashSessions'
  | 'portfolio'
  | 'overdue'
  | 'collectors'
  | 'products'
  | 'upcoming'
  | 'cashConversions'
  | 'cashMovements';

export type CashMovementType =
  | 'COBRO'
  | 'ENGANCHE'
  | 'GASTO'
  | 'DROP'
  | 'CONVERSION'
  | 'PRESTAMO'
  | 'REINTEGRO'
  | 'INGRESO_MANUAL';

export interface CashMovementReportSummary {
  totalMovements: number;
  totalCollections: number;
  totalDownPayments: number;
  totalExpenses: number;
  totalDrops: number;
  totalLoans: number;
  totalManualIncomes: number;
  totalRefunds: number;
}

export interface CashMovementReportRow {
  id: string;
  type: CashMovementType;
  occurredAt: string;
  cashSessionId: string;
  businessDate: string;
  branchName: string;
  shiftLabel: string | null;
  amount: number;
  paymentMethod: string;
  description: string;
  performedByName: string | null;
  transferReference: string | null;
  customerId: string | null;
  customerName: string | null;
  customerDni: string | null;
  creditId: string | null;
  creditType: 'SALE' | 'LOAN' | null;
  installmentId: string | null;
  installmentNumber: number | null;
  expenseCategoryId: string | null;
  expenseCategoryName: string | null;
  expenseSource: string | null;
  dropDestination: string | null;
  dropReason: string | null;
  dropStatus: string | null;
  receiptReference: string | null;
  conversionSourceMethod: string | null;
  conversionTargetMethod: string | null;
  conversionCriteria: string | null;
  productSummary: string | null;
}

export interface CashMovementReport {
  summary: CashMovementReportSummary;
  rows: CashMovementReportRow[];
}

export interface CashMovementReportSummaryRaw {
  total_movements: number;
  total_collections: number;
  total_down_payments: number;
  total_expenses: number;
  total_drops: number;
  total_loans?: number;
  total_manual_incomes?: number;
  total_refunds?: number;
}

export interface CashMovementReportRowRaw {
  id: string;
  type: CashMovementType;
  occurred_at: string;
  cash_session_id: string;
  business_date: string;
  branch_name: string;
  shift_label: string | null;
  amount: number;
  payment_method: string;
  description: string;
  performed_by_name: string | null;
  transfer_reference: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_dni: string | null;
  credit_id: string | null;
  credit_type: 'SALE' | 'LOAN' | null;
  installment_id: string | null;
  installment_number: number | null;
  expense_category_id: string | null;
  expense_category_name: string | null;
  expense_source: string | null;
  drop_destination: string | null;
  drop_reason: string | null;
  drop_status: string | null;
  receipt_reference: string | null;
  conversion_source_method: string | null;
  conversion_target_method: string | null;
  conversion_criteria: string | null;
  product_summary: string | null;
}

export interface CashMovementReportRaw {
  summary: CashMovementReportSummaryRaw;
  rows: CashMovementReportRowRaw[];
}

export type GeneralCashMovementType =
  'DROP_IN' | 'SUPPLIER_PAYMENT' | 'SALARY_PAYMENT' | 'EXPENSE' | 'ADJUSTMENT' | 'MANUAL_INCOME';

export interface GeneralCashMovementReportSummary {
  totalMovements: number;
  totalIn: number;
  totalOut: number;
}

export interface GeneralCashMovementReportRow {
  id: string;
  movementType: GeneralCashMovementType;
  direction: 'IN' | 'OUT';
  amount: number;
  amountCash: number;
  amountTransfer: number;
  description: string | null;
  beneficiaryName: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;
  performedByName: string | null;
}

/** Conversión de medio en Caja General: no genera movimiento pero mueve el saldo por medio. */
export interface GeneralCashConversionRow {
  id: string;
  sourceMethod: 'CASH' | 'TRANSFER';
  targetMethod: 'CASH' | 'TRANSFER';
  amount: number;
  amountCash: number;
  amountTransfer: number;
  notes: string | null;
  createdAt: string;
  performedByName: string | null;
}

export interface GeneralCashMovementReport {
  summary: GeneralCashMovementReportSummary;
  rows: GeneralCashMovementReportRow[];
  conversions: GeneralCashConversionRow[];
}

export interface GeneralCashMovementReportSummaryRaw {
  total_movements: number;
  total_in: number;
  total_out: number;
}

export interface GeneralCashMovementReportRowRaw {
  id: string;
  movement_type: GeneralCashMovementType;
  direction: 'IN' | 'OUT';
  amount: number;
  amount_cash: number;
  amount_transfer: number;
  description: string | null;
  beneficiary_name: string | null;
  reference_type: string | null;
  reference_id: string | null;
  created_at: string;
  performed_by_name: string | null;
}

export interface GeneralCashConversionRowRaw {
  id: string;
  source_method: 'CASH' | 'TRANSFER';
  target_method: 'CASH' | 'TRANSFER';
  amount: number;
  amount_cash: number;
  amount_transfer: number;
  notes: string | null;
  created_at: string;
  performed_by_name: string | null;
}

export interface GeneralCashMovementReportRaw {
  summary: GeneralCashMovementReportSummaryRaw;
  rows: GeneralCashMovementReportRowRaw[];
  conversions?: GeneralCashConversionRowRaw[];
}

export interface CollectionSummaryRaw {
  grand_total: number;
  total_cash: number;
  total_transfer: number;
  payments_count: number;
  avg_payment: number;
}

export interface CollectionDailyRaw {
  day: string;
  total: number;
  total_cash: number;
  total_transfer: number;
  payments_count: number;
}

export interface CollectionReportRaw {
  summary: CollectionSummaryRaw;
  daily: CollectionDailyRaw[];
}

export interface PortfolioByStatusTypeRaw {
  status: string;
  type: string;
  count: number;
  total_amount: number;
}

export interface PortfolioReportRaw {
  by_status_type: PortfolioByStatusTypeRaw[];
  active_pending_balance: number;
}

export interface OverdueSummaryRaw {
  overdue_installments: number;
  total_overdue_amount: number;
  total_penalties: number;
  avg_days_overdue: number | null;
}

export interface OverdueByCustomerRaw {
  customer_id: string;
  customer_name: string;
  phone: string | null;
  overdue_count: number;
  total_overdue: number;
  max_days_overdue: number;
}

export interface OverdueReportRaw {
  summary: OverdueSummaryRaw;
  by_customer: OverdueByCustomerRaw[];
}

export interface CollectorReportRowRaw {
  collector_id: string;
  collector_name: string;
  total_payments: number;
  approved_count: number;
  rejected_count: number;
  total_collected: number;
  approval_rate: number | null;
}

export interface SellerReportRowRaw {
  seller_id: string;
  seller_name: string;
  role: string;
  total_credits: number;
  total_amount: number;
}

export interface ProductReportRowRaw {
  id: string;
  title: string;
  description: string;
  status: string;
  min_price: number;
  max_price: number;
  available_count: number;
  times_sold: number;
  total_revenue: number;
  avg_selling_price: number;
}
