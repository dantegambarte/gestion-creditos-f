import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from 'primeng/api';
import { Subject, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import { AppError } from '../../../core/models/app-error';
import { Commission } from '../models/commission.model';
import { CommissionEmployeesStore } from './commission-employees.store';
import { round2 } from './commission-money';
import { CommissionsService } from './commissions.service';
import {
  LiquidationActionsFacade,
  NewLiquidation,
  isUnknownResult,
} from './liquidation-actions.facade';
import { currentSalaryWeek } from './salary-week';

/** Estado de la pestaña "Comisiones a liquidar": filtro, selección y total. */
@Injectable()
export class AvailableCommissionsFacade {
  private readonly api = inject(CommissionsService);
  private readonly employees = inject(CommissionEmployeesStore);
  private readonly actions = inject(LiquidationActionsFacade);
  private readonly msg = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly commissions$ = new Subject<string | null>();
  private readonly salary$ = new Subject<string | null>();

  readonly userId = signal<string | null>(null);
  readonly commissions = signal<Commission[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly selectedIds = signal<ReadonlySet<string>>(new Set());
  /** Sueldo semanal del empleado elegido; 0 si no tiene. */
  readonly salary = signal(0);
  readonly includeSalary = signal(false);
  /** No se pudo leer el sueldo: no es lo mismo que no tenerlo. */
  readonly salaryUnknown = signal(false);
  readonly loadingSalary = signal(false);
  readonly saving = signal(false);
  readonly salaryWeek = signal(currentSalaryWeek());
  /** El Admin eligió la semana: ya no se mueve sola. */
  private weekPicked = false;

  private readonly selected = computed(() =>
    this.commissions().filter((c) => this.selectedIds().has(c.id)),
  );
  readonly selectedCount = computed(() => this.selected().length);
  readonly total = computed(() =>
    round2(
      this.selected().reduce((sum, c) => sum + c.amount, 0) +
        (this.includeSalary() ? this.salary() : 0),
    ),
  );
  readonly canSubmit = computed(
    () =>
      !!this.userId() &&
      this.total() > 0 &&
      !this.saving() &&
      !this.loading() &&
      !this.loadingSalary(),
  );

  constructor() {
    this.actions.draftSent$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((draft) => this.clearDraft(draft));

    // switchMap descarta la respuesta atrasada del empleado anterior.
    this.commissions$
      .pipe(
        switchMap((userId) =>
          this.api.getCommissions({ available: true, ...(userId ? { userId } : {}) }).pipe(
            map((items) => ({ items, error: null as string | null })),
            catchError((err: AppError) => of({ items: [], error: err.message })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ items, error }) => {
        const available = items.filter((c) => !c.liquidationId);
        this.employees.register(available);
        this.commissions.set(available);
        this.error.set(error);
        this.loading.set(false);
        const ids = new Set(available.map((c) => c.id));
        this.selectedIds.update((current) => new Set([...current].filter((id) => ids.has(id))));
      });

    this.salary$
      .pipe(
        switchMap((userId) => (userId ? this.actions.salaryOf(userId) : of(0))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((amount) => {
        this.loadingSalary.set(false);
        this.salaryUnknown.set(amount === null);
        this.salary.set(amount ?? 0);
        if (!amount) this.includeSalary.set(false);
      });
  }

  /** Carga (o recarga) las comisiones y el sueldo del filtro actual. */
  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.commissions$.next(this.userId());
    this.reloadSalary();
  }

  /** Vuelve a leer el sueldo del empleado elegido. */
  reloadSalary(): void {
    this.salaryUnknown.set(false);
    this.loadingSalary.set(!!this.userId());
    this.salary$.next(this.userId());
  }

  /**
   * Cambia el empleado y limpia lo seleccionado.
   * @param {string | null} userId - empleado; null muestra todas
   */
  setEmployee(userId: string | null): void {
    this.userId.set(userId);
    this.commissions.set([]);
    this.selectedIds.set(new Set());
    this.salary.set(0);
    this.includeSalary.set(false);
    this.resetSalaryWeek();
    this.load();
  }

  /** @param {string} id - comisión a marcar o desmarcar */
  toggle(id: string): void {
    this.selectedIds.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** @param {boolean} checked - marca o desmarca todas */
  toggleAll(checked: boolean): void {
    this.selectedIds.set(new Set(checked ? this.commissions().map((c) => c.id) : []));
  }

  /** @param {boolean} value - incluir el sueldo semanal */
  setIncludeSalary(value: boolean): void {
    if (value) this.refreshDefaultWeek();
    this.includeSalary.set(value);
  }

  /** @param {string} week - lunes de la semana del sueldo */
  setSalaryWeek(week: string): void {
    if (this.saving()) return;
    this.weekPicked = true;
    this.salaryWeek.set(week);
  }

  /** @returns {NewLiquidation | null} lo seleccionado, o null si no se puede liquidar */
  snapshot(): NewLiquidation | null {
    const userId = this.userId();
    if (!userId || !this.canSubmit()) return null;
    // La pantalla pudo quedar abierta de una semana a la otra.
    this.refreshDefaultWeek();
    return {
      userId,
      userName: this.employees.nameOf(userId),
      commissionIds: this.selected().map((c) => c.id),
      commissionsTotal: round2(this.selected().reduce((sum, c) => sum + c.amount, 0)),
      salaryAmount: this.salary(),
      includeSalary: this.includeSalary(),
      salaryUnknown: this.salaryUnknown(),
      salaryWeek: this.salaryWeek(),
      weekPicked: this.weekPicked,
    };
  }

  /** Guarda la liquidación como pendiente. */
  save(): void {
    const draft = this.snapshot();
    if (!draft) return;
    this.saving.set(true);
    this.api
      .createLiquidation({
        userId: draft.userId,
        commissionIds: draft.commissionIds,
        includeSalary: draft.includeSalary,
        ...(draft.includeSalary ? { salaryWeekStart: draft.salaryWeek } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.clearDraft(draft);
          this.msg.add({
            severity: 'success',
            summary: 'Liquidación guardada',
            detail: 'Quedó pendiente de pago en Liquidaciones.',
            life: 4000,
          });
          this.actions.notifyChanged();
        },
        error: (err: AppError) => {
          this.saving.set(false);
          if (isUnknownResult(err)) this.clearDraft(draft);
          this.actions.handleError(err, 'save');
        },
      });
  }

  /**
   * Limpia lo ya enviado sin esperar la recarga, para que un segundo clic no
   * cree otro borrador con el mismo sueldo.
   */
  private clearDraft(draft: NewLiquidation): void {
    if (this.userId() !== draft.userId) return;
    this.selectedIds.set(new Set());
    this.includeSalary.set(false);
    this.resetSalaryWeek();
  }

  private refreshDefaultWeek(): void {
    if (!this.weekPicked) this.salaryWeek.set(currentSalaryWeek());
  }

  private resetSalaryWeek(): void {
    this.weekPicked = false;
    this.refreshDefaultWeek();
  }

  /** Abre la confirmación para pagar en el momento. */
  payNow(): void {
    const draft = this.snapshot();
    if (draft) this.actions.openPayNew(draft);
  }
}
