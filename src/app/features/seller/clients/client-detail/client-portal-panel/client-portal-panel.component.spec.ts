import { TestBed } from '@angular/core/testing';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { throwError } from 'rxjs';
import { CustomersService } from '../../customers.service';
import { ClientPortalPanelComponent } from './client-portal-panel.component';

describe('ClientPortalPanelComponent — errores de las acciones (#239)', () => {
  /** Ejecuta "Habilitar portal" con la confirmación aceptada y el status de error dado. */
  function enableFailingWith(status: number): jasmine.Spy {
    TestBed.configureTestingModule({
      imports: [ClientPortalPanelComponent],
      providers: [
        {
          provide: CustomersService,
          useValue: {
            enablePortal: () => throwError(() => ({ status, message: 'Falló' })),
          },
        },
      ],
    }).overrideComponent(ClientPortalPanelComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(ClientPortalPanelComponent);
    const component = fixture.componentInstance;
    component.customer = { id: 'c1', fullName: 'Cliente De Prueba' } as never;
    const confirmation = fixture.debugElement.injector.get(ConfirmationService);
    spyOn(confirmation, 'confirm').and.callFake((options: Confirmation) => {
      options.accept!();
      return confirmation;
    });
    const changed = spyOn(component.customerChanged, 'emit');

    component.confirmEnablePortal();

    return changed;
  }

  it('ante un 409 pide refrescar la ficha', () => {
    expect(enableFailingWith(409)).toHaveBeenCalledTimes(1);
  });

  it('ante otro error no la refresca', () => {
    expect(enableFailingWith(500)).not.toHaveBeenCalled();
  });
});
