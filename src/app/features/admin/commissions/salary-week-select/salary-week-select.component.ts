import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DropdownModule } from 'primeng/dropdown';

import { EscapeClosesListDirective } from '../escape-closes-list.directive';
import { salaryWeekOptions } from '../salary-week';

/** Selector de la semana a la que corresponde el sueldo (#243). */
@Component({
  selector: 'app-salary-week-select',
  imports: [FormsModule, DropdownModule, EscapeClosesListDirective],
  template: `
    <div class="flex w-full min-w-0 flex-col gap-1.5" data-cy="salary-week">
      <span class="text-xs font-medium uppercase tracking-wide text-[var(--ff-text-muted)]"
        >Semana del sueldo</span
      >
      <p-dropdown
        appEscapeClosesList
        ariaLabel="Semana del sueldo"
        [options]="options"
        [ngModel]="value"
        (onChange)="valueChange.emit($event.value)"
        [disabled]="disabled"
        optionLabel="label"
        optionValue="value"
        styleClass="w-full max-md:min-h-11 max-md:items-center max-md:[&_.p-dropdown-label]:!px-1 max-md:[&_.p-dropdown-label]:!text-sm max-md:[&_.p-dropdown-trigger]:!w-8"
        appendTo="body"
      />
    </div>
  `,
})
export class SalaryWeekSelectComponent implements OnChanges {
  @Input() value = '';
  /** Semana ya guardada: se ofrece aunque sea más vieja que las de la lista. */
  @Input() savedWeek: string | null = null;
  @Input() disabled = false;
  /** Solo lo que elige el usuario: ngModelChange también emite al dibujarse. */
  @Output() valueChange = new EventEmitter<string>();

  options: { value: string; label: string }[] = [];

  ngOnChanges(): void {
    this.options = salaryWeekOptions([this.savedWeek, this.value]);
  }
}
