/** Estados de cuota que escribe el backend (fuente única del frontend). */
export type InstallmentStatus =
  | 'PENDING'
  | 'OVERDUE'
  | 'PAID'
  | 'PARTIAL'
  | 'REFINANCED'
  | 'PLAN_CHANGE_CANCELLED'
  | 'WRITTEN_OFF'
  | 'WAIVED'
  | 'SETTLED';

/** Severidad visual de un `p-tag` de estado de cuota. */
export type InstallmentSeverity = 'success' | 'info' | 'warning' | 'danger' | 'secondary';

/** Etiquetas visibles de cada estado de cuota. */
export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  PENDING: 'Pendiente',
  OVERDUE: 'Vencida',
  PAID: 'Pagada',
  PARTIAL: 'Parcial',
  REFINANCED: 'Refinanciada',
  PLAN_CHANGE_CANCELLED: 'Anulada por cambio de plan',
  WRITTEN_OFF: 'Castigada',
  WAIVED: 'Condonada',
  SETTLED: 'Liquidada',
};

/** Severidad visual de cada estado de cuota. */
export const INSTALLMENT_STATUS_SEVERITIES: Record<InstallmentStatus, InstallmentSeverity> = {
  PENDING: 'info',
  OVERDUE: 'danger',
  PAID: 'success',
  PARTIAL: 'warning',
  REFINANCED: 'secondary',
  PLAN_CHANGE_CANCELLED: 'secondary',
  WRITTEN_OFF: 'danger',
  WAIVED: 'secondary',
  SETTLED: 'success',
};

/**
 * Devuelve la etiqueta en español del estado de cuota; si el backend manda un
 * estado desconocido, muestra el valor crudo en lugar de dejarlo vacío.
 */
export function installmentStatusLabel(status: InstallmentStatus | string): string {
  return INSTALLMENT_STATUS_LABELS[status as InstallmentStatus] ?? status;
}

/**
 * Devuelve la severidad visual del estado de cuota, con 'secondary' como
 * respaldo para estados desconocidos.
 */
export function installmentStatusSeverity(
  status: InstallmentStatus | string,
): InstallmentSeverity {
  return INSTALLMENT_STATUS_SEVERITIES[status as InstallmentStatus] ?? 'secondary';
}
