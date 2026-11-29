import { CommonModule, CurrencyPipe, DatePipe, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SkeletonModule } from 'primeng/skeleton';
import { AccountSummary, UpcomingInstallment } from '../models/portal.models';
import { PortalAuthService } from '../auth/portal-auth.service';
import { PortalService } from '../portal.service';

@Component({
  selector: 'app-portal-dashboard',
  imports: [CommonModule, CurrencyPipe, DatePipe, RouterLink, SkeletonModule],
  templateUrl: './portal-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalDashboardComponent implements OnInit {
  private readonly portalService = inject(PortalService);
  private readonly authService = inject(PortalAuthService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  summary: AccountSummary | null = null;
  loading = true;
  error = '';

  get firstName(): string {
    const name = this.authService.snapshot?.fullName ?? '';
    return name.split(' ')[0] ?? name;
  }

  /**
   * Cuotas vencidas dentro de los próximos vencimientos, con la regla derivada del backend:
   * estado OVERDUE o vencimiento ya pasado con saldo, aunque el estado guardado sea PENDING (#138).
   */
  get overdueInstallments() {
    return (this.summary?.upcomingInstallments ?? []).filter((i) => this.isOverdue(i));
  }

  /**
   * Cuotas no vencidas (vencimiento hoy o futuro) dentro de los próximos 30 días.
   */
  get pendingInstallments() {
    return (this.summary?.upcomingInstallments ?? []).filter((i) => !this.isOverdue(i));
  }

  /**
   * Indica si una cuota está vencida: estado OVERDUE o fecha de vencimiento pasada con saldo
   * pendiente, igual que el vencido derivado del backend (#138).
   * @param inst - cuota próxima
   */
  isOverdue(inst: UpcomingInstallment): boolean {
    if (inst.status === 'OVERDUE') return true;
    const days = this.daysUntil(inst.dueDate);
    return days != null && days < 0 && this.remainingOf(inst) > 0;
  }

  /**
   * Próxima cuota a pagar: la de vencimiento más antiguo entre vencidas y
   * pendientes, así una cuota OVERDUE nunca queda oculta (#55).
   */
  get nextPendingInstallment(): UpcomingInstallment | null {
    const all = [...(this.summary?.upcomingInstallments ?? [])];
    all.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return all[0] ?? null;
  }

  /**
   * Porcentaje de progreso global de pago sobre el total de cuotas.
   */
  get progressPercent(): number {
    const total = this.summary?.totalInstallmentsCount ?? 0;
    if (!total) return 0;
    return Math.round((this.summary!.paidCount / total) * 100);
  }

  /**
   * Total en pesos que falta pagar de las cuotas pendientes (no vencidas) próximas
   * a vencer: suma saldos, igual que las tarjetas de la lista (#131).
   */
  get pendingUpcomingTotal(): number {
    return this.pendingInstallments.reduce((sum, i) => sum + this.remainingOf(i), 0);
  }

  /**
   * Saldo pendiente de una cuota: importe menos lo ya pagado, nunca negativo (#131).
   * @param inst - cuota próxima
   */
  remainingOf(inst: UpcomingInstallment): number {
    return Math.max(inst.amountDue - inst.amountPaid, 0);
  }

  /**
   * Calcula la cantidad de días restantes hasta una fecha dada.
   * Devuelve null si la fecha es nula, o negativo si ya venció.
   * @param dateStr
   * @returns
   */
  daysUntil(dateStr: string | null): number | null {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
    const due = new Date(y, m - 1, d); // medianoche local de la fecha de vencimiento
    const today = new Date();
    today.setHours(0, 0, 0, 0); // medianoche local de hoy
    return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }

  /**
   * Devuelve la etiqueta del tipo de crédito para mostrar en la lista de próximos vencimientos.
   * @param inst
   * @returns
   */
  upcomingTypeLabel(inst: UpcomingInstallment): string {
    return inst.creditType === 'SALE' ? 'VENTA' : 'PRÉSTAMO';
  }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.portalService
      .getAccountSummary()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.summary = data;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.loading = false;
          this.error = err?.message ?? 'Error al cargar el resumen.';
          this.cdr.markForCheck();
        },
      });
  }
}
