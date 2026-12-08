import {
  Component,
  DestroyRef,
  Input,
  OnChanges,
  OnInit,
  SimpleChanges,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectButtonModule } from 'primeng/selectbutton';
import { CurrencyArsPipe } from '../../../core/pipes/currency-ars.pipe';
import { CurrencyAmountInputDirective } from '../../directives/currency-amount-input.directive';
import { PAYMENT_METHOD_LABELS } from '../../models/payment-method-labels';
import {
  DisbursementMethod,
  LoanDisbursement,
  disbursementDifference,
  remainderOf,
} from '../../utils/loan-disbursement.util';

/** Controles del desglose de entrega del préstamo. */
export type LoanDisbursementGroup = FormGroup<{
  method: FormControl<DisbursementMethod>;
  cash: FormControl<number | null>;
  transfer: FormControl<number | null>;
  reference: FormControl<string | null>;
}>;

/**
 * Crea el grupo del desglose. Sin valor inicial arranca en efectivo, como un
 * préstamo anterior a #215. `reset()` vuelve a efectivo (controles no anulables).
 * @param {LoanDisbursement} [initial] - lo que declaró el vendedor (aprobación)
 * @returns {LoanDisbursementGroup} grupo listo para el componente
 */
export function createLoanDisbursementGroup(initial?: LoanDisbursement): LoanDisbursementGroup {
  return new FormGroup({
    method: new FormControl<DisbursementMethod>(initial?.method ?? 'CASH', { nonNullable: true }),
    cash: new FormControl<number | null>(initial?.cash ?? null),
    transfer: new FormControl<number | null>(initial?.transfer ?? null),
    reference: new FormControl<string | null>(initial?.reference ?? null),
  });
}

/**
 * Selector de cómo se entrega el préstamo: efectivo, transferencia o mixto
 * (#215). En mixto, cargar un monto completa el otro con el resto del total, y
 * un cambio del total recalcula la transferencia. Lo usan el wizard de alta y
 * las dos pantallas de aprobación.
 */
@Component({
  selector: 'app-loan-disbursement-split',
  imports: [
    ReactiveFormsModule,
    SelectButtonModule,
    InputNumberModule,
    InputTextModule,
    CurrencyAmountInputDirective,
    CurrencyArsPipe,
  ],
  templateUrl: './loan-disbursement-split.component.html',
})
export class LoanDisbursementSplitComponent implements OnInit, OnChanges {
  /** Grupo del formulario dueño (wizard o diálogo de aprobación). */
  @Input({ required: true }) group!: LoanDisbursementGroup;
  /** Monto del préstamo. */
  @Input() total = 0;

  readonly methodOptions = (['CASH', 'TRANSFER', 'MIXED'] as const).map((value) => ({
    label: PAYMENT_METHOD_LABELS[value],
    value,
  }));

  private readonly destroyRef = inject(DestroyRef);

  /** Engancha el autocompletado de los montos en mixto. */
  ngOnInit(): void {
    const { method, cash, transfer } = this.group.controls;

    method.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      // Al pasar a mixto arranca con todo en efectivo: la suma ya cierra y el
      // vendedor solo mueve la parte que va por transferencia.
      if (value === 'MIXED') this.setAmounts(this.total, 0);
    });
    cash.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (method.value === 'MIXED')
        transfer.setValue(remainderOf(this.total, value), { emitEvent: false });
    });
    transfer.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (method.value === 'MIXED')
        cash.setValue(remainderOf(this.total, value), { emitEvent: false });
    });
  }

  /** Si cambia el total en mixto, conserva el efectivo y recalcula la transferencia. */
  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['total'] || changes['total'].firstChange || !this.group) return;
    if (!this.isMixed) return;
    const cash = Math.min(this.group.controls.cash.value ?? 0, this.total);
    this.setAmounts(cash, remainderOf(this.total, cash));
  }

  get isMixed(): boolean {
    return this.group.controls.method.value === 'MIXED';
  }

  /** Hay una parte por transferencia: se muestra el comprobante opcional. */
  get hasTransfer(): boolean {
    return this.group.controls.method.value !== 'CASH';
  }

  /** Cuánto falta (positivo) o sobra (negativo) para el total en mixto. */
  get difference(): number {
    return disbursementDifference(this.group.getRawValue(), this.total);
  }

  get absDifference(): number {
    return Math.abs(this.difference);
  }

  private setAmounts(cash: number, transfer: number): void {
    this.group.controls.cash.setValue(cash, { emitEvent: false });
    this.group.controls.transfer.setValue(transfer, { emitEvent: false });
  }
}
