import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { UsersService } from '../users/users.service';
import { CommissionEmployeesStore } from './commission-employees.store';

describe('CommissionEmployeesStore (#243)', () => {
  let store: CommissionEmployeesStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        CommissionEmployeesStore,
        {
          provide: UsersService,
          useValue: { list: () => of([{ id: 'u1', fullName: 'Ana Pérez', role: 'SELLER' }]) },
        },
      ],
    });
    store = TestBed.inject(CommissionEmployeesStore);
  });

  const labels = () => store.options().map((o) => o.label);

  it('muestra el rol de cada empleado y nameOf devuelve solo el nombre', () => {
    store.load();
    store.register([
      { userId: 'u2', userName: 'Beto', userRole: 'COLLECTOR' },
      { userId: 'u3', userName: 'Carla', userRole: 'SELLER_COLLECTOR' },
      { userId: 'u4', userName: 'Dora', userRole: 'ADMIN' },
      { userId: 'u5', userName: 'Eva', userRole: 'OTRO' },
      { userId: 'u6', userName: 'Fede' },
    ]);
    expect(labels()).toEqual([
      'Ana Pérez · Vendedor',
      'Beto · Cobrador',
      'Carla · Vendedor/Cobrador',
      'Dora · Administrador',
      'Eva',
      'Fede',
    ]);
    expect(store.nameOf('u1')).toBe('Ana Pérez');
  });

  it('una fila sin rol no borra el que ya se conocía', () => {
    store.load();
    store.register([{ userId: 'u1', userName: 'Ana Pérez' }]);
    expect(labels()).toEqual(['Ana Pérez · Vendedor']);
  });
});
