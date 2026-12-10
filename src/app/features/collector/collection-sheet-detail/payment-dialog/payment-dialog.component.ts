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
import { AppError } from '../../../../core/models/app-error';
import { DateService } from '../../../../core/services/date.service';
import { CurrencyArsPipe } from '../../../../core/pipes/currency-ars.pipe';
import { CurrencyAmountInputDirective } from '../../../../shared/directives/currency-amount-input.directive';
import * as overpayment from '../../../../shared/utils/overpayment.util';
import { PaymentAttemptKeys } from '../../../../shared/utils/payment-attempt-key.util';
import { CollectionSheetItem, CollectionSheetItemLive } from '../../models/collection.model';
import { ItemAmounts, itemAvailableBalance } from '../../models/collection-sheet-item-amounts';
import { PaymentCreatePayload, PaymentMethod } from '../../models/payment.model';
import { PaymentsService } from '../../payments.service';
import { VisitCoverageNoticeComponent } from '../../visit-coverage-notice/visit-coverage-notice.component';
import { CollectionDialogSuccess } from '../sheet-dialog.model';

/**
 * Cuota a cobrar: lo que el diálogo usa de un item de planilla. Desde el detalle
 * del crédito se arma con estos campos (#195).
 */
export type PaymentDialogItem = Pick<
  CollectionSheetItem,
  'installmentId' | 'installmentNumber' | 'customerName' | 'collectionReference'
> &
  ItemAmounts & {
    live: (ItemAmounts['live'] & Pick<CollectionSheetItemLive, 'creditPendingBalance'>) | null;
  };

@Component({
  selector: 'app-collection-payment-dialog',
  imports: [
    FormsModule,
    ButtonModule,
    CalendarModule,
    DialogModule,
    DropdownModule,
    InputNumberModule,
    InputTextModule,
    InputTextareaModule,
    CurrencyAmountInputDirective,
    CurrencyArsPipe,
    VisitCoverageNoticeComponent,
  ],
  templateUrl: './payment-dialog.component.html',
})
export class PaymentDialogComponent implements OnChanges {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Input() item: PaymentDialogItem | null = null;
  /** Emite cuando el cobro fue enviado; el padre ejecuta el refresh silencioso. */
  @Output() paid = new EventEmitter<CollectionDialogSuccess>();

  paymentCashAmount: number | null = null;
  paymentTransferAmount: number | null = null;
  paymentMethod: PaymentMethod = 'CASH';
  transferReference = '';
  paymentNotes = '';
  paymentNextVisitDate = '';
  processingPayment = false;

  readonly PAYMENT_METHOD_OPTIONS = [
    { label: 'Efectivo', value: 'CASH' },
    { label: 'Transferencia', value: 'TRANSFER' },
    { label: 'Efectivo + transferencia', value: 'MIXED' },
  ];
  private readonly paymentsService = inject(PaymentsService);
  private readonly msg = inject(MessageService);
  private readonly dateSvc = inject(DateService);
  /**
   * Claves de idempotencia (P08/P12), compartidas y por cuota+monto: cerrar y
   * reabrir tras un timeout reusa la clave pendiente; solo un éxito la descarta.
   */
  private readonly attemptKeys = inject(PaymentAttemptKeys);

  readonly todayDate: Date = this.dateSvc.startOfToday();
  get todayIso(): string {
    return this.dateSvc.toLocalIso(new Date());
  }

  /** Reinicia el formulario al abrir el diálogo. */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible']?.currentValue === true && this.item) {
      this.paymentCashAmount = null;
      this.paymentTransferAmount = null;
      this.paymentMethod = 'CASH';
      this.transferReference = '';
      this.paymentNotes = '';
      this.paymentNextVisitDate = '';
    }
  }

  close(): void {
    this.visibleChange.emit(false);
  }

  /**
   * Devuelve el saldo pendiente VIVO de la cuota (monto con mora - pagado).
   * Usa la capa viva para que la mora generada después de armar la planilla
   * cuente: si no, pagar el saldo mostrado se trataría como pago total y el
   * backend lo rechazaría con 422 por parcial. Cae al snapshot sólo cuando no hay
   * capa viva (planilla read-only), campo por campo.
   * @param item Cuota a evaluar.
   */
  availableBalance(item: PaymentDialogItem): number {
    return itemAvailableBalance(item);
  }

  /**
   * Tope máximo que puede ingresar el cobrador: el saldo TOTAL pendiente del
   * crédito (capa viva). El excedente sobre la cuota actual lo reparte el backend
   * a las cuotas siguientes. Si no hay capa viva (planilla no operable), cae al
   * saldo de la cuota — el mismo tope que antes.
   * @param item Cuota a evaluar.
   */
  maxAllowed(item: PaymentDialogItem): number {
    return item.live?.creditPendingBalance ?? this.availableBalance(item);
  }

  /**
   * True cuando el monto supera la cuota actual pero es VÁLIDO (no excede el saldo
   * total del crédito): el excedente se repartirá a las cuotas siguientes. En la
   * última cuota maxAllowed == saldo de la cuota, así que nunca da true (no hay
   * cuota siguiente a la cual adelantar).
   */
  get advancesNextInstallments(): boolean {
    if (!this.item) return false;
    return overpayment.advancesNextInstallments(
      this.paymentAmount,
      this.availableBalance(this.item),
      this.maxAllowed(this.item),
    );
  }

  /** True cuando el monto ingresado supera el saldo total del crédito (tope máximo). */
  get exceedsCreditTotal(): boolean {
    if (!this.item) return false;
    return overpayment.exceedsCreditBalance(this.paymentAmount, this.maxAllowed(this.item));
  }

  /**
   * Sugiere el máximo cobrable. Para un solo medio setea ese monto. En mixto reparte
   * efectivo/transferencia en números ENTEROS que suman el máximo, respetando la
   * proporción ya ingresada, y avisa que son montos SUGERIDOS para verificar/ajustar.
   */
  adjustToMax(): void {
    if (!this.item) return;
    const max = this.maxAllowed(this.item);
    if (this.paymentAmount <= max) return;
    // Enteros y ≤ máximo: floor evita decimales y no supera el tope.
    const target = Math.floor(max);
    if (this.paymentMethod === 'CASH') {
      this.paymentCashAmount = target;
    } else if (this.paymentMethod === 'TRANSFER') {
      this.paymentTransferAmount = target;
    } else {
      const current = this.paymentAmount;
      const cash =
        current > 0
          ? Math.round(((this.paymentCashAmount ?? 0) / current) * target)
          : Math.floor(target / 2);
      this.paymentCashAmount = cash;
      this.paymentTransferAmount = target - cash;
      this.msg.add({
        severity: 'info',
        summary: 'Montos sugeridos',
        detail: `Repartimos efectivo y transferencia para que sumen el máximo ($${target.toLocaleString('es-AR')}). Verificá y ajustá a los montos reales si hace falta.`,
        life: 6000,
      });
    }
    this.onPaymentAmountChange();
  }

  /** Devuelve el total ingresado sumando los importes habilitados por medio. */
  get paymentAmount(): number {
    return this.roundMoney((this.paymentCashAmount ?? 0) + (this.paymentTransferAmount ?? 0));
  }

  /** Indica si el método seleccionado usa efectivo. */
  get usesCash(): boolean {
    return this.paymentMethod === 'CASH' || this.paymentMethod === 'MIXED';
  }

  /** Indica si el método seleccionado usa transferencia. */
  get usesTransfer(): boolean {
    return this.paymentMethod === 'TRANSFER' || this.paymentMethod === 'MIXED';
  }

  /**
   * True cuando el formulario no tiene montos válidos, falta la próxima visita
   * de un parcial, o un pago mixto no trae la referencia de la transferencia.
   */
  get paymentFormInvalid(): boolean {
    return (
      this.paymentAmount <= 0 ||
      this.exceedsCreditTotal ||
      (this.isPartialPayment() && !this.paymentNextVisitDate) ||
      (this.paymentMethod === 'MIXED' && !this.transferReference.trim())
    );
  }

  /** True si el monto ingresado dejaría la cuota en estado parcial. */
  isPartialPayment(): boolean {
    if (!this.item) return false;
    return overpayment.isPartialPayment(this.paymentAmount, this.availableBalance(this.item));
  }

  /** Ajusta los importes visibles al cambiar entre pago simple y mixto. */
  onPaymentMethodChange(): void {
    if (this.paymentMethod === 'CASH') {
      this.paymentCashAmount = null;
      this.paymentTransferAmount = null;
      this.transferReference = '';
    } else if (this.paymentMethod === 'TRANSFER') {
      this.paymentCashAmount = null;
      this.paymentTransferAmount = null;
    } else {
      this.paymentCashAmount = null;
      this.paymentTransferAmount = null;
    }
    this.onPaymentAmountChange();
  }

  /** Limpia next_visit_date si el monto cubre el saldo completo. */
  onPaymentAmountChange(): void {
    if (!this.isPartialPayment()) {
      this.paymentNextVisitDate = '';
    }
  }

  /**
   * Confirma el cobro. Valida monto y fecha de próxima visita antes de enviar.
   * Envía `client_request_id`: un reintento del mismo cobro no lo duplica.
   */
  confirmPayment(): void {
    if (this.processingPayment) return;
    if (!this.item || this.paymentFormInvalid) return;

    const maxAllowed = this.maxAllowed(this.item);
    if (this.paymentAmount > maxAllowed) {
      this.msg.add({
        severity: 'warn',
        summary: 'Monto inválido',
        detail: `El monto no puede superar el saldo total del crédito ($${maxAllowed.toFixed(2)})`,
      });
      return;
    }

    const balance = this.availableBalance(this.item);
    const isPartial = this.paymentAmount < balance;
    const partialDateIso = isPartial ? this.paymentNextVisitDate : '';
    if (isPartial && !partialDateIso) {
      this.msg.add({
        severity: 'warn',
        summary: 'Fecha requerida',
        detail: 'Indicá la fecha de próxima visita para el cobro parcial.',
      });
      return;
    }
    if (isPartial && partialDateIso < this.todayIso) {
      this.msg.add({
        severity: 'warn',
        summary: 'Fecha inválida',
        detail: 'La próxima visita no puede ser una fecha pasada.',
      });
      return;
    }

    this.processingPayment = true;
    const payload: PaymentCreatePayload = {
      installmentId: this.item.installmentId,
      amountCash: this.usesCash ? (this.paymentCashAmount ?? 0) : 0,
      amountTransfer: this.usesTransfer ? (this.paymentTransferAmount ?? 0) : 0,
    };
    if (this.usesTransfer && this.transferReference) {
      payload.transferReference = this.transferReference;
    }
    if (this.paymentNotes) payload.notes = this.paymentNotes;
    if (isPartial) payload.nextVisitDate = partialDateIso;
    const attempt = { installmentId: payload.installmentId, amount: this.paymentAmount };
    payload.clientRequestId = this.attemptKeys.keyFor(attempt);

    const itemId = this.item.installmentId;
    const itemNumber = this.item.installmentNumber;

    this.paymentsService.create(payload).subscribe({
      next: (result) => {
        this.processingPayment = false;
        this.attemptKeys.settle(attempt);
        this.close();
        const toast = result.warning
          ? {
              severity: 'warn' as const,
              summary: 'Cobro registrado con advertencia',
              detail: result.warning,
            }
          : isPartial
            ? {
                severity: 'success' as const,
                summary: 'Cobro parcial registrado',
                detail: `Pre-carga registrada. Próxima visita: ${this.formatDate(partialDateIso)}.`,
              }
            : {
                severity: 'success' as const,
                summary: 'Cobro registrado',
                detail: `Pre-carga registrada para la cuota ${itemNumber}. Pendiente de aprobación.`,
              };
        this.paid.emit({ itemId, toast });
      },
      error: (err: AppError) => {
        this.processingPayment = false;
        this.msg.add({
          severity: err.status === 409 || err.status === 422 ? 'warn' : 'error',
          summary:
            err.status === 422 ? 'Datos inválidos' : err.status === 409 ? 'Advertencia' : 'Error',
          detail: this.errorDetail(err),
        });
      },
    });
  }

  /**
   * Mensaje de error legible. El 422 por saldo (concurrencia: el saldo del crédito
   * cambió por otra pre-carga u otra actualización mientras se registraba) se
   * explica de forma clara e invita a revisar la cuota y reintentar.
   */
  private errorDetail(err: AppError): string {
    if (err.message?.includes('WRITTEN_OFF'))
      return 'No se pueden registrar cobros: este crédito está castigado (incobrable).';
    if (err.status === 422 && err.message?.includes('saldo total pendiente'))
      return 'El saldo disponible del crédito cambió mientras registrabas el cobro (por ejemplo, por otra pre-carga u otra actualización). Revisá la cuota e intentá nuevamente.';
    return err.message ?? 'No se pudo registrar el cobro.';
  }

  private formatDate(iso: string): string {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  /** Redondea importes monetarios para evitar decimales residuales en la suma. */
  private roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
