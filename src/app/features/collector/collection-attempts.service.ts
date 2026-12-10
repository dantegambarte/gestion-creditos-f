import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiHttpService } from '../../core/http/api-http.service';
import {
  CollectionAttempt,
  CollectionAttemptCreatePayload,
  CollectionAttemptRaw,
  VisitCoverage,
  VisitCoverageRaw,
} from './models/collection-attempt.model';

/**
 * Convierte la representación cruda del backend a la forma estructurada del frontend.
 */
function toAttempt(raw: CollectionAttemptRaw): CollectionAttempt {
  return {
    id: raw.id,
    installmentId: raw.installment_id,
    collectorId: raw.collector_id,
    createdBy: raw.created_by,
    attemptType: raw.attempt_type,
    reason: raw.reason,
    nextVisitDate: raw.next_visit_date,
    notes: raw.notes,
    createdAt: raw.created_at,
  };
}

@Injectable({ providedIn: 'root' })
export class CollectionAttemptsService {
  private readonly api = inject(ApiHttpService);

  /**
   * Registra un intento de cobranza sin cobro (NO_PAYMENT o NOT_FOUND).
   * Para NO_PAYMENT el backend exige `reason` y `nextVisitDate`.
   * Para NOT_FOUND ambos campos son ignorados.
   */
  create(payload: CollectionAttemptCreatePayload): Observable<CollectionAttempt> {
    const body: Record<string, unknown> = {
      installment_id: payload.installmentId,
      attempt_type: payload.attemptType,
    };
    if (payload.reason) body['reason'] = payload.reason;
    if (payload.nextVisitDate) body['next_visit_date'] = payload.nextVisitDate;
    if (payload.notes) body['notes'] = payload.notes;
    return this.api.post<CollectionAttemptRaw>('collection-attempts', body).pipe(map(toAttempt));
  }

  /**
   * Aviso al cargar una visita (#224): cuántas otras cuotas del cliente cubriría
   * una visita en esa fecha.
   * @param installmentId cuota que se gestiona
   * @param date fecha de la visita, 'YYYY-MM-DD'
   */
  getVisitCoverage(installmentId: string, date: string): Observable<VisitCoverage> {
    return this.api
      .get<VisitCoverageRaw>('collection-attempts/visit-coverage', {
        installment_id: installmentId,
        date,
      })
      .pipe(
        map((raw) => ({
          visitDate: raw.visit_date,
          overdueInstallments: raw.overdue_installments,
          upcomingInstallments: raw.upcoming_installments,
          creditsCount: raw.credits_count,
        })),
      );
  }

  /**
   * Anula un intento de cobranza (supersede). El backend valida que sea el mismo
   * cobrador y el mismo día. El intento sigue visible en el management log con
   * badge "ANULADO".
   */
  void(id: string): Observable<CollectionAttempt> {
    return this.api
      .patch<CollectionAttemptRaw>(`collection-attempts/${id}/void`)
      .pipe(map(toAttempt));
  }
}
