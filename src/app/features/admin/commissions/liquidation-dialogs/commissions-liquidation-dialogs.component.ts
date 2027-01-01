import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { TagModule } from 'primeng/tag';

import { ErrorStateComponent } from '../../../../shared/states/error-state/error-state.component';
import { paymentMethodLabel } from '../../../../shared/models/payment-method-labels';
import {
  AdminLiquidation,
  Commission,
  PaymentMethod,
  liquidationStatusLabel,
  liquidationStatusSeverity,
} from '../../models/commission.model';
import { EscapeClosesListDirective } from '../escape-closes-list.directive';
import { formatArgentinaDay } from '../argentina-day';
import { CommissionChecklistComponent } from '../commission-checklist/commission-checklist.component';
import { ConfirmRequest } from '../liquidation-actions.facade';
import { ExportFormat, UNLINKED_LEGEND } from '../liquidation-export.service';
import { salaryWeekLabel } from '../salary-week';
import { SalaryWeekSelectComponent } from '../salary-week-select/salary-week-select.component';

/** Diálogos de confirmación (pago/cancelación), detalle y edición de liquidaciones. */
@Component({
  selector: 'app-commissions-liquidation-dialogs',
  imports: [
    FormsModule,
    ButtonModule,
    DialogModule,
    DropdownModule,
    TagModule,
    CommissionChecklistComponent,
    ErrorStateComponent,
    SalaryWeekSelectComponent,
    EscapeClosesListDirective,
  ],
  templateUrl: './commissions-liquidation-dialogs.component.html',
})
export class CommissionsLiquidationDialogsComponent {
  readonly paymentMethodOptions = (['CASH', 'TRANSFER'] as PaymentMethod[]).map((value) => ({
    value,
    label: paymentMethodLabel(value),
  }));
  readonly methodLabel = paymentMethodLabel;
  readonly formatDay = formatArgentinaDay;
  readonly unlinkedLegend = UNLINKED_LEGEND;
  readonly weekLabel = salaryWeekLabel;
  readonly statusLabel = liquidationStatusLabel;
  readonly statusSeverity = liquidationStatusSeverity;

  @Input() formatCurrency!: (value: number) => string;
  @Input() formatDate!: (iso: string) => string;

  @Input() request: ConfirmRequest | null = null;
  @Input() salaryOffer = 0;
  @Input() salaryWeek = '';
  @Input() loadingSaved = false;
  @Input() editSalaryWeek = '';
  @Input() salaryUnknown = false;
  @Input() addSalary = false;
  @Input() salaryAmount = 0;
  @Input() total = 0;
  @Input() paymentMethod: PaymentMethod = 'CASH';
  @Input() transferReference = '';
  @Input() reason = '';
  @Input() busy = false;
  @Input() canConfirm = false;

  @Input() detail: AdminLiquidation | null = null;
  @Input() loadingDetail = false;
  @Input() exporting = false;

  @Input() editing: AdminLiquidation | null = null;
  @Input() editCommissions: Commission[] = [];
  @Input() editSelectedIds: ReadonlySet<string> = new Set();
  @Input() editSalary = 0;
  @Input() editIncludeSalary = false;
  @Input() editTotal = 0;
  @Input() loadingEdit = false;
  @Input() editError: string | null = null;
  @Input() editSalaryUnknown = false;
  @Input() editSalaryDropped = 0;
  @Input() savingEdit = false;
  @Input() canSaveEdit = false;

  @Output() confirmClosed = new EventEmitter<void>();
  @Output() addSalaryChange = new EventEmitter<boolean>();
  @Output() paymentMethodChange = new EventEmitter<PaymentMethod>();
  @Output() transferReferenceChange = new EventEmitter<string>();
  @Output() reasonChange = new EventEmitter<string>();
  @Output() confirmed = new EventEmitter<void>();
  @Output() retrySalary = new EventEmitter<void>();
  @Output() editRetried = new EventEmitter<void>();
  @Output() editSalaryRetried = new EventEmitter<void>();

  @Output() detailClosed = new EventEmitter<void>();
  @Output() exportRequested = new EventEmitter<{
    liquidation: AdminLiquidation;
    format: ExportFormat;
  }>();

  @Output() editClosed = new EventEmitter<void>();
  @Output() editToggled = new EventEmitter<string>();
  @Output() editAllToggled = new EventEmitter<boolean>();
  @Output() editIncludeSalaryChange = new EventEmitter<boolean>();
  @Output() editSaved = new EventEmitter<void>();
  @Output() salaryWeekChange = new EventEmitter<string>();
  @Output() editSalaryWeekChange = new EventEmitter<string>();

  /** @param {Event} event - cambio de un checkbox */
  checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }
}
