import { NgTemplateOutlet } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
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

import { salaryWeekLabel } from '../salary-week';

@Component({
  selector: 'app-commissions-liquidations-tab',
  imports: [
    NgTemplateOutlet,
    FormsModule,
    ButtonModule,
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
}
