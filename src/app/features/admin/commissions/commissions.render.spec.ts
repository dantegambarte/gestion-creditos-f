import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';

import { FormatService } from '../../../core/services/format.service';
import { HeaderService } from '../../../core/services/header.service';
import { AdminLiquidation, AdminLiquidationList, Commission } from '../models/commission.model';
import { CompanySettingsService } from '../config/services/company-settings.service';
import { UsersService } from '../users/users.service';
import { CommissionsComponent } from './commissions.component';
import { CommissionsService } from './commissions.service';

const liquidation = (id: string, status: 'PENDING' | 'PAID') =>
  ({
    id,
    userId: 'u1',
    userName: 'Vera Quintana',
    status,
    weekStart: '2026-12-07',
    weekEnd: '2026-12-12',
    commissionsTotal: 300,
    salaryAmount: 0,
    totalPaid: 300,
    commissionsCount: 1,
  }) as AdminLiquidation;

describe('CommissionsComponent (pantalla renderizada)', () => {
  let fixture: ComponentFixture<CommissionsComponent>;
  let component: CommissionsComponent;
  let api: jasmine.SpyObj<CommissionsService>;

  const all = (selector: string): HTMLElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));
  const click = (element: Element | null | undefined) => {
    (element as HTMLElement).click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    api = jasmine.createSpyObj<CommissionsService>('CommissionsService', [
      'getCommissions',
      'getAdminLiquidations',
      'getSalary',
      'getLiquidation',
      'payLiquidation',
      'createLiquidation',
      'updateLiquidation',
    ]);
    api.getCommissions.and.returnValue(
      of([{ id: 'c1', userId: 'u1', userName: 'Vera Quintana', amount: 300 } as Commission]),
    );
    api.getAdminLiquidations.and.returnValue(
      of({
        items: [liquidation('l1', 'PENDING'), liquidation('l2', 'PAID')],
        totalToPay: 300,
      }),
    );
    api.getSalary.and.returnValue(throwError(() => ({ status: 404 })));
    api.getLiquidation.and.returnValue(of(liquidation('l1', 'PENDING')));
    api.payLiquidation.and.returnValue(of(liquidation('l1', 'PAID')));
    const users = jasmine.createSpyObj<UsersService>('UsersService', ['list', 'listCollectors']);
    users.list.and.returnValue(of([]));
    users.listCollectors.and.returnValue(of([]));
    const format = jasmine.createSpyObj<FormatService>('FormatService', ['currency']);
    format.currency.and.callFake((value) => `$${value}`);

    await TestBed.configureTestingModule({
      imports: [CommissionsComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CommissionsService, useValue: api },
        { provide: UsersService, useValue: users },
        { provide: CompanySettingsService, useValue: {} },
        {
          provide: HeaderService,
          useValue: jasmine.createSpyObj('HeaderService', ['set', 'reset']),
        },
        { provide: FormatService, useValue: format },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CommissionsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const openLiquidations = () => {
    component.vm.setTab('liquidaciones');
    fixture.detectChanges();
  };

  it('solo la pendiente ofrece editar, liquidar y cancelar, y cada botón llega a su acción', () => {
    const view = spyOn(component.list, 'openDetail');
    const edit = spyOn(component.list, 'openEdit');
    const pay = spyOn(component.actions, 'openPay');
    const cancel = spyOn(component.actions, 'openCancel');
    openLiquidations();
    const [pendingRow, paidRow] = all('[data-cy="liquidation-row"]');
    const button = (row: HTMLElement, name: string) =>
      row.querySelector(`[data-cy="liquidation-${name}"] button`);

    for (const name of ['edit', 'pay', 'cancel']) expect(button(paidRow, name)).toBeNull();
    for (const name of ['view', 'edit', 'pay', 'cancel']) click(button(pendingRow, name));

    for (const spy of [view, edit, pay, cancel]) {
      expect(spy).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'l1' }));
    }
  });

  it('la confirmación muestra los datos y paga', () => {
    openLiquidations();
    click(all('[data-cy="liquidation-row"] [data-cy="liquidation-pay"] button')[0]);
    expect(all('[data-cy="confirm-total"]')[0].textContent).toContain('$300');
    click(all('[data-cy="confirm-submit"] button')[0]);
    expect(api.payLiquidation).toHaveBeenCalledOnceWith('l1', {
      paymentMethod: 'CASH',
      expectedTotal: 300,
    });
  });

  it('el check de la lista llega a la selección', () => {
    component.available.setEmployee('u1');
    fixture.detectChanges();
    click(all('[data-cy="commission-check"]')[0]);
    expect([...component.available.selectedIds()]).toEqual(['c1']);
  });

  it('"Total a pagar" no muestra un monto mientras carga ni con error', () => {
    openLiquidations();
    const card = () => all('[data-cy="total-to-pay-card"]')[0].textContent;
    expect(card()).toContain('$300');

    api.getAdminLiquidations.and.returnValue(new Subject<AdminLiquidationList>());
    component.list.load();
    fixture.detectChanges();
    expect(card()).not.toContain('$');

    api.getAdminLiquidations.and.returnValue(throwError(() => ({ status: 500, message: 'x' })));
    component.list.load();
    fixture.detectChanges();
    expect(card()).not.toContain('$');
  });

  it('"Total a pagar" aparece solo con el filtro de pendientes', () => {
    openLiquidations();
    expect(all('[data-cy="total-to-pay-card"]').length).toBe(1);

    component.list.setStatus('PAID');
    fixture.detectChanges();
    expect(all('[data-cy="total-to-pay-card"]').length).toBe(0);

    component.list.setStatus('CANCELLED');
    fixture.detectChanges();
    expect(all('[data-cy="total-to-pay-card"]').length).toBe(0);
  });

  it('el selector de semana aparece solo con el sueldo incluido, en los tres lugares', () => {
    const selectors = () => all('[data-cy="salary-week"]').length;
    api.getSalary.and.returnValue(of({ userId: 'u1', weeklyAmount: 1000, active: true }));
    component.available.setEmployee('u1');
    fixture.detectChanges();
    expect(selectors()).toBe(0);
    component.available.setIncludeSalary(true);
    fixture.detectChanges();
    expect(selectors()).toBe(1);

    component.available.setIncludeSalary(false);
    const saved = {
      ...liquidation('l1', 'PENDING'),
      salaryAmount: 1000,
      salaryWeekStart: '2026-12-14',
    };
    api.getLiquidation.and.returnValue(of(saved));
    component.actions.openPay(saved);
    fixture.detectChanges();
    expect(selectors()).toBe(1);
    component.actions.close();

    api.getLiquidation.and.returnValue(of({ ...saved, commissions: [] }));
    component.list.openEdit(saved);
    fixture.detectChanges();
    expect(selectors()).toBe(1);
    component.list.setEditIncludeSalary(false);
    fixture.detectChanges();
    expect(selectors()).toBe(0);
  });

  it('la lista y el detalle muestran la semana del sueldo', () => {
    const saved = {
      ...liquidation('l1', 'PENDING'),
      salaryAmount: 1000,
      salaryWeekStart: '2026-12-28',
    };
    api.getAdminLiquidations.and.returnValue(of({ items: [saved], totalToPay: 300 }));
    api.getLiquidation.and.returnValue(of(saved));
    component.list.load();
    openLiquidations();
    const week = '28/12/2026 al 02/01/2027';
    expect(all('[data-cy="liquidation-row"]')[0].textContent).toContain(week);
    expect(all('[data-cy="admin-liquidations-mobile-card"]')[0].textContent).toContain(week);
    component.list.openDetail(saved);
    fixture.detectChanges();
    expect(all('[data-cy="detail-dialog"]')[0].textContent).toContain(week);
  });

  describe('Escape con una lista abierta', () => {
    const escape = async (target: Element) => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
      fixture.detectChanges();
      await fixture.whenStable();
    };
    /** Abre la lista, y verifica que el primer Escape la cierra y el segundo el diálogo. */
    const check = async (selector: string, open: () => unknown, from?: Element) => {
      fixture.detectChanges();
      await fixture.whenStable();
      const dropdown = all(selector)[0];
      click(dropdown.querySelector('.p-dropdown'));
      await fixture.whenStable();
      const focus = dropdown.querySelector('[role="combobox"]')!;
      expect(focus.getAttribute('aria-expanded')).toBe('true');

      // Al clickear el borde de la lista el foco queda en el body.
      await escape(from ?? focus);
      expect(focus.getAttribute('aria-expanded')).toBe('false');
      expect(open()).not.toBeNull();

      await escape(focus);
      expect(open()).toBeNull();
    };
    const saved = {
      ...liquidation('l1', 'PENDING'),
      salaryAmount: 1000,
      salaryWeekStart: '2026-12-14',
    };

    beforeEach(() => {
      api.getSalary.and.returnValue(of({ userId: 'u1', weeklyAmount: 1000, active: true }));
      api.getLiquidation.and.returnValue(of({ ...saved, commissions: [] }));
    });

    for (const selector of ['[data-cy="salary-week"]', '[data-cy="confirm-method-select"]']) {
      it(`en la confirmación (${selector}) cierra primero la lista`, async () => {
        component.actions.openPay(saved);
        await check(selector, () => component.actions.request());
      });
    }

    it('con el foco fuera de la lista también cierra primero la lista', async () => {
      component.list.openEdit(saved);
      await check('[data-cy="salary-week"]', () => component.list.editing(), document.body);
    });

    it('en la edición cierra primero la lista', async () => {
      component.list.openEdit(saved);
      await check('[data-cy="salary-week"]', () => component.list.editing());
    });
  });

  describe('el lunes pasa con el selector ya dibujado', () => {
    const AFTER = '2027-01-04';
    const render = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const nextMonday = () => jasmine.clock().mockDate(new Date('2027-01-04T00:30:00-03:00'));

    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date('2027-01-03T23:30:00-03:00'));
      api.getSalary.and.returnValue(of({ userId: 'u1', weeklyAmount: 1000, active: true }));
      api.createLiquidation.and.returnValue(of(liquidation('l1', 'PENDING')));
      api.updateLiquidation.and.returnValue(of(liquidation('l1', 'PENDING')));
      api.getLiquidation.and.returnValue(of({ ...liquidation('l1', 'PENDING'), commissions: [] }));
    });
    afterEach(() => jasmine.clock().uninstall());

    const choose = async () => {
      component.available.setEmployee('u1');
      component.available.setIncludeSalary(true);
      await render();
      expect(all('[data-cy="salary-week"]').length).toBe(1);
      nextMonday();
    };

    it('guardar usa la semana nueva', async () => {
      await choose();
      component.available.save();
      expect(api.createLiquidation.calls.mostRecent().args[0].salaryWeekStart).toBe(AFTER);
    });

    it('liquidar ahora usa la semana nueva', async () => {
      await choose();
      component.available.payNow();
      await render();
      expect(component.actions.salaryWeek()).toBe(AFTER);
    });

    it('la edición que agrega el sueldo usa la semana nueva', async () => {
      component.list.openEdit(liquidation('l1', 'PENDING'));
      component.list.setEditIncludeSalary(true);
      await render();
      expect(all('[data-cy="salary-week"]').length).toBe(1);
      nextMonday();
      component.list.saveEdit();
      expect(api.updateLiquidation.calls.mostRecent().args[1].salaryWeekStart).toBe(AFTER);
    });
  });

  it('en la edición muestra el aviso de sueldo y deshabilita los checks al guardar', () => {
    api.getSalary.and.returnValue(throwError(() => ({ status: 500 })));
    api.getLiquidation.and.returnValue(
      of({ ...liquidation('l1', 'PENDING'), salaryAmount: 800, commissions: [] }),
    );
    component.list.openEdit({ ...liquidation('l1', 'PENDING'), salaryAmount: 800 });
    fixture.detectChanges();
    expect(all('[data-cy="edit-salary-unknown"]').length).toBe(1);

    component.list.savingEdit.set(true);
    fixture.detectChanges();
    const checks = all('[data-cy="edit-dialog"] input[type="checkbox"]') as HTMLInputElement[];
    expect(checks.length).toBeGreaterThan(2);
    expect(checks.every((c) => c.disabled)).toBeTrue();
  });

  it('sin sueldo vigente lo avisa al pagar y al editar una pendiente con sueldo (#244)', () => {
    const saved = { ...liquidation('l1', 'PENDING'), salaryAmount: 800, totalPaid: 1100 };
    api.getLiquidation.and.returnValue(of({ ...saved, commissions: [] }));

    component.actions.openPay(saved);
    fixture.detectChanges();
    expect(all('[data-cy="confirm-salary-dropped"]')[0].textContent).toContain('$800');
    expect(all('[data-cy="confirm-total"]')[0].textContent).toContain('$300');

    component.actions.close();
    component.list.openEdit(saved);
    fixture.detectChanges();
    expect(all('[data-cy="edit-salary-dropped"]')[0].textContent).toContain('$800');
    expect(all('[data-cy="edit-include-salary"]').length).toBe(0);
  });

  it('exportar: solo las pagadas, y el listado pide elegir empleado', () => {
    openLiquidations();
    const [pendingRow, paidRow] = all('[data-cy="liquidation-row"]');
    expect(pendingRow.querySelector('[data-cy="liquidation-pdf"]')).toBeNull();
    expect(paidRow.querySelector('[data-cy="liquidation-pdf"]')).not.toBeNull();
    expect(paidRow.querySelector('[data-cy="liquidation-excel"]')).not.toBeNull();
    const listButtons = () =>
      ['export-list-pdf', 'export-list-excel'].map(
        (id) => all(`[data-cy="${id}"] button`)[0] as HTMLButtonElement,
      );
    const notice = 'Elegí un empleado para exportar su listado';
    expect(listButtons().every((b) => b.disabled)).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain(notice);

    component.list.setStatus('PAID');
    component.list.setEmployee('u1');
    fixture.detectChanges();
    expect(listButtons().some((b) => b.disabled)).toBeFalse();
    expect(fixture.nativeElement.textContent).not.toContain(notice);

    for (const status of ['PENDING', 'CANCELLED'] as const) {
      component.list.setStatus(status);
      fixture.detectChanges();
      expect(listButtons().every((b) => b.disabled)).toBeTrue();
      expect(fixture.nativeElement.textContent).toContain('Solo se exportan las liquidadas');
    }
  });

  it('el filtro de fechas solo se usa en las liquidadas', async () => {
    openLiquidations();
    // NgModel aplica el estado deshabilitado en una microtarea.
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const inputs = () => all('[data-cy="liquidations-date-filter"] input') as HTMLInputElement[];
    expect(inputs().length).toBe(2);
    expect(inputs().every((i) => i.disabled)).toBeTrue();
    component.list.setStatus('PAID');
    await settle();
    expect(inputs().some((i) => i.disabled)).toBeFalse();
  });

  it('"Incluye sueldo" es una marca visible en la tabla y en la tarjeta', () => {
    const saved = {
      ...liquidation('l1', 'PENDING'),
      salaryAmount: 1000,
      salaryWeekStart: '2026-12-28',
    };
    api.getAdminLiquidations.and.returnValue(of({ items: [saved], totalToPay: 300 }));
    component.list.load();
    openLiquidations();
    for (const place of ['liquidation-row', 'admin-liquidations-mobile-card']) {
      const tags = Array.from(all(`[data-cy="${place}"]`)[0].querySelectorAll('.p-tag'));
      const tag = tags.find((t) => t.textContent!.trim() === 'Incluye sueldo');
      expect(tag?.classList).withContext(place).toContain('p-tag-info');
    }
  });

  it('los botones de exportar dicen qué exportan', () => {
    openLiquidations();
    const button = (cy: string) => all(`[data-cy="${cy}"] button`)[0];
    expect(button('export-list-pdf').textContent).toContain('Exportar listado PDF');
    expect(button('export-list-excel').textContent).toContain('Exportar listado Excel');
    expect(button('liquidation-pdf').getAttribute('aria-label')).toBe('Exportar PDF');
    expect(button('liquidation-excel').getAttribute('aria-label')).toBe('Exportar Excel');
  });

  it('las dos pestañas muestran el rol y siempre permiten filtrar', () => {
    component.employees.register([{ userId: 'u1', userName: 'Vera Quintana', userRole: 'SELLER' }]);
    const open = (selector: string) => {
      fixture.detectChanges();
      click(all(`[data-cy="${selector}"] .p-dropdown`)[0]);
      const panel = document.querySelector('.p-dropdown-panel')!;
      expect(panel.textContent).toContain('Vera Quintana · Vendedor');
      expect(panel.querySelector('.p-dropdown-filter')).withContext(selector).not.toBeNull();
      click(all(`[data-cy="${selector}"] .p-dropdown`)[0]);
    };
    open('available-employee-filter');
    openLiquidations();
    open('liquidations-employee-filter');
    expect(component.employees.nameOf('u1')).toBe('Vera Quintana');
  });

  it('sin liquidaciones muestra el estado vacío', () => {
    api.getAdminLiquidations.and.returnValue(of({ items: [], totalToPay: 0 }));
    component.list.load();
    openLiquidations();
    expect(fixture.nativeElement.textContent).toContain('No hay liquidaciones para mostrar');
  });

  it('el detalle de una vieja sin vínculo dice la leyenda exacta', () => {
    api.getLiquidation.and.returnValue(of({ ...liquidation('l2', 'PAID'), commissions: [] }));
    openLiquidations();
    component.list.openDetail(liquidation('l2', 'PAID'));
    fixture.detectChanges();
    const detail = all('[data-cy="detail-dialog"]')[0];
    expect(detail.textContent).toContain(
      'Liquidación anterior al nuevo sistema: sin detalle de comisiones',
    );
    expect(detail.querySelector('[data-cy="detail-export-pdf"]')).not.toBeNull();
  });

  it('el detalle muestra los días de pago y cancelación de Argentina', () => {
    const at = '2026-12-15T01:30:00Z';
    openLiquidations();
    for (const [status, field] of [
      ['PAID', 'paidAt'],
      ['CANCELLED', 'cancelledAt'],
    ] as const) {
      const liq = { ...liquidation('l2', 'PAID'), status, [field]: at };
      api.getLiquidation.and.returnValue(of(liq));
      component.list.openDetail(liq);
      fixture.detectChanges();
      expect(all('[data-cy="detail-dialog"]')[0].textContent)
        .withContext(status)
        .toContain('el 14/12/2026');
    }
  });
});
