import { DatePipe } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { CurrencyArsPipe } from '../../../core/pipes/currency-ars.pipe';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CalendarModule } from 'primeng/calendar';
import { CardModule } from 'primeng/card';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { AppError } from '../../../core/models/app-error';
import { DateService } from '../../../core/services/date.service';
import { HeaderService } from '../../../core/services/header.service';
import { ErrorStateComponent } from '../../../shared/states/error-state/error-state.component';
import { isCancelledByCollector, Payment, PaymentStatus } from '../models/payment.model';
import { PaymentsService } from '../payments.service';
import { FfBackTopFabComponent } from '../../../shared/components/back-top-fab/ff-back-top-fab.component';
import { PAYMENT_METHOD_LABELS } from '../../../shared/models/payment-method-labels';

@Component({
  selector: 'app-collector-payments',
  imports: [
    CurrencyArsPipe,
    DatePipe,
    FormsModule,
    ButtonModule,
    CardModule,
    TableModule,
    TagModule,
    CalendarModule,
    DropdownModule,
    DialogModule,
    InputTextModule,
    InputTextareaModule,
    SkeletonModule,
    TooltipModule,
    ErrorStateComponent,
    FfBackTopFabComponent,
  ],
  templateUrl: './collector-payments.component.html',
})
export class CollectorPaymentsComponent implements OnInit {
  private readonly paymentsService = inject(PaymentsService);
  private readonly header = inject(HeaderService);
  private readonly dateSvc = inject(DateService);
  private readonly messages = inject(MessageService);

  payments: Payment[] = [];
  loading = true;
  error: AppError | null = null;
  filterStatus: PaymentStatus | null = null;
  /** Día seleccionado para filtrar por fecha del cobro (null = sin filtro). */
  filterDate: Date | null = null;
  searchTerm = '';

  /** Pre-carga que el cobrador está por anular (#204); null = diálogo cerrado. */
  cancelTarget: Payment | null = null;
  /** Motivo opcional de la anulación. */
  cancelReason = '';
  cancelling = false;

  /** Hoy, como tope del calendario: no hay cobros con fecha futura. */
  readonly today: Date = this.dateSvc.startOfToday();

  readonly STATUS_OPTIONS = [
    { label: 'Pendiente', value: 'PENDING' as PaymentStatus },
    { label: 'Aprobado', value: 'APPROVED' as PaymentStatus },
    { label: 'Rechazado', value: 'REJECTED' as PaymentStatus },
  ];

  /**
   * Devuelve la lista de pagos filtrada por estado, texto libre y fecha. Los tres
   * filtros se combinan (AND): un pago debe cumplir todos los que estén activos.
   */
  get filteredPayments(): Payment[] {
    const query = this.searchTerm.trim().toLowerCase();
    const dateIso = this.filterDate ? this.dateSvc.toLocalIso(this.filterDate) : null;
    return this.payments.filter((p) => {
      const matchesStatus = !this.filterStatus || p.status === this.filterStatus;
      const matchesSearch = !query || this.paymentMatchesSearch(p, query);
      const matchesDate = !dateIso || this.dateSvc.toLocalIso(new Date(p.createdAt)) === dateIso;
      return matchesStatus && matchesSearch && matchesDate;
    });
  }

  /** True si hay algún filtro activo (para el mensaje de lista vacía). */
  get hasActiveFilters(): boolean {
    return !!this.searchTerm.trim() || !!this.filterStatus || !!this.filterDate;
  }

  ngOnInit(): void {
    this.header.set([{ label: 'Mis cobros' }]);
    this.load();
  }

  /**
   * Devuelve la severidad del estado de un pago.
   * @param status
   * @returns
   */
  statusSeverity(status: PaymentStatus): 'success' | 'warning' | 'danger' | 'secondary' {
    const map: Record<PaymentStatus, 'success' | 'warning' | 'danger' | 'secondary'> = {
      PENDING: 'warning',
      APPROVED: 'success',
      REJECTED: 'danger',
    };
    return map[status];
  }

  /**
   * Devuelve la etiqueta del estado de un pago.
   * @param status
   * @returns
   */
  statusLabel(status: PaymentStatus): string {
    const map: Record<PaymentStatus, string> = {
      PENDING: 'Pendiente',
      APPROVED: 'Aprobado',
      REJECTED: 'Rechazado',
    };
    return map[status];
  }

  /**
   * Etiqueta del estado de un cobro: "Anulado" si lo anuló el propio cobrador (#204).
   */
  paymentStatusLabel(p: Payment): string {
    return isCancelledByCollector(p) ? 'Anulado' : this.statusLabel(p.status);
  }

  /** Severidad del tag de estado; una anulación no es un rechazo (#204). */
  paymentStatusSeverity(p: Payment): 'success' | 'warning' | 'danger' | 'secondary' {
    return isCancelledByCollector(p) ? 'secondary' : this.statusSeverity(p.status);
  }

  /** Abre la confirmación para anular una pre-carga pendiente (#204). */
  openCancel(p: Payment): void {
    this.cancelTarget = p;
    this.cancelReason = '';
  }

  /** Cierra la confirmación sin anular. */
  closeCancel(): void {
    if (this.cancelling) return;
    this.cancelTarget = null;
  }

  /**
   * Anula la pre-carga y recarga la lista. Si el admin ya la resolvió, el back
   * responde 409: se muestra el motivo y la lista recargada trae el estado real.
   */
  confirmCancel(): void {
    const target = this.cancelTarget;
    if (!target || this.cancelling) return;
    this.cancelling = true;
    this.paymentsService.cancel(target.id, this.cancelReason).subscribe({
      next: () => {
        this.messages.add({
          severity: 'success',
          summary: 'Cobro anulado',
          detail: 'Podés volver a cargarlo con el monto correcto desde Cobrar.',
        });
        this.finishCancel();
      },
      error: (err: AppError) => {
        this.messages.add({
          severity: 'error',
          summary: 'No se pudo anular',
          detail: err.message,
        });
        this.finishCancel();
      },
    });
  }

  /** Cierra el diálogo y recarga la lista: con éxito o error, trae el estado real (#204). */
  private finishCancel(): void {
    this.cancelling = false;
    this.cancelTarget = null;
    this.load();
  }

  /**
   * Refresca la lista de pagos volviendo a cargar los datos desde el servidor. Esta función se puede llamar, por ejemplo, después de aprobar o rechazar un pago para asegurarse de que la lista muestre la información más actualizada.
   */
  refresh(): void {
    this.load();
  }

  /**
   * Limpia el texto de búsqueda para volver a mostrar los cobros del estado seleccionado.
   */
  clearSearch(): void {
    this.searchTerm = '';
  }

  /**
   * Indica si un cobro coincide con el texto ingresado por el usuario.
   */
  private paymentMatchesSearch(payment: Payment, query: string): boolean {
    const values = [
      payment.customerName,
      payment.customerDni,
      `cuota ${payment.installmentNumber}`,
      String(payment.installmentNumber),
      String(payment.amountReceived),
      this.statusLabel(payment.status),
      this.paymentMethodLabel(payment.paymentMethod),
      payment.createdAt,
    ];

    return values.some((value) => value.toLowerCase().includes(query));
  }

  /**
   * Devuelve la etiqueta del método de pago de un cobro.
   */
  paymentMethodLabel(method: Payment['paymentMethod']): string {
    return PAYMENT_METHOD_LABELS[method];
  }

  /**
   * Carga la lista de pagos desde el servidor utilizando el servicio `PaymentsService`. Actualiza las propiedades `payments`, `loading` y `error` según corresponda para reflejar el estado de la carga. En caso de éxito, se asignan los datos recibidos a la propiedad `payments` y se establece `loading` en false. En caso de error, se asigna el error a la propiedad `error` y también se establece `loading` en false para indicar que la carga ha finalizado, aunque con un error.
   */
  private load(): void {
    this.loading = true;
    this.error = null;
    this.paymentsService.list().subscribe({
      next: (data) => {
        this.payments = data;
        this.loading = false;
      },
      error: (err: AppError) => {
        this.error = err;
        this.loading = false;
      },
    });
  }
}
