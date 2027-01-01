import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';

import { AdminLiquidation, AdminLiquidationList } from '../models/commission.model';
import { CompanySettings } from '../config/models/interfaces/company-settings.model';
import { CompanySettingsService } from '../config/services/company-settings.service';
import { UsersService } from '../users/users.service';
import { CommissionEmployeesStore } from './commission-employees.store';
import { CommissionsService } from './commissions.service';
import { LiquidationActionsFacade } from './liquidation-actions.facade';
import { LiquidationExportFacade } from './liquidation-export.facade';
import { ExporterLoadError, LiquidationExportService } from './liquidation-export.service';
import { LiquidationsFacade } from './liquidations.facade';

const paid = (over: Partial<AdminLiquidation> = {}) =>
  ({
    id: 'l1',
    userId: 'u1',
    userName: 'Vera Quintana',
    status: 'PAID',
    commissions: [],
    ...over,
  }) as AdminLiquidation;

describe('Filtro por fecha y exportación de liquidaciones (#243)', () => {
  let api: jasmine.SpyObj<CommissionsService>;
  let files: jasmine.SpyObj<LiquidationExportService>;
  let msg: jasmine.SpyObj<MessageService>;
  let company: jasmine.SpyObj<CompanySettingsService>;
  const data = { system_name: 'Comercio Ficticio' } as CompanySettings['company'];
  const settings = { company: data } as CompanySettings;
  let list: LiquidationsFacade;
  let exporter: LiquidationExportFacade;
  const result = (items: AdminLiquidation[]) => of({ items, totalToPay: 0 });

  beforeEach(() => {
    api = jasmine.createSpyObj<CommissionsService>('CommissionsService', [
      'getAdminLiquidations',
      'getLiquidation',
    ]);
    api.getAdminLiquidations.and.returnValue(result([paid()]));
    files = jasmine.createSpyObj<LiquidationExportService>('LiquidationExportService', [
      'exportOne',
      'exportList',
    ]);
    files.exportOne.and.resolveTo();
    files.exportList.and.resolveTo();
    msg = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    company = jasmine.createSpyObj<CompanySettingsService>('CompanySettingsService', ['get']);
    company.get.and.returnValue(of(settings));
    TestBed.configureTestingModule({
      providers: [
        LiquidationsFacade,
        LiquidationExportFacade,
        CommissionEmployeesStore,
        { provide: CommissionsService, useValue: api },
        { provide: LiquidationExportService, useValue: files },
        { provide: MessageService, useValue: msg },
        { provide: CompanySettingsService, useValue: company },
        { provide: UsersService, useValue: { list: () => of([]) } },
        { provide: LiquidationActionsFacade, useValue: {} },
      ],
    });
    list = TestBed.inject(LiquidationsFacade);
    exporter = TestBed.inject(LiquidationExportFacade);
    list.status.set('PAID');
  });

  const lastQuery = () => api.getAdminLiquidations.calls.mostRecent().args[0];

  it('manda el día elegido en el calendario, sin correrlo por zona horaria', () => {
    list.setDateFrom(new Date(2026, 11, 1, 0, 0));
    list.setDateTo(new Date(2026, 11, 31, 23, 59));
    expect(lastQuery()).toEqual({
      status: 'PAID',
      userId: null,
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
    });
    list.setDateFrom(null);
    list.setDateTo(null);
    expect(lastQuery()).toEqual({ status: 'PAID', userId: null });
  });

  it('nunca deja un rango invertido', () => {
    list.setDateTo(new Date(2026, 11, 10));
    list.setDateFrom(new Date(2026, 11, 20));
    expect(list.dateTo()).toBeNull();
    list.setDateTo(new Date(2026, 11, 5));
    expect(list.dateFrom()).toBeNull();
  });

  it('en pendientes y canceladas no filtra por fecha', () => {
    list.setDateFrom(new Date(2026, 11, 1));
    list.setStatus('PENDING');
    expect(lastQuery()).toEqual({ status: 'PENDING', userId: null });
  });

  it('descarta la respuesta vieja cuando cambia el rango', () => {
    const slow = new Subject<AdminLiquidationList>();
    api.getAdminLiquidations.and.returnValue(slow);
    list.setDateFrom(new Date(2026, 11, 1));
    api.getAdminLiquidations.and.returnValue(result([paid({ id: 'nueva' })]));
    list.setDateFrom(new Date(2026, 11, 2));
    slow.next({ items: [paid({ id: 'vieja' })], totalToPay: 1 });
    expect(list.items().map((l) => l.id)).toEqual(['nueva']);
  });

  it('el listado pide las pagadas del empleado con el rango y las comisiones', async () => {
    list.setEmployee('u1');
    list.setDateFrom(new Date(2026, 11, 1));
    await exporter.exportList('pdf');
    expect(lastQuery()).toEqual({
      status: 'PAID',
      userId: 'u1',
      dateFrom: '2026-12-01',
      includeCommissions: true,
    });
    expect(files.exportList).toHaveBeenCalledOnceWith(
      [paid()],
      { dateFrom: '2026-12-01', dateTo: null },
      'pdf',
      data,
    );
  });

  it('con pendientes o canceladas en pantalla no exporta el listado', async () => {
    list.setEmployee('u1');
    for (const status of ['PENDING', 'CANCELLED'] as const) {
      list.status.set(status);
      api.getAdminLiquidations.calls.reset();
      await exporter.exportList('pdf');
      expect(api.getAdminLiquidations).not.toHaveBeenCalled();
    }
    expect(files.exportList).not.toHaveBeenCalled();
  });

  it('un error inesperado se muestra en español y el mensaje del back se respeta', async () => {
    const shown = async (status: number, message: string) => {
      api.getLiquidation.and.returnValue(throwError(() => ({ status, message })));
      await exporter.exportOne(paid(), 'pdf');
      return msg.add.calls.mostRecent().args[0].detail;
    };
    const unreadable = 'No se pudieron leer las liquidaciones. Reintentá.';
    expect(await shown(200, 'Unterminated string in JSON at position 10')).toBe(unreadable);
    expect(await shown(502, 'Http failure response for http://x/api: 502')).toBe(unreadable);
    expect(await shown(404, 'Liquidación no encontrada')).toBe('Liquidación no encontrada');
  });

  it('sin empleado no pide ni genera nada', async () => {
    await exporter.exportList('xlsx');
    expect(api.getAdminLiquidations).not.toHaveBeenCalled();
    expect(files.exportList).not.toHaveBeenCalled();
  });

  it('un listado vacío no genera archivo y lo avisa', async () => {
    list.setEmployee('u1');
    api.getAdminLiquidations.and.returnValue(result([]));
    await exporter.exportList('pdf');
    expect(files.exportList).not.toHaveBeenCalled();
    expect(msg.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ detail: 'No hay liquidaciones pagadas para exportar.' }),
    );
  });

  it('si el back no manda las comisiones no genera un archivo engañoso', async () => {
    list.setEmployee('u1');
    api.getAdminLiquidations.and.returnValue(result([paid({ commissions: undefined })]));
    await exporter.exportList('pdf');
    expect(files.exportList).not.toHaveBeenCalled();
    expect(msg.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
  });

  it('doble clic genera un solo archivo y bloquea mientras tanto', async () => {
    list.setEmployee('u1');
    const slow = new Subject<AdminLiquidationList>();
    api.getAdminLiquidations.and.returnValue(slow);
    const first = exporter.exportList('pdf');
    const second = exporter.exportList('pdf');
    expect(exporter.exporting()).toBeTrue();
    slow.next({ items: [paid()], totalToPay: 0 });
    slow.complete();
    await Promise.all([first, second]);
    expect(files.exportList).toHaveBeenCalledTimes(1);
    expect(exporter.exporting()).toBeFalse();
  });

  it('cambiar de empleado durante la exportación no mezcla datos', async () => {
    list.setEmployee('u1');
    const slow = new Subject<AdminLiquidationList>();
    api.getAdminLiquidations.and.returnValue(slow);
    const running = exporter.exportList('pdf');
    api.getAdminLiquidations.and.returnValue(result([paid({ userId: 'u2' })]));
    list.setEmployee('u2');
    slow.next({ items: [paid()], totalToPay: 0 });
    slow.complete();
    await running;
    expect(files.exportList.calls.mostRecent().args[0].map((l) => l.userId)).toEqual(['u1']);
  });

  it('una sola: lee el detalle vigente y solo si está pagada', async () => {
    api.getLiquidation.and.returnValue(of(paid()));
    await exporter.exportOne(paid({ commissions: undefined }), 'xlsx');
    expect(api.getLiquidation).toHaveBeenCalledOnceWith('l1');
    expect(files.exportOne).toHaveBeenCalledOnceWith(paid(), 'xlsx', data);

    await exporter.exportOne(paid({ status: 'PENDING' }), 'pdf');
    expect(api.getLiquidation).toHaveBeenCalledTimes(1);
  });

  it('pide la empresa de nuevo en cada exportación', async () => {
    list.setEmployee('u1');
    api.getLiquidation.and.returnValue(of(paid()));
    await exporter.exportOne(paid(), 'pdf');
    await exporter.exportList('pdf');
    expect(company.get).toHaveBeenCalledTimes(2);
  });

  it('si no carga la empresa genera el archivo sin ella y avisa', async () => {
    list.setEmployee('u1');
    company.get.and.returnValue(throwError(() => ({ status: 500 })));
    api.getLiquidation.and.returnValue(of(paid()));
    const warning = {
      severity: 'warn',
      detail: 'No se pudieron cargar los datos de la empresa. El archivo sale sin ellos.',
    };

    await exporter.exportOne(paid(), 'pdf');
    expect(files.exportOne).toHaveBeenCalledOnceWith(paid(), 'pdf', null);
    expect(msg.add).toHaveBeenCalledOnceWith(jasmine.objectContaining(warning));

    msg.add.calls.reset();
    await exporter.exportList('xlsx');
    expect(files.exportList).toHaveBeenCalledOnceWith(
      [paid()],
      { dateFrom: null, dateTo: null },
      'xlsx',
      null,
    );
    expect(msg.add).toHaveBeenCalledOnceWith(jasmine.objectContaining(warning));
  });

  it('no exporta si el detalle vigente ya no está pagado', async () => {
    api.getLiquidation.and.returnValue(of(paid({ status: 'PENDING' })));
    await exporter.exportOne(paid(), 'pdf');
    expect(files.exportOne).not.toHaveBeenCalled();
    expect(msg.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
  });

  it('muestra el error en español y libera los botones', async () => {
    api.getLiquidation.and.returnValue(throwError(() => ({ status: 0, message: 'Failed' })));
    await exporter.exportOne(paid(), 'pdf');
    expect(msg.add).toHaveBeenCalledWith(
      jasmine.objectContaining({
        detail: 'No se pudo conectar con el servidor. Revisá tu conexión y reintentá.',
      }),
    );
    expect(exporter.exporting()).toBeFalse();

    api.getLiquidation.and.returnValue(of(paid()));
    spyOn(console, 'error');
    files.exportOne.and.rejectWith(new TypeError('chunk'));
    await exporter.exportOne(paid(), 'pdf');
    expect(msg.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ detail: 'No se pudo generar el archivo. Reintentá.' }),
    );
  });

  it('si no carga el exportador pide recargar y registra el error original', async () => {
    const log = spyOn(console, 'error');
    const original = new TypeError('Failed to fetch dynamically imported module');
    api.getLiquidation.and.returnValue(of(paid()));
    files.exportOne.and.rejectWith(new ExporterLoadError(original));
    await exporter.exportOne(paid(), 'pdf');
    expect(msg.add).toHaveBeenCalledWith(
      jasmine.objectContaining({
        detail: 'No se pudo cargar el exportador. Recargá la página y probá de nuevo.',
      }),
    );
    expect(log).toHaveBeenCalledOnceWith('Falló la exportación de liquidaciones', original);
  });
});
