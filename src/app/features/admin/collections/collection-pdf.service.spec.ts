import { TestBed } from '@angular/core/testing';
import {
  CollectionPdfService,
  groupPlanillaEntries,
  paginatePlanillaBlocks,
  planillaRowFallbackText,
} from './collection-pdf.service';
import { PlanillaEntry } from '../models/interface/sheet';

describe('CollectionPdfService.mapDetailToResult', () => {
  it('el total del encabezado coincide con la suma de filas en cuotas parciales', () => {
    const svc = TestBed.inject(CollectionPdfService);
    const item = (amountDue: number, remaining: number | null): any => ({
      customerName: 'C',
      customerPhone: null,
      customerAddress: null,
      creditId: 'cr',
      creditType: 'SALE',
      installmentNumber: 1,
      amountDue,
      amountPaid: amountDue - (remaining ?? amountDue),
      remainingAmount: remaining,
      dueDate: '2026-11-25',
      installmentStatus: 'PENDING',
      collectionReference: '',
      additionalInstallmentsCount: 0,
    });
    const result = svc.mapDetailToResult({
      id: 's1',
      collectorId: 'c1',
      collectorName: 'Luis',
      sheetDate: '2026-11-25',
      items: [item(1000, 400), item(500, null)],
    } as any);
    const rowsSum = result.entries.reduce((s, e) => s + e.amount, 0);
    expect(rowsSum).toBe(900);
    expect(result.totalAmount).toBe(rowsSum);
  });
});

describe('PDF agrupado por cliente (#197)', () => {
  /** Arma una fila mínima del PDF para los tests de agrupación. */
  const entry = (
    clientName: string,
    customerId: string | null | undefined,
    overdue: number | null | undefined,
    additional = 0,
  ): PlanillaEntry => ({
    clientName,
    clientDni: 'N/D',
    clientPhone: null,
    clientAddress: null,
    creditId: `cr-${clientName}`,
    creditType: 'SALE',
    installmentNumber: 1,
    amount: 100,
    paidAmount: 0,
    dueDate: '2026-12-01',
    paymentStatus: 'EN_MORA',
    collectionReference: '',
    additionalInstallmentsCount: additional,
    customerId,
    customerOverdueInstallmentsCount: overdue,
  });

  it('agrupa por cliente aunque el back mande los créditos separados', () => {
    const groups = groupPlanillaEntries([
      entry('Ana', 'c-ana', 3),
      entry('Beto', 'c-beto', 0),
      entry('Ana', 'c-ana', 3),
    ]);
    expect(groups.map((g) => g.key)).toEqual(['c-ana', 'c-beto']);
    expect(groups[0].entries.length).toBe(2);
    expect(groups[1].entries.length).toBe(1);
  });

  it('muestra "Tiene N cuotas vencidas" y lo oculta con N = 0', () => {
    const [ana, beto] = groupPlanillaEntries([
      entry('Ana', 'c-ana', 3),
      entry('Beto', 'c-beto', 0),
    ]);
    expect(ana.notice).toBe('Tiene 3 cuotas vencidas');
    expect(beto.notice).toBeNull();
    expect(planillaRowFallbackText(entry('Ana', 'c-ana', 3, 2))).toBeNull();
  });

  it('sin total del cliente cae al "Además adeuda N más" por fila', () => {
    const old = entry('Ana', null, null, 2);
    const [group] = groupPlanillaEntries([old]);
    expect(group.notice).toBeNull();
    expect(planillaRowFallbackText(old)).toBe('Además adeuda 2 cuotas más.');
  });

  it('sin customerId mantiene el agrupado anterior por nombre consecutivo', () => {
    const groups = groupPlanillaEntries([
      entry('Ana', null, null),
      entry('Ana', null, null),
      entry('Beto', null, null),
      entry('Ana', null, null),
    ]);
    expect(groups.map((g) => g.entries.length)).toEqual([2, 1, 1]);
  });

  it('mapDetailToResult pasa customerId y el total de vencidas', () => {
    const svc = TestBed.inject(CollectionPdfService);
    const result = svc.mapDetailToResult({
      id: 's1',
      collectorId: 'c1',
      collectorName: 'Luis',
      sheetDate: '2026-12-01',
      items: [
        {
          customerName: 'Ana',
          customerId: 'c-ana',
          customerOverdueInstallmentsCount: 4,
          amountDue: 100,
          amountPaid: 0,
          remainingAmount: null,
          installmentStatus: 'OVERDUE',
          additionalInstallmentsCount: 0,
        },
      ],
    } as any);
    expect(result.entries[0].customerId).toBe('c-ana');
    expect(result.entries[0].customerOverdueInstallmentsCount).toBe(4);
  });
});

describe('paginatePlanillaBlocks', () => {
  const header = (rows: number[]) => ({
    kind: 'header' as const,
    height: 7,
    pairedRowHeight: rows[0],
    groupHeight: 7 + rows.reduce((a, b) => a + b, 0),
  });
  const row = (height: number) => ({ kind: 'row' as const, height });

  it('pasa el cliente entero a la página siguiente si no entra completo', () => {
    // Página de 50: el primer cliente usa 21; el segundo (7 + 14 + 14 = 35) no entra en los 29 restantes.
    const blocks = [header([14]), row(14), header([14, 14]), row(14), row(14)];
    const pages = paginatePlanillaBlocks(blocks, 50);
    expect(pages.length).toBe(2);
    expect(pages[0].length).toBe(2);
    expect(pages[1][0].kind).toBe('header');
    expect(pages[1].length).toBe(3);
  });

  it('un cliente más alto que una página solo garantiza encabezado + primera fila', () => {
    const blocks = [header([14, 14, 14, 14]), row(14), row(14), row(14), row(14)];
    const pages = paginatePlanillaBlocks(blocks, 40);
    expect(pages[0][0].kind).toBe('header');
    expect(pages[0][1].kind).toBe('row');
    expect(pages.flat().length).toBe(blocks.length);
  });
});
