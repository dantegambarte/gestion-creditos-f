import { Injectable, computed, inject, signal } from '@angular/core';

import { ROLE_LABEL } from '../users/user.model';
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
  private readonly people = signal<ReadonlyMap<string, { name: string; role?: string }>>(new Map());

  readonly options = computed<EmployeeOption[]>(() =>
    [...this.people()]
      .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'es'))
      .map(([value, { name, role }]) => {
        const roleName = role ? ROLE_LABEL[role] : undefined;
        return { value, label: roleName ? `${name} · ${roleName}` : name };
      }),
  );

  /** Carga los empleados activos con rol de venta o cobranza. */
  load(): void {
    this.error.set(false);
    this.usersService
      .list({ roles: 'SELLER,COLLECTOR,SELLER_COLLECTOR', status: 'ACTIVE' })
      .subscribe({
        next: (users) =>
          this.register(
            users.map((u) => ({ userId: u.id, userName: u.fullName, userRole: u.role })),
          ),
        error: () => this.error.set(true),
      });
  }

  /**
   * Suma empleados vistos en los datos; nunca quita ni olvida un rol conocido.
   * @param {{ userId: string; userName: string; userRole?: string }[]} rows - filas con empleado
   */
  register(rows: { userId: string; userName: string; userRole?: string }[]): void {
    this.people.update((current) => {
      const next = new Map(current);
      rows.forEach((row) =>
        next.set(row.userId, {
          name: row.userName,
          role: row.userRole || next.get(row.userId)?.role,
        }),
      );
      return next;
    });
  }

  /**
   * @param {string} userId - empleado
   * @returns {string} nombre, o vacío si no se conoce
   */
  nameOf(userId: string): string {
    return this.people().get(userId)?.name ?? '';
  }
}
