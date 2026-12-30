import { Injectable, computed, inject, signal } from '@angular/core';

import { UsersService } from '../users/users.service';

export interface EmployeeOption {
  label: string;
  value: string;
}

/**
 * Empleados que se pueden elegir en los filtros: vendedores, cobradores y mixtos
 * activos, más cualquiera que aparezca con comisiones o liquidaciones aunque
 * esté inactivo o haya cambiado de rol.
 */
@Injectable()
export class CommissionEmployeesStore {
  private readonly usersService = inject(UsersService);
  readonly error = signal(false);
  private readonly names = signal<ReadonlyMap<string, string>>(new Map());

  readonly options = computed<EmployeeOption[]>(() =>
    [...this.names()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es')),
  );

  /** Carga los empleados activos con rol de venta o cobranza. */
  load(): void {
    this.error.set(false);
    this.usersService
      .list({ roles: 'SELLER,COLLECTOR,SELLER_COLLECTOR', status: 'ACTIVE' })
      .subscribe({
        next: (users) => this.register(users.map((u) => ({ userId: u.id, userName: u.fullName }))),
        error: () => this.error.set(true),
      });
  }

  /**
   * Suma empleados vistos en los datos; nunca quita.
   * @param {{ userId: string; userName: string }[]} rows - filas con empleado
   */
  register(rows: { userId: string; userName: string }[]): void {
    this.names.update((current) => {
      const next = new Map(current);
      rows.forEach((row) => next.set(row.userId, row.userName));
      return next;
    });
  }

  /**
   * @param {string} userId - empleado
   * @returns {string} nombre, o vacío si no se conoce
   */
  nameOf(userId: string): string {
    return this.names().get(userId) ?? '';
  }
}
