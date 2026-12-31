import { Injectable, computed, inject, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, finalize, takeUntil } from 'rxjs/operators';
import { AppError } from '../../../core/models/app-error';
import { FormatService } from '../../../core/services/format.service';
import { HeaderService } from '../../../core/services/header.service';
import { Salary } from '../models/commission.model';
import { User } from '../users/user.model';
import { UsersService } from '../users/users.service';
import { AvailableCommissionsFacade } from './available-commissions.facade';
import { CommissionEmployeesStore } from './commission-employees.store';
import { formatMoney } from './commission-money';
import { CommissionsService } from './commissions.service';
import { LiquidationActionsFacade } from './liquidation-actions.facade';
import { LiquidationsFacade } from './liquidations.facade';
import { formatIsoDate } from '../../../shared/utils/date-format.util';

export type CommissionsTab = 'disponibles' | 'liquidaciones' | 'sueldos';

@Injectable()
export class CommissionsFacade {
  private readonly commissionsService = inject(CommissionsService);
  private readonly usersService = inject(UsersService);
  private readonly header = inject(HeaderService);
  private readonly msg = inject(MessageService);
  private readonly format = inject(FormatService);
  private readonly destroy$ = new Subject<void>();

  private readonly employees = inject(CommissionEmployeesStore);
  private readonly available = inject(AvailableCommissionsFacade);
  private readonly liquidations = inject(LiquidationsFacade);
  private readonly actions = inject(LiquidationActionsFacade);

  readonly activeTab = signal<CommissionsTab>('disponibles');
  readonly collectors = signal<User[]>([]);
  /** Sueldo semanal configurado por cobrador (userId → monto), desde el endpoint de sueldos. */
  readonly configuredSalaries = signal<Map<string, number>>(new Map());
  readonly selectedCollectorId = signal<string | null>(null);
  readonly currentSalary = signal<Salary | null>(null);
  readonly loadingSalary = signal(false);
  readonly newWeeklyAmount = signal<number | null>(null);
  readonly savingSalary = signal(false);
  readonly salarySearchTerm = signal('');

  readonly collectorOptions = computed(() =>
    this.collectors().map((collector) => ({
      label: collector.fullName,
      value: collector.id,
    })),
  );

  readonly salaryRows = computed(() =>
    this.collectors().map((collector) => ({
      userId: collector.id,
      fullName: collector.fullName,
      role: collector.role,
      // El sueldo sale del endpoint de sueldos, no del resumen semanal (que liquida montos del período).
      weeklyAmount: this.configuredSalaries().get(collector.id) ?? 0,
    })),
  );

  readonly filteredSalaryRows = computed(() => {
    const term = this.salarySearchTerm().trim().toLowerCase();
    if (!term) return this.salaryRows();
    return this.salaryRows().filter((row) => row.fullName.toLowerCase().includes(term));
  });

  readonly salaryStats = computed(() => {
    const rows = this.salaryRows();
    const configured = rows.filter((row) => row.weeklyAmount > 0).length;
    const weeklyTotal = rows.reduce((sum, row) => sum + row.weeklyAmount, 0);
    return {
      collectors: rows.length,
      configured,
      weeklyTotal,
    };
  });

  /**
   * Inicializa la pantalla cargando encabezado, comisiones, liquidaciones y cobradores.
   */
  init(): void {
    this.header.set([{ label: 'Liquidaciones y comisiones' }]);
    this.actions.changed$.pipe(takeUntil(this.destroy$)).subscribe(() => {
      this.available.load();
      this.liquidations.reload();
    });
    this.employees.load();
    this.available.load();
    this.liquidations.load();
    this.usersService
      .listCollectors()
      .pipe(takeUntil(this.destroy$))
      .subscribe((collectors) => {
        this.collectors.set(collectors);
        this.loadConfiguredSalaries();
      });
  }

  /**
   * Carga el sueldo semanal configurado de cada cobrador desde el endpoint de
   * sueldos (GET commissions/salary/:userId), que es su fuente de verdad. Un
   * cobrador sin sueldo configurado (404 u otro error) queda fuera del mapa.
   */
  loadConfiguredSalaries(): void {
    const collectors = this.collectors();
    if (!collectors.length) {
      this.configuredSalaries.set(new Map());
      return;
    }
    forkJoin(
      collectors.map((collector) =>
        this.commissionsService.getSalary(collector.id).pipe(catchError(() => of(null))),
      ),
    )
      .pipe(takeUntil(this.destroy$))
      .subscribe((salaries) => {
        const map = new Map<string, number>();
        salaries.forEach((salary) => {
          if (salary && salary.active !== false) map.set(salary.userId, salary.weeklyAmount);
        });
        this.configuredSalaries.set(map);
      });
  }

  /**
   * Libera suscripciones y limpia el header al salir del módulo.
   */
  destroy(): void {
    this.header.reset();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Cambia la pestaña activa de la pantalla de comisiones.
   * @param tab
   */
  setTab(tab: CommissionsTab): void {
    this.activeTab.set(tab);
  }

  /**
   * Actualiza el término de búsqueda de sueldos.
   * @param value
   */
  setSalarySearchTerm(value: string): void {
    this.salarySearchTerm.set(value);
  }

  /**
   * Actualiza el cobrador seleccionado para edición de sueldo.
   * @param value
   */
  setSelectedCollectorId(value: string | null): void {
    this.selectedCollectorId.set(value);
  }

  /**
   * Actualiza el monto semanal en edición.
   * @param value
   */
  setNewWeeklyAmount(value: number | null): void {
    this.newWeeklyAmount.set(value);
  }

  /**
   * Carga el sueldo del cobrador seleccionado desde el dropdown.
   */
  onCollectorChange(): void {
    const selectedCollectorId = this.selectedCollectorId();
    if (!selectedCollectorId) {
      this.currentSalary.set(null);
      this.newWeeklyAmount.set(null);
      return;
    }

    this.loadingSalary.set(true);
    this.commissionsService
      .getSalary(selectedCollectorId)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.loadingSalary.set(false);
        }),
      )
      .subscribe({
        next: (salary) => {
          this.currentSalary.set(salary);
          this.newWeeklyAmount.set(salary.weeklyAmount);
        },
        error: () => {
          this.currentSalary.set(null);
        },
      });
  }

  /**
   * Guarda el monto semanal del cobrador activo.
   */
  saveSalary(): void {
    const selectedCollectorId = this.selectedCollectorId();
    const newWeeklyAmount = this.newWeeklyAmount();
    if (!selectedCollectorId || newWeeklyAmount == null) return;

    this.savingSalary.set(true);
    this.commissionsService
      .setSalary(selectedCollectorId, newWeeklyAmount)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.savingSalary.set(false);
        }),
      )
      .subscribe({
        next: (salary) => {
          this.msg.add({
            severity: 'success',
            summary: 'Sueldo actualizado',
            detail: `Nuevo sueldo semanal: ${this.formatCurrency(salary.weeklyAmount)}`,
            life: 3000,
          });
          // LI-01: refresca la tabla y el sueldo ofrecido al liquidar
          this.available.reloadSalary();
          this.configuredSalaries.update((current) =>
            new Map(current).set(salary.userId, salary.weeklyAmount),
          );
          // LI-02: limpia el editor después de guardar
          this.selectedCollectorId.set(null);
          this.currentSalary.set(null);
          this.newWeeklyAmount.set(null);
        },
        error: (err: AppError) => {
          this.msg.add({
            severity: 'error',
            summary: 'Error',
            detail: err.message ?? 'No se pudo guardar.',
            life: 4000,
          });
        },
      });
  }

  /**
   * Selecciona un cobrador desde tabla evitando requests duplicados.
   * @param userId
   */
  selectCollectorFromRow(userId: string): void {
    if (this.loadingSalary()) return;
    if (this.selectedCollectorId() === userId && this.currentSalary()) return;
    this.selectedCollectorId.set(userId);
    this.onCollectorChange();
  }

  /**
   * Devuelve etiqueta legible para cada rol de usuario.
   * @param role
   */
  roleLabel(role: string): string {
    const map: Record<string, string> = {
      SELLER: 'VENDEDOR',
      COLLECTOR: 'COBRADOR',
      SELLER_COLLECTOR: 'VEND./COBR.',
    };
    return map[role] ?? role;
  }

  /**
   * Devuelve clases visuales para el tag de rol.
   * @param role
   */
  roleTagClass(role: string): string {
    const map: Record<string, string> = {
      SELLER:
        '!bg-emerald-500/15 !text-emerald-400 !border !border-emerald-500/20 text-[11px] font-semibold whitespace-nowrap',
      COLLECTOR:
        '!bg-amber-500/15 !text-amber-400 !border !border-amber-500/20 text-[11px] font-semibold whitespace-nowrap',
      SELLER_COLLECTOR:
        '!bg-violet-500/15 !text-violet-300 !border !border-violet-500/20 text-[11px] font-semibold whitespace-nowrap',
    };
    return map[role] ?? 'text-[11px] font-semibold whitespace-nowrap';
  }

  /**
   * Formatea un monto a moneda local para visualización.
   * @param value
   */
  formatCurrency(value: number): string {
    return formatMoney(this.format, value);
  }

  /**
   * Formatea una fecha ISO con formato dd/mm/yyyy.
   * @param iso
   */
  formatDate(iso: string): string {
    return formatIsoDate(iso);
  }
}
