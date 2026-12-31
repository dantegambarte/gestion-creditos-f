import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { TooltipModule } from 'primeng/tooltip';
import { AuthServiceBase } from '../../../../../core/auth/auth-service.base';
import { AppError } from '../../../../../core/models/app-error';
import { UserRoleEnum } from '../../../../../core/models/types/user-role';
import { UsersService } from '../../../../admin/users/users.service';
import { CustomerDetail, CustomerUpdatePayload } from '../../../models/customer.model';
import { CustomersService } from '../../customers.service';

@Component({
  selector: 'app-client-edit-form',
  imports: [ReactiveFormsModule, ButtonModule, DropdownModule, InputTextModule, TooltipModule],
  templateUrl: './client-edit-form.component.html',
})
export class ClientEditFormComponent implements OnInit {
  @Input() customer!: CustomerDetail;
  /** Emite al guardar (respuesta parcial del backend) para que el padre recargue el cliente. */
  @Output() updated = new EventEmitter<CustomerDetail>();
  /** Emite cuando el usuario cancela sin guardar. */
  @Output() cancelled = new EventEmitter<void>();

  editForm!: FormGroup;
  saving = false;
  collectorOptions: { label: string; value: string }[] = [];
  collectorsLoading = false;

  private readonly customersService = inject(CustomersService);
  private readonly usersService = inject(UsersService);
  private readonly msg = inject(MessageService);
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthServiceBase);

  /**
   * Solo el Admin asigna el cobrador (el listado de cobradores es exclusivo de Admin).
   */
  get canAssignCollector(): boolean {
    return this.auth.hasRole(UserRoleEnum.ADMIN);
  }

  /**
   * True si la API devolvió la dirección; si no vino, no se muestra ni se envía
   * para no borrar un dato que el usuario nunca vio.
   */
  get hasAddress(): boolean {
    return this.customer.address !== undefined;
  }

  /**
   * Arma el formulario y, solo para Admin, carga los cobradores.
   */
  ngOnInit(): void {
    this.buildForm();
    if (this.canAssignCollector) this.loadCollectors();
  }

  /** Verifica si un campo del formulario tiene errores visibles. */
  isInvalid(field: string): boolean {
    const c = this.editForm.get(field);
    return !!(c && c.invalid && (c.dirty || c.touched));
  }

  /** True si el DNI del formulario difiere del actual del cliente. */
  get dniChanged(): boolean {
    const c = this.editForm?.get('dni');
    return !!c && c.value !== this.customer.dni;
  }

  /**
   * True si hay que avisar que el cambio de DNI afecta el acceso al portal:
   * el cliente tiene portal habilitado y el DNI se está modificando.
   */
  get showPortalDniWarning(): boolean {
    return this.customer.portalEnabled && this.dniChanged;
  }

  /**
   * Devuelve el mensaje de error para un campo del formulario.
   * @param field Nombre del control.
   */
  getError(field: string): string {
    const c = this.editForm.get(field);
    if (!c?.errors) return '';
    if (c.errors['serverError']) return c.errors['serverError'];
    if (c.errors['required']) return 'Este campo es requerido.';
    if (c.errors['minlength']) return `Mínimo ${c.errors['minlength'].requiredLength} caracteres.`;
    if (c.errors['maxlength']) return `Máximo ${c.errors['maxlength'].requiredLength} caracteres.`;
    if (c.errors['email']) return 'Formato de email inválido.';
    if (c.errors['pattern']) return 'El DNI solo puede contener números.';
    return 'Campo inválido.';
  }

  /**
   * Envía el formulario y avisa al padre que se guardó.
   * Los campos opcionales vaciados se envían como '' (el backend usa COALESCE y
   * solo ignora null/undefined) y el cobrador desasignado como null (solo Admin).
   */
  onSubmit(): void {
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    this.saving = true;
    const raw = this.editForm.getRawValue();
    const payload: CustomerUpdatePayload = {
      fullName: raw.fullName,
      ...(this.hasAddress ? { address: raw.address ?? '' } : {}),
      phone: raw.phone ?? '',
      email: raw.email ?? '',
      ...(this.canAssignCollector ? { assignedCollectorId: raw.assignedCollectorId || null } : {}),
      // Solo se envía el DNI si cambió (evita writes y validaciones innecesarias).
      ...(raw.dni !== this.customer.dni ? { dni: raw.dni } : {}),
    };

    this.customersService.update(this.customer.id, payload).subscribe({
      next: (result) => {
        this.saving = false;
        this.msg.add({
          severity: 'success',
          summary: 'Éxito',
          detail: 'Cliente actualizado correctamente.',
        });
        this.updated.emit(result);
      },
      error: (err: AppError) => {
        this.saving = false;
        if (err.status === 404 && this.canAssignCollector) {
          this.editForm.get('assignedCollectorId')!.setErrors({ serverError: err.message });
          this.editForm.get('assignedCollectorId')!.markAsDirty();
        } else if (err.status === 409) {
          // En el update, el 409 es DNI duplicado: lo marcamos en el campo.
          this.editForm.get('dni')!.setErrors({ serverError: err.message });
          this.editForm.get('dni')!.markAsDirty();
          this.msg.add({
            severity: 'warn',
            summary: 'Conflicto',
            detail: err.message,
          });
        } else {
          this.msg.add({
            severity: 'error',
            summary: 'Error',
            detail: err.message,
          });
        }
      },
    });
  }

  /**
   * Construye el formulario reactivo con los datos actuales del cliente.
   */
  private buildForm(): void {
    this.editForm = this.fb.group({
      fullName: [
        this.customer.fullName,
        [Validators.required, Validators.minLength(3), Validators.maxLength(150)],
      ],
      // DNI editable por Admin, vendedor y mixto. Mismas reglas que el alta:
      // 7-9 dígitos numéricos.
      dni: [
        this.customer.dni,
        [
          Validators.required,
          Validators.minLength(7),
          Validators.maxLength(9),
          Validators.pattern(/^[0-9]+$/),
        ],
      ],
      address: [this.customer.address ?? '', [Validators.maxLength(255)]],
      phone: [this.customer.phone ?? ''],
      email: [this.customer.email ?? '', [Validators.email]],
      assignedCollectorId: [
        { value: this.customer.collectorId ?? '', disabled: this.collectorsLoading },
      ],
    });
  }

  private loadCollectors(): void {
    this.collectorsLoading = true;
    this.syncCollectorControlState();
    this.usersService.listCollectors().subscribe({
      next: (collectors) => {
        this.collectorOptions = collectors.map((c) => ({
          label: c.fullName,
          value: c.id,
        }));
        this.collectorsLoading = false;
        this.syncCollectorControlState();
      },
      error: () => {
        this.collectorsLoading = false;
        this.syncCollectorControlState();
      },
    });
  }

  /**
   * Sincroniza el estado habilitado del selector de cobrador con la carga de opciones.
   */
  private syncCollectorControlState(): void {
    const control = this.editForm.get('assignedCollectorId');

    if (!control) {
      return;
    }

    if (this.collectorsLoading) {
      control.disable({ emitEvent: false });
      return;
    }

    control.enable({ emitEvent: false });
  }
}
