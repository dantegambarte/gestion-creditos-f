import { Pipe, PipeTransform } from '@angular/core';

import { CommissionProduct } from '../models/commission.model';

/**
 * Resume qué se vendió en una comisión (#202): "Bicicleta R29 Roja ×2, Celular X 128 GB".
 * Título + variante (color, talle, capacidad) y la cantidad solo si es más de uno.
 */
@Pipe({ name: 'commissionProducts' })
export class CommissionProductsPipe implements PipeTransform {
  transform(products: CommissionProduct[] | null | undefined): string {
    if (!products?.length) return '—';
    return products
      .map((p) => {
        const name = [p.title, p.color, p.size, p.capacity].filter(Boolean).join(' ');
        return p.quantity > 1 ? `${name} ×${p.quantity}` : name;
      })
      .join(', ');
  }
}
