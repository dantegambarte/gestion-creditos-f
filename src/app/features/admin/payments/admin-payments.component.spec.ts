import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';

import { HeaderService } from '../../../core/services/header.service';
import { PaymentsService } from '../../collector/payments.service';
import { User } from '../users/user.model';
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

describe('AdminPaymentsComponent — filtros por cliente y administrador (#217)', () => {
  let component: AdminPaymentsComponent;
  let users: jasmine.SpyObj<UsersService>;
  let payments: jasmine.SpyObj<PaymentsService>;

  const payment = (id: string, customerName: string, customerDni: string, status = 'APPROVED') =>
    ({ id, customerName, customerDni, status }) as never;

  beforeEach(() => {
    users = jasmine.createSpyObj('UsersService', ['listCollectors', 'listCollectorsAndAdmins']);
    users.listCollectorsAndAdmins.and.returnValue(
      of([
        { id: 'u-col', fullName: 'Ana Cobradora', role: 'COLLECTOR' },
        { id: 'u-adm', fullName: 'Beto Admin', role: 'ADMIN' },
      ] as User[]),
    );
    payments = jasmine.createSpyObj('PaymentsService', ['list']);
    payments.list.and.returnValue(of([]));
    TestBed.configureTestingModule({
      imports: [AdminPaymentsComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: PaymentsService, useValue: payments },
        { provide: UsersService, useValue: users },
        { provide: HeaderService, useValue: jasmine.createSpyObj('HeaderService', ['set']) },
      ],
    }).overrideComponent(AdminPaymentsComponent, { set: { template: '' } });
    component = TestBed.createComponent(AdminPaymentsComponent).componentInstance;
  });

  it('el desplegable de cobrador incluye a los admins, marcados con "(Admin)"', () => {
    component.ngOnInit();

    expect(users.listCollectorsAndAdmins).toHaveBeenCalled();
    expect(component.collectorOptions).toEqual([
      { label: 'Ana Cobradora', value: 'u-col' },
      { label: 'Beto Admin (Admin)', value: 'u-adm' },
    ]);
  });

  it('elegir un admin filtra en el back por su id (sus cobros directos)', () => {
    component.ngOnInit();
    payments.list.calls.reset();

    component.filterCollectorId = 'u-adm';
    component.onCollectorFilterChange();

    expect(payments.list).toHaveBeenCalledWith(jasmine.objectContaining({ collectorId: 'u-adm' }));
  });

  it('cambiar la fecha o el cobrador vuelve la tabla a la primera página', () => {
    component.ngOnInit();

    component.tableFirst = 30;
    component.onDateFilterChange();
    expect(component.tableFirst).toBe(0);

    component.tableFirst = 30;
    component.onCollectorFilterChange();
    expect(component.tableFirst).toBe(0);
  });

  describe('buscador de cliente', () => {
    beforeEach(() => {
      component.payments = [
        payment('p1', 'José Pérez', '30111222'),
        payment('p2', 'Maria Gomez', '28999000'),
        payment('p3', 'José Pérez', '30111222', 'PENDING'),
      ];
    });

    it('sin texto muestra todos', () => {
      component.filterCustomer = '  ';
      expect(component.filteredPayments.length).toBe(3);
    });

    it('busca por nombre sin distinguir mayúsculas ni tildes', () => {
      component.filterCustomer = 'jose PEREZ';
      expect(component.filteredPayments.map((p) => p.id)).toEqual(['p1', 'p3']);
    });

    it('busca por parte del DNI', () => {
      component.filterCustomer = '8999';
      expect(component.filteredPayments.map((p) => p.id)).toEqual(['p2']);
    });

    it('busca por DNI escrito con puntos', () => {
      component.filterCustomer = '30.111.222';
      expect(component.filteredPayments.map((p) => p.id)).toEqual(['p1', 'p3']);
    });

    it('un nombre con número no busca por DNI: "Perez 2" no trae todo DNI con un 2', () => {
      component.payments = [...component.payments, payment('p4', 'Perez 2 Hermanos', '11111111')];
      component.filterCustomer = 'Perez 2';
      expect(component.filteredPayments.map((p) => p.id)).toEqual(['p4']);
    });

    it('busca por DNI solo con dígitos, puntos y espacios', () => {
      component.filterCustomer = ' 28 999 ';
      expect(component.filteredPayments.map((p) => p.id)).toEqual(['p2']);
    });

    it('al cambiar el buscador o el estado la tabla vuelve a la primera página', () => {
      component.tableFirst = 30;
      component.onListFilterChange();
      expect(component.tableFirst).toBe(0);
    });

    it('se combina con el filtro de estado', () => {
      component.filterCustomer = 'pérez';
      component.filterStatus = 'PENDING';
      expect(component.filteredPayments.map((p) => p.id)).toEqual(['p3']);
    });

    it('sin resultados por un filtro dice que ninguno coincide; sin filtros, que no hay cobros', () => {
      component.filterCustomer = 'nadie';
      expect(component.filteredPayments.length).toBe(0);
      expect(component.emptyMessage).toBe('Ningún cobro coincide con el filtro.');

      component.filterCustomer = '';
      component.payments = [];
      expect(component.emptyMessage).toBe('Sin cobros registrados.');

      component.filterCollectorId = 'u-adm';
      expect(component.emptyMessage).toBe('Ningún cobro coincide con el filtro.');
    });

    it('no recarga del back: filtra la lista ya cargada', () => {
      component.filterCustomer = 'maria';
      void component.filteredPayments;
      expect(payments.list).not.toHaveBeenCalled();
    });
  });
});
