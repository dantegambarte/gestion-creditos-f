import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from 'primeng/api';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import { AppError } from '../../../core/models/app-error';
import { DateService } from '../../../core/services/date.service';
import { AdminLiquidation, Commission, LiquidationStatus } from '../models/commission.model';
import { CommissionEmployeesStore } from './commission-employees.store';
import { round2 } from './commission-money';
import { CommissionsService } from './commissions.service';
import { LiquidationActionsFacade } from './liquidation-actions.facade';
import { currentSalaryWeek } from './salary-week';

/** Estado de la pestaña "Liquidaciones": listado, detalle y edición. */
@Injectable()
export class LiquidationsFacade {
  private readonly api = inject(CommissionsService);
  private readonly employees = inject(CommissionEmployeesStore);
  private readonly actions = inject(LiquidationActionsFacade);
  private readonly msg = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly date = inject(DateService);

  private readonly list$ = new Subject<void>();
  private readonly detail$ = new Subject<string | null>();
  private readonly edit$ = new Subject<AdminLiquidation | null>();
  private readonly editSalary$ = new Subject<AdminLiquidation | null>();

  readonly status = signal<LiquidationStatus>('PENDING');
  readonly userId = signal<string | null>(null);
  readonly dateFrom = signal<Date | null>(null);
  readonly dateTo = signal<Date | null>(null);
  readonly items = signal<AdminLiquidation[]>([]);
  readonly totalToPay = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly detail = signal<AdminLiquidation | null>(null);
  readonly loadingDetail = signal(false);

  readonly editing = signal<AdminLiquidation | null>(null);
  readonly editCommissions = signal<Commission[]>([]);
  readonly editSelectedIds = signal<ReadonlySet<string>>(new Set());
  readonly editSalary = signal(0);
  readonly editIncludeSalary = signal(false);
  readonly loadingEdit = signal(false);
  readonly editError = signal<string | null>(null);
  /** No se pudo leer el sueldo vigente: no es lo mismo que no tenerlo. */
  readonly editSalaryUnknown = signal(false);
  /** Sueldo guardado que ya no se puede incluir: el empleado no tiene sueldo vigente. */
  readonly editSalaryDropped = signal(0);
  readonly savingEdit = signal(false);
  readonly editSalaryWeek = signal(currentSalaryWeek());
  /** Semana elegida o ya guardada: no se mueve sola. */
  private keepEditWeek = false;

  /** El filtro es por fecha de pago: solo se aplica a las liquidadas. */
  readonly appliedRange = computed(() => {
    const paid = this.status() === 'PAID';
    const from = paid ? this.dateFrom() : null;
    const to = paid ? this.dateTo() : null;
    // El día elegido en el calendario, sin conversión de zona horaria.
    return {
      dateFrom: from ? this.date.toLocalIso(from) : null,
      dateTo: to ? this.date.toLocalIso(to) : null,
    };
  });

  readonly editTotal = computed(() =>
    round2(
      this.editCommissions()
        .filter((c) => this.editSelectedIds().has(c.id))
        .reduce((sum, c) => sum + c.amount, 0) + (this.editIncludeSalary() ? this.editSalary() : 0),
    ),
  );
  readonly canSaveEdit = computed(
    () =>
      !!this.editing() &&
      !this.loadingEdit() &&
      !this.editError() &&
      !this.savingEdit() &&
      // El PUT usaría un sueldo que no se llegó a mostrar.
      !(this.editSalaryUnknown() && this.editIncludeSalary()) &&
      this.editTotal() > 0,
  );

  constructor() {
    this.list$
      .pipe(
        switchMap(() => {
          const { dateFrom, dateTo } = this.appliedRange();
          return this.api
            .getAdminLiquidations({
              status: this.status(),
              userId: this.userId(),
              ...(dateFrom ? { dateFrom } : {}),
              ...(dateTo ? { dateTo } : {}),
            })
            .pipe(
              map((list) => ({ ...list, error: null as string | null })),
              catchError((err: AppError) => of({ items: [], totalToPay: 0, error: err.message })),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ items, totalToPay, error }) => {
        this.employees.register(items);
        this.items.set(items);
        this.totalToPay.set(totalToPay);
        this.error.set(error);
        this.loading.set(false);
      });

    this.detail$
      .pipe(
        switchMap((id) =>
          id
            ? this.api.getLiquidation(id).pipe(
                catchError((err: AppError) => {
                  this.fail(err);
                  this.detail.set(null);
                  return of(null);
                }),
              )
            : of(null),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((detail) => {
        this.loadingDetail.set(false);
        if (detail) this.detail.set(detail);
      });

    this.edit$
      .pipe(
        switchMap((liq) =>
          liq
            ? forkJoin({
                detail: this.api.getLiquidation(liq.id),
                available: this.api.getCommissions({ available: true, userId: liq.userId }),
                salary: this.actions.salaryOf(liq.userId),
              }).pipe(
                catchError((err: AppError) => {
                  // Sin status es un corte o timeout: el mensaje viene del navegador, en inglés.
                  this.editError.set(
                    err.status
                      ? (err.message ?? 'No se pudo cargar la liquidación.')
                      : 'No se pudo conectar con el servidor. Revisá tu conexión y reintentá.',
                  );
                  return of(null);
                }),
              )
            : of(null),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((data) => {
        this.loadingEdit.set(false);
        const row = this.editing();
        if (!data || !row) return;
        // La fila del listado pudo quedar vieja: manda el detalle recién leído.
        const liq = { ...row, ...data.detail };
        this.editing.set(liq);
        this.seedEditWeek(liq.salaryWeekStart);
        const own = data.detail.commissions ?? [];
        const ownIds = new Set(own.map((c) => c.id));
        const extra = data.available.filter(
          (c) => !ownIds.has(c.id) && (!c.liquidationId || c.liquidationId === liq.id),
        );
        this.editCommissions.set([...own, ...extra]);
        this.editSelectedIds.set(ownIds);
        this.editIncludeSalary.set(liq.salaryAmount > 0);
        this.applyEditSalary(liq, data.salary);
      });

    this.editSalary$
      .pipe(
        switchMap((liq) =>
          liq
            ? this.actions.salaryOf(liq.userId).pipe(map((salary) => ({ liq, salary })))
            : of(null),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((read) => {
        if (read) this.applyEditSalary(read.liq, read.salary);
      });
  }

  /**
   * Un "desde" posterior al "hasta" borra el "hasta": nunca queda un rango invertido.
   * @param {Date | null} date - primer día de pago, incluido
   */
  setDateFrom(date: Date | null): void {
    this.dateFrom.set(date);
    const to = this.dateTo();
    if (date && to && date > to) this.dateTo.set(null);
    this.reloadList();
  }

  /** @param {Date | null} date - último día de pago, incluido */
  setDateTo(date: Date | null): void {
    this.dateTo.set(date);
    const from = this.dateFrom();
    if (date && from && from > date) this.dateFrom.set(null);
    this.reloadList();
  }

  private reloadList(): void {
    this.items.set([]);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.list$.next();
  }

  /** Recarga el listado y descarta el detalle y la edición abiertos. */
  reload(): void {
    this.closeDetail();
    this.closeEdit();
    this.load();
  }

  /** @param {LiquidationStatus} status - estado a listar */
  setStatus(status: LiquidationStatus): void {
    this.status.set(status);
    this.items.set([]);
    this.load();
  }

  /** @param {string | null} userId - empleado; null lista todos */
  setEmployee(userId: string | null): void {
    this.userId.set(userId);
    this.items.set([]);
    this.load();
  }

  /** @param {AdminLiquidation} liq - liquidación a ver */
  openDetail(liq: AdminLiquidation): void {
    this.detail.set(liq);
    this.loadingDetail.set(true);
    this.detail$.next(liq.id);
  }

  closeDetail(): void {
    this.detail.set(null);
    this.detail$.next(null);
  }

  /** @param {AdminLiquidation} liq - pendiente a editar */
  openEdit(liq: AdminLiquidation): void {
    if (this.savingEdit()) return;
    this.editError.set(null);
    this.editing.set(liq);
    this.editCommissions.set([]);
    this.editSelectedIds.set(new Set());
    this.editSalary.set(0);
    this.editIncludeSalary.set(false);
    this.editSalaryUnknown.set(false);
    this.editSalaryDropped.set(0);
    // La guardada no se mueve sola a la semana actual.
    this.seedEditWeek(liq.salaryWeekStart);
    this.loadingEdit.set(true);
    this.editSalary$.next(null);
    this.edit$.next(liq);
  }

  /** Vuelve a leer el sueldo sin perder la selección. */
  retryEditSalary(): void {
    const liq = this.editing();
    if (liq && !this.savingEdit()) this.editSalary$.next(liq);
  }

  /** Reintenta la carga de la edición abierta. */
  retryEdit(): void {
    const liq = this.editing();
    if (liq) this.openEdit(liq);
  }

  /** No hace nada mientras se está guardando. */
  closeEdit(): void {
    if (this.savingEdit()) return;
    this.editing.set(null);
    this.editSalary$.next(null);
    this.edit$.next(null);
  }

  /** @param {string} id - comisión a marcar o desmarcar */
  toggleEdit(id: string): void {
    if (this.savingEdit()) return;
    this.editSelectedIds.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** @param {boolean} checked - marca o desmarca todas */
  toggleAllEdit(checked: boolean): void {
    if (this.savingEdit()) return;
    this.editSelectedIds.set(new Set(checked ? this.editCommissions().map((c) => c.id) : []));
  }

  /** @param {boolean} value - incluir el sueldo */
  setEditIncludeSalary(value: boolean): void {
    if (this.savingEdit()) return;
    if (value) this.refreshDefaultWeek();
    this.editIncludeSalary.set(value);
  }

  /** @param {string} week - lunes de la semana del sueldo */
  setEditSalaryWeek(week: string): void {
    if (this.savingEdit()) return;
    this.keepEditWeek = true;
    this.editSalaryWeek.set(week);
  }

  saveEdit(): void {
    const liq = this.editing();
    if (!liq || !this.canSaveEdit()) return;
    this.refreshDefaultWeek();
    this.savingEdit.set(true);
    this.api
      .updateLiquidation(liq.id, {
        commissionIds: this.editCommissions()
          .filter((c) => this.editSelectedIds().has(c.id))
          .map((c) => c.id),
        includeSalary: this.editIncludeSalary(),
        ...(this.editIncludeSalary() ? { salaryWeekStart: this.editSalaryWeek() } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.savingEdit.set(false);
          // Solo cierra la edición que se guardó.
          if (this.editing() === liq) this.closeEdit();
          this.msg.add({
            severity: 'success',
            summary: 'Liquidación actualizada',
            detail: liq.userName,
            life: 4000,
          });
          this.actions.notifyChanged();
        },
        error: (err: AppError) => {
          this.savingEdit.set(false);
          this.actions.handleError(err, 'save');
        },
      });
  }

  /**
   * El PUT vuelve a leer el sueldo: se muestra el vigente. Si el empleado ya no
   * tiene sueldo (0), el guardado se avisa y se desmarca, porque el PUT con
   * sueldo daría SALARY_NOT_AVAILABLE. Sin dato se muestra el guardado.
   */
  private applyEditSalary(liq: AdminLiquidation, salary: number | null): void {
    this.editSalaryUnknown.set(salary === null);
    this.editSalary.set(salary ?? liq.salaryAmount);
    const dropped = salary === 0 ? liq.salaryAmount : 0;
    this.editSalaryDropped.set(dropped);
    if (dropped) this.editIncludeSalary.set(false);
  }

  private seedEditWeek(saved: string | null | undefined): void {
    this.keepEditWeek = !!saved;
    this.editSalaryWeek.set(saved ?? currentSalaryWeek());
  }

  private refreshDefaultWeek(): void {
    if (!this.keepEditWeek) this.editSalaryWeek.set(currentSalaryWeek());
  }

  private fail(err: AppError): void {
    this.msg.add({
      severity: 'error',
      summary: 'Error',
      detail: err.message ?? 'No se pudo cargar la liquidación.',
      life: 5000,
    });
  }
}
