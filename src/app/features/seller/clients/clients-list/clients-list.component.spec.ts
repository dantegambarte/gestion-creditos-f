import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';

import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { HeaderService } from '../../../../core/services/header.service';
import { UsersService } from '../../../admin/users/users.service';
import { CustomersService } from '../customers.service';
import { ClientsListComponent } from './clients-list.component';

describe('ClientsListComponent — búsqueda y filtros en la URL (#198)', () => {
  let fixture: ComponentFixture<ClientsListComponent>;
  let component: ClientsListComponent;
  let routerSpy: jasmine.SpyObj<Router>;
  let customersSpy: jasmine.SpyObj<CustomersService>;
  let authSpy: jasmine.SpyObj<AuthServiceBase>;
  const routeStub = { snapshot: { queryParamMap: convertToParamMap({}) } };

  /** Crea el componente con los query params dados en la URL. */
  const createWith = (params: Record<string, string> = {}) => {
    routeStub.snapshot.queryParamMap = convertToParamMap(params);
    fixture = TestBed.createComponent(ClientsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    customersSpy = jasmine.createSpyObj('CustomersService', ['list']);
    customersSpy.list.and.returnValue(of([]));
    const usersSpy = jasmine.createSpyObj('UsersService', ['listCollectors']);
    usersSpy.listCollectors.and.returnValue(of([]));
    authSpy = jasmine.createSpyObj('AuthServiceBase', ['hasAnyRole']);
    authSpy.hasAnyRole.and.returnValue(true);

    await TestBed.configureTestingModule({
      imports: [ClientsListComponent],
      providers: [
        { provide: Router, useValue: routerSpy },
        { provide: ActivatedRoute, useValue: routeStub },
        { provide: CustomersService, useValue: customersSpy },
        { provide: UsersService, useValue: usersSpy },
        { provide: AuthServiceBase, useValue: authSpy },
        { provide: HeaderService, useValue: jasmine.createSpyObj('HeaderService', ['set']) },
      ],
    }).compileComponents();
  });

  it('al volver restaura búsqueda, estado y cobrador desde la URL y carga con ellos', () => {
    createWith({ q: 'gomez', status: 'INACTIVE', collector: 'col-1' });

    expect(component.searchTerm).toBe('gomez');
    expect(component.selectedStatus).toBe('INACTIVE');
    expect(component.selectedCollectorId).toBe('col-1');
    expect(customersSpy.list).toHaveBeenCalledWith({
      status: 'INACTIVE',
      search: 'gomez',
      collectorId: 'col-1',
    });
  });

  it('sin permiso para filtrar por cobrador ignora el cobrador de la URL', () => {
    authSpy.hasAnyRole.and.returnValue(false);

    createWith({ q: 'gomez', collector: 'col-1' });

    expect(component.selectedCollectorId).toBeNull();
    expect(customersSpy.list).toHaveBeenCalledWith({ search: 'gomez' });
  });

  it('ignora un estado desconocido', () => {
    createWith({ status: 'BORRADO' });

    expect(component.selectedStatus).toBeNull();
  });

  it('al cambiar un filtro actualiza la URL sin apilar historial', () => {
    createWith();
    component.selectedStatus = 'ACTIVE';

    component.applyFilters();

    expect(routerSpy.navigate).toHaveBeenCalledWith([], {
      relativeTo: routeStub as unknown as ActivatedRoute,
      queryParams: { q: null, status: 'ACTIVE', collector: null },
      replaceUrl: true,
    });
  });

  it('al escribir la búsqueda actualiza la URL después del debounce', fakeAsync(() => {
    createWith();
    component.searchTerm = 'perez';

    component.onSearchChange('perez');
    tick(300);

    expect(routerSpy.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({
      q: 'perez',
      status: null,
      collector: null,
    });
  }));
});

describe('ClientsListComponent — botón de WhatsApp (#237)', () => {
  const customer = {
    id: 'cust-001',
    fullName: 'Ana García',
    dni: '12345678',
    phone: '381 000-0000' as string | null,
    status: 'ACTIVE',
    collectorName: null,
    createdAt: '2025-01-01T00:00:00Z',
  };
  const selectors = [
    '[data-cy="seller-clients-whatsapp-action"]',
    '[data-cy="seller-clients-whatsapp-action-mobile"]',
  ];

  /** Renderiza el listado con un único cliente que tiene el teléfono dado. */
  const render = async (phone: string | null) => {
    const customersSpy = jasmine.createSpyObj('CustomersService', ['list']);
    customersSpy.list.and.returnValue(of([{ ...customer, phone }]));
    const authSpy = jasmine.createSpyObj('AuthServiceBase', ['hasAnyRole']);
    authSpy.hasAnyRole.and.returnValue(false);

    await TestBed.configureTestingModule({
      imports: [ClientsListComponent],
      providers: [
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
        { provide: CustomersService, useValue: customersSpy },
        {
          provide: UsersService,
          useValue: jasmine.createSpyObj('UsersService', ['listCollectors']),
        },
        { provide: AuthServiceBase, useValue: authSpy },
        { provide: HeaderService, useValue: jasmine.createSpyObj('HeaderService', ['set']) },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ClientsListComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('con teléfono muestra el botón en tabla y tarjeta, y abre el número normalizado', async () => {
    const openSpy = spyOn(window, 'open');
    const host = await render('381 000-0000');

    selectors.forEach((selector) => {
      openSpy.calls.reset();
      const button = host.querySelector<HTMLButtonElement>(`${selector} button`);
      expect(button).withContext(selector).not.toBeNull();
      button?.click();
      expect(openSpy).toHaveBeenCalledOnceWith(
        'https://wa.me/5493810000000?text=Hola%20Ana%20Garc%C3%ADa!%20',
        '_blank',
        'noopener,noreferrer',
      );
    });
  });

  it('con un número no reconocido abre WhatsApp sin destinatario', async () => {
    const openSpy = spyOn(window, 'open');
    const host = await render('381 15 512-3456');

    host.querySelector<HTMLButtonElement>(`${selectors[0]} button`)?.click();

    expect(openSpy).toHaveBeenCalledOnceWith(
      'https://wa.me/?text=Hola%20Ana%20Garc%C3%ADa!%20',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('sin teléfono no muestra el botón', async () => {
    const host = await render(null);

    selectors.forEach((selector) => {
      expect(host.querySelector(selector)).withContext(selector).toBeNull();
    });
  });
});
