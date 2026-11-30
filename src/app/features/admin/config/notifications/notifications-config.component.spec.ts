import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { NotificationsConfigComponent } from './notifications-config.component';
import { NotificationsService } from '../../../../core/services/notifications.service';

describe('NotificationsConfigComponent save', () => {
  it('si el guardado falla avisa y conserva los cambios pendientes', () => {
    const svc = jasmine.createSpyObj('NotificationsService', [
      'getPreferences',
      'list',
      'updatePreferences',
    ]);
    const msg = jasmine.createSpyObj('MessageService', ['add']);
    svc.updatePreferences.and.returnValue(throwError(() => ({ status: 500 })));
    TestBed.configureTestingModule({
      imports: [NotificationsConfigComponent],
      providers: [
        { provide: NotificationsService, useValue: svc },
        { provide: MessageService, useValue: msg },
      ],
    });
    const c = TestBed.createComponent(NotificationsConfigComponent).componentInstance;
    c.loading = false;
    c.settings = [{ id: 'PAYMENT_RECEIVED', enabled: true } as any];
    (c as any).original = new Map([['PAYMENT_RECEIVED', { enabled: false, frequency: 'INSTANT' }]]);
    c.hasChanges = true;
    c.save();
    expect(svc.updatePreferences).toHaveBeenCalled();
    expect(c.saving).toBeFalse();
    expect(c.hasChanges).toBeTrue();
    expect(msg.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
  });
});

describe('NotificationsConfigComponent frecuencia', () => {
  /** Crea el componente con preferencias cargadas desde un servicio falso. */
  const setup = (prefs: unknown[]) => {
    const svc = jasmine.createSpyObj('NotificationsService', [
      'getPreferences',
      'list',
      'updatePreferences',
    ]);
    svc.getPreferences.and.returnValue(of(prefs));
    svc.list.and.returnValue(of({ items: [], total: 0, page: 1, limit: 10 }));
    TestBed.configureTestingModule({
      imports: [NotificationsConfigComponent],
      providers: [
        { provide: NotificationsService, useValue: svc },
        { provide: MessageService, useValue: jasmine.createSpyObj('MessageService', ['add']) },
      ],
    });
    const c = TestBed.createComponent(NotificationsConfigComponent).componentInstance;
    c.ngOnInit();
    return { c, svc };
  };
  const pref = (type: string, frequency: string) => ({
    type,
    enabled: true,
    frequency,
    updated_at: '2026-01-01T00:00:00Z',
  });

  it('carga la frecuencia y marca qué tipos admiten resumen diario', () => {
    const { c } = setup([pref('MORA', 'DAILY'), pref('CASH_REGISTER', 'INSTANT')]);
    const mora = c.settings.find((s) => s.id === 'MORA')!;
    const cash = c.settings.find((s) => s.id === 'CASH_REGISTER')!;
    expect(mora.frequency).toBe('DAILY');
    expect(mora.supportsDaily).toBeTrue();
    expect(cash.frequency).toBe('INSTANT');
    expect(cash.supportsDaily).toBeFalse();
  });

  it('cambiar solo la frecuencia habilita guardar y manda solo frequency', () => {
    const { c, svc } = setup([pref('MORA', 'DAILY'), pref('NEW_CUSTOMER', 'DAILY')]);
    svc.updatePreferences.and.returnValue(of([pref('MORA', 'INSTANT')]));
    c.settings.find((s) => s.id === 'MORA')!.frequency = 'INSTANT';
    c.onSettingChange();
    expect(c.hasChanges).toBeTrue();
    c.save();
    expect(svc.updatePreferences).toHaveBeenCalledWith([{ type: 'MORA', frequency: 'INSTANT' }]);
    expect(c.hasChanges).toBeFalse();
  });

  it('volver a la frecuencia original no deja cambios pendientes', () => {
    const { c } = setup([pref('MORA', 'DAILY')]);
    const mora = c.settings[0];
    mora.frequency = 'INSTANT';
    c.onSettingChange();
    mora.frequency = 'DAILY';
    c.onSettingChange();
    expect(c.hasChanges).toBeFalse();
  });
});
