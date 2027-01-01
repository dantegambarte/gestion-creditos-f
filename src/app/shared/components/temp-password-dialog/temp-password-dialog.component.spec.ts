import { TempPasswordDialogComponent } from './temp-password-dialog.component';

describe('TempPasswordDialogComponent', () => {
  let component: TempPasswordDialogComponent;
  let openSpy: jasmine.Spy;

  beforeEach(() => {
    component = new TempPasswordDialogComponent();
    component.customerName = 'Test Customer';
    component.customerDni = '00000000';
    component.password = 'FakePass123';
    openSpy = spyOn(window, 'open');
  });

  /** Ejecuta el envío y devuelve la URL con la que se llamó a window.open. */
  function send(phone: string | null): URL {
    component.customerPhone = phone;
    component.sendWhatsApp();
    return new URL(openSpy.calls.mostRecent().args[0] as string);
  }

  it('sends to the international number of a local phone', () => {
    const url = send('381 000-0000');

    expect(url.origin).toBe('https://wa.me');
    expect(url.pathname).toBe('/5493810000000');
    expect(url.searchParams.get('text')).toContain('Usuario: 00000000 (tu DNI)');
    expect(url.searchParams.get('text')).toContain('Contraseña temporal: FakePass123');
    expect(openSpy.calls.mostRecent().args.slice(1)).toEqual(['_blank', 'noopener,noreferrer']);
  });

  ['381 15 512-3456', '11 15 4444 5555', '+381 15 512-3456', '15 5123-4567'].forEach((phone) => {
    it(`sends without recipient for the unrecognized phone "${phone}"`, () => {
      const url = send(phone);

      expect(url.pathname).toBe('/');
      expect(url.searchParams.get('text')).toContain('Contraseña temporal: FakePass123');
    });
  });

  [null, '', 'sin datos'].forEach((phone) => {
    it(`opens without recipient when the phone is ${JSON.stringify(phone)}`, () => {
      send(phone);

      expect(openSpy.calls.mostRecent().args[0]).toMatch(/^https:\/\/wa\.me\/\?text=/);
    });
  });
});
