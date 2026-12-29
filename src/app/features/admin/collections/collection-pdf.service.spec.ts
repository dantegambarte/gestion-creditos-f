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

describe('PDF: direcciones largas en el encabezado del cliente (#235)', () => {
  /** Texto dibujado en el PDF; x e y en pt con origen abajo a la izquierda. */
  interface Drawn {
    text: string;
    x: number;
    y: number;
  }

  /** Lee los textos dibujados en cada página. */
  const drawnPages = (doc: any): Drawn[][] =>
    (doc.internal.pages as string[][]).slice(1).map((page) => {
      const op = /([-\d.]+) ([-\d.]+) Td\s+\(((?:\\.|[^\\)])*)\) Tj/g;
      return Array.from(page.join('\n').matchAll(op), (m) => ({
        x: Number(m[1]),
        y: Number(m[2]),
        text: m[3].replace(/\\(.)/g, '$1'),
      }));
    });

  /** Dirección de N palabras distintas, separadas por un solo espacio. */
  const address = (words: number): string =>
    Array.from({ length: words }, (_, i) => `Manzana${i + 1}`).join(' ');

  /** Ítem de planilla con referencia propia para ubicarlo en el PDF. */
  const item = (customer: number, installment: number, customerAddress: string): any => ({
    customerName: `Cliente ${customer}`,
    customerId: `c-${customer}`,
    customerOverdueInstallmentsCount: 3,
    customerPhone: '1155550000',
    customerAddress,
    creditId: `cr-${customer}`,
    creditType: 'SALE',
    installmentNumber: installment,
    amountDue: 1500,
    amountPaid: 0,
    remainingAmount: null,
    dueDate: '2026-11-15',
    installmentStatus: 'PENDING',
    collectionReference: `REF-${customer}-${installment};`,
    additionalInstallmentsCount: 0,
  });

  /** Dibuja el PDF de los ítems dados. */
  const build = (items: any[]): any =>
    TestBed.inject(CollectionPdfService).buildDocument({
      id: 'sheet-235',
      collectorId: 'c1',
      collectorName: 'Luis',
      sheetDate: '2026-12-01',
      items,
    } as any);

  /** Textos del encabezado del primer cliente: nombre y lo que va debajo, antes de su fila. */
  const headerOf = (texts: Drawn[]) => {
    const name = texts.find((t) => t.text === 'CLIENTE 1') as Drawn;
    const row = texts.find((t) => t.text === 'REF-1-1;') as Drawn;
    return {
      name,
      sameLine: texts.filter((t) => t.y === name.y),
      extra: texts.filter((t) => t.y < name.y && t.y > row.y && t.x === name.x),
    };
  };

  it('la dirección corta queda en la línea del nombre y la larga pasa completa a la siguiente', () => {
    const short = headerOf(drawnPages(build([item(1, 1, 'Calle Falsa 123')]))[0]);
    expect(short.sameLine.some((t) => t.text.includes('Calle Falsa 123'))).toBeTrue();
    expect(short.extra.length).toBe(0);

    const long = address(12);
    const doc = build([item(1, 1, long)]);
    const header = headerOf(drawnPages(doc)[0]);
    expect(header.sameLine.some((t) => t.text.includes('Tel: 1155550000'))).toBeTrue();
    expect(header.extra.map((t) => t.text)).toEqual([long]);
    expect(header.name.y - header.extra[0].y).toBeCloseTo(
      PDF_LAYOUT.customerHeader.extraLineStep * doc.internal.scaleFactor,
      1,
    );
  });

  it('una dirección que no entra en dos líneas se imprime completa', () => {
    const long = address(40);
    const header = headerOf(drawnPages(build([item(1, 1, long)]))[0]);
    expect(header.extra.length).toBeGreaterThan(1);
    expect(header.extra.map((t) => t.text).join(' ')).toBe(long);
  });

  it('el aviso y el contador no se superponen con la dirección', () => {
    const notice = 'Tiene 3 cuotas vencidas';
    const long = build([item(1, 1, address(40))]);
    const header = headerOf(drawnPages(long)[0]);
    const step = PDF_LAYOUT.customerHeader.extraLineStep * long.internal.scaleFactor;
    const fixed = header.sameLine.filter((t) => t.text === notice || t.text === '1 cuota');
    expect(fixed.length).toBe(2);
    expect(header.extra.length).toBeGreaterThan(0);
    header.extra.forEach((line) => expect(header.name.y - line.y).toBeGreaterThan(step - 0.1));

    const short = build([item(1, 1, 'Calle Falsa 123')]);
    const inline = headerOf(drawnPages(short)[0]).sameLine;
    const contact = inline.find((t) => t.text.includes('Calle Falsa 123')) as Drawn;
    short.setFont('helvetica', 'normal');
    short.setFontSize(PDF_LAYOUT.font.customerMeta);
    const end = contact.x + short.getTextWidth(contact.text) * short.internal.scaleFactor;
    expect(end).toBeLessThanOrEqual((inline.find((t) => t.text === notice) as Drawn).x);
  });

  it('el salto de página no separa al cliente de sus filas ni invade el pie', () => {
    const long = address(12);
    const customers = Array.from({ length: 20 }, (_, i) => i + 1);
    const doc = build(
      customers.flatMap((c) => (c % 3 === 0 ? [1, 2] : [1]).map((n) => item(c, n, long))),
    );
    const pages = drawnPages(doc);
    const k = doc.internal.scaleFactor;
    const pageH = doc.internal.pageSize.getHeight();
    const { marginBottom, footerHeight } = PDF_LAYOUT.page;
    const { firstLineY, height } = PDF_LAYOUT.row;

    expect(pages.length).toBeGreaterThan(1);
    customers.forEach((c) => {
      const page = pages.find((texts) => texts.some((t) => t.text === `CLIENTE ${c}`)) ?? [];
      const rows = page.filter((t) => t.text.startsWith(`REF-${c}-`));
      expect(rows.length).toBe(c % 3 === 0 ? 2 : 1);
      // La dirección del cliente queda por encima del borde superior de su primera fila.
      const nameY = (page.find((t) => t.text === `CLIENTE ${c}`) as Drawn).y;
      const addressLine = page.find((t) => t.text === long && t.y < nameY) as Drawn;
      expect(addressLine.y).toBeGreaterThan(rows[0].y + firstLineY * k);
      rows.forEach((r) => {
        const bottom = pageH - r.y / k - firstLineY + height;
        expect(bottom).toBeLessThanOrEqual(pageH - marginBottom - footerHeight);
      });
    });
    expect(pages.flat().filter((t) => t.text === long).length).toBe(customers.length);
  });
});
