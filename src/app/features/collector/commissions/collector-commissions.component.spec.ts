import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { FormatService } from '../../../core/services/format.service';
import { HeaderService } from '../../../core/services/header.service';
import { CommissionsService } from '../../admin/commissions/commissions.service';
import { Liquidation } from '../../admin/models/commission.model';
import { CollectorCommissionsComponent } from './collector-commissions.component';

describe('CollectorCommissionsComponent: semana del sueldo (#243)', () => {
  it('la muestra en la tabla y en la tarjeta', () => {
    const api = jasmine.createSpyObj<CommissionsService>('CommissionsService', [
      'getCommissions',
      'getLiquidations',
    ]);
    api.getCommissions.and.returnValue(of([]));
    api.getLiquidations.and.returnValue(
      of([
        {
          id: 'l1',
          salaryAmount: 1000,
          salaryWeekStart: '2026-12-28',
          paidAt: '2026-12-30T12:00:00Z',
          weekStart: '2026-12-28',
          weekEnd: '2027-01-02',
          paymentMethod: 'CASH',
        } as Liquidation,
      ]),
    );
    const format = jasmine.createSpyObj<FormatService>('FormatService', ['currency']);
    format.currency.and.callFake((value) => `$${value}`);
    TestBed.configureTestingModule({
      imports: [CollectorCommissionsComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CommissionsService, useValue: api },
        {
          provide: HeaderService,
          useValue: jasmine.createSpyObj('HeaderService', ['set', 'reset']),
        },
        { provide: FormatService, useValue: format },
      ],
    });

    const fixture = TestBed.createComponent(CollectorCommissionsComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text.split('Semana 28/12/2026 al 02/01/2027').length - 1).toBe(2);
  });
});
