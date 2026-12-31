import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { FormatService } from '../../../core/services/format.service';
import { HeaderService } from '../../../core/services/header.service';
import { User } from '../users/user.model';
import { UsersService } from '../users/users.service';
import { AvailableCommissionsFacade } from './available-commissions.facade';
import { CommissionEmployeesStore } from './commission-employees.store';
import { CommissionsFacade } from './commissions.facade';
import { CommissionsService } from './commissions.service';
import { LiquidationActionsFacade } from './liquidation-actions.facade';
import { LiquidationsFacade } from './liquidations.facade';

describe('CommissionsFacade — sueldos', () => {
  let facade: CommissionsFacade;

  let salarySvc: jasmine.SpyObj<CommissionsService>;

  beforeEach(() => {
    salarySvc = jasmine.createSpyObj<CommissionsService>('CommissionsService', ['getSalary']);
    TestBed.configureTestingModule({
      providers: [
        CommissionsFacade,
        { provide: CommissionsService, useValue: salarySvc },
        { provide: UsersService, useValue: {} },
        { provide: CommissionEmployeesStore, useValue: {} },
        { provide: AvailableCommissionsFacade, useValue: {} },
        { provide: LiquidationsFacade, useValue: {} },
        { provide: LiquidationActionsFacade, useValue: {} },
        { provide: HeaderService, useValue: {} },
        { provide: MessageService, useValue: { add: () => undefined } },
        { provide: FormatService, useValue: {} },
      ],
    });
    facade = TestBed.inject(CommissionsFacade);
  });

  it('el total semanal de sueldos usa el sueldo configurado de cada cobrador y 0 si no tiene', () => {
    facade.collectors.set([
      { id: 'u1', fullName: 'Ana', role: 'COLLECTOR' },
      { id: 'u2', fullName: 'Beto', role: 'COLLECTOR' },
      { id: 'u3', fullName: 'Caro', role: 'COLLECTOR' },
    ] as User[]);
    facade.configuredSalaries.set(
      new Map([
        ['u1', 15000],
        ['u2', 25000],
      ]),
    );
    expect(facade.salaryStats()).toEqual({ collectors: 3, configured: 2, weeklyTotal: 40000 });
  });

  it('el sueldo sale del endpoint de sueldos (#60)', () => {
    salarySvc.getSalary.and.callFake((userId: string) =>
      userId === 'u1'
        ? of({ userId: 'u1', weeklyAmount: 12000, active: true })
        : throwError(() => ({ status: 404 })),
    );
    facade.collectors.set([
      { id: 'u1', fullName: 'Ana', role: 'COLLECTOR' },
      { id: 'u2', fullName: 'Beto', role: 'COLLECTOR' },
    ] as User[]);
    facade.loadConfiguredSalaries();
    expect(facade.salaryRows().map((r) => r.weeklyAmount)).toEqual([12000, 0]);
  });
});
