import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { CurrencyArsPipe } from '../../../../core/pipes/currency-ars.pipe';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { AppError } from '../../../../core/models/app-error';
import { UserRoleEnum } from '../../../../core/models/types/user-role';
import { HeaderService } from '../../../../core/services/header.service';
import { EmptyStateComponent } from '../../../../shared/states/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../../shared/states/error-state/error-state.component';
import { LoadingStateComponent } from '../../../../shared/states/loading-state/loading-state.component';
import { Credit, CreditListFilters, CreditStatus, CreditType } from '../../models/credit.model';
import { CreditsService } from '../credits.service';
import { AppRoutes } from '../../../../shared/models/enums/routes.enum';
import { FfBackTopFabComponent } from '../../../../shared/components/back-top-fab/ff-back-top-fab.component';
import { ListUrlFilters, UrlFilterParams } from '../../../../shared/utils/list-url-filters.util';

@Component({
  selector: 'app-credits-list',
  imports: [
    CurrencyArsPipe,
    CommonModule,
    FormsModule,
    TableModule,
    TagModule,
    ButtonModule,
    DropdownModule,
    InputTextModule,
    SkeletonModule,
    LoadingStateComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    FfBackTopFabComponent,
  ],
  templateUrl: './credits-list.component.html',
  styleUrl: './credits-list.component.scss',
})
export class CreditsListComponent implements OnInit {
  private readonly creditsService = inject(CreditsService);
  private readonly auth = inject(AuthServiceBase);
  private readonly router = inject(Router);
  private readonly header = inject(HeaderService);

  credits: Credit[] = [];
  filteredCredits: Credit[] = [];
  loading = false;
  error: AppError | null = null;

  searchTerm = '';
  selectedStatus: CreditStatus | null = null;
  selectedType: CreditType | null = null;

  readonly statusOptions: { label: string; value: CreditStatus | null }[] = [
    { label: 'Todos', value: null },
    { label: 'Pendiente de aprobación', value: 'PENDING_APPROVAL' },
    { label: 'Activo', value: 'ACTIVE' },
    { label: 'Liquidado', value: 'SETTLED' },
    { label: 'Rechazado', value: 'REJECTED' },
    { label: 'Aprobación vencida', value: 'EXPIRED' },
    { label: 'Refinanciado', value: 'REFINANCED' },
    { label: 'Castigado', value: 'WRITTEN_OFF' },
  ];

  readonly typeOptions: { label: string; value: CreditType }[] = [
    { label: 'Venta', value: 'SALE' },
    { label: 'Préstamo', value: 'LOAN' },
  ];

  get canCreate(): boolean {
    return this.auth.hasAnyRole([
      UserRoleEnum.ADMIN,
      UserRoleEnum.SELLER,
      UserRoleEnum.SELLER_COLLECTOR,
    ]);
  }

  /** Búsqueda y filtros en la URL, para volver del detalle sin perderlos (#200). */
  private readonly urlFilters = new ListUrlFilters();

  ngOnInit(): void {
    this.header.set([{ label: 'Operaciones' }]);
    this.restoreFiltersFromUrl();
    this.load();
  }

  /** Cambio de estado o tipo: guarda los filtros en la URL y recarga del back. */
  applyFilters(): void {
    this.urlFilters.write(this.filterParams());
    this.load();
  }

  /**
   * Cambio en la búsqueda: filtra en el acto (es local) y actualiza la URL
   * después de la última tecla (debounce del helper), no en cada una.
   */
  onSearchChange(): void {
    this.applyClientFilters();
    this.urlFilters.writeDebounced(this.filterParams());
  }

  /** Filtros tal como se guardan en la URL. */
  private filterParams(): UrlFilterParams {
    return { q: this.searchTerm, status: this.selectedStatus, type: this.selectedType };
  }

  /** Restaura búsqueda y filtros desde la URL; ignora valores desconocidos. */
  private restoreFiltersFromUrl(): void {
    this.searchTerm = this.urlFilters.text('q');
    this.selectedStatus = this.urlFilters.option('status', this.statusOptions);
    this.selectedType = this.urlFilters.option('type', this.typeOptions);
  }

  private applyClientFilters(): void {
    const term = this.searchTerm.trim().toLowerCase();
    if (!term) {
      this.filteredCredits = this.credits;
      return;
    }
    this.filteredCredits = this.credits.filter(
      (c) =>
        c.customerName.toLowerCase().includes(term) || c.customerDni.toLowerCase().includes(term),
    );
  }

  /**
   * Navega hacia la página de creación de una nueva operación.
   */
  navigateToCreate(): void {
    this.router.navigate([AppRoutes.SELLER_OPERATIONS]);
  }

  /**
   * Navega hacia la página de detalle de una operación.
   * @param id
   */
  navigateToDetail(id: string): void {
    this.router.navigate(['/seller/operations', id]);
  }

  /**
   * Obtiene la etiqueta legible para un estado de crédito.
   * @param status
   * @returns
   */
  statusLabel(status: CreditStatus): string {
    const map: Record<CreditStatus, string> = {
      PENDING_APPROVAL: 'Pendiente de aprobación',
      ACTIVE: 'Activo',
      SETTLED: 'Liquidado',
      REJECTED: 'Rechazado',
      EXPIRED: 'Aprobación vencida',
      REFINANCED: 'Refinanciado',
      WRITTEN_OFF: 'Castigado',
    };
    return map[status];
  }

  /**
   * Obtiene la severidad para un estado de crédito.
   * @param status
   * @returns
   */
  statusSeverity(
    status: CreditStatus,
  ): 'success' | 'info' | 'warning' | 'danger' | 'secondary' | 'contrast' {
    const map: Record<
      CreditStatus,
      'success' | 'info' | 'warning' | 'danger' | 'secondary' | 'contrast'
    > = {
      PENDING_APPROVAL: 'warning',
      ACTIVE: 'success',
      SETTLED: 'secondary',
      REJECTED: 'danger',
      EXPIRED: 'danger',
      REFINANCED: 'contrast',
      WRITTEN_OFF: 'danger',
    };
    return map[status];
  }

  /**
   * Obtiene la etiqueta legible para una frecuencia de pago.
   * @param frequency
   * @returns
   */
  frequencyLabel(frequency: string | null | undefined): string {
    if (!frequency) return '';
    const map: Record<string, string> = {
      WEEKLY: 'semanal',
      BIWEEKLY: 'quincenal',
      MONTHLY: 'mensual',
    };
    return map[frequency] ?? frequency.toLowerCase();
  }

  private load(): void {
    const filters: CreditListFilters = {};
    if (this.selectedStatus) filters.status = this.selectedStatus;
    if (this.selectedType) filters.type = this.selectedType;

    this.loading = true;
    this.error = null;
    this.creditsService.list(filters).subscribe({
      next: (data) => {
        this.credits = data;
        this.loading = false;
        this.applyClientFilters();
      },
      error: (err: AppError) => {
        this.error = err;
        this.loading = false;
      },
    });
  }
}
