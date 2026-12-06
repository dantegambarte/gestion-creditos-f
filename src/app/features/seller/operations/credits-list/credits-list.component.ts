import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CurrencyArsPipe } from '../../../../core/pipes/currency-ars.pipe';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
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
export class CreditsListComponent implements OnInit, OnDestroy {
  private readonly creditsService = inject(CreditsService);
  private readonly auth = inject(AuthServiceBase);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly header = inject(HeaderService);

  credits: Credit[] = [];
  filteredCredits: Credit[] = [];
  loading = false;
  error: AppError | null = null;

  searchTerm = '';
  selectedStatus: CreditStatus | null = null;
  selectedType: CreditType | null = null;

  readonly statusOptions = [
    { label: 'Todos', value: null },
    { label: 'Pendiente de aprobación', value: 'PENDING_APPROVAL' },
    { label: 'Activo', value: 'ACTIVE' },
    { label: 'Liquidado', value: 'SETTLED' },
    { label: 'Rechazado', value: 'REJECTED' },
    { label: 'Aprobación vencida', value: 'EXPIRED' },
    { label: 'Refinanciado', value: 'REFINANCED' },
    { label: 'Castigado', value: 'WRITTEN_OFF' },
  ];

  readonly typeOptions = [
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

  /** Teclas de la búsqueda: la URL se sincroniza con debounce (#200). */
  private readonly searchSubject = new Subject<void>();
  private searchSub?: Subscription;

  ngOnInit(): void {
    this.header.set([{ label: 'Operaciones' }]);
    this.restoreFiltersFromUrl();
    this.load();
    this.searchSub = this.searchSubject
      .pipe(debounceTime(300))
      .subscribe(() => this.syncFiltersToUrl());
  }

  ngOnDestroy(): void {
    this.searchSub?.unsubscribe();
  }

  /** Cambio de estado o tipo: guarda los filtros en la URL y recarga del back. */
  applyFilters(): void {
    this.syncFiltersToUrl();
    this.load();
  }

  /**
   * Cambio en la búsqueda: filtra en el acto (es local) y actualiza la URL
   * 300 ms después de la última tecla, no en cada una.
   */
  onSearchChange(): void {
    this.applyClientFilters();
    this.searchSubject.next();
  }

  /**
   * Guarda búsqueda y filtros en la URL (#200) para que, al volver del detalle
   * del crédito con "atrás", el listado quede como estaba. replaceUrl evita
   * apilar una entrada de historial por cada cambio.
   */
  private syncFiltersToUrl(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.searchTerm.trim() || null,
        status: this.selectedStatus,
        type: this.selectedType,
      },
      replaceUrl: true,
    });
  }

  /** Restaura búsqueda y filtros desde la URL; ignora valores desconocidos. */
  private restoreFiltersFromUrl(): void {
    const params = this.route.snapshot.queryParamMap;
    const status = params.get('status');
    const type = params.get('type');
    this.searchTerm = params.get('q') ?? '';
    this.selectedStatus = this.statusOptions.some((o) => o.value !== null && o.value === status)
      ? (status as CreditStatus)
      : null;
    this.selectedType = this.typeOptions.some((o) => o.value === type)
      ? (type as CreditType)
      : null;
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
