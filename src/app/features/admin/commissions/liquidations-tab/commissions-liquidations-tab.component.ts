import { NgTemplateOutlet } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CalendarModule } from 'primeng/calendar';
import { DropdownModule } from 'primeng/dropdown';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';

import { FfBackTopFabComponent } from '../../../../shared/components/back-top-fab/ff-back-top-fab.component';
import { ErrorStateComponent } from '../../../../shared/states/error-state/error-state.component';
import {
  AdminLiquidation,
  LiquidationStatus,
  liquidationStatusLabel,
  liquidationStatusSeverity,
} from '../../models/commission.model';
import { EmployeeOption } from '../commission-employees.store';
import { round2 } from '../commission-money';
import { ExportFormat } from '../liquidation-export.service';

import { salaryWeekLabel } from '../salary-week';

@Component({
  selector: 'app-commissions-liquidations-tab',
  imports: [
    NgTemplateOutlet,
    FormsModule,
    ButtonModule,
    CalendarModule,
    DropdownModule,
    SkeletonModule,
    TagModule,
    ErrorStateComponent,
    FfBackTopFabComponent,
  ],
  templateUrl: './commissions-liquidations-tab.component.html',
})
export class CommissionsLiquidationsTabComponent {
  readonly weekLabel = salaryWeekLabel;
  readonly statusOptions: { label: string; value: LiquidationStatus }[] = [
    { label: 'Pendientes', value: 'PENDING' },
    { label: 'Liquidadas', value: 'PAID' },
    { label: 'Canceladas', value: 'CANCELLED' },
  ];
  readonly statusLabel = liquidationStatusLabel;
  readonly statusSeverity = liquidationStatusSeverity;

  @Input() status: LiquidationStatus = 'PENDING';
  @Input() employeeOptions: EmployeeOption[] = [];
  @Input() userId: string | null = null;
  @Input() dateFrom: Date | null = null;
  @Input() dateTo: Date | null = null;
  @Input() exporting = false;
  @Input() items: AdminLiquidation[] = [];
  @Input() totalToPay = 0;
  @Input() employeesError = false;
  @Input() loading = false;
  @Input() error: string | null = null;
  @Input() formatCurrency!: (value: number) => string;
  @Input() formatDate!: (iso: string) => string;

  @Output() statusChange = new EventEmitter<LiquidationStatus>();
  @Output() employeeChange = new EventEmitter<string | null>();
  @Output() view = new EventEmitter<AdminLiquidation>();
  @Output() edit = new EventEmitter<AdminLiquidation>();
  @Output() pay = new EventEmitter<AdminLiquidation>();
  @Output() cancelRequest = new EventEmitter<AdminLiquidation>();
  @Output() reload = new EventEmitter<void>();
  @Output() retryEmployees = new EventEmitter<void>();
  @Output() dateFromChange = new EventEmitter<Date | null>();
  @Output() dateToChange = new EventEmitter<Date | null>();
  @Output() exportOne = new EventEmitter<{
    liquidation: AdminLiquidation;
    format: ExportFormat;
  }>();
  @Output() exportList = new EventEmitter<ExportFormat>();

  /** @returns {number} suma de las liquidadas que se ven en pantalla */
  paidTotal(): number {
    return round2(this.items.reduce((sum, liq) => sum + liq.totalPaid, 0));
  }
}
