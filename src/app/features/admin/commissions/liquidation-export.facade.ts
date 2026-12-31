import { Injectable, inject, signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { firstValueFrom } from 'rxjs';

import { AdminLiquidation } from '../models/commission.model';
import { CommissionsService } from './commissions.service';
import {
  ExporterLoadError,
  ExportFormat,
  LiquidationExportService,
} from './liquidation-export.service';
import { LiquidationsFacade } from './liquidations.facade';

const MISSING_DETAIL = 'El servidor no envió el detalle de comisiones. No se generó el archivo.';

/** Exportación de liquidaciones pagadas: lee datos frescos y genera un archivo por vez. */
@Injectable()
export class LiquidationExportFacade {
  private readonly api = inject(CommissionsService);
  private readonly files = inject(LiquidationExportService);
  private readonly list = inject(LiquidationsFacade);
  private readonly msg = inject(MessageService);

  readonly exporting = signal(false);

  /**
   * @param {AdminLiquidation} liq - liquidación a exportar; solo si está pagada
   * @param {ExportFormat} format - tipo de archivo
   */
  exportOne(liq: AdminLiquidation, format: ExportFormat): Promise<void> {
    if (liq.status !== 'PAID') return Promise.resolve();
    return this.run(async () => {
      const detail = await firstValueFrom(this.api.getLiquidation(liq.id));
      if (detail.status !== 'PAID') return this.fail('La liquidación no está pagada.');
      if (!detail.commissions) return this.fail(MISSING_DETAIL);
      await this.files.exportOne(detail, format);
    });
  }

  /**
   * Las pagadas del empleado elegido con el rango aplicado en pantalla. El empleado y
   * el rango se toman al hacer clic: cambiar el filtro después no altera el archivo.
   * @param {ExportFormat} format - tipo de archivo
   */
  exportList(format: ExportFormat): Promise<void> {
    const userId = this.list.userId();
    if (!userId || this.list.status() !== 'PAID') return Promise.resolve();
    const range = this.list.appliedRange();
    return this.run(async () => {
      const { items } = await firstValueFrom(
        this.api.getAdminLiquidations({
          status: 'PAID',
          userId,
          ...(range.dateFrom ? { dateFrom: range.dateFrom } : {}),
          ...(range.dateTo ? { dateTo: range.dateTo } : {}),
          includeCommissions: true,
        }),
      );
      if (!items.length) {
        this.msg.add({
          severity: 'info',
          summary: 'Sin datos',
          detail: 'No hay liquidaciones pagadas para exportar.',
          life: 4000,
        });
        return;
      }
      if (items.some((l) => !l.commissions)) return this.fail(MISSING_DETAIL);
      await this.files.exportList(items, range, format);
    });
  }

  private async run(task: () => Promise<void>): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      await task();
    } catch (err) {
      // Los errores del API traen `status`; sin él falló la generación del archivo.
      const api = err as { status?: number; message?: string };
      if (!(typeof err === 'object' && err && 'status' in err)) {
        // Sin nombres ni montos: solo el error original.
        const load = err instanceof ExporterLoadError;
        console.error('Falló la exportación de liquidaciones', load ? err.original : err);
        this.fail(
          load
            ? 'No se pudo cargar el exportador. Recargá la página y probá de nuevo.'
            : 'No se pudo generar el archivo. Reintentá.',
        );
      } else if (!api.status) {
        this.fail('No se pudo conectar con el servidor. Revisá tu conexión y reintentá.');
      } else if (api.status >= 400 && api.message && !api.message.startsWith('Http failure')) {
        this.fail(api.message);
      } else {
        // Respuesta cortada o ilegible: el mensaje es del navegador, en inglés.
        this.fail('No se pudieron leer las liquidaciones. Reintentá.');
      }
    } finally {
      this.exporting.set(false);
    }
  }

  private fail(detail: string): void {
    this.msg.add({ severity: 'error', summary: 'Error', detail, life: 5000 });
  }
}
