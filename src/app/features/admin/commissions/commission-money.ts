import { FormatService } from '../../../core/services/format.service';

/**
 * Redondea un monto a centavos.
 * @param {number} value - monto
 */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Formatea un monto mostrando centavos solo si los tiene, para que lo que se ve
 * coincida con el total que se manda al pagar.
 * @param {FormatService} format - formateador de la app
 * @param {number} value - monto
 */
export function formatMoney(format: FormatService, value: number): string {
  return format.currency(value, Number.isInteger(round2(value)) ? 0 : 2);
}
