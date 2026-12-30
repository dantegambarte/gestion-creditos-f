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
import { InstallmentStatus } from '../../../shared/models/installment-status';
import { jsPDF } from 'jspdf';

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
    paymentStatus: 'OVERDUE',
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

  it('cuenta la separación solo entre clientes de una misma página', () => {
    // Dos clientes de 21 más una separación de 1: justo 43.
    const blocks = [header([14]), row(14), header([14]), row(14)];
    expect(paginatePlanillaBlocks(blocks, 43, { gap: 1 }).length).toBe(1);
    expect(paginatePlanillaBlocks(blocks, 42.9, { gap: 1 }).length).toBe(2);
    // En la página nueva el primer cliente no paga separación.
    expect(paginatePlanillaBlocks(blocks, 21, { gap: 1 }).length).toBe(2);
  });

  it('reserva el encabezado de continuación en las páginas de un cliente partido', () => {
    // Página 1: 7 + 14 + 14 = 35. Página 2: 7 de continuación + 14 + 14 = 35.
    const blocks = [header([14, 14, 14, 14]), row(14), row(14), row(14), row(14)];
    expect(paginatePlanillaBlocks(blocks, 35, { continuationHeight: 7 }).length).toBe(2);
    expect(paginatePlanillaBlocks(blocks, 35, { continuationHeight: 7.1 }).length).toBe(3);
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
    const { height, bottomOffset } = PDF_LAYOUT.row;
    const { collectedRuleY, notesRuleOffset } = PDF_LAYOUT.handwriting;
    const notesRuleY = height - bottomOffset + notesRuleOffset;
    expect(notesRuleY).toBeLessThan(height - PDF_LAYOUT.customerFrame.lineWidth);
    expect(collectedRuleY).toBeGreaterThanOrEqual(4);
    expect(notesRuleY - collectedRuleY).toBeGreaterThanOrEqual(3.999);
  });

  /** Verifica que entren `first` clientes en la hoja 1 y `next` en la hoja 2. */
  const expectCapacity = (build: (n: number) => any, first: number, next: number): void => {
    const svc = TestBed.inject(CollectionPdfService);
    const pages = (n: number): number => svc.buildDocument(build(n)).getNumberOfPages();
    expect(pages(first)).toBe(1);
    expect(pages(first + 1)).toBe(2);
    expect(pages(first + next)).toBe(2);
    expect(pages(first + next + 1)).toBe(3);
  };

  it('con una línea de contacto entran 30 clientes en la hoja 1 y 32 en la 2', () => {
    expectCapacity(detail, 30, 32);
  });

  it('sin contacto entran 36 clientes en la hoja 1 y 38 en la 2', () => {
    const bare = (n: number): any => {
      const data = detail(n);
      data.items.forEach((i: any) => (i.customerPhone = i.customerAddress = null));
      return data;
    };
    expectCapacity(bare, 36, 38);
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
      'Obs:',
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
      contact: texts
        .filter((t) => t.y < name.y && t.y > row.y && t.x === name.x)
        .map((t) => t.text)
        .join(' ')
        .replace(/\s+/g, ' '),
    };
  };

  /** Línea de contacto esperada, con los espacios normalizados. */
  const contactOf = (customerAddress: string): string => `Tel: 1155550000 · ${customerAddress}`;

  it('el teléfono y la dirección van debajo del nombre', () => {
    const doc = build([item(1, 1, 'Calle Falsa 123')]);
    const header = headerOf(drawnPages(doc)[0]);
    expect(header.sameLine.some((t) => t.text.includes('Calle Falsa 123'))).toBeFalse();
    expect(header.contact).toBe(contactOf('Calle Falsa 123'));
    expect(header.name.y - header.extra[0].y).toBeCloseTo(
      PDF_LAYOUT.customerHeader.lineStep * doc.internal.scaleFactor,
      1,
    );
  });

  it('una dirección que no entra en dos líneas se imprime completa', () => {
    const long = address(40);
    const header = headerOf(drawnPages(build([item(1, 1, long)]))[0]);
    expect(header.extra.length).toBeGreaterThan(2);
    expect(header.contact).toBe(contactOf(long));
  });

  it('el aviso queda en la línea del nombre, sin pisar la dirección', () => {
    const notice = 'Tiene 3 cuotas vencidas';
    const doc = build([item(1, 1, address(40))]);
    const header = headerOf(drawnPages(doc)[0]);
    const step = PDF_LAYOUT.customerHeader.lineStep * doc.internal.scaleFactor;
    expect(header.sameLine.some((t) => t.text === notice)).toBeTrue();
    expect(header.extra.length).toBeGreaterThan(0);
    header.extra.forEach((line) => expect(header.name.y - line.y).toBeGreaterThan(step - 0.1));
  });

  it('el salto de columna no separa al cliente de sus filas ni invade el pie', () => {
    const long = address(12);
    const customers = Array.from({ length: 30 }, (_, i) => i + 1);
    const doc = build(
      customers.flatMap((c) => (c % 3 === 0 ? [1, 2] : [1]).map((n) => item(c, n, long))),
    );
    const pages = drawnPages(doc);
    const k = doc.internal.scaleFactor;
    const pageH = doc.internal.pageSize.getHeight();
    const { marginBottom, footerHeight } = PDF_LAYOUT.page;
    const { height, referenceY } = PDF_LAYOUT.row;

    expect(pages.length).toBeGreaterThan(1);
    customers.forEach((c) => {
      const page = pages.find((texts) => texts.some((t) => t.text === `CLIENTE ${c}`)) ?? [];
      const name = page.find((t) => t.text === `CLIENTE ${c}`) as Drawn;
      const rows = page.filter((t) => t.text.startsWith(`REF-${c}-`));
      expect(rows.length).toBe(c % 3 === 0 ? 2 : 1);
      rows.forEach((r) => {
        // Misma columna que el nombre y por debajo de él.
        expect(r.x).toBeCloseTo(name.x, 2);
        expect(r.y).toBeLessThan(name.y);
        const bottom = pageH - r.y / k - referenceY + height;
        expect(bottom).toBeLessThanOrEqual(pageH - marginBottom - footerHeight);
      });
    });
    expect(pages.flat().filter((t) => t.text.startsWith('Tel: ')).length).toBe(customers.length);
  });
});

describe('PDF: recuadro por cliente (#235)', () => {
  /** Rectángulo en mm, con origen arriba a la izquierda. */
  interface Box {
    left: number;
    top: number;
    right: number;
    bottom: number;
  }

  /** Texto dibujado, en mm; size en pt. */
  interface Drawn {
    text: string;
    x: number;
    y: number;
    size: number;
  }

  /** Lee de cada página los recuadros de cliente, rellenos, líneas y textos. */
  const drawnPages = (doc: any) => {
    const k = doc.internal.scaleFactor;
    const pageH = doc.internal.pageSize.getHeight();
    const mmY = (v: string): number => pageH - Number(v) / k;
    const num = '(-?[\\d.]+)';
    return (doc.internal.pages as string[][]).slice(1).map((page) => {
      const raw = page.join('\n');
      /** Rectángulos pintados con el operador dado (S: trazo, f: relleno). */
      const rects = (paint: string): Box[] =>
        Array.from(
          raw.matchAll(new RegExp(`${num} ${num} ${num} ${num} re\\s+${paint}\\b`, 'g')),
          (m) => ({
            left: Number(m[1]) / k,
            top: mmY(m[2]),
            right: (Number(m[1]) + Number(m[3])) / k,
            bottom: mmY(m[2]) - Number(m[4]) / k,
          }),
        );
      const lines = Array.from(
        raw.matchAll(new RegExp(`${num} ${num} m\\s+${num} ${num} l\\s+S`, 'g')),
        (m) => ({ x1: Number(m[1]) / k, y: mmY(m[2]), x2: Number(m[3]) / k }),
      );
      const texts: Drawn[] = Array.from(
        raw.matchAll(
          /\/F\d+ ([\d.]+) Tf(?:(?!ET)[\s\S])*?([-\d.]+) ([-\d.]+) Td\s+\(((?:\\.|[^\\)])*)\) Tj/g,
        ),
        (m) => ({
          size: Number(m[1]),
          x: Number(m[2]) / k,
          y: mmY(m[3]),
          text: m[4].replace(/\\(.)/g, '$1'),
        }),
      );
      // El recuadro del encabezado de página también es un trazo: se descarta por su alto.
      const frames = rects('S').filter(
        (r) => Math.abs(r.bottom - r.top - PDF_LAYOUT.pageHeader.height) > 0.1,
      );
      return { frames, fills: rects('f'), lines, texts };
    });
  };

  /** Dibuja el PDF con las cuotas indicadas por cliente. */
  const build = (installments: number[]): any =>
    TestBed.inject(CollectionPdfService).buildDocument({
      id: 'sheet-235',
      collectorId: 'c1',
      collectorName: 'Luis',
      sheetDate: '2026-12-01',
      items: installments.flatMap((count, c) =>
        Array.from({ length: count }, (_, n) => ({
          customerName: `Cliente ${c + 1}`,
          customerId: `c-${c + 1}`,
          customerOverdueInstallmentsCount: 3,
          customerPhone: '1155550000',
          customerAddress: 'Calle Falsa 123',
          creditId: `cr-${c + 1}`,
          creditType: 'SALE',
          installmentNumber: n + 1,
          amountDue: 1500,
          amountPaid: 0,
          remainingAmount: null,
          dueDate: '2026-11-15',
          installmentStatus: 'PENDING',
          collectionReference: `REF-${c + 1}-${n + 1};`,
          additionalInstallmentsCount: 0,
        })),
      ),
    } as any);

  /** Indica si el texto queda dentro del recuadro. */
  const inside = (t: Drawn, f: Box): boolean =>
    t.x > f.left && t.x < f.right && t.y > f.top && t.y < f.bottom;

  it('dibuja un recuadro por cliente, no por cuota, con su encabezado y sus filas', () => {
    const [page] = drawnPages(build([3, 1, 2]));
    expect(page.frames.length).toBe(3);
    [3, 1, 2].forEach((count, c) => {
      const frame = page.frames[c];
      const own = page.texts.filter(
        (t) => t.text === `CLIENTE ${c + 1}` || t.text.startsWith(`REF-${c + 1}-`),
      );
      expect(own.length).toBe(count + 1);
      own.forEach((t) => expect(inside(t, frame)).toBeTrue());
      expect(page.texts.filter((t) => t.text.startsWith('REF-') && inside(t, frame)).length).toBe(
        count,
      );
      // El relleno gris del encabezado arranca en el borde del recuadro, sin sobresalir.
      expect(page.fills.some((f) => Math.abs(f.top - frame.top) < 0.05)).toBeTrue();
    });
  });

  it('un cliente partido tiene un recuadro cerrado en cada columna y hoja', () => {
    const pages = drawnPages(build([70]));
    expect(pages.length).toBe(2);
    expect(pages.map((p) => p.frames.length)).toEqual([2, 1]);
    pages.forEach((page) => {
      const rows = page.texts.filter((t) => t.text.startsWith('REF-1-'));
      expect(rows.length).toBeGreaterThan(0);
      rows.forEach((r) => expect(page.frames.some((f) => inside(r, f))).toBeTrue());
    });
  });

  it('repite el nombre con "(continúa)" en cada columna siguiente, dentro del recuadro', () => {
    const pages = drawnPages(build([120]));
    const continued = 'CLIENTE 1 (continúa)';
    const { marginBottom, footerHeight } = PDF_LAYOUT.page;

    expect(pages.length).toBe(3);
    pages.forEach((page, i) => {
      const bands = page.texts.filter((t) => t.text.includes('(continúa)'));
      expect(bands.length).toBe(page.frames.length - (i === 0 ? 1 : 0));
      expect(bands.every((t) => t.text === continued)).toBeTrue();
      bands.forEach((band) => {
        const frame = page.frames.find((f) => inside(band, f)) as Box;
        expect(frame).toBeDefined();
        const rows = page.texts.filter((t) => t.text.startsWith('REF-') && inside(t, frame));
        expect(band.y).toBeLessThan(rows[0].y);
        expect(page.fills.some((f) => Math.abs(f.top - frame.top) < 0.05)).toBeTrue();
        // Solo el nombre: sin contacto, aviso ni cantidad de cuotas.
        const sameLine = page.texts.filter(
          (t) => Math.abs(t.y - band.y) < 0.05 && inside(t, frame),
        );
        expect(sameLine.length).toBe(1);
      });
      page.frames.forEach((frame) =>
        expect(frame.bottom).toBeLessThanOrEqual(297 - marginBottom - footerHeight),
      );
    });
    const refs = pages
      .flatMap((p) => p.texts)
      .filter((t) => t.text.startsWith('REF-'))
      .map((t) => t.text);
    expect(refs).toEqual(Array.from({ length: 120 }, (_, n) => `REF-1-${n + 1};`));
  });

  it('sin clientes partidos no imprime "(continúa)"', () => {
    const pages = drawnPages(build(Array.from({ length: 40 }, () => 1)));
    expect(pages.length).toBe(2);
    expect(pages.flatMap((p) => p.texts).some((t) => t.text.includes('continúa'))).toBeFalse();
  });

  it('separa los recuadros de clientes consecutivos según las constantes', () => {
    const [page] = drawnPages(build([3, 1, 2]));
    const { gap, insetY } = PDF_LAYOUT.customerFrame;
    expect(page.frames.length).toBe(3);
    page.frames.slice(1).forEach((frame, i) => {
      expect(frame.top - page.frames[i].bottom).toBeCloseTo(gap + insetY * 2, 1);
    });
  });

  it('cada renglón deja 0,8 mm de blanco hasta el borde inferior y hasta la fila siguiente', () => {
    const pages = drawnPages(build([1, 3, 70, 1]));
    const frameHalf = PDF_LAYOUT.customerFrame.lineWidth / 2;
    // Medios trazos del renglón (0,25) y del separador de filas (0,15).
    const ruleHalf = 0.125;
    const separatorHalf = 0.075;
    let checked = 0;
    pages.forEach((page) => {
      const sameColumn = (x: number, f: Box): boolean => x > f.left - 1 && x < f.right;
      page.lines
        .filter((l) => l.x2 - l.x1 < 40)
        .forEach((rule) => {
          const frame = page.frames.find(
            (f) => sameColumn(rule.x1, f) && rule.y > f.top && rule.y < f.bottom,
          ) as Box;
          const inkBottom = rule.y + ruleHalf;
          expect(frame.bottom - frameHalf - inkBottom).toBeGreaterThanOrEqual(0.8);
          page.lines
            .filter((l) => l.x2 - l.x1 > 90 && sameColumn(l.x1, frame))
            .filter((l) => l.y > rule.y && l.y < frame.bottom)
            .forEach((l) => expect(l.y - separatorHalf - inkBottom).toBeGreaterThanOrEqual(0.8));
          checked++;
        });
    });
    expect(checked).toBe(75 * 2);
  });

  it('el borde no toca textos ni renglones, no se encima y respeta los márgenes', () => {
    const doc = build([3, 1, 70, 2, 5]);
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const k = doc.internal.scaleFactor;
    const { marginX, marginTop, marginBottom, footerHeight } = PDF_LAYOUT.page;
    const pages = drawnPages(doc);
    const half = PDF_LAYOUT.customerFrame.lineWidth / 2;
    const tolerance = 0.01;

    expect(pages.length).toBeGreaterThan(1);
    pages.forEach((page) => {
      expect(page.frames.length).toBeGreaterThan(0);
      page.frames.forEach((frame, i) => {
        expect(frame.left - half).toBeGreaterThanOrEqual(marginX - tolerance);
        expect(frame.right + half).toBeLessThanOrEqual(pageW - marginX + tolerance);
        expect(frame.top - half).toBeGreaterThanOrEqual(marginTop);
        expect(frame.bottom + half).toBeLessThanOrEqual(pageH - marginBottom - footerHeight);
        // El siguiente de la misma columna.
        const next = page.frames.slice(i + 1).find((f) => Math.abs(f.left - frame.left) < 0.1);
        if (next) expect(next.top - half).toBeGreaterThan(frame.bottom + half);

        [frame.top, frame.bottom].forEach((edge) => {
          page.texts
            .filter((t) => t.x > frame.left - half && t.x < frame.right + half)
            .forEach((t) => {
              // Caja aproximada de Helvetica: 0,75 em sobre la base y 0,25 em debajo.
              const em = t.size / k;
              const clear = edge + half < t.y - em * 0.75 || edge - half > t.y + em * 0.25;
              expect(clear).withContext(`${t.text} / ${edge}`).toBeTrue();
            });
        });
      });
      // Renglones para escribir a mano: enteros dentro de un recuadro, sin tocar el borde.
      // Los renglones son los únicos trazos cortos (las filas cruzan toda la columna).
      const handwriting = page.lines.filter((l) => l.x2 - l.x1 < 40);
      expect(handwriting.length).toBeGreaterThan(0);
      handwriting.forEach((l) => {
        const holder = page.frames.some(
          (f) =>
            l.x1 > f.left + half &&
            l.x2 < f.right - half &&
            l.y > f.top + half &&
            l.y < f.bottom - half,
        );
        expect(holder).toBeTrue();
      });
    });
  });
});

describe('PDF: estados de cuota en español (#235)', () => {
  /** Etiqueta impresa esperada por estado; el Record obliga a cubrirlos todos. */
  const PRINTED: Record<InstallmentStatus, string> = {
    PENDING: 'PENDIENTE',
    OVERDUE: 'VENCIDA',
    PAID: 'PAGADA',
    PARTIAL: 'PARCIAL',
    REFINANCED: 'REFINANC.',
    PLAN_CHANGE_CANCELLED: 'ANULADA',
    WRITTEN_OFF: 'CASTIGADA',
    WAIVED: 'CONDONADA',
    SETTLED: 'LIQUIDADA',
  };

  /** Dibuja el PDF de una sola cuota con el estado dado. */
  const build = (installmentStatus: string | null | undefined): string =>
    TestBed.inject(CollectionPdfService)
      .buildDocument({
        id: 'sheet-235',
        collectorId: 'c1',
        collectorName: 'Luis',
        sheetDate: '2026-12-01',
        items: [
          {
            customerName: 'Ana',
            customerId: 'c-ana',
            amountDue: 100,
            amountPaid: 0,
            remainingAmount: null,
            installmentNumber: 1,
            dueDate: '2026-11-15',
            installmentStatus,
            collectionReference: 'REF',
            additionalInstallmentsCount: 0,
          },
        ],
      } as any)
      .output();

  Object.entries(PRINTED).forEach(([status, label]) => {
    it(`imprime ${status} como "${label}" y entra en la zona izquierda`, () => {
      expect(build(status)).toContain(`(${label}) Tj`);
      expect(label).not.toContain('_');
      const doc = new jsPDF('p', 'mm', 'a4');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(PDF_LAYOUT.font.status);
      const free = PDF_LAYOUT.row.zoneWidth - PDF_LAYOUT.columns.textInset * 2;
      expect(doc.getTextWidth(label)).toBeLessThanOrEqual(free);
    });
  });

  /** Bloque de texto del PDF que dibuja la cadena dada. */
  const block = (raw: string, text: string): string =>
    raw.match(new RegExp(`BT(?:(?!ET)[\\s\\S])*?\\(${text}\\) Tj`))?.[0] ?? '';

  /** Color y texto codificado que jsPDF escribe para la cadena y el color dados. */
  const reference = (text: string, rgb: [number, number, number]) => {
    const doc = new jsPDF('p', 'mm', 'a4');
    doc.setTextColor(...rgb);
    doc.text(text, 10, 10);
    const raw = doc.output();
    return {
      color: raw.match(/BT(?:(?!ET)[\s\S])*?([\d.]+ (?:[\d.]+ [\d.]+ rg|g))\s/)?.[1] as string,
      encoded: raw.match(/\((.*)\) Tj/)?.[1] as string,
    };
  };

  ['SOME_NEW_STATUS', 'toString', '', null, undefined].forEach((status) => {
    it(`un estado desconocido (${JSON.stringify(status)}) se imprime como "—" en gris`, () => {
      const dash = reference('—', [55, 65, 81]);
      const raw = build(status);
      expect(block(raw, dash.encoded)).toContain(dash.color);
      if (status) expect(raw).not.toContain(`(${status.toUpperCase()}) Tj`);
    });
  });

  const COLORS: [InstallmentStatus, [number, number, number]][] = [
    ['OVERDUE', [185, 28, 28]],
    ['PARTIAL', [180, 83, 9]],
    ['PAID', [21, 128, 61]],
    ['PENDING', [55, 65, 81]],
    ['REFINANCED', [55, 65, 81]],
  ];
  COLORS.forEach(([status, rgb]) => {
    it(`${status} se imprime con el color que corresponde a su estado`, () => {
      const expected = reference(PRINTED[status], rgb);
      expect(expected.color).toBeTruthy();
      expect(block(build(status), expected.encoded)).toContain(expected.color);
    });
  });
});

describe('PDF a dos columnas (#235)', () => {
  /** Texto dibujado, en mm desde arriba a la izquierda; size en pt. */
  interface Drawn {
    text: string;
    x: number;
    y: number;
    width: number;
    size: number;
  }

  /** Línea horizontal, en mm. */
  interface Line {
    x1: number;
    x2: number;
    y: number;
  }

  const LEFT_NAME_X = 11.5;
  const RIGHT_NAME_X = 108;

  /** Ítem de planilla; `over` pisa los campos que cada caso necesita. */
  const item = (customer: number, installment: number, over: object = {}): any => ({
    customerName: `Cliente ${customer}`,
    customerId: `c-${customer}`,
    customerOverdueInstallmentsCount: 3,
    customerPhone: '1155550000',
    customerAddress: 'Calle Falsa 123',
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
    ...over,
  });

  /** Un cliente por posición, con la cantidad de cuotas indicada. */
  const items = (installments: number[], over: object = {}): any[] =>
    installments.flatMap((count, c) =>
      Array.from({ length: count }, (_, n) => item(c + 1, n + 1, over)),
    );

  /** Dibuja el PDF de los ítems dados. */
  const build = (list: any[], collectorName = 'Luis'): any =>
    TestBed.inject(CollectionPdfService).buildDocument({
      id: 'sheet-235',
      collectorId: 'c1',
      collectorName,
      sheetDate: '2026-12-01',
      items: list,
    } as any);

  /** Textos y líneas de cada página, con el ancho real de cada texto. */
  const drawnPages = (doc: any): { texts: Drawn[]; lines: Line[] }[] => {
    const k = doc.internal.scaleFactor;
    const pageH = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'bold');
    const boldId = doc.internal.getFont().id;
    return (doc.internal.pages as string[][]).slice(1).map((page) => {
      const raw = page.join('\n');
      const texts = Array.from(
        raw.matchAll(
          /\/(F\d+) ([\d.]+) Tf(?:(?!ET)[\s\S])*?([-\d.]+) ([-\d.]+) Td\s+\(((?:\\.|[^\\)])*)\) Tj/g,
        ),
        (m) => {
          const text = m[5].replace(/\\(.)/g, '$1').replace(/\x85/g, '…').replace(/\x97/g, '—');
          doc.setFont('helvetica', m[1] === boldId ? 'bold' : 'normal');
          doc.setFontSize(Number(m[2]));
          return {
            text,
            size: Number(m[2]),
            x: Number(m[3]) / k,
            y: pageH - Number(m[4]) / k,
            width: doc.getTextWidth(text),
          };
        },
      );
      const lines = Array.from(
        raw.matchAll(/(-?[\d.]+) (-?[\d.]+) m\s+(-?[\d.]+) (-?[\d.]+) l\s+S/g),
        (m) => ({ x1: Number(m[1]) / k, y: pageH - Number(m[2]) / k, x2: Number(m[3]) / k }),
      );
      return { texts, lines };
    });
  };

  /** Ningún texto se encima con otro ni con una línea, ni sale de los márgenes o su columna. */
  const expectClean = (doc: any): void => {
    drawnPages(doc).forEach(({ texts, lines }, p) => {
      const boxes = texts.map((t) => {
        const em = t.size / doc.internal.scaleFactor;
        return {
          ...t,
          right: t.x + t.width,
          top: t.y - em * 0.72,
          bottom: t.y + em * 0.2,
        };
      });
      boxes.forEach((a, i) => {
        const where = `hoja ${p + 1}: ${a.text}`;
        expect(a.x).withContext(where).toBeGreaterThanOrEqual(9.99);
        expect(a.right).withContext(where).toBeLessThanOrEqual(200.01);
        // En el cuerpo (sin cabecera ni pie) el texto no cruza el canal entre columnas.
        if (a.y > 29 && a.y < 283) {
          expect(a.right <= 103.51 || a.x >= 106.49)
            .withContext(where)
            .toBeTrue();
        }
        boxes.slice(i + 1).forEach((b) => {
          const overlap =
            Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.05 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.05;
          expect(overlap).withContext(`${where} | ${b.text}`).toBeFalse();
        });
        lines.forEach((l) => {
          const crosses =
            l.y > a.top &&
            l.y < a.bottom - 0.05 &&
            Math.min(a.right, l.x2) - Math.max(a.x, l.x1) > 0.05;
          expect(crosses).withContext(`${where} / línea ${l.y}`).toBeFalse();
        });
      });
    });
  };

  /** Nombres de cliente de una página, en la columna que empieza en `x`, de arriba a abajo. */
  const names = (texts: Drawn[], x: number): string[] =>
    texts
      .filter((t) => t.text.startsWith('CLIENTE ') && Math.abs(t.x - x) < 0.1)
      .sort((a, b) => a.y - b.y)
      .map((t) => t.text);

  /** "CLIENTE from" … "CLIENTE to". */
  const range = (from: number, to: number): string[] =>
    Array.from({ length: to - from + 1 }, (_, i) => `CLIENTE ${from + i}`);

  it('lee columna izquierda, columna derecha y después la hoja siguiente', () => {
    const doc = build(items(Array.from({ length: 62 }, () => 1)));
    const pages = drawnPages(doc);
    expect(pages.length).toBe(2);
    expect(names(pages[0].texts, LEFT_NAME_X)).toEqual(range(1, 15));
    expect(names(pages[0].texts, RIGHT_NAME_X)).toEqual(range(16, 30));
    expect(names(pages[1].texts, LEFT_NAME_X)).toEqual(range(31, 46));
    expect(names(pages[1].texts, RIGHT_NAME_X)).toEqual(range(47, 62));
    expectClean(doc);
  });

  it('imprime el contador solo si el cliente tiene más de una cuota', () => {
    const raw = build(items([1, 2])).output();
    expect(raw).toContain('(2 cuotas)');
    expect(raw).not.toContain('(1 cuota)');
  });

  it('pasa el estado a una línea propia cuando no entra con un monto grande', () => {
    [
      ['PENDING', 'PENDIENTE', 1250000],
      ['REFINANCED', 'REFINANC.', 98765432],
    ].forEach(([status, label, amount]) => {
      const doc = build(items([1], { installmentStatus: status, amountDue: amount }));
      const { texts } = drawnPages(doc)[0];
      const state = texts.find((t) => t.text === label) as Drawn;
      const due = texts.find((t) => t.text === formatIsoDate('2026-11-15')) as Drawn;
      expect(state.y).toBeLessThan(due.y - 2);
      expectClean(doc);
    });
  });

  it('un nombre muy largo ocupa sus líneas y el aviso y el contador bajan', () => {
    const name = 'Maria de los Angeles Fernandez Gutierrez de la Fuente y Rodriguez Larreta Paz';
    const doc = build(items([2], { customerName: name }));
    const { texts } = drawnPages(doc)[0];
    const notice = texts.find((t) => t.text === 'Tiene 3 cuotas vencidas') as Drawn;
    const lines = texts.filter((t) => t.x < 100 && t.y > 29 && t.y < notice.y - 0.1);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((t) => t.text).join(' ')).toBe(name.toUpperCase());
    expect(texts.some((t) => t.text === '2 cuotas')).toBeTrue();
    expectClean(doc);
  });

  it('la referencia larga y el texto de respaldo entran sin cortar el respaldo', () => {
    const reference = 'Cuota 1 - Heladera con freezer no frost acero inoxidable '.repeat(3);
    const doc = build(
      items([1], {
        collectionReference: reference,
        customerOverdueInstallmentsCount: null,
        additionalInstallmentsCount: 12,
      }),
    );
    expect(drawnPages(doc)[0].texts.map((t) => t.text)).toContain('Además adeuda 12 cuotas más.');
    expectClean(doc);
  });

  it('desde la hoja 2 la cabecera es de una línea, también con un cobrador largo', () => {
    const doc = build(
      items(Array.from({ length: 40 }, () => 1)),
      'Juan Sebastian de la Santisima Trinidad Perez Gomez Fernandez Etcheverry Larralde',
    );
    const [first, second] = drawnPages(doc);
    expect(first.texts.some((t) => t.text === 'Documento operativo de cobranza')).toBeTrue();
    expect(second.texts.some((t) => t.text === 'Documento operativo de cobranza')).toBeFalse();
    const title = second.texts.find((t) => t.text === 'PLANILLA DE COBRANZA') as Drawn;
    const header = second.texts.filter((t) => Math.abs(t.y - title.y) < 0.05);
    expect(header.length).toBe(3);
    expect(header.some((t) => t.text.includes('…') && t.text.includes('01/12/2026'))).toBeTrue();
    const firstCard = second.texts.find((t) => t.text === 'CLIENTE 31') as Drawn;
    expect(firstCard.y).toBeCloseTo(16 + 3, 1);
    ['CLIENTE', 'VENCE', 'ESPERADO', 'GESTIÓN'].forEach((t) =>
      expect(first.texts.some((d) => d.text === t)).toBeFalse(),
    );
  });

  it('un cliente más alto que una columna continúa en la columna y en la hoja siguiente', () => {
    const doc = build(items([70], { customerName: 'Nombre '.repeat(20).trim() }));
    const pages = drawnPages(doc);
    expect(pages.length).toBe(2);
    const continued = pages.flatMap((p) => p.texts).filter((t) => t.text.includes('(continúa)'));
    expect(continued.length).toBe(2);
    expect(continued.map((t) => t.x > 100)).toEqual([true, false]);
    continued.forEach((t) => expect(t.text).toMatch(/… \(continúa\)$/));
    const refs = pages.flatMap((p) => p.texts).filter((t) => t.text.startsWith('REF-1-'));
    expect(refs.map((t) => t.text)).toEqual(
      Array.from({ length: 70 }, (_, n) => `REF-1-${n + 1};`),
    );
    expectClean(doc);
  });

  it('paginate acepta un alto por columna y mantiene la forma numérica', () => {
    const header = (rows: number) => ({
      kind: 'header' as const,
      height: 5,
      pairedRowHeight: 10,
      groupHeight: 5 + rows * 10,
    });
    const rows = (n: number) =>
      Array.from({ length: n }, () => ({ kind: 'row' as const, height: 10 }));
    const blocks = [header(1), ...rows(1), header(2), ...rows(2)];
    const byIndex = (i: number) => (i === 0 ? 20 : 40);
    expect(paginatePlanillaBlocks(blocks, byIndex as any).map((b) => b.length)).toEqual([2, 3]);
    expect(paginatePlanillaBlocks(blocks, 40).map((b) => b.length)).toEqual([5]);
    // No entra en la columna actual pero sí en la siguiente: no se parte.
    const tall = [header(3), ...rows(3)];
    expect(paginatePlanillaBlocks(tall, byIndex as any).map((b) => b.length)).toEqual([0, 4]);
  });
});
