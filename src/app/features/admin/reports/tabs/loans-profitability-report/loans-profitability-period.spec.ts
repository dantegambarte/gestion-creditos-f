import {
  bucketLabel,
  periodLabel,
  rangeFor,
  seriesGroupBy,
  shiftAnchor,
} from './loans-profitability-period';

// Sábado 12/12/2026: la semana va del lunes 7 al domingo 13.
const SAT = new Date(2026, 11, 12);

describe('loans-profitability-period', () => {
  describe('rangeFor', () => {
    it('día, semana (lunes a domingo), mes y año', () => {
      expect(rangeFor('day', SAT)).toEqual({ dateFrom: '2026-12-12', dateTo: '2026-12-12' });
      expect(rangeFor('week', SAT)).toEqual({ dateFrom: '2026-12-07', dateTo: '2026-12-13' });
      expect(rangeFor('month', SAT)).toEqual({ dateFrom: '2026-12-01', dateTo: '2026-12-31' });
      expect(rangeFor('year', SAT)).toEqual({ dateFrom: '2026-01-01', dateTo: '2026-12-31' });
    });

    it('un domingo cierra la semana que empezó el lunes anterior', () => {
      expect(rangeFor('week', new Date(2026, 11, 13))).toEqual({
        dateFrom: '2026-12-07',
        dateTo: '2026-12-13',
      });
    });

    it('febrero termina el 28 (o el 29 en bisiesto)', () => {
      expect(rangeFor('month', new Date(2026, 1, 10)).dateTo).toBe('2026-02-28');
      expect(rangeFor('month', new Date(2028, 1, 10)).dateTo).toBe('2028-02-29');
    });
  });

  describe('shiftAnchor', () => {
    it('mueve un día, una semana, un mes o un año', () => {
      expect(rangeFor('day', shiftAnchor('day', SAT, -1)).dateFrom).toBe('2026-12-11');
      expect(rangeFor('week', shiftAnchor('week', SAT, 1)).dateFrom).toBe('2026-12-14');
      expect(rangeFor('month', shiftAnchor('month', SAT, 1)).dateFrom).toBe('2027-01-01');
      expect(rangeFor('year', shiftAnchor('year', SAT, -1)).dateFrom).toBe('2025-01-01');
    });

    it('desde el 31 de marzo, el mes anterior es febrero (no salta a marzo)', () => {
      const prev = shiftAnchor('month', new Date(2026, 2, 31), -1);
      expect(rangeFor('month', prev).dateFrom).toBe('2026-02-01');
    });

    it('no modifica la fecha recibida', () => {
      const anchor = new Date(2026, 11, 12);
      shiftAnchor('month', anchor, 1);
      expect(anchor.getMonth()).toBe(11);
    });
  });

  it('la serie se agrupa un nivel más abajo que el período', () => {
    expect(seriesGroupBy('day')).toBe('day');
    expect(seriesGroupBy('week')).toBe('day');
    expect(seriesGroupBy('month')).toBe('week');
    expect(seriesGroupBy('year')).toBe('month');
  });

  it('periodLabel describe el período elegido', () => {
    expect(periodLabel('day', SAT)).toBe('12/12/2026');
    expect(periodLabel('week', SAT)).toBe('Semana del 07/12 al 13/12');
    expect(periodLabel('month', SAT)).toBe('Diciembre 2026');
    expect(periodLabel('year', SAT)).toBe('2026');
  });

  it('bucketLabel nombra cada fila de la serie', () => {
    expect(bucketLabel('day', '2026-12-07')).toBe('07/12');
    expect(bucketLabel('week', '2026-12-07')).toBe('Semana del 07/12');
    expect(bucketLabel('month', '2026-03-01')).toBe('Marzo 2026');
    expect(bucketLabel('year', '2026-01-01')).toBe('2026');
  });
});
