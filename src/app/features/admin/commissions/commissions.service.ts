import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, map, timeout } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { ApiHttpService } from '../../../core/http/api-http.service';
import { ApiResponse } from '../../../core/models/api-response';
import { toAppError } from '../../../core/models/app-error';
import {
  AdminLiquidation,
  AdminLiquidationList,
  AdminLiquidationRaw,
  Commission,
  CommissionListFilters,
  CommissionRaw,
  CreateLiquidationPayload,
  Liquidation,
  LiquidationPayment,
  LiquidationRaw,
  LiquidationStatus,
  PayLiquidationPayload,
  Salary,
  SalaryRaw,
  UpdateLiquidationPayload,
} from '../models/commission.model';

/**
 * Convierte un objeto de tipo CommissionRaw a un objeto de tipo Commission.
 * @param r
 * @returns
 */
function toCommission(r: CommissionRaw): Commission {
  return {
    id: r.id,
    userId: r.user_id,
    creditId: r.credit_id,
    amount: r.amount,
    status: r.status as Commission['status'],
    weekStart: r.week_start,
    weekEnd: r.week_end,
    createdAt: r.created_at,
    userName: r.user_name,
    userRole: r.user_role,
    creditType: r.credit_type as Commission['creditType'],
    creditAmount: r.credit_amount,
    saleAmount: r.sale_amount ?? r.credit_amount,
    customerName: r.customer_name,
    products: r.products ?? [],
    liquidationId: r.liquidation_id ?? null,
    installmentsPaid: r.installments_paid ?? null,
    installmentsTotal: r.installments_total ?? null,
  };
}

/**
 * Convierte un objeto de tipo LiquidationRaw a un objeto de tipo Liquidation.
 * @param r
 * @returns
 */
function toLiquidation(r: LiquidationRaw): Liquidation {
  return {
    id: r.id,
    userId: r.user_id,
    weekStart: r.week_start,
    weekEnd: r.week_end,
    commissionsTotal: r.commissions_total,
    salaryAmount: r.salary_amount,
    totalPaid: r.total_paid,
    paymentMethod: r.payment_method as Liquidation['paymentMethod'],
    transferReference: r.transfer_reference,
    paidAt: r.paid_at,
    paidBy: r.paid_by,
    userName: r.user_name,
    paidByName: r.paid_by_name,
    salaryWeekStart: r.salary_week_start ?? null,
  };
}

/**
 * Semana del sueldo en snake_case; no se manda si no hay.
 * @param week
 */
function fromSalaryWeek(week?: string): Record<string, unknown> {
  return week ? { salary_week_start: week } : {};
}

/**
 * Convierte una liquidación del back a la vista del Admin.
 * @param r
 */
function toAdminLiquidation(r: AdminLiquidationRaw): AdminLiquidation {
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    userRole: r.user_role,
    status: r.status,
    weekStart: r.week_start,
    weekEnd: r.week_end,
    commissionsTotal: r.commissions_total,
    salaryAmount: r.salary_amount,
    totalPaid: r.total_paid,
    commissionsCount: r.commissions_count,
    salaryWeekStart: r.salary_week_start,
    paymentMethod: r.payment_method,
    transferReference: r.transfer_reference,
    paidAt: r.paid_at,
    paidByName: r.paid_by_name,
    cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason,
    ...(r.commissions ? { commissions: r.commissions.map(toCommission) } : {}),
  };
}

/**
 * Arma el bloque de pago en snake_case.
 * @param p
 */
function fromPayment(p: LiquidationPayment): Record<string, unknown> {
  const body: Record<string, unknown> = {
    payment_method: p.paymentMethod,
    expected_total: p.expectedTotal,
  };
  if (p.transferReference) body['transfer_reference'] = p.transferReference;
  return body;
}

/**
 * Convierte un objeto de tipo SalaryRaw a un objeto de tipo Salary.
 * @param r
 * @returns
 */
function toSalary(r: SalaryRaw): Salary {
  return { userId: r.user_id, weeklyAmount: r.weekly_amount, active: r.active };
}

@Injectable({ providedIn: 'root' })
export class CommissionsService {
  private readonly api = inject(ApiHttpService);
  private readonly http = inject(HttpClient);

  /**
   * Obtiene la lista de comisiones con filtros opcionales.
   * @param filters
   * @returns
   */
  getCommissions(filters?: CommissionListFilters): Observable<Commission[]> {
    const params: Record<string, string> = {};
    if (filters?.userId) params['user_id'] = filters.userId;
    if (filters?.status) params['status'] = filters.status;
    if (filters?.weekStart) params['week_start'] = filters.weekStart;
    if (filters?.available) params['available'] = 'true';
    return this.api
      .get<CommissionRaw[]>('commissions', params)
      .pipe(map((items) => items.map(toCommission)));
  }

  /**
   * Obtiene las liquidaciones de comisiones para un usuario específico.
   * @param userId
   * @returns
   */
  getLiquidations(userId?: string): Observable<Liquidation[]> {
    const params: Record<string, string> = {};
    if (userId) params['user_id'] = userId;
    return this.api
      .get<LiquidationRaw[]>('commissions/liquidations', params)
      .pipe(map((items) => items.map(toLiquidation)));
  }

  /**
   * Lista las liquidaciones para el Admin. Usa HttpClient porque el total a
   * pagar viene en `summary`, fuera de `data`, y ApiHttpService solo devuelve `data`.
   * @param filters
   */
  getAdminLiquidations(filters: {
    status: LiquidationStatus;
    userId?: string | null;
    dateFrom?: string;
    dateTo?: string;
    includeCommissions?: boolean;
  }): Observable<AdminLiquidationList> {
    let params = new HttpParams().set('status', filters.status);
    if (filters.userId) params = params.set('user_id', filters.userId);
    if (filters.dateFrom) params = params.set('date_from', filters.dateFrom);
    if (filters.dateTo) params = params.set('date_to', filters.dateTo);
    if (filters.includeCommissions) params = params.set('include_commissions', 'true');
    return this.http
      .get<ApiResponse<AdminLiquidationRaw[]> & { summary?: { total_to_pay: number } }>(
        `${environment.apiBaseUrl}/commissions/liquidations`,
        { params },
      )
      .pipe(
        timeout(30_000),
        map((res) => {
          if (!res.ok) throw { status: 400, error: { message: res.message } };
          return {
            items: (res.data ?? []).map(toAdminLiquidation),
            totalToPay: res.summary?.total_to_pay ?? 0,
          };
        }),
        catchError((err) => throwError(() => toAppError(err))),
      );
  }

  /**
   * Detalle de una liquidación con sus comisiones.
   * @param id
   */
  getLiquidation(id: string): Observable<AdminLiquidation> {
    return this.api
      .get<AdminLiquidationRaw>(`commissions/liquidations/${id}`)
      .pipe(map(toAdminLiquidation));
  }

  /**
   * Crea una liquidación; con `payment` además la paga.
   * @param payload
   */
  createLiquidation(payload: CreateLiquidationPayload): Observable<AdminLiquidation> {
    return this.api
      .post<AdminLiquidationRaw>('commissions/liquidations', {
        user_id: payload.userId,
        commission_ids: payload.commissionIds,
        include_salary: payload.includeSalary,
        ...fromSalaryWeek(payload.salaryWeekStart),
        ...(payload.payment ? { payment: fromPayment(payload.payment) } : {}),
      })
      .pipe(map(toAdminLiquidation));
  }

  /**
   * Edita una liquidación pendiente.
   * @param id
   * @param payload
   */
  updateLiquidation(id: string, payload: UpdateLiquidationPayload): Observable<AdminLiquidation> {
    return this.api
      .put<AdminLiquidationRaw>(`commissions/liquidations/${id}`, {
        commission_ids: payload.commissionIds,
        include_salary: payload.includeSalary,
        ...fromSalaryWeek(payload.salaryWeekStart),
      })
      .pipe(map(toAdminLiquidation));
  }

  /**
   * Paga una liquidación pendiente.
   * @param id
   * @param payload
   */
  payLiquidation(id: string, payload: PayLiquidationPayload): Observable<AdminLiquidation> {
    return this.api
      .post<AdminLiquidationRaw>(`commissions/liquidations/${id}/pay`, {
        ...fromPayment(payload),
        ...(payload.includeSalary === undefined ? {} : { include_salary: payload.includeSalary }),
        ...fromSalaryWeek(payload.salaryWeekStart),
      })
      .pipe(map(toAdminLiquidation));
  }

  /**
   * Cancela una liquidación pendiente.
   * @param id
   * @param reason
   */
  cancelLiquidation(id: string, reason: string): Observable<AdminLiquidation> {
    return this.api
      .patch<AdminLiquidationRaw>(`commissions/liquidations/${id}/cancel`, { reason })
      .pipe(map(toAdminLiquidation));
  }

  /**
   * Obtiene el salario de un usuario específico.
   * @param userId
   * @returns
   */
  getSalary(userId: string): Observable<Salary> {
    return this.api.get<SalaryRaw>(`commissions/salary/${userId}`).pipe(map(toSalary));
  }

  /**
   * Establece el salario de un usuario específico.
   * @param userId
   * @param weeklyAmount
   * @returns
   */
  setSalary(userId: string, weeklyAmount: number): Observable<Salary> {
    return this.api
      .put<SalaryRaw>(`commissions/salary/${userId}`, {
        weekly_amount: weeklyAmount,
      })
      .pipe(map(toSalary));
  }
}
