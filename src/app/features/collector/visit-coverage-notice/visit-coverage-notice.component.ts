import { Component, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { CollectionAttemptsService } from '../collection-attempts.service';
import { VisitCoverage } from '../models/collection-attempt.model';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' → 'dd/mm'. */
function shortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/**
 * Arma el texto del aviso de cobertura de una visita (#224): habla solo de las
 * otras cuotas vencidas del cliente, que toman la fecha de la visita. Vacío si no
 * hay vencidas: de las que todavía no vencen no se dice nada.
 * @param c cobertura que devuelve el back
 * @param visitDate fecha del input, 'YYYY-MM-DD' ya validada: el texto no depende
 *   del formato con que el back devuelva visit_date
 */
export function buildVisitCoverageMessage(c: VisitCoverage | null, visitDate: string): string {
  const overdue = c?.overdueInstallments ?? 0;
  if (!c || overdue === 0) return '';

  const date = shortDate(visitDate);
  const credits = c.creditsCount > 1 ? `, en ${c.creditsCount} créditos` : '';
  if (overdue === 1) {
    return `El cliente tiene 1 cuota vencida más${credits}. La visita del ${date} se aplica también a esa cuota.`;
  }
  return (
    `El cliente tiene ${overdue} cuotas vencidas más${credits}. La visita del ${date} se ` +
    `aplica también a esas cuotas: ese día el cobrador lo visita por todas.`
  );
}

/**
 * Aviso informativo al cargar una próxima visita (#224): a cuántas otras cuotas
 * vencidas del cliente se aplica la fecha, en cualquiera de sus créditos. No
 * bloquea nada: si no hay otras vencidas o la consulta falla, no muestra nada.
 */
@Component({
  selector: 'app-visit-coverage-notice',
  template: `
    @if (message) {
      <div
        data-cy="visit-coverage-notice"
        class="rounded-lg border border-blue-400/40 bg-blue-400/10 p-3 text-sm text-[var(--ff-text-secondary)]"
      >
        <i class="pi pi-info-circle mr-1 text-blue-500"></i>{{ message }}
      </div>
    }
  `,
})
export class VisitCoverageNoticeComponent implements OnChanges {
  /** Cuota que se gestiona (no se cuenta en el aviso). */
  @Input() installmentId: string | null = null;
  /** Fecha de la visita, 'YYYY-MM-DD'. */
  @Input() visitDate: string | null = '';

  message = '';

  private readonly attemptsSvc = inject(CollectionAttemptsService);
  private readonly request$ = new Subject<{ id: string; date: string } | null>();

  constructor() {
    // switchMap descarta la respuesta de una fecha anterior si el usuario la
    // cambia antes de que llegue.
    this.request$
      .pipe(
        switchMap((req) =>
          req
            ? this.attemptsSvc.getVisitCoverage(req.id, req.date).pipe(
                map((c) => buildVisitCoverageMessage(c, req.date)),
                catchError(() => of('')),
              )
            : of(''),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((message) => (this.message = message));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['installmentId'] && !changes['visitDate']) return;
    const date = this.visitDate ?? '';
    this.request$.next(
      this.installmentId && ISO_DATE.test(date) ? { id: this.installmentId, date } : null,
    );
  }
}
