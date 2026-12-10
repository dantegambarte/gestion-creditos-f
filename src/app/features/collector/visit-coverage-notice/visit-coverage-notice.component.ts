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
 * Arma el texto del aviso de cobertura de una visita (#224). Vacío si la visita
 * no alcanza a otras cuotas del cliente.
 */
export function buildVisitCoverageMessage(c: VisitCoverage | null): string {
  if (!c) return '';
  const overdue = c.overdueInstallments;
  const upcoming = c.upcomingInstallments;
  if (overdue + upcoming === 0) return '';

  const date = shortDate(c.visitDate);
  const credits = c.creditsCount > 1 ? `, en ${c.creditsCount} créditos` : '';
  const cuotas = (n: number) => (n === 1 ? 'cuota' : 'cuotas');
  const closing = 'ese día el cobrador lo visita por todas.';

  if (overdue > 0 && upcoming > 0) {
    const vencidas = overdue === 1 ? 'vencida' : 'vencidas';
    const vence = upcoming === 1 ? 'vence' : 'vencen';
    return (
      `El cliente tiene ${overdue} ${cuotas(overdue)} ${vencidas} y ${upcoming} más que ` +
      `${vence} hasta el ${date}${credits}. La visita del ${date} se aplica a todas: ${closing}`
    );
  }

  const total = overdue + upcoming;
  const those = total === 1 ? 'esa cuota' : 'esas cuotas';
  const what =
    overdue > 0
      ? `${overdue} ${cuotas(overdue)} ${overdue === 1 ? 'vencida' : 'vencidas'} más`
      : `${upcoming} ${cuotas(upcoming)} más que ${upcoming === 1 ? 'vence' : 'vencen'} hasta el ${date}`;
  return `El cliente tiene ${what}${credits}. La visita del ${date} se aplica también a ${those}: ${closing}`;
}

/**
 * Aviso informativo al cargar una próxima visita (#224): a cuántas otras cuotas
 * del cliente se aplica la fecha, según la regla de la visita del cliente (todo
 * lo que vence hasta esa fecha, en cualquiera de sus créditos). No bloquea nada:
 * si no hay otras cuotas o la consulta falla, no muestra nada.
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
                map(buildVisitCoverageMessage),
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
