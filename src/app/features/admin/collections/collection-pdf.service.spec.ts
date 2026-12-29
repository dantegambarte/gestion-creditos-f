import { TestBed } from '@angular/core/testing';
import {
  CollectionPdfService,
  PDF_LAYOUT,
  groupPlanillaEntries,
  paginatePlanillaBlocks,
  planillaRowFallbackText,
} from './collection-pdf.service';
import { PlanillaEntry } from '../models/interface/sheet';
import { FormatService } from '../../../core/services/format.service';
import { formatIsoDate } from '../../../shared/utils/date-format.util';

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

describe('PDF compacto (#235)', () => {
  /** Arma un detalle con N clientes de una cuota cada uno. */
  const detail = (customers: number): any => ({
    id: 'sheet-235',
    collectorId: 'c1',
    collectorName: 'Juan Perez Gomez',
    sheetDate: '2026-12-01',
    items: Array.from({ length: customers }, (_, i) => ({
      customerName: `Cliente ${i + 1}`,
      customerId: `c-${i + 1}`,
      customerOverdueInstallmentsCount: 3,
      customerPhone: '1155550000',
      customerAddress: 'Calle Falsa 123',
      creditId: `cr-${i + 1}`,
      creditType: 'SALE',
      installmentNumber: 1,
      amountDue: 1500,
      amountPaid: 0,
      remainingAmount: null,
      dueDate: '2026-11-15',
      installmentStatus: 'PENDING',
      collectionReference: 'Cuota 1 - Heladera',
      additionalInstallmentsCount: 0,
    })),
  });

  it('ninguna fuente baja de 7 pt ni los márgenes de 10 mm', () => {
    Object.values(PDF_LAYOUT.font).forEach((size) => expect(size).toBeGreaterThanOrEqual(7));
    const { marginX, marginTop, marginBottom } = PDF_LAYOUT.page;
    [marginX, marginTop, marginBottom].forEach((m) => expect(m).toBeGreaterThanOrEqual(10));
  });

  it('las líneas para escribir a mano entran en la fila con al menos 4 mm cada una', () => {
    const { height, firstLineY, secondLineY } = PDF_LAYOUT.row;
    const { lineOffsetY } = PDF_LAYOUT.handwriting;
    expect(secondLineY + lineOffsetY).toBeLessThan(height);
    expect(firstLineY + lineOffsetY).toBeGreaterThanOrEqual(4);
    expect(secondLineY - firstLineY).toBeGreaterThanOrEqual(4);
  });

  it('entran 17 clientes de una cuota por página y el 18 pasa a la segunda', () => {
    const svc = TestBed.inject(CollectionPdfService);
    expect(svc.buildDocument(detail(17)).getNumberOfPages()).toBe(1);
    expect(svc.buildDocument(detail(18)).getNumberOfPages()).toBe(2);
  });

  it('dibuja el vencimiento en negrita 8,5 pt', () => {
    const doc = TestBed.inject(CollectionPdfService).buildDocument(detail(1));
    const raw = doc.output();
    doc.setFont('helvetica', 'bold');
    const boldId = (doc.internal as any).getFont().id;
    const due = formatIsoDate('2026-11-15');
    // El tramo entre "Tf" y el texto no puede cruzar el fin del bloque de texto (ET).
    const pattern = new RegExp(`/${boldId} 8\\.5 Tf(?:(?!ET)[\\s\\S])*?\\(${due}\\) Tj`);
    expect(pattern.test(raw)).toBeTrue();
  });

  it('el texto generado conserva el contenido de la planilla', () => {
    const svc = TestBed.inject(CollectionPdfService);
    const raw = svc.buildDocument(detail(1)).output();
    [
      'CLIENTE 1',
      'Calle Falsa 123',
      'Cuota 1 - Heladera',
      TestBed.inject(FormatService).currency(1500),
      'PENDIENTE',
      'Tiene 3 cuotas vencidas',
      'Cobrado:',
      'Obs/Visita:',
    ].forEach((text) => expect(raw).toContain(text));
  });

  it('generate() descarga con el nombre de cobrador y fecha', () => {
    const svc = TestBed.inject(CollectionPdfService);
    const save = jasmine.createSpy('save');
    spyOn(svc, 'buildDocument').and.returnValue({ save } as any);
    svc.generate(detail(1));
    expect(save).toHaveBeenCalledOnceWith('planilla-Juan-Perez-Gomez-2026-12-01.pdf');
  });
});
