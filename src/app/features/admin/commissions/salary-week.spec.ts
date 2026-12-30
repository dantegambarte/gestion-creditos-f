import { currentSalaryWeek, salaryWeekLabel, salaryWeekOptions } from './salary-week';

describe('semana del sueldo (hora de Argentina, #243)', () => {
  // Instantes absolutos: el resultado no depende del huso del dispositivo.
  const cases: [string, string][] = [
    ['2027-01-03T23:30:00-03:00', '2026-12-28'],
    ['2027-01-04T00:30:00-03:00', '2027-01-04'],
    ['2027-01-04T02:59:00Z', '2026-12-28'],
    ['2027-01-04T03:00:00Z', '2027-01-04'],
    ['2027-01-01T12:00:00-03:00', '2026-12-28'],
  ];
  for (const [instant, monday] of cases) {
    it(`${instant} cae en la semana del ${monday}`, () => {
      expect(currentSalaryWeek(new Date(instant))).toBe(monday);
    });
  }

  it('la etiqueta va de lunes a domingo y cruza el año', () => {
    expect(salaryWeekLabel('2026-12-28')).toBe('28/12/2026 al 03/01/2027');
  });

  const now = new Date('2027-01-06T12:00:00-03:00');

  it('ofrece la actual y las 11 anteriores', () => {
    const options = salaryWeekOptions([], now);
    expect(options.length).toBe(12);
    expect(options[0]).toEqual({
      value: '2027-01-04',
      label: '04/01/2027 al 10/01/2027 (actual)',
    });
    expect(options[1].label).toBe('28/12/2026 al 03/01/2027');
    expect(options[11].value).toBe('2026-10-19');
  });

  it('agrega la guardada si es más vieja, sin repetir', () => {
    const options = salaryWeekOptions(['2026-08-03', '2026-12-28', null, '2026-08-03'], now);
    expect(options.length).toBe(13);
    expect(options[12]).toEqual({ value: '2026-08-03', label: '03/08/2026 al 09/08/2026' });
  });
});
