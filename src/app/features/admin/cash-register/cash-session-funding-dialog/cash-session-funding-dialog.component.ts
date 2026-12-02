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
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { forkJoin, of } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { AppError } from '../../../../core/models/app-error';
import { CurrencyArsPipe } from '../../../../core/pipes/currency-ars.pipe';
import { CurrencyAmountInputDirective } from '../../../../shared/directives/currency-amount-input.directive';
import { CashSessionManualIncome } from '../../models/cash-register.model';
import { CashRegisterService } from '../cash-register.service';

export type FundingMethod = 'CASH' | 'TRANSFER';

/** Errores de saldo que se muestran en el diálogo sin cerrarlo. */
const INSUFFICIENT_CODES = ['INSUFFICIENT_CASH', 'INSUFFICIENT_TRANSFER'];

/**
 * Trae plata de Caja General a la caja del día (back #128). No es capital
 * nuevo: baja Caja General en el medio elegido y suma a la caja.
 *
 * Si no recibe `sessionId`, usa la caja activa de la jornada (así lo puede
 * abrir la aprobación de un préstamo sin conocer la caja).
 */
@Component({
  selector: 'app-cash-session-funding-dialog',
  imports: [
    CurrencyArsPipe,
    FormsModule,
    ButtonModule,
    DialogModule,
    InputNumberModule,
    CurrencyAmountInputDirective,
  ],
  templateUrl: './cash-session-funding-dialog.component.html',
})
export class CashSessionFundingDialogComponent implements OnChanges {
  @Input() visible = false;
  @Input() sessionId: string | null = null;
  /** Texto de contexto opcional (ej. por qué hace falta el fondeo). */
  @Input() hint: string | null = null;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() funded = new EventEmitter<CashSessionManualIncome>();

  private readonly service = inject(CashRegisterService);
  private readonly msg = inject(MessageService);

  readonly methods: FundingMethod[] = ['CASH', 'TRANSFER'];

  amount: number | null = null;
  method: FundingMethod = 'CASH';
  notes = '';
  available: Record<FundingMethod, number> | null = null;
  targetSessionId: string | null = null;
  loading = false;
  submitting = false;
  errorMessage: string | null = null;
  /** Clave de idempotencia del intento: se renueva cada vez que se abre el diálogo. */
  private clientRequestId = '';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible']?.currentValue === true) this.reset();
  }

  /** Limpia el formulario y recarga la caja destino y los saldos de Caja General. */
  reset(): void {
    this.amount = null;
    this.method = 'CASH';
    this.notes = '';
    this.errorMessage = null;
    this.submitting = false;
    this.clientRequestId = crypto.randomUUID();
    this.load();
  }

  /**
   * Carga el saldo de Caja General y la caja destino. Descarta los valores de la apertura
   * anterior para que un fallo no deje enviar contra una caja o un saldo viejos.
   */
  private load(): void {
    this.loading = true;
    this.available = null;
    this.targetSessionId = null;
    forkJoin({
      balance: this.service.getGeneralCashBalance(),
      session: this.sessionId ? of({ id: this.sessionId }) : this.service.getActiveSession(),
    })
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: ({ balance, session }) => {
          this.available = balance
            ? { CASH: balance.cash_balance, TRANSFER: balance.transfer_balance }
            : null;
          this.targetSessionId = session?.id ?? null;
          if (!this.targetSessionId)
            this.errorMessage = 'No hay caja abierta en la jornada. Abrí la caja para fondearla.';
          else if (!balance) this.errorMessage = 'No hay una Caja General activa.';
        },
        error: (err: AppError) => {
          this.errorMessage = err?.message || 'No se pudo consultar Caja General.';
        },
      });
  }

  /** Etiqueta visible del medio. */
  methodLabel(method: FundingMethod): string {
    return method === 'CASH' ? 'Efectivo' : 'Transferencia';
  }

  /** Saldo de Caja General en el medio elegido (null si no se pudo leer). */
  get availableForMethod(): number | null {
    return this.available ? this.available[this.method] : null;
  }

  /** El monto supera lo que hay en Caja General en ese medio. */
  get exceedsAvailable(): boolean {
    const max = this.availableForMethod;
    return this.amount != null && max != null && this.amount > max;
  }

  canSubmit(): boolean {
    return (
      !this.loading &&
      !this.submitting &&
      !!this.targetSessionId &&
      this.available != null &&
      this.amount != null &&
      this.amount > 0 &&
      !this.exceedsAvailable
    );
  }

  selectMethod(method: FundingMethod): void {
    this.method = method;
    this.errorMessage = null;
  }

  submit(): void {
    if (!this.canSubmit()) return;
    this.submitting = true;
    this.errorMessage = null;

    this.service
      .fundSession(this.targetSessionId!, {
        amount: this.amount!,
        paymentMethod: this.method,
        notes: this.notes.trim() || undefined,
        clientRequestId: this.clientRequestId,
      })
      .pipe(finalize(() => (this.submitting = false)))
      .subscribe({
        next: (income) => {
          this.msg.add({
            severity: 'success',
            summary: 'Fondos traídos',
            detail: 'Se sumaron a la caja del día desde Caja General.',
          });
          this.funded.emit(income);
          this.close();
        },
        error: (err: AppError) => {
          this.errorMessage = err?.message || 'No se pudo traer fondos de Caja General.';
          if (err?.code && INSUFFICIENT_CODES.includes(err.code)) {
            // El saldo cambió desde que se abrió el diálogo: se relee para mostrarlo.
            // Nueva clave: este intento no se registró, el próximo es otro.
            this.clientRequestId = crypto.randomUUID();
            this.load();
          }
        },
      });
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
