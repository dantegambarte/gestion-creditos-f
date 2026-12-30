import { Component, EventEmitter, Input, Output } from '@angular/core';

import { Commission } from '../../models/commission.model';
import { CommissionProductsPipe } from '../commission-products.pipe';

/** Lista de comisiones: tabla en escritorio, tarjetas en móvil, con selección opcional. */
@Component({
  selector: 'app-commission-checklist',
  imports: [CommissionProductsPipe],
  templateUrl: './commission-checklist.component.html',
})
export class CommissionChecklistComponent {
  @Input() commissions: Commission[] = [];
  @Input() selectable = false;
  @Input() disabled = false;
  @Input() selectedIds: ReadonlySet<string> = new Set();
  @Input() showEmployee = false;
  @Input() formatCurrency!: (value: number) => string;
  @Input() formatDate!: (iso: string) => string;

  @Output() toggled = new EventEmitter<string>();
  @Output() allToggled = new EventEmitter<boolean>();

  /** @returns {boolean} true si están todas marcadas */
  allSelected(): boolean {
    return this.commissions.length > 0 && this.commissions.every((c) => this.selectedIds.has(c.id));
  }

  /**
   * @param {Commission} c - comisión
   * @returns {string} cuotas cobradas sobre el total
   */
  installments(c: Commission): string {
    return c.installmentsTotal ? `${c.installmentsPaid ?? 0} de ${c.installmentsTotal}` : '—';
  }

  /** @param {Event} event - cambio del check "seleccionar todas" */
  onToggleAll(event: Event): void {
    this.allToggled.emit((event.target as HTMLInputElement).checked);
  }
}
