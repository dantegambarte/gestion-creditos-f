import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { of } from 'rxjs';

import { AuthServiceBase } from '../../core/auth/auth-service.base';
import { MockAuthService } from '../../core/auth/mock-auth.service';
import { HeaderService } from '../../core/services/header.service';
import { UsersService } from '../../features/admin/users/users.service';
import { CustomersService } from '../../features/seller/clients/customers.service';
import { ClientsComponent } from './clients.component';

const MOCK_CUSTOMERS = [
  {
    id: 'uuid-001',
    fullName: 'Juan Pérez',
    dni: '27123456',
    phone: null,
    email: null,
    address: null,
    status: 'ACTIVE' as const,
    portalEnabled: false,
    createdAt: '2025-01-01T00:00:00Z',
    collectorId: null,
    collectorName: null,
  },
];

describe('ClientsComponent', () => {
  let component: ClientsComponent;
  let fixture: ComponentFixture<ClientsComponent>;
  let routerSpy: jasmine.SpyObj<Router>;
  let customersServiceSpy: jasmine.SpyObj<CustomersService>;
  let authSpy: jasmine.SpyObj<MockAuthService>;
  let headerSpy: jasmine.SpyObj<HeaderService>;
  const routeStub = { snapshot: { queryParamMap: convertToParamMap({}) } };

  beforeEach(async () => {
    routerSpy = jasmine.createSpyObj('Router', ['navigate'], {
      url: '/admin/clients',
    });
    customersServiceSpy = jasmine.createSpyObj('CustomersService', ['list', 'create', 'update']);
    authSpy = jasmine.createSpyObj('MockAuthService', ['hasRole']);
    headerSpy = jasmine.createSpyObj('HeaderService', ['set', 'reset']);
    customersServiceSpy.list.and.returnValue(of(MOCK_CUSTOMERS));
    authSpy.hasRole.and.returnValue(true);
    const usersServiceSpy = jasmine.createSpyObj('UsersService', ['listCollectors']);
    usersServiceSpy.listCollectors.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [ClientsComponent],
      providers: [
        { provide: Router, useValue: routerSpy },
        { provide: AuthServiceBase, useValue: authSpy },
        { provide: CustomersService, useValue: customersServiceSpy },
        { provide: UsersService, useValue: usersServiceSpy },
        { provide: HeaderService, useValue: headerSpy },
        { provide: ActivatedRoute, useValue: routeStub },
        MessageService,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ClientsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('debería crear el componente', () => {
    expect(component).toBeTruthy();
  });

  describe('openWhatsApp', () => {
    it('debería abrir WhatsApp con el número normalizado y el saludo', () => {
      const openSpy = spyOn(window, 'open');

      component.openWhatsApp('381 000-0000', 'Juan');

      expect(openSpy).toHaveBeenCalledOnceWith(
        'https://wa.me/5493810000000?text=Hola%20Juan!%20',
        '_blank',
        'noopener,noreferrer',
      );
    });

    it('debería abrir WhatsApp sin destinatario si no reconoce el número', () => {
      const openSpy = spyOn(window, 'open');

      component.openWhatsApp('381 15 512-3456', 'Juan');

      expect(openSpy).toHaveBeenCalledOnceWith(
        'https://wa.me/?text=Hola%20Juan!%20',
        '_blank',
        'noopener,noreferrer',
      );
    });
  });

  describe('openView', () => {
    it('debería navegar usando el ID del cliente (UUID), no el DNI', () => {
      const client = component.filteredClients[0];

      expect(client.id).toBe('uuid-001');

      component.openView(client);

      const navegacion = routerSpy.navigate.calls.mostRecent().args[0];
      expect(navegacion).toEqual(['/admin', 'clients', 'uuid-001']);
      expect(navegacion[navegacion.length - 1]).toBe('uuid-001');
      expect(navegacion[navegacion.length - 1]).not.toBe('27123456');
    });
  });

  describe('openCredits', () => {
    it('debería navegar usando el ID del cliente (UUID), no el DNI', () => {
      const client = component.filteredClients[0];

      component.openCredits(client);

      const navegacion = routerSpy.navigate.calls.mostRecent().args[0];
      expect(navegacion[navegacion.length - 1]).toBe('uuid-001');
      expect(navegacion[navegacion.length - 1]).not.toBe('27123456');
    });
  });

  describe('loadClients()', () => {
    it('T5 - debería cargar clientes con id y dni correctos desde el servicio', () => {
      const twoCustomers = [
        {
          ...MOCK_CUSTOMERS[0],
          id: 'uuid-aaa',
          dni: '11111111',
          fullName: 'Ana Lopez',
        },
        {
          ...MOCK_CUSTOMERS[0],
          id: 'uuid-bbb',
          dni: '22222222',
          fullName: 'Carlos Ruiz',
        },
      ];
      customersServiceSpy.list.and.returnValue(of(twoCustomers));

      component.loadClients();

      expect(component.clients.length).toBe(2);
      expect(component.clients[0].id).toBe('uuid-aaa');
      expect(component.clients[0].dni).toBe('11111111');
      expect(component.clients[1].id).toBe('uuid-bbb');
      expect(component.clients[1].dni).toBe('22222222');
    });
  });

  describe('permisos de edición', () => {
    it('solo debería permitir editar cuando el usuario es ADMIN', () => {
      authSpy.hasRole.and.returnValue(false);

      expect(component.canEditClients).toBeFalse();
    });

    it('no debería abrir el modal si el usuario no tiene permisos', () => {
      authSpy.hasRole.and.returnValue(false);
      const client = component.clients[0];

      component.openEdit(client);

      expect(component.showEditModal).toBeFalse();
    });
  });

  describe('CL-10 — créditos del cliente usa activeCredits, no 0', () => {
    it('toClient mapea activeCredits del backend al campo credits', () => {
      const twoCustomers = [
        {
          ...MOCK_CUSTOMERS[0],
          id: 'cl-1',
          fullName: 'Ana García',
          activeCredits: 3,
        },
        {
          ...MOCK_CUSTOMERS[0],
          id: 'cl-2',
          fullName: 'Carlos Ruiz',
          activeCredits: 0,
        },
      ];
      customersServiceSpy.list.and.returnValue(of(twoCustomers));
      component.loadClients();

      expect(component.clients[0].credits).toBe(3);
      expect(component.clients[1].credits).toBe(0);
    });

    it('cuando activeCredits es undefined, usa 0 como fallback', () => {
      const customer = {
        ...MOCK_CUSTOMERS[0],
        id: 'cl-3',
        activeCredits: undefined,
      };
      customersServiceSpy.list.and.returnValue(of([customer]));
      component.loadClients();

      expect(component.clients[0].credits).toBe(0);
    });
  });

  describe('paginación (CL-08)', () => {
    it('la tabla tiene paginator=true con 10 filas por página', () => {
      const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
      expect(table.paginator).toBeTrue();
      expect(table.rows).toBe(10);
    });
  });

  describe('CL-14 — Risk mapping usa delinquency del cliente', () => {
    it('client con delinquency "con mora" tiene risk "con mora"', () => {
      const customerWithMora = {
        ...MOCK_CUSTOMERS[0],
        delinquency: 'con mora',
      };
      customersServiceSpy.list.and.returnValue(of([customerWithMora]));
      component.loadClients();
      expect(component.clients[0].risk).toBe('con mora');
    });

    it('client sin delinquency usa "sin mora" como fallback', () => {
      const customerNoDelin = { ...MOCK_CUSTOMERS[0], delinquency: undefined };
      customersServiceSpy.list.and.returnValue(of([customerNoDelin]));
      component.loadClients();
      expect(component.clients[0].risk).toBe('sin mora');
    });
  });
  describe('búsqueda y filtros en la URL (#198)', () => {
    /** Recrea el componente con los query params dados en la URL. */
    const createWith = (params: Record<string, string>) => {
      routeStub.snapshot.queryParamMap = convertToParamMap(params);
      fixture = TestBed.createComponent(ClientsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };

    afterEach(() => {
      routeStub.snapshot.queryParamMap = convertToParamMap({});
    });

    it('al volver restaura la búsqueda y el filtro de riesgo desde la URL', () => {
      createWith({ q: 'juan', risk: 'sin mora' });

      expect(component.searchTerm).toBe('juan');
      expect(component.selectedFilter).toBe('sin mora');
    });

    it('ignora un filtro de riesgo desconocido', () => {
      createWith({ risk: 'cualquiera' });

      expect(component.selectedFilter).toBeNull();
    });

    it('al cambiar la búsqueda o el filtro actualiza la URL sin apilar historial', () => {
      component.searchTerm = 'juan';
      component.selectedFilter = 'con mora';

      component.onFiltersChange();

      expect(routerSpy.navigate).toHaveBeenCalledWith([], {
        relativeTo: routeStub as unknown as ActivatedRoute,
        queryParams: { q: 'juan', risk: 'con mora' },
        replaceUrl: true,
      });
    });

    it('al escribir actualiza la URL una sola vez, después del debounce', fakeAsync(() => {
      routerSpy.navigate.calls.reset();
      for (const term of ['j', 'ju', 'jua', 'juan']) {
        component.searchTerm = term;
        component.onSearchChange();
      }
      tick(299);
      expect(routerSpy.navigate).not.toHaveBeenCalled();

      tick(1);

      expect(routerSpy.navigate).toHaveBeenCalledTimes(1);
      expect(routerSpy.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({
        q: 'juan',
        risk: null,
      });
    }));

    it('sin búsqueda ni filtro limpia los parámetros', () => {
      component.searchTerm = '  ';
      component.selectedFilter = null;

      component.onFiltersChange();

      expect(routerSpy.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({
        q: null,
        risk: null,
      });
    });
  });
});
