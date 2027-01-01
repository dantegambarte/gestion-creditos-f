import { TestBed } from '@angular/core/testing';
import * as ExcelJsModule from 'exceljs';

import { AdminLiquidation, Commission } from '../models/commission.model';
import {
  ExporterLoadError,
  LiquidationExportService,
  UNLINKED_LEGEND,
} from './liquidation-export.service';

const ExcelJS = ((ExcelJsModule as unknown as { default?: typeof ExcelJsModule }).default ??
  ExcelJsModule) as typeof ExcelJsModule;

const commission = (over: Partial<Commission> = {}): Commission =>
  ({
    id: 'c1',
    customerName: 'Nadia Ferreyra',
    products: [{ title: 'Heladera', color: null, size: null, capacity: null, quantity: 1 }],
    saleAmount: 150000,
    amount: 12000.1,
    installmentsPaid: 3,
    installmentsTotal: 12,
    weekStart: '2026-12-07',
    weekEnd: '2026-12-12',
    ...over,
  }) as Commission;

const paid = (over: Partial<AdminLiquidation> = {}): AdminLiquidation => ({
  id: 'abcdef12-3456-7890-abcd-ef1234567890',
  userId: 'u1',
  userName: 'Vera Quintana',
  userRole: 'SELLER',
  status: 'PAID',
  weekStart: '2026-12-07',
  weekEnd: '2026-12-12',
  commissionsTotal: 12000.3,
  salaryAmount: 20000.2,
  totalPaid: 32000.5,
  commissionsCount: 2,
  salaryWeekStart: '2026-12-28',
  paymentMethod: 'TRANSFER',
  transferReference: 'TR-998877',
  // 01:30 UTC del 15 es todavía el 14 en Argentina.
  paidAt: '2026-12-15T01:30:00Z',
  paidByName: 'Admin Demo',
  cancelledAt: null,
  cancelReason: null,
  commissions: [commission(), commission({ id: 'c2', customerName: 'Bruno', amount: 0.2 })],
  ...over,
});

/** Texto de cada página del PDF, con los espacios normalizados. */
async function pdfPages(blob: Blob): Promise<string[]> {
  const raw = new TextDecoder('latin1').decode(await blob.arrayBuffer());
  return raw
    .split(/\nstream\r?\n/)
    .slice(1)
    .map((chunk) =>
      [...chunk.split('endstream')[0].matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)]
        .map((m) => m[1].replace(/\\(.)/g, '$1').replace(/\u00a0/g, ' '))
        .join('\n'),
    )
    .filter((page) => page.length > 0);
}

async function workbook(blob: Blob): Promise<ExcelJsModule.Workbook> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await blob.arrayBuffer());
  return book;
}

const cells = (sheet: ExcelJsModule.Worksheet): ExcelJsModule.Cell[] => {
  const all: ExcelJsModule.Cell[] = [];
  sheet.eachRow((row) => row.eachCell((cell) => all.push(cell)));
  return all;
};
const texts = (sheet: ExcelJsModule.Worksheet): string[] =>
  cells(sheet).map((c) => String(c.value));

const company = {
  system_name: 'Comercio Ficticio',
  address: 'Calle Falsa 123',
  phone: '000-000000',
  contact_email: 'contacto@ejemplo.test',
};

describe('LiquidationExportService (#243)', () => {
  let service: LiquidationExportService;
  let files: { blob: Blob; name: string }[];

  beforeEach(() => {
    service = TestBed.inject(LiquidationExportService);
    files = [];
    spyOn(service as unknown as { download(b: Blob, n: string): void }, 'download').and.callFake(
      (blob, name) => void files.push({ blob, name }),
    );
  });

  describe('PDF', () => {
    it('una liquidación lleva datos, comisiones, sueldo con semana, total y firma, sin DNI', async () => {
      await service.exportOne(paid(), 'pdf');

      expect(files.length).toBe(1);
      expect(files[0].name).toBe('liquidacion-vera-quintana-2026-12-14-abcdef12.pdf');
      const text = (await pdfPages(files[0].blob)).join('\n');
      for (const expected of [
        'Vera Quintana',
        'Folio abcdef12',
        '14/12/2026',
        'Transferencia',
        'TR-998877',
        'Nadia Ferreyra',
        'Heladera',
        '$ 150.000',
        '$ 12.000,10',
        '3 de 12',
        '07/12/2026 al 12/12/2026',
        'Total comisiones',
        '$ 12.000,30',
        '28/12/2026 al 02/01/2027',
        '$ 20.000,20',
        'Total pagado',
        '$ 32.000,50',
        'Recibí conforme',
        'Vendedor',
        'Período: 07/12/2026 al 12/12/2026',
        'por Admin Demo',
      ]) {
        expect(text).toContain(expected);
      }
      expect(text).not.toMatch(/DNI/i);
      expect(text).not.toContain(UNLINKED_LEGEND);
    });

    it('la vieja sin vínculo dice la leyenda y la de solo sueldo no', async () => {
      await service.exportOne(paid({ commissions: [] }), 'pdf');
      const old = (await pdfPages(files[0].blob)).join('\n').replace(/\n/g, ' ');
      expect(old).toContain(UNLINKED_LEGEND);
      expect(old).toContain('$ 32.000,50');

      await service.exportOne(
        paid({ commissions: [], commissionsTotal: 0, totalPaid: 20000.2 }),
        'pdf',
      );
      const salary = (await pdfPages(files[1].blob)).join('\n').replace(/\n/g, ' ');
      expect(salary).not.toContain('anterior al nuevo sistema');
      expect(salary).toContain('$ 20.000,20');
    });

    it('los datos de la empresa encabezan y los que faltan se omiten', async () => {
      await service.exportOne(paid(), 'pdf', company);
      await service.exportOne(paid(), 'pdf', {
        system_name: 'Comercio Ficticio',
        address: null,
        phone: null,
        contact_email: null,
      });
      const full = (await pdfPages(files[0].blob)).join('\n');
      for (const expected of Object.values(company)) expect(full).toContain(expected!);
      const partial = (await pdfPages(files[1].blob)).join('\n');
      expect(partial).toContain('Comercio Ficticio');
      expect(partial).not.toContain('null');
      expect(partial).not.toContain(company.address!);
    });

    it('sin sueldo no dibuja la línea ni la fila de sueldo', async () => {
      const liq = paid({ salaryAmount: 0, salaryWeekStart: null, totalPaid: 12000.3 });
      await service.exportOne(liq, 'pdf');
      await service.exportOne(liq, 'xlsx');
      expect((await pdfPages(files[0].blob)).join('\n')).not.toContain('Sueldo');
      const sheet = (await workbook(files[1].blob)).getWorksheet('Liquidación')!;
      expect(texts(sheet).some((t) => t.startsWith('Sueldo'))).toBeFalse();
    });

    it('un rol desconocido no se muestra', async () => {
      await service.exportOne(paid({ userRole: 'OTRO' }), 'pdf');
      expect((await pdfPages(files[0].blob)).join('\n')).not.toContain('OTRO');
    });

    it('el listado abre con empresa, empleado, rol, rango y una fila resumen por liquidación', async () => {
      const items = [
        paid({ id: '11111111-a', salaryAmount: 0, commissionsTotal: 100, totalPaid: 100 }),
        paid({ id: '22222222-a', paymentMethod: 'CASH', totalPaid: 250.5 }),
      ];
      await service.exportList(
        items,
        { dateFrom: '2026-12-01', dateTo: '2026-12-31' },
        'pdf',
        company,
      );
      const text = (await pdfPages(files[0].blob)).join('\n');
      const summary = text.slice(0, text.indexOf('Folio 11111111'));
      for (const expected of [
        company.system_name,
        'Vera Quintana',
        'Vendedor',
        '01/12/2026 al 31/12/2026',
        'Fecha de pago',
        '11111111',
        '22222222',
        '14/12/2026',
        'Efectivo',
        'Transferencia',
        '$ 100',
        '$ 250,50',
        'Total pagado',
        '$ 350,50',
      ]) {
        expect(summary).withContext(expected).toContain(expected);
      }
      expect(text).not.toContain('Total general');
    });

    it('describe el rango cuando falta uno o los dos extremos', async () => {
      const ranges = [
        [null, null, 'Todas las fechas'],
        ['2026-12-01', null, 'Desde 01/12/2026'],
        [null, '2026-12-31', 'Hasta 31/12/2026'],
      ] as const;
      for (const [i, [dateFrom, dateTo, expected]] of ranges.entries()) {
        await service.exportList([paid()], { dateFrom, dateTo }, 'pdf');
        expect((await pdfPages(files[i].blob)).join('\n')).toContain(expected);
      }
    });

    it('60 liquidaciones: el resumen pagina repitiendo encabezado y el total lo cierra', async () => {
      const items = Array.from({ length: 60 }, (_, i) =>
        paid({ id: `${String(i).padStart(8, '0')}-x`, totalPaid: 10.1 }),
      );
      await service.exportList(items, { dateFrom: null, dateTo: null }, 'pdf');
      const pages = (await pdfPages(files[0].blob)).map((p) => p.split('\n'));
      const withRows = pages.filter((lines) => lines.some((l) => /^\d{8}$/.test(l)));
      expect(withRows.length).toBeGreaterThan(1);
      withRows.forEach((lines) => expect(lines).toContain('Fecha de pago'));
      expect(pages.flat().filter((l) => /^\d{8}$/.test(l)).length).toBe(60);
      expect(withRows.at(-1)).toContain('00000059');
      expect(withRows.at(-1)).toContain('Total pagado');
      expect(withRows.at(-1)).toContain('$ 606');
    });

    it('300 comisiones: repite encabezados, no pierde filas y la firma no queda sola', async () => {
      const many = Array.from({ length: 300 }, (_, i) =>
        commission({ id: `c${i}`, customerName: `Cliente ${i}#`, amount: 10.01 }),
      );
      // Distintas cantidades para que el corte caiga en distintos lugares.
      for (const count of [...Array.from({ length: 45 }, (_, i) => i + 1), 300]) {
        await service.exportOne(paid({ commissions: many.slice(0, count) }), 'pdf');
        const pages = await pdfPages(files.at(-1)!.blob);
        pages.forEach((page) => {
          if (page.includes('Cliente ')) expect(page).toContain('Productos');
          if (page.includes('Recibí conforme')) {
            expect(page)
              .withContext(`${count} filas`)
              .toContain(`Cliente ${count - 1}#`);
          }
        });
        const all = pages.join('\n');
        expect((all.match(/Cliente \d+#/g) ?? []).length).toBe(count);
      }
    });

    it('un nombre largo se corta en varias líneas sin perder texto', async () => {
      const userName = 'Maximiliana Buenaventura de los Santos '.repeat(4).trim();
      await service.exportOne(paid({ userName }), 'pdf');
      const text = (await pdfPages(files[0].blob)).join('\n');
      expect(text).not.toContain(userName);
      expect(text.replace(/\n/g, ' ')).toContain(userName);
      expect(files[0].name.length).toBeLessThan(120);
    });

    it('el total del listado es igual a la suma', async () => {
      const items = [
        paid({ totalPaid: 0.1 }),
        paid({ id: 'bbbbbbbb-1', totalPaid: 0.2 }),
        paid({ id: 'cccccccc-1', totalPaid: 100.4 }),
      ];
      await service.exportList(items, { dateFrom: '2026-12-01', dateTo: '2026-12-31' }, 'pdf');

      expect(files[0].name).toBe('liquidaciones-vera-quintana-2026-12-01-2026-12-31.pdf');
      const pages = await pdfPages(files[0].blob);
      const text = pages.join('\n');
      expect(text).toContain('Total pagado\n$ 100,70');
      expect((text.match(/Recibí conforme/g) ?? []).length).toBe(3);
    });

    it('200 liquidaciones salen completas', async () => {
      const items = Array.from({ length: 200 }, (_, i) =>
        paid({ id: `${String(i).padStart(8, '0')}-x` }),
      );
      await service.exportList(items, { dateFrom: null, dateTo: null }, 'pdf');
      await service.exportList(items, { dateFrom: null, dateTo: null }, 'xlsx');
      const text = (await pdfPages(files[0].blob)).join('\n');
      expect((text.match(/Recibí conforme/g) ?? []).length).toBe(200);
      expect((await workbook(files[1].blob)).getWorksheet('Comisiones')!.rowCount).toBe(401);
    });
  });

  it('si no se puede descargar la librería lo distingue y conserva el error original', async () => {
    const original = new TypeError('Failed to fetch dynamically imported module');
    service.importPdf = () => Promise.reject(original);
    service.importExcel = () => Promise.reject(original);
    for (const format of ['pdf', 'xlsx'] as const) {
      await expectAsync(service.exportOne(paid(), format)).toBeRejectedWith(
        new ExporterLoadError(original),
      );
    }
    expect(files.length).toBe(0);
  });

  describe('caracteres fuera de la fuente del PDF', () => {
    // Acentos descompuestos (NFD), como llegan de algunos teclados.
    const userName = 'José Núñez 😀'.normalize('NFD');
    const liq = () =>
      paid({
        userName,
        transferReference: 'TR\u20111 👍🏽 Ω',
        commissions: [
          commission({
            customerName: 'Ana\u2010María\u202FO\u2032Neil 5\u2033 👨‍👩‍👧❤️',
            products: [
              { title: 'Тв LG', color: '€ – “x” •', size: null, capacity: null, quantity: 1 },
            ],
          }),
          commission({ id: 'c2', customerName: '🎉🇦🇷' }),
        ],
      });

    it('el PDF limpia cada texto y ninguna línea queda ilegible', async () => {
      await service.exportList([liq()], { dateFrom: null, dateTo: null }, 'pdf');
      const pages = await pdfPages(files[0].blob);
      const lines = pages.join('\n').split('\n');
      for (const expected of ['José Núñez', 'Ana-María O\'Neil 5"', '?? LG € – “x” •', '-']) {
        expect(lines).toContain(expected);
      }
      expect(lines.join(' ')).toContain('Ref. TR-1 ?');
      // Un solo carácter no soportado hace que jsPDF escriba la línea en UTF-16.
      expect(lines.join('')).not.toContain('\u0000');
    });

    it('el Excel conserva el texto original', async () => {
      await service.exportOne(liq(), 'xlsx');
      const sheet = (await workbook(files[0].blob)).getWorksheet('Liquidación')!;
      expect(texts(sheet)).toContain(userName);
      expect(texts(sheet)).toContain('🎉🇦🇷');
    });
  });

  describe('nombres de archivo', () => {
    it('sanea acentos, barras y caracteres reservados', async () => {
      await service.exportOne(paid({ userName: 'Ñandú / Pérez: "A*B?" <x>|\\' }), 'pdf');
      expect(files[0].name).toBe('liquidacion-nandu-perez-a-b-x-2026-12-14-abcdef12.pdf');
    });

    it('sin rango o con un solo extremo usa un texto claro', async () => {
      await service.exportList([paid()], { dateFrom: null, dateTo: null }, 'xlsx');
      await service.exportList([paid()], { dateFrom: '2026-12-01', dateTo: null }, 'xlsx');
      await service.exportList([paid()], { dateFrom: null, dateTo: '2026-12-31' }, 'xlsx');
      expect(files.map((f) => f.name)).toEqual([
        'liquidaciones-vera-quintana-todas-las-fechas.xlsx',
        'liquidaciones-vera-quintana-desde-2026-12-01.xlsx',
        'liquidaciones-vera-quintana-hasta-2026-12-31.xlsx',
      ]);
    });
  });

  describe('Excel', () => {
    it('montos numéricos con formato de moneda y fechas reales del día argentino', async () => {
      await service.exportList([paid(), paid()], { dateFrom: null, dateTo: null }, 'xlsx');
      const book = await workbook(files[0].blob);
      expect(book.worksheets.map((w) => w.name)).toEqual(['Liquidaciones', 'Comisiones']);

      const summary = book.getWorksheet('Liquidaciones')!;
      const header = (summary.getRow(1).values as string[]).slice(1);
      const at = (row: number, column: string) =>
        summary.getRow(row).getCell(header.indexOf(column) + 1);
      expect(at(2, 'Fecha de pago').value).toEqual(new Date(Date.UTC(2026, 11, 14)));
      expect(at(2, 'Fecha de pago').numFmt).toBe('dd/mm/yyyy');
      expect(at(2, 'Total').value).toBe(32000.5);
      expect(at(2, 'Total').numFmt).toContain('$');
      expect(at(2, 'Semana del sueldo').value).toBe('28/12/2026 al 02/01/2027');
      expect(at(4, 'Total').value).toBe(64001);
      expect(at(4, 'Comisiones').value).toBe(24000.6);
      expect(at(4, 'Sueldo').value).toBe(40000.4);

      const detail = book.getWorksheet('Comisiones')!;
      expect(detail.rowCount).toBe(5);
      const amounts = cells(detail).filter((c) => c.value === 12000.1);
      expect(amounts.length).toBe(2);
      expect(amounts[0].numFmt).toContain('$');
      expect(cells(detail).some((c) => c.value instanceof Date)).toBeTrue();
      expect([...texts(summary), ...texts(detail)].join(' ')).not.toMatch(/DNI/i);
      expect(at(2, 'Rol').value).toBe('Vendedor');
      expect(at(2, 'Pagada por').value).toBe('Admin Demo');
      expect(at(2, 'Período desde').value).toEqual(new Date(Date.UTC(2026, 11, 7)));
      expect(at(2, 'Período hasta').value).toEqual(new Date(Date.UTC(2026, 11, 12)));
    });

    it('cada comisión va bajo el folio y la fecha de su liquidación', async () => {
      await service.exportList(
        [
          paid({ id: '11111111-a', commissions: [commission({ customerName: 'Uno' })] }),
          paid({
            id: '22222222-a',
            paidAt: '2026-12-20T15:00:00Z',
            commissions: [commission({ customerName: 'Dos' })],
          }),
        ],
        { dateFrom: null, dateTo: null },
        'xlsx',
      );
      const sheet = (await workbook(files[0].blob)).getWorksheet('Comisiones')!;
      const header = (sheet.getRow(1).values as string[]).slice(1);
      const row = (n: number) =>
        ['Folio', 'Fecha de pago', 'Cliente'].map(
          (c) => sheet.getRow(n).getCell(header.indexOf(c) + 1).value,
        );
      expect(row(2)).toEqual(['11111111', new Date(Date.UTC(2026, 11, 14)), 'Uno']);
      expect(row(3)).toEqual(['22222222', new Date(Date.UTC(2026, 11, 20)), 'Dos']);
    });

    it('una sola: una hoja con el encabezado arriba, la tabla y los totales al final', async () => {
      await service.exportOne(paid(), 'xlsx', company);
      const book = await workbook(files[0].blob);
      expect(book.worksheets.map((w) => w.name)).toEqual(['Liquidación']);
      const sheet = book.worksheets[0];
      const rows: ExcelJsModule.CellValue[][] = [];
      sheet.eachRow((r) => rows.push((r.values as ExcelJsModule.CellValue[]).slice(1)));
      const value = (label: string) => rows.find((r) => r[0] === label)?.[1];
      expect(value('Empresa')).toBe(company.system_name);
      expect(value('Dirección')).toBe(company.address);
      expect(value('Teléfono')).toBe(company.phone);
      expect(value('Email')).toBe(company.contact_email);
      expect(value('Folio')).toBe('abcdef12');
      expect(value('Empleado')).toBe('Vera Quintana');
      expect(value('Rol')).toBe('Vendedor');
      expect(value('Período desde')).toEqual(new Date(Date.UTC(2026, 11, 7)));
      expect(value('Período hasta')).toEqual(new Date(Date.UTC(2026, 11, 12)));
      expect(value('Fecha de pago')).toEqual(new Date(Date.UTC(2026, 11, 14)));
      expect(value('Pagada por')).toBe('Admin Demo');
      expect(value('Medio de pago')).toBe('Transferencia');
      expect(value('Referencia')).toBe('TR-998877');

      const head = rows.findIndex((r) => r[0] === 'Cliente');
      const column = rows[head].indexOf('Comisión');
      expect(rows[head + 1][0]).toBe('Nadia Ferreyra');
      expect(rows[head + 2][0]).toBe('Bruno');
      expect(rows.slice(head + 3).map((r) => [r[0], r[column]])).toEqual([
        ['Total comisiones', 12000.3],
        ['Sueldo (semana 28/12/2026 al 02/01/2027)', 20000.2],
        ['Total pagado', 32000.5],
      ]);
      expect(sheet.lastRow!.getCell(column + 1).numFmt).toContain('$');
    });

    it('sin datos de empresa no deja filas vacías de empresa', async () => {
      await service.exportOne(paid(), 'xlsx', null);
      const sheet = (await workbook(files[0].blob)).getWorksheet('Liquidación')!;
      for (const label of ['Empresa', 'Dirección', 'Teléfono', 'Email']) {
        expect(texts(sheet)).not.toContain(label);
      }
    });

    it('lo que empieza con = + - @ queda como texto y no como fórmula', async () => {
      const commissions = ['=1+1', '+54 9', '-2', '@SUM(A1)'].map((customerName, i) =>
        commission({ id: `c${i}`, customerName }),
      );
      await service.exportOne(
        paid({ userName: '=HYPERLINK("x")', transferReference: '+777', commissions }),
        'xlsx',
      );
      const book = await workbook(files[0].blob);
      const all = book.worksheets.flatMap(cells);
      expect(all.some((c) => c.type === ExcelJS.ValueType.Formula)).toBeFalse();
      for (const value of ['=1+1', '+54 9', '-2', '@SUM(A1)', '=HYPERLINK("x")', '+777']) {
        const cell = all.find((c) => c.value === value);
        expect(cell?.type).withContext(value).toBe(ExcelJS.ValueType.String);
      }
    });

    it('la vieja sin vínculo lleva la leyenda en las dos hojas y la de solo sueldo no', async () => {
      await service.exportList(
        [
          paid({ commissions: [] }),
          paid({ id: 'bbbbbbbb-1', commissions: [], commissionsTotal: 0 }),
        ],
        { dateFrom: null, dateTo: null },
        'xlsx',
      );
      const book = await workbook(files[0].blob);
      for (const sheet of book.worksheets) {
        expect(texts(sheet).filter((t) => t === UNLINKED_LEGEND).length)
          .withContext(sheet.name)
          .toBe(1);
      }
    });
  });
});
