import { escapeHtml } from '../../../../shared/utils/escape-html.util';
import { CommonModule, Location } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DedupMessageService } from '../../../../core/services/dedup-message.service';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { SkeletonModule } from 'primeng/skeleton';
import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { AppError } from '../../../../core/models/app-error';
import { UserRoleEnum } from '../../../../core/models/types/user-role';
import { HeaderService } from '../../../../core/services/header.service';
import { BackButtonComponent } from '../../../../shared/components/back-button/back-button.component';
import { ErrorStateComponent } from '../../../../shared/states/error-state/error-state.component';
import { LoadingStateComponent } from '../../../../shared/states/loading-state/loading-state.component';
import { Credit } from '../../models/credit.model';
import { CustomerDetail } from '../../models/customer.model';
import { CreditsService } from '../../operations/credits.service';
import { CustomersService } from '../customers.service';
import { ClientCreditsHistoryPanelComponent } from './client-credits-history-panel/client-credits-history-panel.component';
import { ClientEditFormComponent } from './client-edit-form/client-edit-form.component';
import { ClientPortalPanelComponent } from './client-portal-panel/client-portal-panel.component';

@Component({
  selector: 'app-client-detail',
  providers: [{ provide: MessageService, useClass: DedupMessageService }, ConfirmationService],
  imports: [
    CommonModule,
    ButtonModule,
    TagModule,
    ToastModule,
    ConfirmDialogModule,
    SkeletonModule,
    LoadingStateComponent,
    ErrorStateComponent,
    ClientEditFormComponent,
    ClientCreditsHistoryPanelComponent,
    ClientPortalPanelComponent,
    BackButtonComponent,
  ],
  templateUrl: './client-detail.component.html',
})
export class ClientDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly customersService = inject(CustomersService);
  private readonly creditsService = inject(CreditsService);
  private readonly auth = inject(AuthServiceBase);
  private readonly location = inject(Location);
  private readonly header = inject(HeaderService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);

  customer: CustomerDetail | null = null;
  credits: Credit[] = [];
  loading = false;
  loadingCredits = false;
  error: AppError | null = null;

  showEditForm = false;
  /** True mientras se recarga el cliente después de guardar o de un cambio de estado. */
  reloading = false;
  /** True si se guardó una edición y todavía no llegó el cliente actualizado. */
  private customerStale = false;

  /**
   * Indica si el usuario actual tiene rol de ADMIN, lo que habilita ciertas acciones en la interfaz.
   */
  get isAdmin(): boolean {
    return this.auth.hasRole(UserRoleEnum.ADMIN);
  }

  /**
   * Indica si el usuario puede editar los datos del cliente (Admin, vendedor o mixto).
   */
  get canEditCustomer(): boolean {
    return this.auth.hasAnyRole([
      UserRoleEnum.ADMIN,
      UserRoleEnum.SELLER,
      UserRoleEnum.SELLER_COLLECTOR,
    ]);
  }

  /**
   * Obtiene el ID del cliente desde la ruta activa.
   */
  private get customerId(): string {
    return this.route.snapshot.paramMap.get('id')!;
  }

  /**
   * Calcula la ruta base de clientes según el módulo actual (admin/seller).
   */
  private get clientsBaseRoute(): string {
    const root = this.router.url.startsWith('/admin') ? '/admin' : '/seller';
    return `${root}/clients`;
  }

  /**
   * Indica si el usuario puede gestionar el acceso del cliente al portal (#239).
   * @returns {boolean} verdadero para administradores, vendedores y cobradores
   */
  get canManagePortal(): boolean {
    return this.auth.hasAnyRole([
      UserRoleEnum.ADMIN,
      UserRoleEnum.SELLER,
      UserRoleEnum.COLLECTOR,
      UserRoleEnum.SELLER_COLLECTOR,
    ]);
  }

  ngOnInit(): void {
    this.header.set([{ label: 'Clientes', route: this.clientsBaseRoute }, { label: 'Detalle' }]);
    this.load();
  }

  /**
   * Navega de vuelta a la lista de clientes.
   */
  goBack(): void {
    this.location.back();
  }

  /**
   * Carga los detalles del cliente y actualiza el encabezado con su nombre.
   */
  private load(): void {
    this.loading = true;
    this.error = null;
    this.customersService.getById(this.customerId).subscribe({
      next: (data) => {
        this.showCustomer(data);
        this.loadCredits(data.id);
        this.loading = false;
      },
      error: (err: AppError) => {
        this.error = err;
        this.loading = false;
      },
    });
  }

  /**
   * Refresca los datos del cliente tras acciones que modifican su estado.
   * Si falla, se conserva el cliente que ya estaba en pantalla y se avisa.
   * @param {Function} onLoaded - acción a ejecutar cuando llega el cliente actualizado
   */
  refresh(onLoaded?: () => void): void {
    this.reloading = true;
    this.customersService.getById(this.customerId).subscribe({
      next: (data) => {
        this.reloading = false;
        this.customerStale = false;
        this.showCustomer(data);
        this.loadCredits(data.id);
        onLoaded?.();
      },
      error: () => {
        this.reloading = false;
        this.messageService.add({
          severity: 'warn',
          summary: 'No se pudo recargar',
          detail: 'La pantalla puede mostrar datos del cliente desactualizados.',
        });
      },
    });
  }

  /**
   * Muestra el cliente en pantalla y actualiza el encabezado con su nombre.
   * @param {CustomerDetail} customer - cliente a mostrar
   */
  private showCustomer(customer: CustomerDetail): void {
    this.customer = customer;
    this.header.set([
      { label: 'Clientes', route: this.clientsBaseRoute },
      { label: customer.fullName },
    ]);
  }

  /**
   * Carga el historial de créditos del cliente para el panel derecho.
   * Excluye los créditos REJECTED: no deben aparecer ni sumar en la ficha (#47).
   * @param customerId ID interno del cliente.
   */
  private loadCredits(customerId: string): void {
    this.loadingCredits = true;
    this.creditsService.list({ customerId }).subscribe({
      next: (credits) => {
        this.credits = credits.filter((c) => c.status !== 'REJECTED');
        this.loadingCredits = false;
      },
      error: () => {
        this.credits = [];
        this.loadingCredits = false;
      },
    });
  }

  /**
   * Activa el formulario de edición del cliente. Si los datos en pantalla quedaron
   * viejos tras guardar, primero los recarga para no pisar lo ya guardado.
   */
  enterEditMode(): void {
    if (!this.customer || this.reloading) return;
    if (this.customerStale) {
      this.refresh(() => (this.showEditForm = true));
      return;
    }
    this.showEditForm = true;
  }

  /**
   * Oculta el formulario, muestra los datos guardados y recarga el cliente.
   * La respuesta del guardado es parcial: solo se toman los datos editables y el
   * estado; el cobrador, el portal y la fecha de alta se conservan.
   * @param {CustomerDetail} saved - respuesta del guardado
   */
  onEditUpdated(saved: CustomerDetail): void {
    this.showEditForm = false;
    this.customerStale = true;
    if (this.customer) {
      const fields = ['fullName', 'dni', 'phone', 'email', 'address', 'status'] as const;
      // Un campo ausente (oculto por rol) no borra el valor actual; null sí lo borra.
      const changes = Object.fromEntries(
        fields.filter((f) => saved[f] !== undefined).map((f) => [f, saved[f]]),
      );
      this.showCustomer({ ...this.customer, ...changes });
    }
    this.refresh();
  }

  /**
   * Oculta el formulario de edición sin guardar cambios.
   */
  onEditCancelled(): void {
    this.showEditForm = false;
  }

  /**
   * Navega al detalle de operación/crédito desde la tabla de historial.
   * @param creditId ID del crédito a visualizar.
   */
  openCreditDetail(creditId: string): void {
    this.router.navigate([this.clientsBaseRoute.replace('/clients', '/operations'), creditId]);
  }

  /**
   * Confirma la desactivación del cliente mediante diálogo.
   */
  confirmDeactivate(): void {
    this.confirmationService.confirm({
      header: 'Desactivar cliente',
      message: `¿Desactivar a <strong>${escapeHtml(this.customer?.fullName)}</strong>? El cliente no puede tener créditos activos o pendientes de aprobación.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Desactivar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger h-11 px-5 rounded-xl',
      rejectButtonStyleClass: 'p-button-outlined p-button-secondary h-11 px-5 rounded-xl',
      accept: () =>
        this.customersService.deactivate(this.customerId).subscribe({
          next: () => {
            this.messageService.add({
              severity: 'success',
              summary: 'Cliente desactivado',
              detail: '',
            });
            this.refresh();
          },
          error: (err: AppError) => this.handleActionError(err),
        }),
    });
  }

  /**
   * Confirma la activación del cliente mediante diálogo.
   */
  confirmActivate(): void {
    this.confirmationService.confirm({
      header: 'Activar cliente',
      message: `¿Activar a <strong>${escapeHtml(this.customer?.fullName)}</strong>?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Activar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-primary h-11 px-5 rounded-xl',
      rejectButtonStyleClass: 'p-button-outlined p-button-secondary h-11 px-5 rounded-xl',
      accept: () =>
        this.customersService.activate(this.customerId).subscribe({
          next: () => {
            this.messageService.add({
              severity: 'success',
              summary: 'Cliente activado',
              detail: '',
            });
            this.refresh();
          },
          error: (err: AppError) => this.handleActionError(err),
        }),
    });
  }

  /**
   * Maneja errores de acciones mostrando toast con severidad según el status HTTP.
   * @param err Error de la aplicación.
   */
  private handleActionError(err: AppError): void {
    this.messageService.add({
      severity: err.status === 409 ? 'warn' : 'error',
      summary: err.status === 409 ? 'Conflicto' : 'Error',
      detail: err.message,
    });
  }
}
