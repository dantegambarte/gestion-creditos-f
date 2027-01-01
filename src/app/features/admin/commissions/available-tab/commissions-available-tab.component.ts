import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { SkeletonModule } from 'primeng/skeleton';

import { ErrorStateComponent } from '../../../../shared/states/error-state/error-state.component';
import { Commission } from '../../models/commission.model';
import { CommissionChecklistComponent } from '../commission-checklist/commission-checklist.component';
import { EmployeeOption } from '../commission-employees.store';
import { SalaryWeekSelectComponent } from '../salary-week-select/salary-week-select.component';

@Component({
  selector: 'app-commissions-available-tab',
  imports: [
    FormsModule,
    ButtonModule,
    DropdownModule,
    SkeletonModule,
    ErrorStateComponent,
    CommissionChecklistComponent,
    SalaryWeekSelectComponent,
  ],
  templateUrl: './commissions-available-tab.component.html',
})
export class CommissionsAvailableTabComponent {
  @Input() employeeOptions: EmployeeOption[] = [];
  @Input() userId: string | null = null;
  @Input() commissions: Commission[] = [];
  @Input() loading = false;
  @Input() error: string | null = null;
  @Input() selectedIds: ReadonlySet<string> = new Set();
  @Input() selectedCount = 0;
  @Input() salary = 0;
  @Input() includeSalary = false;
  @Input() salaryWeek = '';
  @Input() salaryUnknown = false;
  @Input() employeesError = false;
  @Input() total = 0;
  @Input() canSubmit = false;
  @Input() saving = false;
  @Input() formatCurrency!: (value: number) => string;
  @Input() formatDate!: (iso: string) => string;

  @Output() employeeChange = new EventEmitter<string | null>();
  @Output() toggled = new EventEmitter<string>();
  @Output() allToggled = new EventEmitter<boolean>();
  @Output() includeSalaryChange = new EventEmitter<boolean>();
  @Output() salaryWeekChange = new EventEmitter<string>();
  @Output() save = new EventEmitter<void>();
  @Output() payNow = new EventEmitter<void>();
  @Output() reload = new EventEmitter<void>();
  @Output() retrySalary = new EventEmitter<void>();
  @Output() retryEmployees = new EventEmitter<void>();

  /** @param {Event} event - cambio del check de sueldo */
  onIncludeSalary(event: Event): void {
    this.includeSalaryChange.emit((event.target as HTMLInputElement).checked);
  }
}
