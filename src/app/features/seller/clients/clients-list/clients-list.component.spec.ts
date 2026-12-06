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
