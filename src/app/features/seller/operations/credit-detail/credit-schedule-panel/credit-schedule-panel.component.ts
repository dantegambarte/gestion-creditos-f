import { DatePipe } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { CurrencyArsPipe } from '../../../../../core/pipes/currency-ars.pipe';
import { CreditPayment } from '../../../../collector/models/payment.model';
import { PaymentsService } from '../../../../collector/payments.service';
import { CreditDetail, InstallmentStatus } from '../../../models/credit.model';
import {
  installmentStatusLabel,
  installmentStatusSeverity,
} from '../../../../../shared/models/installment-status';
import { Installment } from '../../../models/installment.model';
import { DirectPaymentDialogComponent } from '../direct-payment-dialog/direct-payment-dialog.component';
import { PenaltyDialogComponent } from '../penalty-dialog/penalty-dialog.component';
import { WaiveDialogComponent } from '../waive-dialog/waive-dialog.component';
import { FfBackTopFabComponent } from '../../../../../shared/components/back-top-fab/ff-back-top-fab.component';
import { ScheduleVisitDialogComponent } from '../schedule-visit-dialog/schedule-visit-dialog.component';
import { paymentMethodLabel } from '../../../../../shared/models/payment-method-labels';
import {
  PaymentDialogComponent,
  PaymentDialogItem,
} from '../../../../collector/collection-sheet-detail/payment-dialog/payment-dialog.component';
import { CollectionDialogSuccess } from '../../../../collector/collection-sheet-detail/sheet-dialog.model';

@Component({
  selector: 'app-credit-schedule-panel',
  imports: [
    DatePipe,
    CurrencyArsPipe,
    ButtonModule,
    TableModule,
    TooltipModule,
    PenaltyDialogComponent,
    WaiveDialogComponent,
    DirectPaymentDialogComponent,
    FfBackTopFabComponent,
    ScheduleVisitDialogComponent,
    PaymentDialogComponent,
  ],
  templateUrl: './credit-schedule-panel.component.html',
})
export class CreditSchedulePanelComponent implements OnChanges, OnDestroy {
  @Input() credit: CreditDetail | null = null;
  @Input() canActOnInstallments = false;
  /** Habilita SOLO el botón "Programar visita" (admin, vendedor y mixto). */
  @Input() canScheduleVisits = false;
  /** Habilita "Cobrar" como precarga (vendedor-cobrador, #195). */
  @Input() canPreloadPayments = false;
  /**
   * Saldo total pendiente del crédito (lo adeudado). Lo calcula el padre
   * (settlementTotalAmount) y se recibe por Input para no duplicar la fórmula.
   */
  @Input() owedAmount = 0;
  /**
   * Total ya pagado del crédito (#232). Lo calcula el padre (paidTotalAmount),
   * igual que owedAmount.
   */
  @Input() paidAmount = 0;
  /** Emite cuando penalty/waive actualiza una cuota localmente. */
  @Output() installmentPatched = new EventEmitter<Partial<Installment>>();
  /** Emite cuando el cobro directo exige recargar el crédito completo. */
  @Output() reloadNeeded = new EventEmitter<void>();

  private readonly paymentsService = inject(PaymentsService);
  private readonly msg = inject(MessageService);
  private destroy$ = new Subject<void>();

  selectedInstallment: CreditDetail['installments'][number] | null = null;
  activeTab: 'all' | 'paid' | 'pending' | 'overdue' = 'all';

  mainTab: 'installments' | 'payments' = 'installments';
  creditPayments: CreditPayment[] = [];
  loadingPayments = false;
  paymentsLoaded = false;

  showPenaltyDialog = false;
  penaltyInstallment: CreditDetail['installments'][number] | null = null;
  showWaiveDialog = false;
  waiveInstallment: CreditDetail['installments'][number] | null = null;
  showDirectDialog = false;
  directInstallment: CreditDetail['installments'][number] | null = null;
  showScheduleVisitDialog = false;
  scheduleVisitInstallment: CreditDetail['installments'][number] | null = null;
  showPreloadDialog = false;
  preloadItem: PaymentDialogItem | null = null;

  /** Estados de cuota sobre los que el admin puede programar una visita. */
  private readonly SCHEDULABLE_STATUSES = ['PENDING', 'PARTIAL', 'OVERDUE'];

  /**
   * Estados de cuota sobre los que se puede registrar un cobro. Constante propia:
   * no depende de los estados programables aunque hoy coincidan.
   */
  private readonly PRELOADABLE_STATUSES = ['PENDING', 'PARTIAL', 'OVERDUE'];

  /**
   * True si la cuota admite programar una visita: no pagada / no terminal y sin
   * pre-cargas pendientes que cubran todo su saldo (#222). Ese cobro ya está en
   * camino: la visita se programa cuando el admin lo apruebe o lo rechace (el
   * back responde 409 igual). Con una pre-carga parcial la cuota sigue debiendo
   * y la visita se puede programar o cambiar.
   */
  canScheduleVisit(inst: CreditDetail['installments'][number]): boolean {
    return this.SCHEDULABLE_STATUSES.includes(inst.status) && !this.pendingCoversBalance(inst);
  }

  /** True si las pre-cargas pendientes cubren todo el saldo de la cuota. */
  private pendingCoversBalance(inst: CreditDetail['installments'][number]): boolean {
    return this.hasPendingPrecarga(inst) && this.freeCents(inst) <= 0;
  }

  /**
   * Saldo de la cuota que todavía no cubren las pre-cargas pendientes, en
   * centavos: comparar en centavos evita que un resto de décimas de centavo deje
   * el botón visible y el back responda 409. amountDue ya incluye la mora.
   */
  private freeCents(inst: CreditDetail['installments'][number]): number {
    const cents = (x: number) => Math.round(x * 100);
    return cents(inst.amountDue) - cents(inst.amountPaid) - cents(inst.pendingPrecargaAmount);
  }

  get paidCount(): number {
    return this.credit?.installments.filter((i) => i.status === 'PAID').length ?? 0;
  }

  get pendingCount(): number {
    return (
      this.credit?.installments.filter((i) => i.status === 'PENDING' || i.status === 'PARTIAL')
        .length ?? 0
    );
  }

  get overdueCount(): number {
    return this.credit?.installments.filter((i) => i.status === 'OVERDUE').length ?? 0;
  }

  /**
   * Cuotas visibles según la pestaña activa (todas, pagadas, pendientes o vencidas).
   * Usa los mismos criterios que los contadores de cada pestaña.
   */
  get visibleInstallments(): CreditDetail['installments'] {
    const all = this.credit?.installments ?? [];
    switch (this.activeTab) {
      case 'paid':
        return all.filter((i) => i.status === 'PAID');
      case 'pending':
        return all.filter((i) => i.status === 'PENDING' || i.status === 'PARTIAL');
      case 'overdue':
        return all.filter((i) => i.status === 'OVERDUE');
      default:
        return all;
    }
  }

  /**
   * Activa una pestaña de cuotas; si ya estaba activa vuelve a mostrar todas.
   * @param tab Pestaña clickeada
   */
  toggleTab(tab: 'paid' | 'pending' | 'overdue'): void {
    this.activeTab = this.activeTab === tab ? 'all' : tab;
  }

  /**
   * Resetea el estado del panel cuando cambia el crédito.
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['credit'] && this.credit) {
      this.activeTab = 'all';
      this.selectedInstallment = null;
      this.mainTab = 'installments';
      this.paymentsLoaded = false;
      this.creditPayments = [];
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Selecciona o deselecciona una cuota para mostrar el panel lateral.
   * @param inst Cuota clickeada
   */
  selectInstallment(inst: CreditDetail['installments'][number]): void {
    this.selectedInstallment = this.selectedInstallment?.id === inst.id ? null : inst;
  }

  /**
   * Cambia al tab de cobros y carga el historial si aún no fue cargado.
   */
  switchToPayments(): void {
    this.mainTab = 'payments';
    if (this.paymentsLoaded || !this.credit) return;
    this.loadingPayments = true;
    this.paymentsService
      .listByCredit(this.credit.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          this.creditPayments = data;
          this.loadingPayments = false;
          this.paymentsLoaded = true;
        },
        error: () => {
          this.loadingPayments = false;
        },
      });
  }

  openPenaltyDialog(inst: CreditDetail['installments'][number]): void {
    this.penaltyInstallment = inst;
    this.showPenaltyDialog = true;
  }

  openWaiveDialog(inst: CreditDetail['installments'][number]): void {
    this.waiveInstallment = inst;
    this.showWaiveDialog = true;
  }

  openDirectDialog(inst: CreditDetail['installments'][number]): void {
    this.directInstallment = inst;
    this.showDirectDialog = true;
  }

  openScheduleVisitDialog(inst: CreditDetail['installments'][number]): void {
    this.scheduleVisitInstallment = inst;
    this.showScheduleVisitDialog = true;
  }

  /**
   * True si la cuota admite un cobro: no está pagada ni terminal y las precargas
   * pendientes no cubren ya su saldo (misma cuenta que el backend al crearla).
   */
  canPreload(inst: CreditDetail['installments'][number]): boolean {
    return this.PRELOADABLE_STATUSES.includes(inst.status) && this.freeCents(inst) > 0;
  }

  /** True si la cuota tiene precargas de cobro esperando aprobación. */
  hasPendingPrecarga(inst: CreditDetail['installments'][number]): boolean {
    return inst.pendingPrecargaAmount > 0;
  }

  /** Suma de las precargas pendientes de todas las cuotas del crédito. */
  get pendingPrecargaTotal(): number {
    return (this.credit?.installments ?? []).reduce((sum, i) => sum + i.pendingPrecargaAmount, 0);
  }

  /**
   * Abre el diálogo de precarga del cobrador con la cuota del detalle. El tope
   * del excedente es lo adeudado del crédito menos las precargas pendientes, así
   * el diálogo avisa antes de guardar en vez de esperar el 422 del backend.
   * @param inst Cuota a cobrar
   */
  openPreloadDialog(inst: CreditDetail['installments'][number]): void {
    if (!this.credit) return;
    this.preloadItem = {
      installmentId: inst.id,
      installmentNumber: inst.installmentNumber,
      customerName: this.credit.customerName,
      collectionReference: `Cuota ${inst.installmentNumber} de ${this.credit.installmentsCount}`,
      amountDue: inst.amountDue,
      amountPaid: inst.amountPaid,
      penaltyAmount: inst.penaltyAmount,
      // El diálogo toma el tope del excedente de live.creditPendingBalance. El
      // detalle no tiene una capa viva aparte (como la planilla): los importes
      // repiten los de la cuota recién cargada y live solo agrega el tope.
      live: {
        amountDue: inst.amountDue,
        amountPaid: inst.amountPaid,
        penaltyAmount: inst.penaltyAmount,
        creditPendingBalance: Math.max(this.owedAmount - this.pendingPrecargaTotal, 0),
      },
    };
    this.showPreloadDialog = true;
  }

  /**
   * La precarga quedó registrada (pendiente de aprobación): avisa y recarga el
   * crédito para que el detalle muestre el cobro pendiente.
   * @param result Toast armado por el diálogo
   */
  onPreloaded(result: CollectionDialogSuccess): void {
    this.msg.add(result.toast);
    this.paymentsLoaded = false;
    this.reloadNeeded.emit();
  }

  /**
   * Propaga el patch de cuota al padre para actualizar el crédito local.
   * @param updated Cuota actualizada parcialmente
   */
  onInstallmentPatched(updated: Partial<Installment>): void {
    this.installmentPatched.emit(updated);
  }

  /**
   * El cobro directo exige recargar el crédito completo desde el padre.
   */
  onDirectPaid(): void {
    this.paymentsLoaded = false;
    this.reloadNeeded.emit();
  }

  /**
   * Severidad de color según el estado de la cuota.
   * @param status Estado de la cuota
   */
  installmentSeverity(
    status: InstallmentStatus,
  ): 'success' | 'info' | 'warning' | 'danger' | 'secondary' | 'contrast' {
    return installmentStatusSeverity(status);
  }

  /**
   * Etiqueta legible del estado de la cuota.
   * @param status Estado de la cuota
   */
  installmentLabel(status: InstallmentStatus): string {
    return installmentStatusLabel(status);
  }

  /**
   * Etiqueta del método de pago.
   * @param method Método de pago
   */
  paymentMethodLabel(method: string | null): string {
    return paymentMethodLabel(method);
  }

  /**
   * True si la cuota fue cancelada como adelanto al aprobar la venta.
   * @param inst Cuota a evaluar
   */
  isPrepaidOnApproval(inst: CreditDetail['installments'][number]): boolean {
    return inst.generationType === 'APPROVAL_PREPAYMENT';
  }

  /**
   * Formatea una fecha 'YYYY-MM-DD' a 'dd/MM/yyyy' sin sesgo de zona horaria.
   * El pipe date interpreta el string plano como UTC y en AR (GMT-3) puede
   * correr un día; acá se reordena la cadena directamente.
   * @param iso Fecha en formato 'YYYY-MM-DD' (o null).
   */
  formatIsoDate(iso: string | null): string {
    if (!iso) return '';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }

  /**
   * Etiqueta de ORIGEN del cobro derivada de generation_type. Devuelve null para
   * un cobro normal (no agrega ruido en el caso común).
   * @param inst Cuota a evaluar
   */
  installmentOriginLabel(inst: CreditDetail['installments'][number]): string | null {
    if (inst.generationType === 'APPROVAL_PREPAYMENT') {
      // En contado la única cuota representa el pago total al aprobar, no un adelanto.
      return this.credit?.paymentCondition === 'CASH' ? 'Pago de contado' : 'Cuota adelantada';
    }
    if (inst.generationType === 'ADVANCE_DISTRIBUTION') return 'Pago adelantado';
    return null;
  }
}
