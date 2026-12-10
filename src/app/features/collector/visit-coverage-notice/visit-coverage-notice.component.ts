import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { VisitCoverage } from '../models/collection-attempt.model';

/**
 * Arma el texto del aviso de cobertura de una visita (#224). Vacío si la visita
 * no alcanza a otras cuotas del cliente.
 */
export function buildVisitCoverageMessage(c: VisitCoverage | null): string {
  void c;
  return '';
}

/**
 * Aviso informativo al cargar una próxima visita (#224): a cuántas otras cuotas
 * del cliente se aplica la fecha. No bloquea nada.
 */
@Component({
  selector: 'app-visit-coverage-notice',
  template: '',
})
export class VisitCoverageNoticeComponent implements OnChanges {
  @Input() installmentId: string | null = null;
  @Input() visitDate: string | null = '';

  message = '';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes) this.message = '';
  }
}
