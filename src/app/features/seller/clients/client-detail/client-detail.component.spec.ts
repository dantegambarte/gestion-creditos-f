import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthServiceBase } from '../../../../core/auth/auth-service.base';
import { Credit } from '../../models/credit.model';
import { CustomerDetail } from '../../models/customer.model';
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
