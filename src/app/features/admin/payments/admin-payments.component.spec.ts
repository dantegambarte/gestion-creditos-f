import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { HeaderService } from '../../../core/services/header.service';
import { PaymentsService } from '../../collector/payments.service';
import { UsersService } from '../users/users.service';
import { AdminPaymentsComponent } from './admin-payments.component';

describe('AdminPaymentsComponent — anulación del cobrador (#204)', () => {
  let component: AdminPaymentsComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AdminPaymentsComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: PaymentsService, useValue: jasmine.createSpyObj('PaymentsService', ['list']) },
        { provide: UsersService, useValue: jasmine.createSpyObj('UsersService', ['getAll']) },
        { provide: HeaderService, useValue: jasmine.createSpyObj('HeaderService', ['set']) },
      ],
    }).overrideComponent(AdminPaymentsComponent, { set: { template: '' } });
    // Sin detectChanges: ngOnInit no corre, solo se prueban los helpers del tag.
    component = TestBed.createComponent(AdminPaymentsComponent).componentInstance;
  });

  it('una pre-carga anulada por su cobrador se ve "Anulado por el cobrador" en gris', () => {
    const p = { status: 'REJECTED', approvedBy: 'u-col', collectorId: 'u-col' } as never;
    expect(component.paymentStatusLabel(p)).toBe('Anulado por el cobrador');
    expect(component.paymentStatusSeverity(p)).toBe('secondary');
  });

  it('un rechazo del admin sigue "Rechazado" en rojo', () => {
    const p = { status: 'REJECTED', approvedBy: 'u-admin', collectorId: 'u-col' } as never;
    expect(component.paymentStatusLabel(p)).toBe('Rechazado');
    expect(component.paymentStatusSeverity(p)).toBe('danger');
  });

  it('los demás estados no cambian', () => {
    const p = { status: 'APPROVED', approvedBy: 'u-admin', collectorId: 'u-col' } as never;
    expect(component.paymentStatusLabel(p)).toBe('Aprobado');
    expect(component.paymentStatusSeverity(p)).toBe('success');
  });
});
