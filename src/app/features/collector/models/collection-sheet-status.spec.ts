import { SHEET_STATUS_LABELS } from './collection.model';

describe('SHEET_STATUS_LABELS', () => {
  it('etiqueta CLOSED', () => expect(SHEET_STATUS_LABELS.CLOSED).toBe('Cerrada'));

  it('etiqueta CANCELLED', () => expect(SHEET_STATUS_LABELS.CANCELLED).toBe('Cancelada'));

  it('mantiene REGENERATED', () => expect(SHEET_STATUS_LABELS.REGENERATED).toBe('Regenerada'));
});
