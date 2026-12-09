import { Component, DestroyRef, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectButtonModule } from 'primeng/selectbutton';
import { Subscription } from 'rxjs';
import { CurrencyArsPipe } from '../../../core/pipes/currency-ars.pipe';
import { CurrencyAmountInputDirective } from '../../directives/currency-amount-input.directive';
import { PAYMENT_METHOD_LABELS } from '../../models/payment-method-labels';
import {
  DisbursementMethod,
  LoanDisbursement,
  disbursementDifference,
  isLoanDisbursementValid,
  remainderOf,
} from '../../utils/loan-disbursement.util';

/** Ícono de PrimeIcons de cada medio de entrega en el selector. */
const METHOD_ICONS: Record<DisbursementMethod, string> = {
  CASH: 'pi-money-bill',
  TRANSFER: 'pi-arrow-right-arrow-left',
  MIXED: 'pi-percentage',
};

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
  styleUrl: './loan-disbursement-split.component.scss',
})
export class LoanDisbursementSplitComponent implements OnChanges {
  /** Grupo del formulario dueño (wizard o diálogo de aprobación). */
  @Input({ required: true }) group!: LoanDisbursementGroup;
  /** Monto del préstamo. */
  @Input() total = 0;

  readonly methodOptions = (['CASH', 'TRANSFER', 'MIXED'] as const).map((value) => ({
    label: PAYMENT_METHOD_LABELS[value],
    value,
    icon: METHOD_ICONS[value],
  }));

  /** Suscripciones del autocompletado sobre el grupo actual. */
  private wiring = new Subscription();

  /**
   * El vendedor (o lo declarado, en aprobación) ya repartió los montos. Mientras
   * sea false, el efectivo sigue al total; después se respeta lo cargado.
   */
  private splitEdited = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.wiring.unsubscribe());
  }

  /**
   * Si cambia el grupo, engancha el autocompletado sobre el nuevo y suelta el
   * anterior. Si cambia el total en mixto: sin reparto propio todo va a
   * efectivo; con reparto, conserva el efectivo y recalcula la transferencia.
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['group'] && this.group) this.wire(this.group);
    if (!changes['total'] || changes['total'].firstChange || !this.group) return;
    if (!this.isMixed) return;
    if (!this.hasTotal) return;
    // Todavía no cargó nada: los montos quedan vacíos hasta que el vendedor los reparta.
    if (!this.splitEdited) return;
    // El total cambia con cada tecla (7, 70, 700...): nunca recortar el efectivo
    // contra un total a medio escribir, solo recalcular la transferencia.
    const cash = this.group.controls.cash.value ?? 0;
    this.setAmounts(cash, remainderOf(this.total, cash));
  }

  /** En mixto: cargar un monto completa el otro con el resto del total. */
  private wire(group: LoanDisbursementGroup): void {
    this.wiring.unsubscribe();
    this.wiring = new Subscription();
    const { method, cash, transfer } = group.controls;
    // Un grupo que ya llega mixto con montos (aprobación) conserva su reparto.
    this.splitEdited = method.value === 'MIXED' && cash.value !== null;

    this.wiring.add(
      method.valueChanges.subscribe((value) => {
        if (value !== 'MIXED') return;
        // Volver a mixto recupera el reparto anterior (si se tocó otro medio por
        // error); si ya no cierra con el total, arranca vacío.
        this.splitEdited = this.hasRestorableSplit();
        if (!this.splitEdited) this.setAmounts(null, null);
      }),
    );
    this.wiring.add(
      cash.valueChanges.subscribe((value) => {
        this.splitEdited = true;
        if (method.value === 'MIXED' && this.hasTotal)
          transfer.setValue(remainderOf(this.total, value), { emitEvent: false });
      }),
    );
    this.wiring.add(
      transfer.valueChanges.subscribe((value) => {
        this.splitEdited = true;
        if (method.value === 'MIXED' && this.hasTotal)
          cash.setValue(remainderOf(this.total, value), { emitEvent: false });
      }),
    );
  }

  /** Hay monto total cargado: sin él no se puede repartir y los montos quedan de solo lectura. */
  get hasTotal(): boolean {
    return this.total > 0;
  }

  /**
   * Selecciona todo el monto al entrar al input, así lo que se escribe lo
   * reemplaza en vez de sumarse al final (380.005 en lugar de 5).
   * @param {Event} event - foco del input de PrimeNG
   */
  selectAll(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    setTimeout(() => input?.select());
  }

  /**
   * La suma cierra pero uno de los dos montos está en 0: eso no es mixto, es un
   * solo medio. Se pide cargar los dos.
   */
  get missingPart(): boolean {
    if (!this.isMixed || !this.hasTotal || this.difference !== 0) return false;
    const { cash, transfer } = this.group.controls;
    return !((cash.value ?? 0) > 0) || !((transfer.value ?? 0) > 0);
  }

  /** El método elegido es mixto: se muestran los dos montos. */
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

  /** Lo que falta o sobra, sin signo, para mostrarlo en pesos. */
  get absDifference(): number {
    return Math.abs(this.difference);
  }

  /**
   * Los montos que quedaron en el grupo forman un mixto válido para el total
   * actual. Al salir de mixto no se borran (fuera de mixto el envío los ignora),
   * así que son el reparto que había antes de cambiar de medio.
   */
  private hasRestorableSplit(): boolean {
    const { cash, transfer } = this.group.controls;
    return isLoanDisbursementValid(
      { method: 'MIXED', cash: cash.value, transfer: transfer.value, reference: null },
      this.total,
    );
  }

  /** Fija los dos montos sin disparar el autocompletado. */
  private setAmounts(cash: number | null, transfer: number | null): void {
    this.group.controls.cash.setValue(cash, { emitEvent: false });
    this.group.controls.transfer.setValue(transfer, { emitEvent: false });
  }
}
