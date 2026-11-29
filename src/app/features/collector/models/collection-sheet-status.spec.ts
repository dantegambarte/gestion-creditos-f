import { SHEET_STATUS_LABELS, sheetStatusLabel } from './collection.model';

describe('SHEET_STATUS_LABELS', () => {
  it('etiqueta CLOSED', () => expect(SHEET_STATUS_LABELS.CLOSED).toBe('Cerrada'));

  it('etiqueta CANCELLED', () => expect(SHEET_STATUS_LABELS.CANCELLED).toBe('Cancelada'));

  it('mantiene REGENERATED', () => expect(SHEET_STATUS_LABELS.REGENERATED).toBe('Regenerada'));
});

describe('sheetStatusLabel', () => {
  it('traduce un estado conocido', () => expect(sheetStatusLabel('CLOSED')).toBe('Cerrada'));

  it('devuelve el valor crudo si el estado es desconocido', () =>
    expect(sheetStatusLabel('ARCHIVED')).toBe('ARCHIVED'));
});
