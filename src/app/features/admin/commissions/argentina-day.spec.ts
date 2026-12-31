import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { HeaderService } from '../../../core/services/header.service';
import { CollectorCommissionsComponent } from '../../collector/commissions/collector-commissions.component';
import { SellerCommissionsComponent } from '../../seller/commissions/seller-commissions.component';
import { Liquidation } from '../models/commission.model';
import { argentinaDay, formatArgentinaDay } from './argentina-day';
import { CommissionsService } from './commissions.service';
import { currentSalaryWeek } from './salary-week';

describe('argentinaDay: no depende del texto de format() (#243)', () => {
  // 01:30 UTC del 15 es todavía el lunes 14 en Argentina.
  const instant = '2026-12-15T01:30:00Z';

  it('con un ICU que escribe M/D/YYYY para en-CA sigue dando el día correcto', () => {
    // `format` es un getter que devuelve la función ya ligada al formateador.
    spyOnProperty(Intl.DateTimeFormat.prototype, 'format', 'get').and.returnValue(
      () => '12/14/2026',
    );
    expect(argentinaDay(instant)).toBe('2026-12-14');
    expect(formatArgentinaDay(instant)).toBe('14/12/2026');
    expect(currentSalaryWeek(new Date(instant))).toBe('2026-12-14');
  });

  it('sin instante devuelve vacío', () => {
    expect(argentinaDay(null)).toBe('');
  });
});

describe('Día de pago en Argentina (#243)', () => {
  // 01:30 UTC del 15 es todavía el 14 en Argentina.
  const liquidation = {
    id: 'l1',
    weekStart: '2026-12-07',
    weekEnd: '2026-12-12',
    paidAt: '2026-12-15T01:30:00Z',
    paymentMethod: 'CASH',
    commissionsTotal: 300,
    salaryAmount: 0,
    totalPaid: 300,
  } as Liquidation;

  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        {
          provide: CommissionsService,
          useValue: { getCommissions: () => of([]), getLiquidations: () => of([liquidation]) },
        },
        {
          provide: HeaderService,
          useValue: jasmine.createSpyObj('HeaderService', ['set', 'reset']),
        },
      ],
    }),
  );

  for (const component of [SellerCommissionsComponent, CollectorCommissionsComponent]) {
    it(`${component.name}: la tabla y la tarjeta muestran el día argentino`, () => {
      const fixture = TestBed.createComponent<object>(component);
      fixture.detectChanges();
      const text = (fixture.nativeElement as HTMLElement).textContent!;
      expect(text.split('14/12/2026').length - 1).toBe(2);
      expect(text).not.toContain('15/12/2026');
    });
  }
});
