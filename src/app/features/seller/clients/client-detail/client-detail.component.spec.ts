import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { Credit } from '../../models/credit.model';
import { UserRole } from '../../../../core/models/types/user-role';
import { CustomerDetail } from '../../models/customer.model';
import { UsersService } from '../../../admin/users/users.service';
import { CreditsService } from '../../operations/credits.service';
import { CustomersService } from '../customers.service';
import { ClientDetailComponent } from './client-detail.component';

describe('ClientDetailComponent (ficha ruteada de cliente)', () => {
  /**
   * Arma un crédito mínimo con el estado dado.
   * @param {string} id - id del crédito
   * @param {string} status - estado de backend
   */
  const credit = (id: string, status: string): Credit => ({ id, status }) as unknown as Credit;

  /**
   * Crea el fixture con los créditos y el rol dados, sin renderizar.
   * @param {Credit[]} credits - créditos que devuelve el backend
   * @param {string} role - rol del usuario autenticado
   */
  function create(credits: Credit[], role = 'ADMIN'): ComponentFixture<ClientDetailComponent> {
    TestBed.configureTestingModule({
      imports: [ClientDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: '12345678' }) } },
        },
        {
          provide: CustomersService,
          useValue: {
            getById: () => of({ id: 'cust-001', fullName: 'Ana García' } as CustomerDetail),
          },
        },
        { provide: CreditsService, useValue: { list: () => of(credits) } },
        {
          provide: AuthServiceBase,
          useValue: {
            hasRole: (r: string) => r === role,
            hasAnyRole: (roles: string[]) => roles.includes(role),
          },
        },
      ],
    });
    return TestBed.createComponent(ClientDetailComponent);
  }

  /**
   * Crea el componente y ejecuta su carga inicial sin renderizar.
   * @param {Credit[]} credits - créditos que devuelve el backend
   */
  function setup(credits: Credit[]): ClientDetailComponent {
    const component = create(credits).componentInstance;
    component.ngOnInit();
    return component;
  }

  for (const role of ['ADMIN', 'SELLER', 'COLLECTOR', 'SELLER_COLLECTOR', 'CASHIER']) {
    const allowed = role !== 'CASHIER';
    const isAdmin = role === 'ADMIN';

    it(`${role}: panel del portal ${allowed ? 'visible' : 'oculto'} y Desactivar ${isAdmin ? 'visible' : 'oculto'} (#239)`, () => {
      const fixture = create([], role);
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;

      expect(!!el.querySelector('app-client-portal-panel')).toBe(allowed);
      expect(!!el.querySelector('[data-cy="seller-client-detail-status-action"]')).toBe(isAdmin);
    });
  }

  it('no muestra ni cuenta los créditos REJECTED (#47)', () => {
    const component = setup([
      credit('c-active', 'ACTIVE'),
      credit('c-rejected', 'REJECTED'),
      credit('c-settled', 'SETTLED'),
    ]);

    expect(component.credits.map((c) => c.id)).toEqual(['c-active', 'c-settled']);
  });

  it('mantiene los créditos pendientes de aprobación', () => {
    const component = setup([credit('c-pending', 'PENDING_APPROVAL')]);

    expect(component.credits.map((c) => c.id)).toEqual(['c-pending']);
  });
});

describe('ClientDetailComponent edición por rol (#237)', () => {
  const FULL = {
    id: 'cust-001',
    fullName: 'Ana García',
    dni: '12345678',
    status: 'ACTIVE',
    collectorId: 'col-1',
    collectorName: 'Cobrador Uno',
    createdAt: '2024-01-15T00:00:00Z',
  } as CustomerDetail;

  let getById: jasmine.Spy<() => Observable<CustomerDetail>>;

  /**
   * Renderiza la ficha para un usuario con el rol dado.
   * @param {string} role - rol del usuario logueado
   */
  function render(role: string): ComponentFixture<ClientDetailComponent> {
    getById = jasmine.createSpy('getById').and.returnValue(of(FULL));
    TestBed.configureTestingModule({
      imports: [ClientDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'cust-001' }) } },
        },
        { provide: CustomersService, useValue: { getById, update: () => of({}) } },
        { provide: CreditsService, useValue: { list: () => of([]) } },
        { provide: UsersService, useValue: { listCollectors: () => of([]) } },
        {
          provide: AuthServiceBase,
          useValue: {
            hasRole: (r: UserRole) => r === role,
            hasAnyRole: (roles: UserRole[]) => roles.includes(role as UserRole),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ClientDetailComponent);
    fixture.detectChanges();
    return fixture;
  }

  /** Busca un elemento por data-cy en la ficha renderizada. */
  const byCy = (fixture: ComponentFixture<ClientDetailComponent>, cy: string) =>
    fixture.nativeElement.querySelector(`[data-cy="${cy}"]`);

  const cases: Array<[string, boolean, boolean]> = [
    ['ADMIN', true, true],
    ['SELLER', true, false],
    ['SELLER_COLLECTOR', true, false],
    ['COLLECTOR', false, false],
  ];
  cases.forEach(([role, edit, status]) => {
    it(`${role}: Editar=${edit}, Activar/Desactivar=${status}`, () => {
      const fixture = render(role);

      expect(!!byCy(fixture, 'seller-client-detail-edit-action')).toBe(edit);
      expect(!!byCy(fixture, 'seller-client-detail-status-action')).toBe(status);
      expect(!!fixture.nativeElement.querySelector('app-client-portal-panel')).toBeTrue();
    });
  });

  it('tras guardar recarga y conserva el cliente completo hasta que llega', () => {
    const component = render('ADMIN').componentInstance;
    const reload = new Subject<CustomerDetail>();
    getById.and.returnValue(reload);
    component.enterEditMode();

    component.onEditUpdated();

    expect(component.showEditForm).toBeFalse();
    expect(component.customer).toEqual(FULL);
    expect(getById).toHaveBeenCalledTimes(2);
    component.enterEditMode();
    expect(component.showEditForm).toBeFalse();

    reload.next({ ...FULL, fullName: 'Ana Nueva' });
    reload.complete();
    expect(component.customer?.collectorId).toBe('col-1');
    expect(component.customer?.fullName).toBe('Ana Nueva');
    component.enterEditMode();
    expect(component.showEditForm).toBeTrue();
  });

  it('si la recarga falla, Editar reintenta antes de abrir el formulario', () => {
    const component = render('SELLER').componentInstance;
    getById.and.returnValue(throwError(() => ({ status: 500, message: 'x' })));
    component.onEditUpdated();

    expect(component.customer).toEqual(FULL);
    component.enterEditMode();
    expect(component.showEditForm).toBeFalse();

    getById.and.returnValue(of({ ...FULL, fullName: 'Ana Nueva' }));
    component.enterEditMode();
    expect(component.customer?.fullName).toBe('Ana Nueva');
    expect(component.showEditForm).toBeTrue();
  });
});
