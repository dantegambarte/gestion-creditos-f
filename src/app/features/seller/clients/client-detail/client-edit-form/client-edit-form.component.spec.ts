import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { ClientEditFormComponent } from './client-edit-form.component';
import { CustomersService } from '../../customers.service';
import { AuthServiceBase } from '../../../../../core/auth/auth-service.base';
import { UsersService } from '../../../../admin/users/users.service';
import { CustomerDetail } from '../../../models/customer.model';

describe('ClientEditFormComponent payload', () => {
  let component: ClientEditFormComponent;
  let customersSpy: jasmine.SpyObj<CustomersService>;

  beforeEach(() => {
    customersSpy = jasmine.createSpyObj<CustomersService>('CustomersService', ['update']);
    customersSpy.update.and.returnValue(of({} as CustomerDetail));
    const usersSpy = jasmine.createSpyObj<UsersService>('UsersService', ['listCollectors']);
    usersSpy.listCollectors.and.returnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        { provide: CustomersService, useValue: customersSpy },
        { provide: UsersService, useValue: usersSpy },
        { provide: AuthServiceBase, useValue: { hasRole: () => true } },
        MessageService,
      ],
    });
    component = TestBed.runInInjectionContext(() => new ClientEditFormComponent());
    component.customer = {
      id: 'c1',
      fullName: 'Juan Perez',
      dni: '12345678',
      address: 'Calle 1',
      phone: '3811234567',
      email: 'juan@mail.com',
      collectorId: 'col-1',
    } as unknown as CustomerDetail;
    component.ngOnInit();
  });

  it('sends empty values when optional fields are cleared', () => {
    component.editForm.patchValue({
      address: '',
      phone: '',
      email: '',
      assignedCollectorId: null,
    });
    component.onSubmit();
    const payload = customersSpy.update.calls.mostRecent().args[1];
    expect(payload.address).toBe('');
    expect(payload.phone).toBe('');
    expect(payload.email).toBe('');
    expect(payload.assignedCollectorId).toBeNull();
  });

  it('keeps sending filled values on a normal edit', () => {
    component.editForm.patchValue({ address: 'Calle 2' });
    component.onSubmit();
    const payload = customersSpy.update.calls.mostRecent().args[1];
    expect(payload.address).toBe('Calle 2');
    expect(payload.email).toBe('juan@mail.com');
  });
});

describe('ClientEditFormComponent por rol (#237)', () => {
  let customersSpy: jasmine.SpyObj<CustomersService>;
  let usersSpy: jasmine.SpyObj<UsersService>;
  let msg: MessageService;

  /**
   * Renderiza el formulario para un usuario admin o no admin.
   * @param {boolean} admin - si el usuario tiene rol ADMIN
   * @param {Partial<CustomerDetail>} overrides - cambios sobre el cliente base
   */
  function render(
    admin: boolean,
    overrides: Partial<CustomerDetail> = {},
  ): ComponentFixture<ClientEditFormComponent> {
    customersSpy = jasmine.createSpyObj<CustomersService>('CustomersService', ['update']);
    customersSpy.update.and.returnValue(of({} as CustomerDetail));
    usersSpy = jasmine.createSpyObj<UsersService>('UsersService', ['listCollectors']);
    usersSpy.listCollectors.and.returnValue(of([]));
    TestBed.configureTestingModule({
      imports: [ClientEditFormComponent],
      providers: [
        { provide: CustomersService, useValue: customersSpy },
        { provide: UsersService, useValue: usersSpy },
        { provide: AuthServiceBase, useValue: { hasRole: () => admin } },
        MessageService,
      ],
    });
    msg = TestBed.inject(MessageService);
    const fixture = TestBed.createComponent(ClientEditFormComponent);
    fixture.componentInstance.customer = {
      id: 'c1',
      fullName: 'Juan Perez',
      dni: '12345678',
      address: 'Calle 1',
      phone: '3810000000',
      email: 'juan@example.com',
      collectorId: 'col-1',
      portalEnabled: true,
      ...overrides,
    } as CustomerDetail;
    fixture.detectChanges();
    return fixture;
  }

  /** Devuelve el payload de la última actualización. */
  const lastPayload = () => customersSpy.update.calls.mostRecent().args[1];

  it('no admin: sin campo de cobrador, sin listCollectors ni assignedCollectorId', () => {
    const fixture = render(false);
    fixture.componentInstance.onSubmit();

    expect(fixture.nativeElement.querySelector('p-dropdown')).toBeNull();
    expect(usersSpy.listCollectors).not.toHaveBeenCalled();
    expect('assignedCollectorId' in lastPayload()).toBeFalse();
    expect(lastPayload().address).toBe('Calle 1');
  });

  it('admin: conserva el campo de cobrador, la carga y el payload', () => {
    const fixture = render(true);
    fixture.componentInstance.onSubmit();

    expect(fixture.nativeElement.querySelector('p-dropdown')).not.toBeNull();
    expect(usersSpy.listCollectors).toHaveBeenCalled();
    expect(lastPayload().assignedCollectorId).toBe('col-1');
  });

  it('no admin: un 404 se muestra como toast', () => {
    const fixture = render(false);
    const add = spyOn(msg, 'add');
    customersSpy.update.and.returnValue(
      throwError(() => ({ status: 404, message: 'Cliente no encontrado' })),
    );
    fixture.componentInstance.onSubmit();

    expect(add).toHaveBeenCalledWith(
      jasmine.objectContaining({ severity: 'error', detail: 'Cliente no encontrado' }),
    );
  });

  it('admin: un 404 sigue marcando el campo de cobrador', () => {
    const fixture = render(true);
    const add = spyOn(msg, 'add');
    customersSpy.update.and.returnValue(
      throwError(() => ({ status: 404, message: 'Cobrador no encontrado' })),
    );
    fixture.componentInstance.onSubmit();

    expect(fixture.componentInstance.getError('assignedCollectorId')).toBe(
      'Cobrador no encontrado',
    );
    expect(add).not.toHaveBeenCalled();
  });

  it('muestra el aviso de portal al cambiar el DNI siendo vendedor', () => {
    const fixture = render(false);
    fixture.componentInstance.editForm.patchValue({ dni: '87654321' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('portal habilitado');
  });

  it('no envía ni muestra la dirección si la API no la devolvió', () => {
    const fixture = render(false, { address: undefined });
    fixture.componentInstance.onSubmit();

    expect('address' in lastPayload()).toBeFalse();
    expect(fixture.nativeElement.querySelector('#editAddress')).toBeNull();
  });

  it('una dirección null sigue visible y editable', () => {
    const fixture = render(false, { address: null });
    fixture.componentInstance.onSubmit();

    expect(fixture.nativeElement.querySelector('#editAddress')).not.toBeNull();
    expect(lastPayload().address).toBe('');
  });
});
