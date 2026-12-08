import { Component } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { ListUrlFilters } from './list-url-filters.util';

/** Componente mínimo: el helper se crea en un inicializador de campo, como en los listados. */
@Component({ selector: 'app-host', template: '' })
class HostComponent {
  readonly urlFilters = new ListUrlFilters();
}

describe('ListUrlFilters (#207)', () => {
  let routerSpy: jasmine.SpyObj<Router>;
  const routeStub = { snapshot: { queryParamMap: convertToParamMap({}) } };

  const setup = (params: Record<string, string> = {}) => {
    routeStub.snapshot.queryParamMap = convertToParamMap(params);
    const fixture = TestBed.createComponent(HostComponent);
    return { fixture, filters: fixture.componentInstance.urlFilters };
  };

  beforeEach(() => {
    routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    routerSpy.navigate.and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        { provide: Router, useValue: routerSpy },
        { provide: ActivatedRoute, useValue: routeStub },
      ],
    });
  });

  describe('lectura', () => {
    it('text devuelve el valor de la URL o vacío si no está', () => {
      const { filters } = setup({ q: 'juan' });
      expect(filters.text('q')).toBe('juan');
      expect(filters.text('otro')).toBe('');
    });

    it('raw devuelve el valor sin validar o null', () => {
      const { filters } = setup({ seller: 'Ana' });
      expect(filters.raw('seller')).toBe('Ana');
      expect(filters.raw('otro')).toBeNull();
    });

    it('option acepta solo valores que están entre las opciones', () => {
      const options = [
        { label: 'Todos', value: null },
        { label: 'Activo', value: 'ACTIVE' },
      ];
      expect(setup({ status: 'ACTIVE' }).filters.option('status', options)).toBe('ACTIVE');
    });

    it('option ignora un valor desconocido, uno ausente y el null de "Todos"', () => {
      const options = [
        { label: 'Todos', value: null as string | null },
        { label: 'Activo', value: 'ACTIVE' },
      ];
      expect(setup({ status: 'HACKED' }).filters.option('status', options)).toBeNull();
      expect(setup({}).filters.option('status', options)).toBeNull();
      expect(setup({ status: 'null' }).filters.option('status', options)).toBeNull();
    });

    it('option ignora una opción con valor vacío', () => {
      const options = [
        { label: 'Todos', value: '' },
        { label: 'Con mora', value: 'con mora' },
      ];
      expect(setup({ risk: '' }).filters.option('risk', options)).toBeNull();
      expect(setup({ risk: 'con mora' }).filters.option('risk', options)).toBe('con mora');
    });
  });

  describe('escritura', () => {
    it('write navega relativo a la ruta con replaceUrl', () => {
      const { filters } = setup();
      filters.write({ q: 'juan', status: 'ACTIVE' });
      expect(routerSpy.navigate).toHaveBeenCalledWith([], {
        relativeTo: routeStub as unknown as ActivatedRoute,
        queryParams: { q: 'juan', status: 'ACTIVE' },
        replaceUrl: true,
      });
    });

    it('write recorta el texto y no guarda vacíos ni solo espacios', () => {
      const { filters } = setup();
      filters.write({ q: '  juan  ', risk: '   ', status: '', seller: null });
      expect(routerSpy.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({
        q: 'juan',
        risk: null,
        status: null,
        seller: null,
      });
    });

    it('writeDebounced escribe una sola vez, 300 ms después del último llamado', fakeAsync(() => {
      const { filters } = setup();
      filters.writeDebounced({ q: 'j' });
      tick(200);
      filters.writeDebounced({ q: 'ju' });
      tick(299);
      expect(routerSpy.navigate).not.toHaveBeenCalled();
      tick(1);
      expect(routerSpy.navigate).toHaveBeenCalledTimes(1);
      expect(routerSpy.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({ q: 'ju' });
    }));

    it('write cancela una escritura diferida pendiente', fakeAsync(() => {
      const { filters } = setup();
      filters.writeDebounced({ q: 'ju' });
      filters.write({ q: 'juan', status: 'ACTIVE' });
      tick(300);
      expect(routerSpy.navigate).toHaveBeenCalledTimes(1);
      expect(routerSpy.navigate.calls.mostRecent().args[1]?.queryParams).toEqual({
        q: 'juan',
        status: 'ACTIVE',
      });
    }));

    it('al destruir el componente no escribe lo que quedó pendiente', fakeAsync(() => {
      const { fixture, filters } = setup();
      filters.writeDebounced({ q: 'juan' });
      fixture.destroy();
      tick(300);
      expect(routerSpy.navigate).not.toHaveBeenCalled();
    }));
  });
});
