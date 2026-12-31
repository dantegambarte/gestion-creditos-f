import { Injectable, inject } from '@angular/core';
import type { Workbook, Worksheet } from 'exceljs';
import type { jsPDF } from 'jspdf';

import { FormatService } from '../../../core/services/format.service';
import { paymentMethodLabel } from '../../../shared/models/payment-method-labels';
import { formatIsoDate } from '../../../shared/utils/date-format.util';
import { AdminLiquidation, Commission } from '../models/commission.model';
import { argentinaDay, formatArgentinaDay } from './argentina-day';
import { formatMoney, round2 } from './commission-money';
import { pdfText } from './pdf-text';
import { CommissionProductsPipe } from './commission-products.pipe';
import { salaryWeekLabel } from './salary-week';

export const UNLINKED_LEGEND = 'Liquidación anterior al nuevo sistema: sin detalle de comisiones';

export class ExporterLoadError extends Error {
  constructor(readonly original: unknown) {
    super('exporter load failed');
  }
}

export type ExportFormat = 'pdf' | 'xlsx';
/** Fechas de pago aplicadas al listado, YYYY-MM-DD. */
export interface PaidRange {
  dateFrom: string | null;
  dateTo: string | null;
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MONEY_FORMAT = '"$" #,##0.00';
const DATE_FORMAT = 'dd/mm/yyyy';

/** Medidas del PDF, en mm. */
const PAGE = { margin: 12, width: 210, bottom: 282, footer: 290, line: 3.8 } as const;
const CONTENT = PAGE.width - PAGE.margin * 2;
const COLUMNS = [
  { title: 'Cliente', width: 36, right: false },
  { title: 'Productos', width: 44, right: false },
  { title: 'Venta', width: 24, right: true },
  { title: 'Comisión', width: 24, right: true },
  { title: 'Cuotas', width: 18, right: false },
  { title: 'Semana', width: 40, right: false },
] as const;
const TABLE_HEAD = 6.5;

/** Fecha real de Excel (sin hora) para un día YYYY-MM-DD; vacía si no hay. */
function excelDate(day: string): Date | null {
  return day ? new Date(`${day.slice(0, 10)}T00:00:00Z`) : null;
}

/** Sin vínculo: hay total de comisiones pero el back no tiene cuáles fueron. */
function isUnlinked(liq: AdminLiquidation): boolean {
  return !liq.commissions?.length && liq.commissionsTotal > 0;
}

/**
 * @param {string} text - texto libre
 * @returns {string} parte segura de un nombre de archivo (sin acentos ni reservados)
 */
function slug(text: string): string {
  const clean = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return clean || 'empleado';
}

function rangeSlug({ dateFrom, dateTo }: PaidRange): string {
  if (dateFrom && dateTo) return `${dateFrom}-${dateTo}`;
  if (dateFrom) return `desde-${dateFrom}`;
  return dateTo ? `hasta-${dateTo}` : 'todas-las-fechas';
}

const folio = (liq: AdminLiquidation): string => liq.id.slice(0, 8);
const sum = (items: AdminLiquidation[], pick: (l: AdminLiquidation) => number): number =>
  round2(items.reduce((total, liq) => total + pick(liq), 0));

/**
 * Exporta liquidaciones pagadas a PDF y Excel. jsPDF y ExcelJS se cargan recién al
 * exportar, para que no pesen en el arranque.
 */
@Injectable({ providedIn: 'root' })
export class LiquidationExportService {
  private readonly format = inject(FormatService);
  private readonly products = new CommissionProductsPipe();
  /** Las librerías se descargan al exportar; reemplazables en las pruebas. */
  importPdf = () => import('jspdf');
  importExcel = () => import('exceljs');

  /**
   * @param {AdminLiquidation} liq - pagada, con sus comisiones
   * @param {ExportFormat} format - tipo de archivo
   */
  exportOne(liq: AdminLiquidation, format: ExportFormat): Promise<void> {
    const name = `liquidacion-${slug(liq.userName)}-${argentinaDay(liq.paidAt)}-${folio(liq)}`;
    return this.export([liq], format, name, false);
  }

  /**
   * @param {AdminLiquidation[]} items - pagadas de un mismo empleado, con sus comisiones
   * @param {PaidRange} range - filtro de fechas aplicado
   * @param {ExportFormat} format - tipo de archivo
   */
  exportList(items: AdminLiquidation[], range: PaidRange, format: ExportFormat): Promise<void> {
    const name = `liquidaciones-${slug(items[0].userName)}-${rangeSlug(range)}`;
    return this.export(items, format, name, true);
  }

  private async export(
    items: AdminLiquidation[],
    format: ExportFormat,
    name: string,
    withGrandTotal: boolean,
  ): Promise<void> {
    const blob = format === 'pdf' ? await this.pdf(items, withGrandTotal) : await this.excel(items);
    this.download(blob, `${name}.${format}`);
  }

  /** Separa el fallo de descarga (pestaña abierta durante un deploy) del de generación. */
  private async load<T>(importer: () => Promise<T>): Promise<T> {
    try {
      return await importer();
    } catch (err) {
      throw new ExporterLoadError(err);
    }
  }

  private download(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    // Se libera después: algunos navegadores leen la URL de forma asíncrona.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  private money(value: number): string {
    return formatMoney(this.format, value);
  }

  private async pdf(items: AdminLiquidation[], withGrandTotal: boolean): Promise<Blob> {
    const { jsPDF } = await this.load(this.importPdf);
    const doc = new jsPDF('p', 'mm', 'a4');
    const grandTotal = withGrandTotal
      ? `Total general (${items.length} ${items.length === 1 ? 'liquidación' : 'liquidaciones'})`
      : null;
    let y: number = PAGE.margin;
    items.forEach((liq, i) => {
      const last = i === items.length - 1;
      y = this.drawLiquidation(doc, liq, y, last && grandTotal ? 10 : 0);
    });
    if (grandTotal) {
      this.font(doc, 11, 'bold');
      this.write(doc, grandTotal, PAGE.margin, y);
      this.write(doc, this.money(sum(items, (l) => l.totalPaid)), PAGE.width - PAGE.margin, y, {
        align: 'right',
      });
    }
    const pages = doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page);
      this.font(doc, 7);
      this.write(doc, `Página ${page} de ${pages}`, PAGE.width / 2, PAGE.footer, {
        align: 'center',
      });
    }
    return doc.output('blob');
  }

  private font(doc: jsPDF, size: number, weight: 'normal' | 'bold' = 'normal'): void {
    doc.setFont('helvetica', weight);
    doc.setFontSize(size);
  }

  /** Se mide sobre el texto ya limpio, que es el que se dibuja. */
  private wrap(doc: jsPDF, text: string, width: number): string[] {
    return doc.splitTextToSize(pdfText(text), width) as string[];
  }

  private write(
    doc: jsPDF,
    text: string,
    x: number,
    y: number,
    options?: { align: 'center' | 'right' },
  ): void {
    doc.text(pdfText(text), x, y, options);
  }

  /**
   * Dibuja una liquidación desde `top`; la usan la exportación individual y el listado.
   * Las filas no se cortan y el cierre (totales y firma) nunca queda solo en una hoja:
   * viaja con la última fila.
   * @param {number} extra - alto a reservar después de la firma (total general)
   * @returns {number} altura donde sigue el documento
   */
  private drawLiquidation(doc: jsPDF, liq: AdminLiquidation, top: number, extra: number): number {
    const right = PAGE.width - PAGE.margin;
    this.font(doc, 12, 'bold');
    const nameLines = this.wrap(doc, liq.userName, CONTENT - 36);
    const payment =
      `Pagada el ${formatArgentinaDay(liq.paidAt)} · ${paymentMethodLabel(liq.paymentMethod)}` +
      (liq.transferReference ? ` · Ref. ${pdfText(liq.transferReference)}` : '');
    this.font(doc, 9);
    const paymentLines = this.wrap(doc, payment, CONTENT);
    const headerHeight = nameLines.length * 5 + paymentLines.length * PAGE.line + 3;

    this.font(doc, 8);
    const rows = (liq.commissions ?? []).map((c) => this.row(doc, c));
    // Líneas finales: total de comisiones, sueldo (y su semana), total y firma.
    const closingHeight = 42 + extra;
    const firstBlock = rows.length
      ? TABLE_HEAD + rows[0].height + (rows.length === 1 ? closingHeight : 0)
      : (isUnlinked(liq) ? 8 : 0) + closingHeight;

    let y = top;
    const newPage = (): void => {
      doc.addPage();
      y = PAGE.margin;
    };
    if (y > PAGE.margin && y + headerHeight + firstBlock > PAGE.bottom) newPage();

    y += 4;
    this.font(doc, 9);
    this.write(doc, `Folio ${folio(liq)}`, right, y, { align: 'right' });
    this.font(doc, 12, 'bold');
    nameLines.forEach((line, i) => this.write(doc, line, PAGE.margin, y + i * 5));
    y += nameLines.length * 5;
    this.font(doc, 9);
    paymentLines.forEach((line, i) => this.write(doc, line, PAGE.margin, y + i * PAGE.line));
    y += paymentLines.length * PAGE.line;

    const tableHead = (): void => {
      this.font(doc, 8, 'bold');
      this.cells(
        doc,
        COLUMNS.map((c) => [c.title]),
        y + 3,
      );
      doc.setDrawColor(150);
      doc.line(PAGE.margin, y + 4.5, right, y + 4.5);
      y += TABLE_HEAD;
      this.font(doc, 8);
    };

    if (rows.length) {
      tableHead();
      rows.forEach((row, i) => {
        const needed = row.height + (i === rows.length - 1 ? closingHeight : 0);
        if (y + needed > PAGE.bottom) {
          newPage();
          this.font(doc, 8);
          this.write(doc, `Folio ${folio(liq)} (continuación)`, PAGE.margin, y + 3);
          y += 5;
          tableHead();
        }
        this.cells(doc, row.cells, y + 3);
        y += row.height;
      });
    } else if (isUnlinked(liq)) {
      this.font(doc, 9);
      this.write(doc, UNLINKED_LEGEND, PAGE.margin, y + 5);
      y += 8;
    }

    const amount = (label: string, value: number, bold = false): void => {
      this.font(doc, bold ? 11 : 9, bold ? 'bold' : 'normal');
      this.write(doc, label, PAGE.margin, y);
      this.write(doc, this.money(value), right, y, { align: 'right' });
      y += 5;
    };
    doc.setDrawColor(150);
    doc.line(PAGE.margin, y + 1, right, y + 1);
    y += 6;
    amount('Total comisiones', liq.commissionsTotal);
    const week =
      liq.salaryAmount > 0 && liq.salaryWeekStart
        ? ` (semana ${salaryWeekLabel(liq.salaryWeekStart)})`
        : '';
    amount(`Sueldo${week}`, liq.salaryAmount);
    amount('Total', liq.totalPaid, true);
    y += 14;
    doc.setDrawColor(60);
    doc.line(right - 70, y, right, y);
    this.font(doc, 9);
    this.write(doc, 'Recibí conforme', right - 35, y + 4, { align: 'center' });
    return y + 12;
  }

  /** Celdas de una comisión ya cortadas al ancho de cada columna. */
  private row(doc: jsPDF, c: Commission): { cells: string[][]; height: number } {
    const installments = c.installmentsTotal
      ? `${c.installmentsPaid ?? 0} de ${c.installmentsTotal}`
      : '-';
    const cells = [
      c.customerName,
      c.products?.length ? this.products.transform(c.products) : '-',
      this.money(c.saleAmount),
      this.money(c.amount),
      installments,
      `${formatIsoDate(c.weekStart)} al ${formatIsoDate(c.weekEnd)}`,
    ].map((text, i) => this.wrap(doc, text ?? '', COLUMNS[i].width - 1.5));
    return { cells, height: Math.max(...cells.map((l) => l.length)) * PAGE.line + 1 };
  }

  private cells(doc: jsPDF, cells: string[][], y: number): void {
    let x: number = PAGE.margin;
    COLUMNS.forEach((column, i) => {
      cells[i].forEach((line, n) =>
        column.right
          ? this.write(doc, line, x + column.width - 2, y + n * PAGE.line, { align: 'right' })
          : this.write(doc, line, x, y + n * PAGE.line),
      );
      x += column.width;
    });
  }

  private async excel(items: AdminLiquidation[]): Promise<Blob> {
    const module = await this.load(this.importExcel);
    const ExcelJS = (module as unknown as { default?: typeof module }).default ?? module;
    const book: Workbook = new ExcelJS.Workbook();

    const summary = this.sheet(book, 'Resumen', [
      ['Empleado', 30],
      ['Folio', 12],
      ['Fecha de pago', 15],
      ['Medio de pago', 16],
      ['Referencia', 22],
      ['Comisiones', 18],
      ['Sueldo', 18],
      ['Semana del sueldo', 26],
      ['Total', 18],
      ['Observación', 60],
    ]);
    const detail = this.sheet(book, 'Detalle', [
      ['Folio', 12],
      ['Empleado', 30],
      ['Cliente', 30],
      ['Productos', 40],
      ['Venta', 18],
      ['Comisión', 18],
      ['Cuotas cobradas', 16],
      ['Semana desde', 14],
      ['Semana hasta', 14],
    ]);

    for (const liq of items) {
      this.addRow(summary, [
        liq.userName,
        folio(liq),
        excelDate(argentinaDay(liq.paidAt)),
        paymentMethodLabel(liq.paymentMethod),
        liq.transferReference,
        liq.commissionsTotal,
        liq.salaryAmount,
        liq.salaryAmount > 0 && liq.salaryWeekStart ? salaryWeekLabel(liq.salaryWeekStart) : null,
        liq.totalPaid,
        isUnlinked(liq) ? UNLINKED_LEGEND : null,
      ]);
      if (isUnlinked(liq)) {
        this.addRow(detail, [folio(liq), liq.userName, UNLINKED_LEGEND]);
      }
      for (const c of liq.commissions ?? []) {
        this.addRow(detail, [
          folio(liq),
          liq.userName,
          c.customerName,
          c.products?.length ? this.products.transform(c.products) : null,
          c.saleAmount,
          c.amount,
          c.installmentsTotal ? `${c.installmentsPaid ?? 0} de ${c.installmentsTotal}` : null,
          excelDate(c.weekStart),
          excelDate(c.weekEnd),
        ]);
      }
    }
    this.addRow(summary, [
      'Total',
      null,
      null,
      null,
      null,
      sum(items, (l) => l.commissionsTotal),
      sum(items, (l) => l.salaryAmount),
      null,
      sum(items, (l) => l.totalPaid),
    ]).font = { bold: true };

    return new Blob([await book.xlsx.writeBuffer()], { type: XLSX_TYPE });
  }

  private sheet(book: Workbook, name: string, columns: [string, number][]): Worksheet {
    const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = columns.map(([header, width]) => ({ header, width }));
    sheet.getRow(1).font = { bold: true };
    return sheet;
  }

  /**
   * Agrega una fila con el formato según el tipo. Los textos van como texto (no como
   * fórmula) aunque empiecen con = + - @.
   */
  private addRow(sheet: Worksheet, values: (string | number | Date | null)[]) {
    const row = sheet.addRow(values);
    row.eachCell((cell) => {
      if (typeof cell.value === 'number') cell.numFmt = MONEY_FORMAT;
      else if (cell.value instanceof Date) cell.numFmt = DATE_FORMAT;
      else cell.numFmt = '@';
    });
    return row;
  }
}
