import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';

import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { HeaderService } from '../../../../core/services/header.service';
import { CreditsService } from '../credits.service';
import { CreditsListComponent } from './credits-list.component';

describe('CreditsListComponent — búsqueda y filtros en la URL (#200)', () => {
  let fixture: ComponentFixture<CreditsListComponent>;
  let component: CreditsListComponent;
  let routerSpy: jasmine.SpyObj<Router>;
  let creditsSpy: jasmine.SpyObj<CreditsService>;
  const routeStub = { snapshot: { queryParamMap: convertToParamMap({}) } };

  /** Crea el componente con los query params dados en la URL. */
  const createWith = (params: Record<string, string> = {}) => {
    routeStub.snapshot.queryParamMap = convertToParamMap(params);
    fixture = TestBed.createComponent(CreditsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    creditsSpy = jasmine.createSpyObj('CreditsService', ['list']);
    creditsSpy.list.and.returnValue(of([]));
    const authSpy = jasmine.createSpyObj('AuthServiceBase', ['hasAnyRole']);
    authSpy.hasAnyRole.and.returnValue(true);

    await TestBed.configureTestingModule({
      imports: [CreditsListComponent],
      providers: [
        { provide: Router, useValue: routerSpy },
        { provide: ActivatedRoute, useValue: routeStub },
        { provide: CreditsService, useValue: creditsSpy },
        { provide: AuthServiceBase, useValue: authSpy },
        { provide: HeaderService, useValue: jasmine.createSpyObj('HeaderService', ['set']) },
      ],
    }).compileComponents();
  });

  it('al volver restaura búsqueda, estado y tipo desde la URL y carga con ellos', () => {
    createWith({ q: 'gomez', status: 'ACTIVE', type: 'LOAN' });

    expect(component.searchTerm).toBe('gomez');
    expect(component.selectedStatus).toBe('ACTIVE');
    expect(component.selectedType).toBe('LOAN');
    expect(creditsSpy.list).toHaveBeenCalledWith({ status: 'ACTIVE', type: 'LOAN' });
  });

  it('ignora estado y tipo desconocidos', () => {
    createWith({ status: 'BORRADO', type: 'OTRO' });

    expect(component.selectedStatus).toBeNull();
    expect(component.selectedType).toBeNull();
  });

  it('al cambiar un filtro actualiza la URL sin apilar historial', () => {
    createWith();
    component.selectedType = 'SALE';

    component.applyFilters();

    expect(routerSpy.navigate).toHaveBeenCalledWith([], {
      relativeTo: routeStub as unknown as ActivatedRoute,
      queryParams: { q: null, status: null, type: 'SALE' },
      replaceUrl: true,
    });
  });

  it('al escribir actualiza la URL una sola vez, después del debounce', fakeAsync(() => {
    createWith();
    for (const term of ['p', 'pe', 'per', 'perez']) {
      component.searchTerm = term;
      component.onSearchChange();
    }
    tick(299);
    expect(routerSpy.navigate).not.toHaveBeenCalled();

    tick(1);

    expect(routerSpy.navigate).toHaveBeenCalledTimes(1);
    expect(routerSpy.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({
      q: 'perez',
      status: null,
      type: null,
    });
  }));
});
