import { buildWhatsAppUrl, toWhatsAppNumber } from './whatsapp-link.util';

describe('whatsapp-link.util (#237)', () => {
  const argentine = [
    '3810000000',
    '381 000-0000',
    '03810000000',
    '+54 9 381 000-0000',
    '5493810000000',
    '+54 381 000-0000',
    '543810000000',
    '0054 381 000-0000',
    '0054 9 381 000-0000',
  ];

  argentine.forEach((phone) => {
    it(`normaliza "${phone}" como celular argentino`, () => {
      expect(toWhatsAppNumber(phone)).toBe('5493810000000');
    });
  });

  it('normaliza las características que empiezan con 11 y con 2', () => {
    expect(toWhatsAppNumber('11 4444-5555')).toBe('5491144445555');
    expect(toWhatsAppNumber('0221 400-0000')).toBe('5492214000000');
  });

  const unrecognized = [
    '381 15 000-0000',
    '381 15 512-3456',
    '11 15 4444 5555',
    '+54 9 381 15 512-3456',
    '0054 9 381 15 512-3456',
    '54 9 381 15 512-3456',
    '+54 381 000',
    '400-0000',
    '15 5123-4567',
    '+54 15 5123-4567',
    '5491551234567',
    '+381 15 512-3456',
    '+1 202 555 0100',
    '00 1 202 555 0100',
    'sin datos',
    '',
    '+',
    '00',
  ];

  unrecognized.forEach((phone) => {
    it(`no adivina el destinatario de "${phone}"`, () => {
      expect(toWhatsAppNumber(phone)).toBe('');
    });
  });

  it('arma la URL sin destinatario si no reconoce el número', () => {
    expect(buildWhatsAppUrl('381 15 512-3456', 'Juan')).toBe('https://wa.me/?text=Hola%20Juan!%20');
  });

  it('arma la URL con el saludo codificado', () => {
    expect(buildWhatsAppUrl('381 000-0000', 'José & Ana')).toBe(
      'https://wa.me/5493810000000?text=Hola%20Jos%C3%A9%20%26%20Ana!%20',
    );
  });
});
