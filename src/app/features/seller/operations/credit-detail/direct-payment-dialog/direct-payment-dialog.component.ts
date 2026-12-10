import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CalendarModule } from 'primeng/calendar';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { RadioButtonModule } from 'primeng/radiobutton';
import { AppError } from '../../../../../core/models/app-error';
import { CurrencyArsPipe } from '../../../../../core/pipes/currency-ars.pipe';
import { DateService } from '../../../../../core/services/date.service';
import { CurrencyAmountInputDirective } from '../../../../../shared/directives/currency-amount-input.directive';
import { CashStatusService } from '../../../../admin/cash-register/cash-status.service';
import { PaymentsService } from '../../../../collector/payments.service';
import { VisitCoverageNoticeComponent } from '../../../../collector/visit-coverage-notice/visit-coverage-notice.component';
import { CreditDetail } from '../../../models/credit.model';
import * as overpayment from '../../../../../shared/utils/overpayment.util';
import { PaymentAttemptKeys } from '../../../../../shared/utils/payment-attempt-key.util';

@Component({
  selector: 'app-direct-payment-dialog',
  imports: [
    FormsModule,
    CurrencyArsPipe,
    ButtonModule,
    CalendarModule,
    DialogModule,
    DropdownModule,
    InputNumberModule,
    InputTextModule,
    InputTextareaModule,
    RadioButtonModule,
    CurrencyAmountInputDirective,
    VisitCoverageNoticeComponent,
  ],
  templateUrl: './direct-payment-dialog.component.html',
})
export class DirectPaymentDialogComponent implements OnChanges {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Input() installment: CreditDetail['installments'][number] | null = null;
  /**
   * Saldo total pendiente del crédito (settlementTotalAmount del detalle). Tope
   * hasta el que el admin puede ingresar un excedente que se reparte a las cuotas
   * siguientes. Si es 0 (no se pasó), se cae al saldo de la cuota.
   */
  @Input() creditPendingBalance = 0;
  /** Se emite cuando el cobro fue registrado; el padre debe recargar. */
  @Output() paid = new EventEmitter<void>();

  private readonly dateSvc = inject(DateService);

  /** PRE_CARGA: pasa por el flujo normal (pendiente de aprobación). DIRECT: se registra y aprueba en el mismo paso. */
  registerMode: 'PRE_CARGA' | 'DIRECT' = 'PRE_CARGA';
  /** Saldo pendiente de la cuota seleccionada (base del concepto de pago parcial). */
  installmentBalance = 0;
  amount: number | null = null;
  method: 'CASH' | 'TRANSFER' | 'MIXED' = 'CASH';
  amountCash: number | null = null;
  amountTransfer: number | null = null;
  transferRef = '';
  notes = '';
  nextVisitDate = '';
  processing = false;
  readonly todayDate: Date = this.dateSvc.startOfToday();

  readonly PAYMENT_METHOD_OPTIONS = [
    { label: 'Efectivo', value: 'CASH' },
    { label: 'Transferencia', value: 'TRANSFER' },
    { label: 'Efectivo + transferencia', value: 'MIXED' },
  ];

  private readonly paymentsSvc = inject(PaymentsService);
  private readonly cashStatusSvc = inject(CashStatusService);
  private readonly msg = inject(MessageService);

  /**
   * Claves de idempotencia de pre-carga (P08/P12). Compartidas (root) y por
   * cuota+monto: reabrir el diálogo o cambiar otros inputs no rota la clave de
   * un cobro sin confirmar; solo se descarta tras un éxito.
   */
  private readonly attemptKeys = inject(PaymentAttemptKeys);

  /**
   * Reinicia el formulario (monto precargado con el saldo de la cuota) solo al
   * cambiar la cuota o al abrir el diálogo. Otros inputs (p. ej. un refresco de
   * `creditPendingBalance`) no borran lo que el usuario ya tipeó (#148).
   * @param changes - cambios de inputs; sin él (llamada directa) se reinicia siempre
   */
  ngOnChanges(changes?: SimpleChanges): void {
    if (changes && !this.shouldReset(changes)) return;
    if (this.installment) {
      this.installmentBalance = this.installment.amountDue - this.installment.amountPaid;
      // El monto inicial es el de la cuota; el admin decide si cobra un excedente.
      this.amount = this.installmentBalance;
      this.registerMode = 'PRE_CARGA';
      this.method = 'CASH';
      this.amountCash = null;
      this.amountTransfer = null;
      this.transferRef = '';
      this.notes = '';
      this.nextVisitDate = '';
    }
  }

  /**
   * Indica si los cambios ameritan reiniciar: cambió la cuota o el diálogo pasó
   * de cerrado a abierto.
   */
  private shouldReset(changes: SimpleChanges): boolean {
    const visible = changes['visible'];
    return (
      !!changes['installment'] || (!!visible && !visible.previousValue && !!visible.currentValue)
    );
  }

  /**
   * Tope máximo cobrable: el saldo pendiente del crédito. Si no se recibió (0),
   * cae al saldo de la cuota (comportamiento anterior).
   */
  get maxAllowed(): number {
    return this.creditPendingBalance > 0 ? this.creditPendingBalance : this.installmentBalance;
  }

  /**
   * Monto efectivo ingresado. En un solo medio es `amount`; en mixto es la suma de
   * efectivo + transferencia (el total se deriva, no se ingresa por separado, para
   * quedar alineado con el flujo del cobrador).
   */
  get effectiveAmount(): number {
    return this.method === 'MIXED'
      ? (this.amountCash ?? 0) + (this.amountTransfer ?? 0)
      : (this.amount ?? 0);
  }

  /** Un cobro parcial (no cubre el saldo de la cuota) exige próxima visita en pre-carga. */
  get isPartial(): boolean {
    return overpayment.isPartialPayment(this.effectiveAmount, this.installmentBalance);
  }

  /** El monto supera la cuota y el excedente se aplicará a las cuotas siguientes. */
  get advancesNextInstallments(): boolean {
    return overpayment.advancesNextInstallments(
      this.effectiveAmount,
      this.installmentBalance,
      this.maxAllowed,
    );
  }

  /** El monto supera el saldo total del crédito (tope máximo). */
  get exceedsCreditBalance(): boolean {
    return overpayment.exceedsCreditBalance(this.effectiveAmount, this.maxAllowed);
  }

  /**
   * Sugiere el máximo cobrable. En un solo medio setea ese monto. En mixto reparte
   * efectivo/transferencia en números ENTEROS que suman el máximo, respetando la
   * proporción ya ingresada, y avisa que son montos SUGERIDOS para verificar/ajustar
   * a los reales.
   */
  adjustToMax(): void {
    if (this.effectiveAmount <= this.maxAllowed) return;
    // Enteros y ≤ máximo: floor evita decimales y no supera el tope.
    const target = Math.floor(this.maxAllowed);
    if (this.method === 'MIXED') {
      const current = (this.amountCash ?? 0) + (this.amountTransfer ?? 0);
      const cash =
        current > 0
          ? Math.round(((this.amountCash ?? 0) / current) * target)
          : Math.floor(target / 2);
      this.amountCash = cash;
      this.amountTransfer = target - cash;
      this.msg.add({
        severity: 'info',
        summary: 'Montos sugeridos',
        detail: `Repartimos efectivo y transferencia para que sumen el máximo ($${target.toLocaleString('es-AR')}). Verificá y ajustá a los montos reales si hace falta.`,
        life: 6000,
      });
    } else {
      this.amount = target;
    }
  }

  /**
   * Valida el formulario. En mixto exige ambos montos y la referencia de la
   * transferencia (sin ella el pago no se puede conciliar).
   */
  get formValid(): boolean {
    return (
      !!this.installment &&
      this.effectiveAmount > 0 &&
      this.effectiveAmount <= this.maxAllowed &&
      (this.registerMode !== 'PRE_CARGA' || !this.isPartial || !!this.nextVisitDate) &&
      (this.method !== 'MIXED' ||
        ((this.amountCash ?? 0) > 0 && (this.amountTransfer ?? 0) > 0 && !!this.transferRef.trim()))
    );
  }

  close(): void {
    this.visibleChange.emit(false);
  }

  /**
   * Verifica caja en tiempo real antes de un cobro directo. La pre-carga no
   * mueve caja (igual que un cobrador en la calle), así que no requiere
   * caja abierta.
   */
  confirm(): void {
    if (this.processing || !this.formValid) return;
    this.processing = true;

    if (this.registerMode === 'PRE_CARGA') {
      this.processPayment();
      return;
    }

    this.cashStatusSvc
      .checkAction('crear cobros', 'No puedes crear cobros. La caja del día está CERRADA.')
      .subscribe((block) => {
        if (block) {
          this.processing = false;
          this.msg.add(block);
          return;
        }
        this.processPayment();
      });
  }

  /**
   * Envía el cobro. La pre-carga lleva `client_request_id`: un reintento del
   * mismo cobro (timeout, red) reusa la clave y el backend no la duplica.
   */
  private processPayment(): void {
    const payload = {
      installmentId: this.installment!.id,
      amountReceived: this.effectiveAmount,
      ...(this.method === 'MIXED'
        ? {
            amountCash: this.amountCash ?? 0,
            amountTransfer: this.amountTransfer ?? 0,
          }
        : { paymentMethod: this.method }),
      transferReference: this.transferRef || undefined,
      notes: this.notes || undefined,
      ...(this.registerMode === 'PRE_CARGA' && this.isPartial
        ? { nextVisitDate: this.nextVisitDate }
        : {}),
    };
    const attempt = { installmentId: payload.installmentId, amount: payload.amountReceived };

    const onSettled = {
      next: () => {
        this.processing = false;
        if (this.registerMode === 'PRE_CARGA') this.attemptKeys.settle(attempt);
        this.close();
        this.msg.add({
          severity: 'success',
          summary: 'Cobro registrado',
          detail:
            this.registerMode === 'DIRECT'
              ? 'El cobro fue registrado y aprobado correctamente.'
              : 'El cobro fue registrado y está pendiente de aprobación.',
          life: 5000,
        });
        this.paid.emit();
      },
      error: (err: AppError) => {
        this.processing = false;
        this.msg.add({
          severity: err.status === 409 || err.status === 422 ? 'warn' : 'error',
          summary: err.status === 409 || err.status === 422 ? 'Advertencia' : 'Error',
          detail: this.errorDetail(err),
        });
      },
    };

    if (this.registerMode === 'DIRECT') {
      // Sin client_request_id: POST /payments/admin-direct no soporta
      // idempotencia en el backend (P08 solo cubre POST /payments). La única
      // protección contra el doble envío es el guard `processing` de confirm().
      this.paymentsSvc.adminDirect(payload).subscribe(onSettled);
    } else {
      this.paymentsSvc
        .create({ ...payload, clientRequestId: this.attemptKeys.keyFor(attempt) })
        .subscribe(onSettled);
    }
  }

  /**
   * Mensaje de error legible. El 422 por saldo (caso de concurrencia: el saldo del
   * crédito cambió por una pre-carga pendiente u otra actualización mientras se
   * operaba) se explica de forma clara e invita a revisar el detalle y reintentar.
   */
  private errorDetail(err: AppError): string {
    if (err.message?.includes('WRITTEN_OFF'))
      return 'No se pueden registrar cobros: este crédito está castigado (incobrable).';
    if (err.status === 422 && err.message?.includes('saldo total pendiente'))
      return 'El saldo disponible del crédito cambió mientras realizabas la operación (por ejemplo, por una pre-carga pendiente u otra actualización). Revisá el detalle e intentá nuevamente.';
    return err.message ?? 'No se pudo registrar el cobro.';
  }
}
