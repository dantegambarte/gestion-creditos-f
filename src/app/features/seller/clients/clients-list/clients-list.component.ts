import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { HeaderService } from '../../../../core/services/header.service';
import { CustomersService } from '../customers.service';
import { Customer, CustomerListFilters, CustomerStatus } from '../../models/customer.model';
import { LoadingStateComponent } from '../../../../shared/states/loading-state/loading-state.component';
import { ErrorStateComponent } from '../../../../shared/states/error-state/error-state.component';
import { EmptyStateComponent } from '../../../../shared/states/empty-state/empty-state.component';
import { AppError } from '../../../../core/models/app-error';
import { UserRoleEnum } from '../../../../core/models/types/user-role';
import { AppRoutes } from '../../../../shared/models/enums/routes.enum';
import { FfBackTopFabComponent } from '../../../../shared/components/back-top-fab/ff-back-top-fab.component';
import { UsersService } from '../../../admin/users/users.service';
import { ListUrlFilters } from '../../../../shared/utils/list-url-filters.util';
import { buildWhatsAppUrl } from '../../../../shared/utils/whatsapp-link.util';

@Component({
  selector: 'app-clients-list',
  imports: [
    CommonModule,
    FormsModule,
    TableModule,
    TagModule,
    ButtonModule,
    DropdownModule,
    InputTextModule,
    SkeletonModule,
    TooltipModule,
    LoadingStateComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    FfBackTopFabComponent,
  ],
  templateUrl: './clients-list.component.html',
  styleUrl: './clients-list.component.scss',
})
export class ClientsListComponent implements OnInit, OnDestroy {
  private readonly customersService = inject(CustomersService);
  private readonly usersService = inject(UsersService);
  private readonly auth = inject(AuthServiceBase);
  private readonly router = inject(Router);
  /** Búsqueda y filtros en la URL, para volver del detalle sin perderlos (#198). */
  private readonly urlFilters = new ListUrlFilters();
  private readonly header = inject(HeaderService);

  customers: Customer[] = [];
  loading = false;
  error: AppError | null = null;

  searchTerm = '';
  selectedStatus: CustomerStatus | null = null;
  selectedCollectorId: string | null = null;
  collectorOptions: { label: string; value: string }[] = [];

  readonly statusOptions: { label: string; value: CustomerStatus }[] = [
    { label: 'Activo', value: 'ACTIVE' },
    { label: 'Inactivo', value: 'INACTIVE' },
  ];

  /**
   * Verifica si el usuario tiene permisos para crear nuevos clientes.
   * @returns {boolean} - Verdadero si el usuario puede crear clientes, falso en caso contrario.
   */
  get canCreate(): boolean {
    return this.auth.hasAnyRole([
      UserRoleEnum.ADMIN,
      UserRoleEnum.SELLER,
      UserRoleEnum.SELLER_COLLECTOR,
    ]);
  }

  /**
   * Verifica si el usuario tiene permisos para filtrar clientes por cobrador asignado.
   * @returns {boolean} - Verdadero si el usuario puede filtrar por cobrador, falso en caso contrario.
   */
  get canFilterByCollector(): boolean {
    return this.auth.hasAnyRole([UserRoleEnum.ADMIN]);
  }

  private readonly searchSubject = new Subject<string>();
  private sub?: Subscription;

  ngOnInit(): void {
    this.header.set([{ label: 'Clientes' }]);
    this.restoreFiltersFromUrl();
    this.loadCustomers();
    if (this.canFilterByCollector) this.loadCollectors();

    this.sub = this.searchSubject.pipe(debounceTime(300), distinctUntilChanged()).subscribe(() => {
      this.syncFiltersToUrl();
      this.loadCustomers();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  /**
   * Maneja el cambio en el campo de búsqueda.
   * @param value
   */
  onSearchChange(value: string): void {
    this.searchSubject.next(value);
  }

  /**
   * Aplica los filtros seleccionados y recarga la lista de clientes.
   */
  applyFilters(): void {
    this.syncFiltersToUrl();
    this.loadCustomers();
  }

  /** Guarda búsqueda y filtros en la URL. La búsqueda ya llega con debounce. */
  private syncFiltersToUrl(): void {
    this.urlFilters.write({
      q: this.searchTerm,
      status: this.selectedStatus,
      collector: this.selectedCollectorId,
    });
  }

  /**
   * Restaura búsqueda y filtros desde la URL; ignora un estado desconocido y el
   * cobrador si el usuario no puede filtrar por cobrador (URL armada a mano).
   */
  private restoreFiltersFromUrl(): void {
    this.searchTerm = this.urlFilters.text('q');
    this.selectedStatus = this.urlFilters.option('status', this.statusOptions);
    this.selectedCollectorId = this.canFilterByCollector ? this.urlFilters.raw('collector') : null;
  }

  /**
   * Navega a la vista de detalle de un cliente.
   * @param id - El ID del cliente.
   */
  navigateToDetail(id: string): void {
    this.router.navigate(['/seller', AppRoutes.CLIENTS, id]);
  }

  /**
   * Abre WhatsApp con el número normalizado del cliente y un saludo pre-cargado.
   * @param {Customer} customer - cliente a contactar; sin teléfono no hace nada
   */
  openWhatsApp(customer: Customer): void {
    if (!customer.phone) return;
    window.open(
      buildWhatsAppUrl(customer.phone, customer.fullName),
      '_blank',
      'noopener,noreferrer',
    );
  }

  /**
   * Navega a la vista de creación de un nuevo cliente.
   */
  navigateToCreate(): void {
    this.router.navigate(['/seller', AppRoutes.CLIENTS, 'new']);
  }

  /**
   * Carga la lista de clientes aplicando los filtros seleccionados. Maneja el estado de carga y errores.
   */
  private loadCustomers(): void {
    const filters: CustomerListFilters = {};
    if (this.selectedStatus) filters.status = this.selectedStatus;
    if (this.searchTerm.trim()) filters.search = this.searchTerm.trim();
    if (this.selectedCollectorId) filters.collectorId = this.selectedCollectorId;

    this.loading = true;
    this.error = null;
    this.customersService.list(filters).subscribe({
      next: (data) => {
        this.customers = data;
        this.loading = false;
      },
      error: (err: AppError) => {
        this.error = err;
        this.loading = false;
      },
    });
  }

  /** Carga cobradores activos para filtrar clientes por asignación. */
  private loadCollectors(): void {
    this.usersService.listCollectors().subscribe({
      next: (users) => {
        this.collectorOptions = users.map((user) => ({
          label: user.fullName,
          value: user.id,
        }));
      },
      error: () => {
        this.collectorOptions = [];
      },
    });
  }
}
