import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { ApiHttpService } from '../../../core/http/api-http.service';
import {
  ActiveBusinessDay,
  BusinessDayDetail,
  BusinessDayFilters,
  BusinessDayListItem,
} from '../models/business-day.model';
import {
  CashConversion,
  CashConversionPayload,
  CashRegisterMovement,
  CashRegisterMovementRaw,
  CashSessionManualIncome,
  CashSessionFundingPayload,
  CashSessionManualIncomePayload,
} from '../models/cash-register.model';
import {
  CashAccount,
  CashAccountBalance,
  CashSession,
  CashSessionClosePayload,
  CashSessionDetail,
  CashSessionDropPayload,
  CashSessionDropResponse,
  CashSessionListItem,
  CashSessionOpenPayload,
  CashSessionSnapshot,
} from '../models/cash-session.model';

interface CashConversionRaw {
  id: string;
  register_date: string;
  criteria: 'DAILY' | 'COMPANY';
  source_method: 'CASH' | 'TRANSFER';
  target_method: 'CASH' | 'TRANSFER';
  amount: number;
  notes: string | null;
  created_by: string;
  created_at: string;
}

interface CashSessionManualIncomeRaw {
  id: string;
  cash_session_id: string;
  amount: number;
  payment_method: 'CASH' | 'TRANSFER';
  description: string;
  receipt_reference: string | null;
  created_by: string;
  created_at: string;
}

/**
 * Convierte un objeto de tipo CashConversionRaw a CashConversion.
 * @param r
 * @returns
 */
function toCashConversion(r: CashConversionRaw): CashConversion {
  return {
    id: r.id,
    registerDate: r.register_date,
    criteria: r.criteria,
    sourceMethod: r.source_method,
    targetMethod: r.target_method,
    amount: r.amount,
    notes: r.notes,
    createdBy: r.created_by,
    createdAt: r.created_at,
  };
}

/**
 * Convierte un ingreso manual de caja desde snake_case a camelCase.
 * @param r - Ingreso manual devuelto por el backend.
 */
function toManualIncome(r: CashSessionManualIncomeRaw): CashSessionManualIncome {
  return {
    id: r.id,
    cashSessionId: r.cash_session_id,
    amount: r.amount,
    paymentMethod: r.payment_method,
    description: r.description,
    receiptReference: r.receipt_reference,
    createdBy: r.created_by,
    createdAt: r.created_at,
  };
}

/**
 * Convierte un movimiento unificado de caja desde snake_case a camelCase.
 * @param r - Movimiento devuelto por el backend.
 */
function toCashRegisterMovement(r: CashRegisterMovementRaw): CashRegisterMovement {
  return {
    id: r.id,
    concepto: r.concepto,
    fechaHora: r.fecha_hora,
    responsable: r.responsable,
    tipo: r.tipo,
    monto: r.monto,
    metodoPago: r.metodo_pago,
    creditId: r.credit_id ?? null,
    paymentId: r.payment_id ?? null,
  };
}

@Injectable({ providedIn: 'root' })
export class CashRegisterService {
  private readonly api = inject(ApiHttpService);

  /**
   * Registra una conversión interna entre efectivo y transferencia.
   * @param payload
   * @returns
   */
  createConversion(payload: CashConversionPayload): Observable<CashConversion> {
    const body: Record<string, unknown> = {
      criteria: payload.criteria,
      source_method: payload.sourceMethod,
      amount: payload.amount,
    };
    if (payload.notes) body['notes'] = payload.notes;
    return this.api
      .post<CashConversionRaw>('cash-sessions/conversions', body)
      .pipe(map(toCashConversion));
  }

  /**
   * Registra una entrada manual en la caja operativa activa.
   * @param cashSessionId - ID de la caja operativa OPEN.
   * @param payload - Datos del ingreso manual.
   */
  createManualIncome(
    cashSessionId: string,
    payload: CashSessionManualIncomePayload,
  ): Observable<CashSessionManualIncome> {
    const body: Record<string, unknown> = {
      amount: payload.amount,
      description: payload.description,
    };
    if (payload.amountCash !== undefined || payload.amountTransfer !== undefined) {
      body['amount_cash'] = payload.amountCash ?? 0;
      body['amount_transfer'] = payload.amountTransfer ?? 0;
    } else if (payload.paymentMethod) {
      body['payment_method'] = payload.paymentMethod;
    }
    if (payload.receiptReference) body['receipt_reference'] = payload.receiptReference;
    return this.api
      .post<CashSessionManualIncomeRaw>(`cash-sessions/${cashSessionId}/manual-incomes`, body)
      .pipe(map(toManualIncome));
  }

  /**
   * Trae plata de Caja General a la caja del día (back #128): baja Caja General
   * en el medio elegido y suma a la caja como ingreso. No es capital nuevo.
   * Sin saldo en ese medio responde 409 INSUFFICIENT_CASH / INSUFFICIENT_TRANSFER.
   * @param cashSessionId - Caja operativa OPEN.
   * @param payload - Monto, medio, notas y clave de idempotencia.
   */
  fundSession(
    cashSessionId: string,
    payload: CashSessionFundingPayload,
  ): Observable<CashSessionManualIncome> {
    const body: Record<string, unknown> = {
      amount: payload.amount,
      payment_method: payload.paymentMethod,
    };
    if (payload.notes) body['notes'] = payload.notes;
    if (payload.clientRequestId) body['client_request_id'] = payload.clientRequestId;
    return this.api
      .post<CashSessionManualIncomeRaw>(`cash-sessions/${cashSessionId}/funding`, body)
      .pipe(map(toManualIncome));
  }

  /**
   * Registra un ingreso manual directo en Caja General (tesorería), sin
   * pasar por ninguna caja operativa. Útil cuando la jornada está cerrada.
   * @param payload - Datos del ingreso manual.
   */
  createManualIncomeCompany(payload: {
    amount: number;
    description: string;
    amountCash?: number;
    amountTransfer?: number;
    receiptReference?: string;
  }): Observable<unknown> {
    const description = payload.receiptReference
      ? `${payload.description} (Ref: ${payload.receiptReference})`
      : payload.description;
    const body: Record<string, unknown> = {
      movement_type: 'MANUAL_INCOME',
      amount: payload.amount,
      description,
    };
    if (payload.amountCash !== undefined || payload.amountTransfer !== undefined) {
      body['amount_cash'] = payload.amountCash ?? 0;
      body['amount_transfer'] = payload.amountTransfer ?? 0;
    }
    return this.getCashAccounts().pipe(
      switchMap((accounts) => {
        const general = accounts.find((a) => a.type === 'GENERAL_CASH');
        if (!general) {
          throw { status: 409, message: 'No existe una Caja General activa.' };
        }
        return this.api.post(`cash-accounts/${general.id}/movements`, body);
      }),
    );
  }

  /**
   * Obtiene los movimientos unificados de una caja operativa.
   * @param cashSessionId - ID de la sesión de caja activa.
   */
  getSessionMovements(cashSessionId: string): Observable<CashRegisterMovement[]> {
    return this.api
      .get<CashRegisterMovementRaw[]>(`cash-sessions/${cashSessionId}/movements`)
      .pipe(map((items) => items.map(toCashRegisterMovement)));
  }

  // ═════════════════════════════════════════════════════════════════════════
  // MODELO V4 — Jornada + Caja Operativa
  //
  // Coexisten con los métodos legacy de arriba durante la transición. Cuando
  // se complete la migración (feat/cash-system-cleanup), los métodos legacy
  // desaparecen y este service queda exclusivamente con la API V4.
  // ═════════════════════════════════════════════════════════════════════════

  /** V4: jornada activa (OPEN o READY_TO_CLOSE) de la sucursal default. */
  getActiveBusinessDay(): Observable<ActiveBusinessDay | null> {
    return this.api.get<ActiveBusinessDay | null>('business-days/active');
  }

  /**
   * V4 (F3.5): listado de jornadas con filtros. Pensado para el tab
   * "Histórico Jornadas" que permite consultar jornadas CLOSED/AUDITED.
   */
  listBusinessDays(filters: BusinessDayFilters = {}): Observable<BusinessDayListItem[]> {
    const params: Record<string, string> = {};
    if (filters.status) params['status'] = filters.status;
    if (filters.branchId) params['branch_id'] = filters.branchId;
    if (filters.dateFrom) params['date_from'] = filters.dateFrom;
    if (filters.dateTo) params['date_to'] = filters.dateTo;
    return this.api.get<BusinessDayListItem[]>('business-days', params);
  }

  /**
   * V4 (F3.5): detalle de una jornada con session_counts y cajas embebidas.
   * El cliente normalmente abrirá el dialog de detalle y, para las métricas
   * por caja (summary), usará listSessionsByBusinessDay(id) que ya enriquece
   * con los totales del cierre.
   */
  getBusinessDayDetail(id: string): Observable<BusinessDayDetail> {
    return this.api.get<BusinessDayDetail>(`business-days/${id}`);
  }

  /** V4: caja operativa activa de la jornada actual (única por jornada). */
  getActiveSession(): Observable<CashSession | null> {
    return this.api.get<CashSession | null>('cash-sessions/active');
  }

  /**
   * V4 (F3): cierra formalmente la jornada (READY_TO_CLOSE → CLOSED).
   * Solo se debe llamar cuando no hay cajas OPEN ni PENDING — el frontend
   * valida estrictamente antes de exponer el botón. El force-close (jornadas
   * trabadas con cajas pendientes) NO se expone en este flujo; queda como
   * herramienta administrativa de excepción accesible vía backend.
   */
  closeBusinessDay(id: string, observations?: string): Observable<unknown> {
    const body: Record<string, unknown> = {};
    if (observations) body['observations'] = observations;
    return this.api.post(`business-days/${id}/close`, body);
  }

  /**
   * V4 (F2): lista las cajas de una jornada con summary enriquecido
   * (collections, expenses, drops, difference) — derivado del closure_snapshot
   * por el backend, sin exponer el snapshot crudo.
   */
  listSessionsByBusinessDay(businessDayId: string): Observable<CashSessionListItem[]> {
    return this.api.get<CashSessionListItem[]>('cash-sessions', {
      business_day_id: businessDayId,
    });
  }

  /**
   * V4.6: abre la caja operativa de la jornada actual. Cada jornada tiene
   * una sola caja, siempre — si ya existe cualquier caja (OPEN,
   * PENDING_RECONCILIATION o CLOSED) para esa jornada, falla con 409
   * ACTIVE_SESSION_IN_BUSINESS_DAY. No hay reapertura ni multi-turno.
   */
  openSession(payload: CashSessionOpenPayload): Observable<CashSession> {
    const body: Record<string, unknown> = {
      opening_amount: payload.opening_amount,
    };
    if (payload.observations) body['observations'] = payload.observations;
    return this.api.post<CashSession>('cash-sessions', body);
  }

  /**
   * V4: cierra una caja operativa. declared es dinámico — el frontend arma el
   * array con los métodos de pago activos (DECLARED_PAYMENT_METHODS).
   */
  closeSession(id: string, payload: CashSessionClosePayload): Observable<CashSession> {
    return this.api.post<CashSession>(`cash-sessions/${id}/close`, payload);
  }

  /** V4: snapshot vivo (X report) de una caja. Read-only. */
  getSessionSnapshot(id: string): Observable<CashSessionSnapshot> {
    return this.api.get<CashSessionSnapshot>(`cash-sessions/${id}/snapshot`);
  }

  /**
   * V4 (F3.5): detalle completo de una caja (owner, drops, arqueo por método
   * de pago). Pensado para el reporte histórico de cajas cerradas.
   */
  getSessionDetail(id: string): Observable<CashSessionDetail> {
    return this.api.get<CashSessionDetail>(`cash-sessions/${id}`);
  }

  /** V4: cuentas de tesorería (Caja General y otras), con su saldo actual. */
  getCashAccounts(): Observable<CashAccount[]> {
    return this.api.get<CashAccount[]>('cash-accounts');
  }

  /**
   * Obtiene el saldo de Caja General desglosado en efectivo y transferencia,
   * tal como lo calcula el backend (no se estima en el cliente).
   * @returns Saldo por medio, o null si no existe una Caja General activa.
   */
  getGeneralCashBalance(): Observable<CashAccountBalance | null> {
    return this.getCashAccounts().pipe(
      switchMap((accounts) => {
        const general = accounts.find((a) => a.type === 'GENERAL_CASH');
        return general
          ? this.api.get<CashAccountBalance>(`cash-accounts/${general.id}/balance`)
          : of(null);
      }),
    );
  }

  /**
   * V4: drop de efectivo/transferencia hacia Caja General. Genera DROP_IN
   * automático en la cuenta destino dentro de la misma tx.
   */
  createDrop(id: string, payload: CashSessionDropPayload): Observable<CashSessionDropResponse> {
    const body: Record<string, unknown> = {
      amount: payload.amount,
      payment_method: payload.payment_method,
    };
    if (payload.destination_account_id)
      body['destination_account_id'] = payload.destination_account_id;
    if (payload.reason) body['reason'] = payload.reason;
    if (payload.receipt_reference) body['receipt_reference'] = payload.receipt_reference;
    return this.api.post<CashSessionDropResponse>(`cash-sessions/${id}/drops`, body);
  }

  /**
   * V4: refresh paralelo de jornada + caja activa. Necesario después de cada
   * acción (abrir/cerrar caja, drop) para evitar estados desincronizados en
   * la UI (caja cerrada que sigue mostrándose OPEN hasta recargar).
   */
  refreshJornadaState(): Observable<{
    businessDay: ActiveBusinessDay | null;
    activeSession: CashSession | null;
  }> {
    return forkJoin({
      businessDay: this.getActiveBusinessDay(),
      activeSession: this.getActiveSession(),
    });
  }
}
