import { CommonModule, DatePipe, Location } from '@angular/common';
import { FfBackTopFabComponent } from './../../../../shared/components/back-top-fab/ff-back-top-fab.component';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { DedupMessageService } from '../../../../core/services/dedup-message.service';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { Subject, takeUntil } from 'rxjs';
import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { AppError } from '../../../../core/models/app-error';
import { CurrencyArsPipe } from '../../../../core/pipes/currency-ars.pipe';
import { HeaderService } from '../../../../core/services/header.service';
import { BackButtonComponent } from '../../../../shared/components/back-button/back-button.component';
import { ErrorStateComponent } from '../../../../shared/states/error-state/error-state.component';
import { LoadingStateComponent } from '../../../../shared/states/loading-state/loading-state.component';
import { CashStatusService } from '../../../admin/cash-register/cash-status.service';
import { CreditPayment } from '../../../collector/models/payment.model';
import { PaymentsService } from '../../../collector/payments.service';
import { CreditDetail, CreditStatus, CreditUnit } from '../../models/credit.model';
import { Installment } from '../../models/installment.model';
import { CreditsService } from '../credits.service';
import { ApproveDialogComponent } from './approve-dialog/approve-dialog.component';
import { WriteOffDialogComponent } from './write-off-dialog/write-off-dialog.component';
import { ApprovalPreviewComponent } from './approval-preview/approval-preview.component';
import { CreditSchedulePanelComponent } from './credit-schedule-panel/credit-schedule-panel.component';
import { PlanChangeDialogComponent } from './plan-change-dialog/plan-change-dialog.component';
import { RefinanceDialogComponent } from './refinance-dialog/refinance-dialog.component';
import { RenewDialogComponent } from './renew-dialog/renew-dialog.component';
import { RejectDialogComponent } from './reject-dialog/reject-dialog.component';
import { SettlementDialogComponent } from './settlement-dialog/settlement-dialog.component';

@Component({
  selector: 'app-credit-detail',
  imports: [
    FfBackTopFabComponent,
    CurrencyArsPipe,
    DatePipe,
    CommonModule,
    ButtonModule,
    TagModule,
    TableModule,
    ToastModule,
    InputTextModule,
    TooltipModule,
    SkeletonModule,
    LoadingStateComponent,
    ErrorStateComponent,
    MessageModule,
    ApproveDialogComponent,
    RejectDialogComponent,
    RefinanceDialogComponent,
    RenewDialogComponent,
    PlanChangeDialogComponent,
    WriteOffDialogComponent,
    SettlementDialogComponent,
    ApprovalPreviewComponent,
    CreditSchedulePanelComponent,
    BackButtonComponent,
  ],
  providers: [{ provide: MessageService, useClass: DedupMessageService }],
  templateUrl: './credit-detail.component.html',
  styleUrl: './credit-detail.component.scss',
})
export class CreditDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly creditsService = inject(CreditsService);
  private readonly paymentsService = inject(PaymentsService);
  private readonly location = inject(Location);
  private readonly header = inject(HeaderService);
  private readonly cashStatusSvc = inject(CashStatusService);
  readonly auth = inject(AuthServiceBase);
  private readonly msg = inject(MessageService);

  private readonly destroy$ = new Subject<void>();

  credit: CreditDetail | null = null;
  loading = false;
  error: AppError | null = null;
  isCashClosed = false;
  /** No se pudo verificar el estado de caja (falla cerrado, distinto de cerrada). */
  isCashUnknown = false;

  /** Indica si la aprobación queda bloqueada por caja cerrada o desconocida. */
  get isApproveBlocked(): boolean {
    return this.isCashClosed || this.isCashUnknown;
  }

  // ── Settlement dialog ─────────────────────────────────────────
  showSettlementDialog = false;
  settlementPayments: CreditPayment[] = [];

  showApproveDialog = false;
  showRejectDialog = false;
  showRefinanceDialog = false;
  showPlanChangeDialog = false;
  showWriteOffDialog = false;
  showRenewDialog = false;

  get installmentAmount(): number | null {
    return this.credit?.installments[0]?.amountDue ?? null;
  }

  /**
   * True si el crédito es un préstamo de una sola cuota, activo y con la cuota sin
   * pagar → habilita "Renovar" (solo admin). El resto de préstamos no se renuevan así.
   */
  get canRenew(): boolean {
    return (
      this.isAdmin &&
      this.credit?.type === 'LOAN' &&
      this.credit?.status === 'ACTIVE' &&
      this.credit?.installments.length === 1 &&
      this.credit?.installments[0]?.status !== 'PAID'
    );
  }

  /**
   * Interés del período a renovar = importe congelado de la cuota − capital.
   * Se usa amountDue − penaltyAmount (= original_amount por el invariante del
   * backend), NO amountDue crudo: la mora manual se suma a amountDue, así que
   * tomarlo directo inflaría el interés con la mora ya contada aparte.
   */
  get renewalInterest(): number {
    const inst = this.credit?.installments[0];
    if (!inst || !this.credit) return 0;
    const frozen = inst.amountDue - (inst.penaltyAmount ?? 0);
    return Math.max(0, frozen - this.credit.totalAmount);
  }

  /** Mora (manual) acumulada en la cuota; se cobra junto con la renovación. */
  get renewalMora(): number {
    return this.credit?.installments[0]?.penaltyAmount ?? 0;
  }

  /** Cuota única del préstamo; el camino pre-carga de la renovación la necesita. */
  get renewalInstallmentId(): string | null {
    return this.credit?.installments[0]?.id ?? null;
  }

  /** Venta de contado: oculta la información de financiación en el detalle. */
  get isCashSale(): boolean {
    return this.credit?.paymentCondition === 'CASH';
  }

  /**
   * Resume cómo debe mostrarse el pago inicial cuando el backend no distingue su origen.
   * @returns {string} Etiqueta visible para el bloque financiero.
   */
  get initialPaymentLabel(): string {
    if (this.credit?.prepaidInstallments && this.credit.prepaidInstallments > 0) {
      return 'Cuotas adelantadas';
    }
    return 'Enganche';
  }

  /**
   * Describe la limitación actual del detalle para pagos iniciales de ventas pendientes.
   * @returns {string | null} Texto auxiliar si falta metadata para distinguir el origen.
   */
  get initialPaymentNote(): string | null {
    if (!this.credit || this.credit.type !== 'SALE') {
      return null;
    }

    if (this.credit.prepaidInstallments > 0) {
      return `${this.credit.prepaidInstallments} cuota(s) · ${this.paymentMethodLabel(this.credit.prepaidInstallmentsMethod)}`;
    }

    if (this.credit.downPayment > 0) {
      return this.paymentMethodLabel(this.credit.downPaymentMethod);
    }

    return null;
  }

  /**
   * Monto real adelantado: suma del amount_due de las cuotas adelantadas (las
   * primeras N), no un promedio de capital. Refleja exactamente lo que se cobró
   * al aprobar. No depende del enganche (que usa credit.downPayment aparte).
   * @returns {number} Importe total de las cuotas adelantadas.
   */
  get prepaidInstallmentsAmount(): number {
    if (!this.credit || this.credit.prepaidInstallments <= 0) return 0;
    const n = this.credit.prepaidInstallments;
    return this.credit.installments
      .filter((i) => i.installmentNumber <= n)
      .reduce((sum, i) => sum + (i.amountDue ?? 0), 0);
  }

  /**
   * Traduce un método de pago interno a su etiqueta visible.
   * @param {string | null | undefined} method - Código interno del método.
   * @returns {string} Etiqueta legible para la UI.
   */
  paymentMethodLabel(method: string | null | undefined): string {
    if (method === 'TRANSFER') return 'Transferencia';
    if (method === 'CASH') return 'Efectivo';
    if (method === 'MIXED') return 'Efectivo + Transferencia';
    return 'Sin especificar';
  }

  /**
   * Total ya pagado por el cliente: lo abonado en todas las cuotas, sea cual sea
   * su estado, más el anticipo de un crédito aprobado. Los rechazados no suman
   * anticipo porque el backend también carga approved_at al rechazar. No incluye
   * los cobros de renovación, que el backend no registra en amountPaid, ni las
   * precargas pendientes. Se suma en centavos para evitar errores de redondeo.
   * @returns {number} total pagado en pesos
   */
  get paidTotalAmount(): number {
    if (!this.credit) return 0;
    const cents = (n: number | null | undefined): number => Math.round((n ?? 0) * 100);
    const { installments, approvedAt, status, downPayment } = this.credit;
    const paid = (installments ?? []).reduce((sum, inst) => sum + cents(inst.amountPaid), 0);
    const down = approvedAt && status !== 'REJECTED' ? cents(downPayment) : 0;
    return (paid + down) / 100;
  }

  get settlementTotalAmount(): number {
    if (!this.credit?.installments) return 0;
    return this.credit.installments
      .filter((inst) => ['PENDING', 'PARTIAL', 'OVERDUE'].includes(inst.status))
      .reduce((sum, inst) => sum + (inst.amountDue - inst.amountPaid), 0);
  }

  /**
   * Tasa efectiva del crédito: interestRate para LOAN; para SALE la tasa
   * histórica congelada en el producto (units[0].historicalRate).
   * @returns {number | null} Tasa en decimal (0.5 = 50%) o null si aún no hay.
   */
  get effectiveRate(): number | null {
    if (!this.credit) return null;
    if (this.credit.interestRate != null) return this.credit.interestRate;
    const unit = this.credit.units?.[0];
    return unit && unit.historicalRate != null ? unit.historicalRate : null;
  }

  /**
   * Total a devolver = suma de las cuotas vigentes (excluye anuladas por cambio
   * de plan y castigadas). Es lo que efectivamente paga el cliente en cuotas.
   * @returns {number}
   */
  get totalToReturn(): number {
    if (!this.credit?.installments) return 0;
    return this.credit.installments
      .filter((inst) => inst.status !== 'PLAN_CHANGE_CANCELLED' && inst.status !== 'WRITTEN_OFF')
      .reduce((sum, inst) => sum + inst.amountDue, 0);
  }

  /**
   * Total de interés = total a devolver − monto financiado.
   * @returns {number}
   */
  get totalInterest(): number {
    return Math.max(this.totalToReturn - (this.credit?.financedAmount ?? 0), 0);
  }

  get hasPendingPayments(): boolean {
    return this.settlementPayments.some((p) => p.status === 'PENDING');
  }

  /**
   * Verifica si el usuario actual es un administrador.
   */
  get isAdmin(): boolean {
    return this.auth.hasRole('ADMIN');
  }

  /**
   * Antes de aprobar, el admin ve cómo quedaría el crédito en lugar del
   * cronograma, que todavía está vacío (#219). Al aprobar vuelve el cronograma.
   */
  get showApprovalPreview(): boolean {
    return this.isAdmin && this.credit?.status === 'PENDING_APPROVAL';
  }

  /**
   * Indica si el usuario puede ver información financiera sensible (tasa, monto
   * financiado, interés, precios históricos). Se oculta a los roles de venta
   * (SELLER / SELLER_COLLECTOR) y al cobrador puro; el resto la ve normalmente.
   */
  get canViewFinancialData(): boolean {
    return !this.auth.hasAnyRole(['SELLER', 'SELLER_COLLECTOR']) && !this.isCollectorOnly;
  }

  /** Cobrador sin ningún otro rol que dé acceso al listado de operaciones. */
  private get isCollectorOnly(): boolean {
    return (
      this.auth.hasRole('COLLECTOR') &&
      !this.auth.hasAnyRole(['ADMIN', 'SELLER', 'SELLER_COLLECTOR'])
    );
  }

  /** Miga hacia el listado de operaciones; el cobrador no tiene acceso a él. */
  private get operationsCrumb(): { label: string; route: string }[] {
    return this.isCollectorOnly ? [] : [{ label: 'Operaciones', route: '/seller/operations' }];
  }

  /** Un crédito REFINANCED o SETTLED no acepta más acciones sobre sus cuotas. */
  get canActOnInstallments(): boolean {
    return (
      this.isAdmin && this.credit?.status !== 'REFINANCED' && this.credit?.status !== 'SETTLED'
    );
  }

  /**
   * Programar la próxima visita lo pueden hacer, además del admin, el vendedor y
   * el mixto: andan en el campo y el cliente les avisa cuándo va a pagar. Solo
   * sobre créditos activos (las cuotas deben estar vigentes).
   */
  get canScheduleVisits(): boolean {
    return (
      this.auth.hasAnyRole(['ADMIN', 'SELLER', 'SELLER_COLLECTOR']) &&
      this.credit?.status === 'ACTIVE'
    );
  }

  /**
   * Cobrar una cuota como precarga desde el detalle (#195): el vendedor-cobrador
   * registra cobros que no están en su planilla (clientes que pagan antes) y el
   * admin los aprueba. El admin no lo usa: tiene su cobro directo.
   */
  get canPreloadPayments(): boolean {
    return this.auth.hasRole('SELLER_COLLECTOR') && this.credit?.status === 'ACTIVE';
  }

  /** ID del crédito predecesor (el que fue refinanciado para crear este). */
  get predecessorCreditId(): string | null {
    return this.credit?.refinancingChain?.predecessorId ?? null;
  }

  /** ID del crédito sucesor (el creado al refinanciar este). */
  get successorCreditId(): string | null {
    return this.credit?.refinancingChain?.successorId ?? null;
  }

  /**
   * Obtiene el ID del crédito desde la URL.
   */
  private get creditId(): string {
    return this.route.snapshot.paramMap.get('id')!;
  }

  ngOnInit(): void {
    this.header.set([...this.operationsCrumb, { label: 'Detalle' }]);
    this.checkCashRegisterStatus();
    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.credit = null;
      this.settlementPayments = [];
      this.load();
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Verifica si hay caja operativa abierta (V4). Solo ADMIN puede consultar
   * cajas, y `isCashClosed` solo afecta acciones de admin, así que se omite
   * para otros roles. Un error de consulta bloquea igual que caja cerrada.
   */
  private checkCashRegisterStatus(): void {
    if (!this.isAdmin) return;
    this.cashStatusSvc.resolve().subscribe((status) => {
      this.isCashClosed = status === 'CLOSED';
      this.isCashUnknown = status === 'UNKNOWN';
    });
  }

  /**
   * Navega hacia atrás o a la pantalla contextual indicada por query params.
   */
  goBack(): void {
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    const sheetId = this.route.snapshot.queryParamMap.get('sheetId');
    const openTab = this.route.snapshot.queryParamMap.get('openTab');
    const reportTab = this.route.snapshot.queryParamMap.get('tab');
    const dateFrom = this.route.snapshot.queryParamMap.get('dateFrom');
    const dateTo = this.route.snapshot.queryParamMap.get('dateTo');
    const businessDayId = this.route.snapshot.queryParamMap.get('businessDayId');
    const cashSessionId = this.route.snapshot.queryParamMap.get('cashSessionId');
    if (returnTo === 'admin-collections') {
      this.router.navigate(['/admin/collections'], {
        queryParams: {
          ...(sheetId ? { openSheetId: sheetId } : {}),
          ...(openTab ? { openTab } : {}),
        },
      });
      return;
    }
    if (returnTo === 'admin-reports') {
      this.router.navigate(['/admin/reports'], {
        queryParams: {
          ...(reportTab ? { tab: reportTab } : {}),
          ...(dateFrom ? { dateFrom } : {}),
          ...(dateTo ? { dateTo } : {}),
          ...(businessDayId ? { businessDayId } : {}),
          ...(cashSessionId ? { cashSessionId } : {}),
        },
      });
      return;
    }
    this.location.back();
  }

  /**
   * Devuelve la etiqueta de la variante del producto.
   * @param u Unidad del crédito
   */
  variantLabel(u: CreditUnit): string {
    const parts = [u.color, u.size, u.capacity].filter((s) => !!s);
    return parts.length > 0 ? parts.join(' / ') : '—';
  }

  /**
   * Devuelve la etiqueta del estado del crédito.
   * @param status Estado del crédito
   */
  statusLabel(status: CreditStatus): string {
    const map: Record<CreditStatus, string> = {
      PENDING_APPROVAL: 'Pendiente de aprobación',
      ACTIVE: 'Activo',
      SETTLED: 'Liquidado',
      REJECTED: 'Rechazado',
      EXPIRED: 'Aprobación vencida',
      REFINANCED: 'Refinanciado',
      WRITTEN_OFF: 'Castigado',
    };
    return map[status];
  }

  /**
   * Devuelve la severidad de color del estado del crédito.
   * @param status Estado del crédito
   */
  statusSeverity(
    status: CreditStatus,
  ): 'success' | 'info' | 'warning' | 'danger' | 'secondary' | 'contrast' {
    const map: Record<
      CreditStatus,
      'success' | 'info' | 'warning' | 'danger' | 'secondary' | 'contrast'
    > = {
      PENDING_APPROVAL: 'warning',
      ACTIVE: 'success',
      SETTLED: 'secondary',
      REJECTED: 'danger',
      EXPIRED: 'danger',
      REFINANCED: 'contrast',
      WRITTEN_OFF: 'danger',
    };
    return map[status];
  }

  /**
   * Devuelve la etiqueta de frecuencia de pago.
   * @param frequency Frecuencia de pago
   */
  frequencyLabel(frequency: string): string {
    const map: Record<string, string> = {
      DAILY: 'Diaria',
      WEEKLY: 'Semanal',
      BIWEEKLY: 'Quincenal',
      MONTHLY: 'Mensual',
    };
    return map[frequency] ?? frequency;
  }

  /**
   * Devuelve la unidad de período para el sufijo del importe de cuota
   * (ej. "$X / semana"). Evita el "/ mes" hardcodeado en frecuencias no mensuales.
   * @param frequency Frecuencia de pago
   */
  frequencyUnitLabel(frequency: string): string {
    const map: Record<string, string> = {
      DAILY: 'día',
      WEEKLY: 'semana',
      BIWEEKLY: 'quincena',
      MONTHLY: 'mes',
    };
    return map[frequency] ?? '';
  }

  openApproveDialog(): void {
    this.showApproveDialog = true;
  }

  /**
   * Actualiza el crédito local cuando el diálogo de aprobación confirma con éxito.
   * @param updated Crédito actualizado devuelto por el backend
   */
  onApproved(updated: CreditDetail): void {
    this.credit = updated;
  }

  openRejectDialog(): void {
    this.showRejectDialog = true;
  }

  /**
   * Carga los pagos actualizados antes de abrir el diálogo de cancelación anticipada.
   * Si la carga falla no lo abre y avisa (no se puede verificar pagos pendientes).
   */
  openSettlementDialog(): void {
    if (!this.credit) return;
    this.paymentsService.listByCredit(this.credit.id).subscribe({
      next: (data) => {
        this.settlementPayments = data;
        this.showSettlementDialog = true;
      },
      // Falla cerrado: sin la lista no se puede saber si hay pagos pendientes
      // que bloquean la cancelación, así que no se abre el diálogo.
      error: () => {
        this.settlementPayments = [];
        this.msg.add({
          severity: 'error',
          summary: 'No se pudo verificar',
          detail:
            'No pudimos cargar los pagos del crédito. Reintentá la cancelación anticipada en unos segundos.',
          life: 6000,
        });
      },
    });
  }

  /**
   * Abre el wizard de refinanciación.
   */
  openRefinanceDialog(): void {
    this.showRefinanceDialog = true;
  }

  /** Abre el diálogo de renovación del préstamo de una sola cuota. */
  openRenewDialog(): void {
    this.showRenewDialog = true;
  }

  /**
   * Actualiza una cuota en la lista del crédito. Lo emite el panel de cronograma tras penalty/waive.
   * @param updated Cuota con los cambios aplicados
   */
  updateInstallmentInList(updated: Partial<Installment>): void {
    if (!this.credit || !updated.id) return;
    this.credit = {
      ...this.credit,
      installments: this.credit.installments.map((inst) =>
        inst.id === updated.id ? { ...inst, ...updated } : inst,
      ),
    };
  }

  /**
   * Navega al crédito de la cadena de refinanciación preservando el contexto admin/seller.
   * @param id ID del crédito de la cadena
   */
  navigateToChainCredit(id: string): void {
    const segments = this.router.url.split('/');
    const base = `/${segments[1]}/${segments[2]}`;
    this.router.navigate([base, id]);
  }

  /**
   * Handler del evento refinanced: recarga el crédito tras confirmar la refinanciación.
   */
  onRefinanced(): void {
    this.load();
  }

  /**
   * Indica si el crédito ya tuvo un cambio de plan. Se infiere de la presencia
   * de cuotas anuladas por cambio de plan (un cambio exitoso siempre anula al
   * menos una). Solo se permite un cambio de plan por crédito.
   */
  get planAlreadyChanged(): boolean {
    return !!this.credit?.installments.some((i) => i.status === 'PLAN_CHANGE_CANCELLED');
  }

  /** Abre el diálogo de cambio de plan (simula al abrir). */
  openPlanChangeDialog(): void {
    this.showPlanChangeDialog = true;
  }

  /** Recarga el crédito tras un cambio de plan exitoso. */
  onPlanChanged(): void {
    this.load();
  }

  /** Abre el diálogo de castigo de crédito. */
  openWriteOffDialog(): void {
    this.showWriteOffDialog = true;
  }

  /** Recarga el crédito tras castigarlo con éxito. */
  onWrittenOff(): void {
    this.load();
  }

  /**
   * Carga los detalles del crédito desde el backend y actualiza el header de la página.
   */
  load(): void {
    this.loading = true;
    this.error = null;
    this.creditsService.getById(this.creditId).subscribe({
      next: (data) => {
        this.credit = data;
        this.header.set([
          ...this.operationsCrumb,
          {
            label: `${data.type === 'SALE' ? 'Venta' : 'Préstamo'} — ${data.customerName}`,
          },
        ]);
        this.loading = false;
      },
      error: (err: AppError) => {
        this.error = err;
        this.loading = false;
      },
    });
  }
}
