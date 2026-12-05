import { CollectionSheetItem, CollectionSheetItemLive } from './collection.model';

// El cobro es una operación VIVA: se usa el saldo actual de la cuota (con mora).
// En planillas read-only (live=null) se cae al snapshot, campo por campo.

/**
 * Lo mínimo que necesitan estos helpers: los montos de la cuota y su capa viva.
 * Lo cumple un item de planilla y también una cuota del detalle del crédito
 * adaptada para el diálogo de cobro (#195).
 */
export type ItemAmounts = Pick<
  CollectionSheetItem,
  'amountDue' | 'amountPaid' | 'penaltyAmount'
> & {
  live: Pick<CollectionSheetItemLive, 'amountDue' | 'amountPaid' | 'penaltyAmount'> | null;
};

/**
 * Monto vivo de la cuota (con mora), con el snapshot como fallback histórico.
 * @param item - cuota de la planilla
 */
export function itemAmountDue(item: ItemAmounts): number {
  return item.live?.amountDue ?? item.amountDue;
}

/**
 * Mora viva acumulada, con el snapshot como fallback histórico.
 * @param item - cuota de la planilla
 */
export function itemPenalty(item: ItemAmounts): number {
  return item.live?.penaltyAmount ?? item.penaltyAmount;
}

/**
 * Monto ya pagado vivo, con el snapshot como fallback histórico.
 * @param item - cuota de la planilla
 */
export function itemAmountPaid(item: ItemAmounts): number {
  return item.live?.amountPaid ?? item.amountPaid;
}

/**
 * Capital de la cuota sin mora (monto vivo menos mora viva), nunca negativo.
 * @param item - cuota de la planilla
 */
export function itemCapital(item: ItemAmounts): number {
  return Math.max(0, itemAmountDue(item) - itemPenalty(item));
}

/**
 * Saldo disponible a cobrar (monto vivo menos lo ya pagado), nunca negativo.
 * @param item - cuota de la planilla
 */
export function itemAvailableBalance(item: ItemAmounts): number {
  return Math.max(0, itemAmountDue(item) - itemAmountPaid(item));
}
