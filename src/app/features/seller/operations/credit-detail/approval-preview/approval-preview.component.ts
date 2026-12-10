import { DatePipe } from '@angular/common';
import { Component, DestroyRef, Input, OnChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { Subscription } from 'rxjs';
import { AppError } from '../../../../../core/models/app-error';
import { CurrencyArsPipe } from '../../../../../core/pipes/currency-ars.pipe';
import { FREQUENCY_INSTALLMENTS_LABELS } from '../../../../../shared/models/payment-frequency';
import { ApprovalPreview } from '../../../models/credit.model';
import { CreditsService } from '../../credits.service';

/**
 * Resumen de cómo quedaría un crédito pendiente si se aprueba ahora (#219):
 * operación, producto, monto, cuotas y sus vencimientos. Lo ve el admin en la
 * zona del cronograma, que antes de aprobar está vacía.
 */
@Component({
  selector: 'app-approval-preview',
  imports: [CurrencyArsPipe, DatePipe, SkeletonModule, TagModule],
  templateUrl: './approval-preview.component.html',
})
export class ApprovalPreviewComponent implements OnChanges {
  /** Crédito PENDING_APPROVAL a previsualizar. */
  @Input({ required: true }) creditId!: string;

  private readonly credits = inject(CreditsService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;

  preview: ApprovalPreview | null = null;
  loading = false;
  error: AppError | null = null;

  /** Pide la vista previa cada vez que cambia el crédito. */
  ngOnChanges(): void {
    this.request?.unsubscribe();
    this.preview = null;
    this.error = null;
    this.loading = true;
    this.request = this.credits
      .getApprovalPreview(this.creditId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => {
          this.preview = preview;
          this.loading = false;
        },
        error: (err: AppError) => {
          this.error = err;
          this.loading = false;
        },
      });
  }

  /**
   * Texto del error: el mensaje de negocio del back (4xx, ej. sin tasa) o uno por
   * defecto. Un 5xx sin mensaje del back trae el texto técnico de HTTP de Angular,
   * que no se muestra.
   */
  get errorMessage(): string {
    const fallback = 'No se pudo armar la vista previa.';
    if (!this.error || this.error.status >= 500) return fallback;
    return this.error.message || fallback;
  }

  /** Venta de contado: un solo pago en el acto, sin cuotas. */
  get isCashSale(): boolean {
    return this.preview?.type === 'SALE' && this.preview.paymentCondition === 'CASH';
  }

  /** Nombre de la operación para el encabezado. */
  get operationLabel(): string {
    if (this.preview?.type === 'LOAN') return 'Préstamo';
    return this.isCashSale ? 'Venta de contado' : 'Venta';
  }

  /** Adjetivo plural de la frecuencia (ej. "semanales"). */
  get frequencyLabel(): string {
    return this.preview ? FREQUENCY_INSTALLMENTS_LABELS[this.preview.paymentFrequency] : '';
  }
}
