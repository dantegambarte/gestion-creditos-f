import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Table } from 'primeng/table';
import { of } from 'rxjs';

import { CreditsService } from '../../features/seller/operations/credits.service';
import { OperationsComponent } from './operations.component';

describe('OperationsComponent', () => {
  let component: OperationsComponent;
  let fixture: ComponentFixture<OperationsComponent>;

  const creditsServiceMock = {
    list: jasmine.createSpy('list').and.returnValue(
      of([
        {
          id: '1',
          type: 'SALE',
          totalAmount: 35000,
          totalToReturn: 52000,
          installmentsCount: 12,
          paymentFrequency: 'MONTHLY',
          interestRate: null,
          effectiveRate: null,
          paymentCondition: 'CASH',
          status: 'PENDING_APPROVAL',
          createdAt: '2026-04-15T00:00:00.000Z',
          approvedAt: null,
          customerId: 'c1',
          customerName: 'Juan Pérez García',
          customerDni: '12345678',
          createdById: null,
          createdByName: null,
          collectorName: null,
        },
        {
          id: '2',
          type: 'LOAN',
          totalAmount: 22000,
          totalToReturn: 57000,
          installmentsCount: 8,
          paymentFrequency: 'MONTHLY',
          interestRate: null,
          effectiveRate: 0.89,
          status: 'ACTIVE',
          createdAt: '2026-04-13T00:00:00.000Z',
          approvedAt: '2026-04-14T00:00:00.000Z',
          customerId: 'c2',
          customerName: 'Carlos Ruiz',
          customerDni: '33444555',
          createdById: null,
          createdByName: 'Vendedor Demo',
          collectorName: 'Cobrador Demo',
        },
      ]),
    ),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OperationsComponent],
      providers: [provideRouter([]), { provide: CreditsService, useValue: creditsServiceMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(OperationsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('carga operaciones reales desde credits service', () => {
    expect(creditsServiceMock.list).toHaveBeenCalled();
    expect(component.operations.length).toBe(2);
  });

  it('CR-07: filtra por estado "Activo"', () => {
    component.selectedStatus = 'ACTIVE';

    const result = component.filteredOperations;

    expect(result.length).toBe(1);
    expect(result[0].status).toBe('ACTIVE');
  });

  it('CR-08: filtra por cliente ignorando tildes', () => {
    component.searchTerm = 'Perez';

    const result = component.filteredOperations;

    expect(result.length).toBe(1);
    expect(result[0].customerName).toContain('Pérez');
  });

  it('combina filtro de estado y búsqueda de cliente', () => {
    component.selectedStatus = 'ACTIVE';
    component.searchTerm = 'ruiz';

    const result = component.filteredOperations;

    expect(result.length).toBe(1);
    expect(result[0].customerName).toContain('Carlos Ruiz');
    expect(result[0].status).toBe('ACTIVE');
  });

  it('CR-17: la tabla tiene paginador configurado — paginator=true rows=10', () => {
    const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
    expect(table.paginator).toBeTrue();
    expect(table.rows).toBe(10);
  });

  it('muestra en mobile la misma información operativa clave que desktop', () => {
    const mobileCard: HTMLElement = fixture.nativeElement.querySelector(
      '[data-cy="operations-mobile-card"]',
    );
    const text = mobileCard.textContent ?? '';

    expect(text).toContain('Total');
    expect(text).toContain('52.000');
    expect(text).not.toContain('35.000');
    expect(text).toContain('Creación');
    expect(text).toContain('Aprobación');
    expect(text).toContain('Contado');
    expect(text).toContain('Sin cobrador');
  });

  it('muestra vendedor y cobrador completos en las cards mobile', () => {
    const mobileCards: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll(
      '[data-cy="operations-mobile-card"]',
    );
    const text = mobileCards[1].textContent ?? '';

    expect(text).toContain('Vendedor Demo');
    expect(text).toContain('Cobrador Demo');
  });

  it('limpia la búsqueda desde el botón del input', () => {
    component.searchTerm = '33444555';
    fixture.detectChanges();

    const clearButton: HTMLButtonElement = fixture.nativeElement.querySelector(
      '[data-cy="operations-search-clear"]',
    );
    clearButton.click();
    fixture.detectChanges();

    expect(component.searchTerm).toBe('');
    expect(fixture.nativeElement.querySelector('[data-cy="operations-search-clear"]')).toBeNull();
  });
  describe('búsqueda y filtros en la URL (#200)', () => {
    /** Recrea el componente con los query params dados en la URL. */
    const createWith = (params: Record<string, string>) => {
      const route = TestBed.inject(ActivatedRoute);
      spyOnProperty(route.snapshot, 'queryParamMap').and.returnValue(convertToParamMap(params));
      fixture = TestBed.createComponent(OperationsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };

    it('al volver restaura búsqueda y filtros desde la URL', () => {
      createWith({
        q: 'juan',
        status: 'PENDING_APPROVAL',
        type: 'SALE',
        condition: 'CASH',
        seller: 'Vendedor Demo',
      });

      expect(component.searchTerm).toBe('juan');
      expect(component.selectedStatus).toBe('PENDING_APPROVAL');
      expect(component.selectedType).toBe('SALE');
      expect(component.selectedPaymentCondition).toBe('CASH');
      expect(component.selectedSeller).toBe('Vendedor Demo');
    });

    it('descarta un vendedor de la URL que no está en el listado y lo saca de la URL', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate');

      createWith({ q: 'juan', seller: 'Vendedor Renombrado' });

      expect(component.selectedSeller).toBeNull();
      expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual(
        jasmine.objectContaining({ q: 'juan', seller: null }),
      );
    });

    it('al escribir actualiza la URL una sola vez, después del debounce', fakeAsync(() => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate');
      for (const term of ['j', 'ju', 'jua', 'juan']) {
        component.searchTerm = term;
        component.onSearchChange();
      }
      tick(299);
      expect(navigate).not.toHaveBeenCalled();

      tick(1);

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate.calls.mostRecent().args[1]?.queryParams?.['q']).toBe('juan');
    }));

    it('ignora valores desconocidos y la condición de pago si el tipo no es venta', () => {
      createWith({ status: 'BORRADO', type: 'LOAN', condition: 'CASH' });

      expect(component.selectedStatus).toBeNull();
      expect(component.selectedType).toBe('LOAN');
      expect(component.selectedPaymentCondition).toBeNull();
    });

    it('al cambiar un filtro actualiza la URL sin apilar historial', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate');
      component.searchTerm = ' juan ';
      component.selectedStatus = 'ACTIVE';

      component.onFiltersChange();

      expect(navigate).toHaveBeenCalledWith([], {
        relativeTo: TestBed.inject(ActivatedRoute),
        queryParams: { q: 'juan', status: 'ACTIVE', type: null, condition: null, seller: null },
        replaceUrl: true,
      });
    });

    it('la cruz de la búsqueda también la saca de la URL', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate');
      component.searchTerm = 'juan';
      fixture.detectChanges();

      fixture.nativeElement.querySelector('[data-cy="operations-search-clear"]').click();

      expect(component.searchTerm).toBe('');
      expect(navigate.calls.mostRecent().args[1]?.queryParams?.['q']).toBeNull();
    });

    it('limpiar filtros también limpia la URL', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate');
      component.searchTerm = 'juan';
      component.selectedType = 'SALE';

      component.clearFilters();

      expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual({
        q: null,
        status: null,
        type: null,
        condition: null,
        seller: null,
      });
    });
  });
});
