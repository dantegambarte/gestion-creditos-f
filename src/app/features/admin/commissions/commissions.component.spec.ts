import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { FormatService } from '../../../core/services/format.service';
import { HeaderService } from '../../../core/services/header.service';
import { CompanySettingsService } from '../config/services/company-settings.service';
import { UsersService } from '../users/users.service';
import { CommissionsComponent } from './commissions.component';
import { CommissionsService } from './commissions.service';

describe('CommissionsComponent', () => {
  let component: CommissionsComponent;
  let fixture: ComponentFixture<CommissionsComponent>;
  let commissionsSpy: jasmine.SpyObj<CommissionsService>;

  beforeEach(async () => {
    commissionsSpy = jasmine.createSpyObj('CommissionsService', [
      'getCommissions',
      'getAdminLiquidations',
      'getSalary',
    ]);
    const usersSpy = jasmine.createSpyObj<UsersService>('UsersService', ['list', 'listCollectors']);
    const formatSpy = jasmine.createSpyObj<FormatService>('FormatService', ['currency']);

    commissionsSpy.getCommissions.and.returnValue(of([]));
    commissionsSpy.getAdminLiquidations.and.returnValue(of({ items: [], totalToPay: 0 }));
    usersSpy.list.and.returnValue(of([]));
    usersSpy.listCollectors.and.returnValue(of([]));
    formatSpy.currency.and.callFake((value) => `$${value}`);

    await TestBed.configureTestingModule({
      imports: [CommissionsComponent],
      providers: [
        { provide: CommissionsService, useValue: commissionsSpy },
        { provide: UsersService, useValue: usersSpy },
        { provide: CompanySettingsService, useValue: {} },
        {
          provide: HeaderService,
          useValue: jasmine.createSpyObj('HeaderService', ['set', 'reset']),
        },
        { provide: FormatService, useValue: formatSpy },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CommissionsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('carga las comisiones disponibles y las liquidaciones pendientes', () => {
    expect(commissionsSpy.getCommissions).toHaveBeenCalledWith({ available: true });
    expect(commissionsSpy.getAdminLiquidations).toHaveBeenCalledWith({
      status: 'PENDING',
      userId: null,
    });
    expect(component.vm.activeTab()).toBe('disponibles');
    expect(fixture.nativeElement.textContent).toContain('No hay comisiones para liquidar');
  });

  it('recarga todo cuando una acción cambia los datos', () => {
    component.actions.notifyChanged();
    expect(commissionsSpy.getCommissions).toHaveBeenCalledTimes(2);
    expect(commissionsSpy.getAdminLiquidations).toHaveBeenCalledTimes(2);
  });
});
