import { Injectable, inject } from '@angular/core';
import type { Workbook, Worksheet } from 'exceljs';
import type { jsPDF } from 'jspdf';

import { FormatService } from '../../../core/services/format.service';
import { paymentMethodLabel } from '../../../shared/models/payment-method-labels';
import { formatIsoDate } from '../../../shared/utils/date-format.util';
import { CompanyData } from '../config/models/interfaces/company-settings.model';
import { AdminLiquidation, Commission } from '../models/commission.model';
import { ROLE_LABEL } from '../users/user.model';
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
/** Tabla resumen del listado. */
const SUMMARY = [
  { title: 'Folio', width: 24, right: false },
  { title: 'Fecha de pago', width: 28, right: false },
  { title: 'Medio', width: 30, right: false },
  { title: 'Comisiones', width: 36, right: true },
  { title: 'Sueldo', width: 32, right: true },
  { title: 'Total', width: 36, right: true },
] as const;
const TABLE_HEAD = 6.5;

type Column = { title: string; width: number; right: boolean };
type Cell = string | number | Date | null;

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

/** Datos de la empresa cargados, con su nombre visible. */
function companyFields(company: CompanyData | null): [string, string][] {
  const fields: [string, string | null | undefined][] = [
    ['Empresa', company?.system_name],
    ['Dirección', company?.address],
    ['Teléfono', company?.phone],
    ['Email', company?.contact_email],
  ];
  return fields.filter((field): field is [string, string] => !!field[1]);
}

function rangeLabel({ dateFrom, dateTo }: PaidRange): string {
  if (dateFrom && dateTo) return `${formatIsoDate(dateFrom)} al ${formatIsoDate(dateTo)}`;
  if (dateFrom) return `Desde ${formatIsoDate(dateFrom)}`;
  return dateTo ? `Hasta ${formatIsoDate(dateTo)}` : 'Todas las fechas';
}

function rangeSlug({ dateFrom, dateTo }: PaidRange): string {
  if (dateFrom && dateTo) return `${dateFrom}-${dateTo}`;
  if (dateFrom) return `desde-${dateFrom}`;
  return dateTo ? `hasta-${dateTo}` : 'todas-las-fechas';
}

const folio = (liq: AdminLiquidation): string => liq.id.slice(0, 8);
/** Etiqueta del rol; null si no se conoce. */
const roleLabel = (liq: AdminLiquidation): string | null => ROLE_LABEL[liq.userRole] ?? null;
const hasSalary = (liq: AdminLiquidation): boolean => liq.salaryAmount > 0;
const salaryWeek = (liq: AdminLiquidation): string | null =>
  hasSalary(liq) && liq.salaryWeekStart ? salaryWeekLabel(liq.salaryWeekStart) : null;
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
   * @param {CompanyData | null} company - datos de la empresa, si se pudieron leer
   */
  async exportOne(
    liq: AdminLiquidation,
    format: ExportFormat,
    company: CompanyData | null = null,
  ): Promise<void> {
    const name = `liquidacion-${slug(liq.userName)}-${argentinaDay(liq.paidAt)}-${folio(liq)}`;
    const blob =
      format === 'pdf' ? await this.pdfOne(liq, company) : await this.excelOne(liq, company);
    this.download(blob, `${name}.${format}`);
  }

  /**
   * @param {AdminLiquidation[]} items - pagadas de un mismo empleado, con sus comisiones
   * @param {PaidRange} range - filtro de fechas aplicado
   * @param {ExportFormat} format - tipo de archivo
   * @param {CompanyData | null} company - datos de la empresa, si se pudieron leer
   */
  async exportList(
    items: AdminLiquidation[],
    range: PaidRange,
    format: ExportFormat,
    company: CompanyData | null = null,
  ): Promise<void> {
    const name = `liquidaciones-${slug(items[0].userName)}-${rangeSlug(range)}`;
    const blob =
      format === 'pdf' ? await this.pdfList(items, range, company) : await this.excelList(items);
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

  private async pdfOne(liq: AdminLiquidation, company: CompanyData | null): Promise<Blob> {
    const doc = await this.newDocument();
    this.drawLiquidation(doc, liq, this.drawCompany(doc, company, PAGE.margin));
    return this.finish(doc);
  }

  private async pdfList(
    items: AdminLiquidation[],
    range: PaidRange,
    company: CompanyData | null,
  ): Promise<Blob> {
    const doc = await this.newDocument();
    let y = this.drawCompany(doc, company, PAGE.margin);
    y = this.drawSummary(doc, items, range, y);
    for (const liq of items) y = this.drawLiquidation(doc, liq, y);
    return this.finish(doc);
  }

  private async newDocument(): Promise<jsPDF> {
    const { jsPDF } = await this.load(this.importPdf);
    return new jsPDF('p', 'mm', 'a4');
  }

  /** Numera las páginas y devuelve el archivo. */
  private finish(doc: jsPDF): Blob {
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

  /** @returns {number} altura donde sigue el documento */
  private drawCompany(doc: jsPDF, company: CompanyData | null, top: number): number {
    const fields = companyFields(company);
    if (!fields.length) return top;
    const name = company?.system_name;
    let y = top + 4;
    if (name) {
      this.font(doc, 13, 'bold');
      for (const line of this.wrap(doc, name, CONTENT)) {
        this.write(doc, line, PAGE.margin, y);
        y += 5.5;
      }
    }
    const contact = fields.filter(([label]) => label !== 'Empresa').map(([, value]) => value);
    if (contact.length) {
      this.font(doc, 8);
      for (const line of this.wrap(doc, contact.join(' · '), CONTENT)) {
        this.write(doc, line, PAGE.margin, y);
        y += PAGE.line;
      }
    }
    doc.setDrawColor(150);
    doc.line(PAGE.margin, y - 1, PAGE.width - PAGE.margin, y - 1);
    return y + 2;
  }

  /**
   * Encabezado del listado, una fila por liquidación y el total pagado. La tabla repite
   * su encabezado al cambiar de hoja y el total viaja con la última fila.
   * @returns {number} altura donde sigue el documento
   */
  private drawSummary(
    doc: jsPDF,
    items: AdminLiquidation[],
    range: PaidRange,
    top: number,
  ): number {
    const right = PAGE.width - PAGE.margin;
    let y = top + 4;
    this.font(doc, 12, 'bold');
    for (const line of this.wrap(doc, items[0].userName, CONTENT)) {
      this.write(doc, line, PAGE.margin, y);
      y += 5;
    }
    this.font(doc, 9);
    const role = roleLabel(items[0]);
    for (const text of [role, `Liquidaciones pagadas: ${rangeLabel(range)}`]) {
      if (!text) continue;
      this.write(doc, text, PAGE.margin, y);
      y += PAGE.line;
    }

    this.tableHead(doc, SUMMARY, y);
    y += TABLE_HEAD;
    items.forEach((liq, i) => {
      const cells = [
        folio(liq),
        formatArgentinaDay(liq.paidAt),
        paymentMethodLabel(liq.paymentMethod),
        this.money(liq.commissionsTotal),
        this.money(liq.salaryAmount),
        this.money(liq.totalPaid),
      ].map((text, n) => this.wrap(doc, text, SUMMARY[n].width - 1.5));
      const height = Math.max(...cells.map((l) => l.length)) * PAGE.line + 1;
      const needed = height + (i === items.length - 1 ? 8 : 0);
      if (y + needed > PAGE.bottom) {
        doc.addPage();
        this.tableHead(doc, SUMMARY, PAGE.margin);
        y = PAGE.margin + TABLE_HEAD;
      }
      this.cells(doc, SUMMARY, cells, y + 3);
      y += height;
    });
    doc.setDrawColor(150);
    doc.line(PAGE.margin, y + 1, right, y + 1);
    this.font(doc, 11, 'bold');
    this.write(doc, 'Total pagado', PAGE.margin, y + 6);
    this.write(doc, this.money(sum(items, (l) => l.totalPaid)), right, y + 6, { align: 'right' });
    return y + 12;
  }

  private tableHead(doc: jsPDF, columns: readonly Column[], y: number): void {
    this.font(doc, 8, 'bold');
    this.cells(
      doc,
      columns,
      columns.map((c) => [c.title]),
      y + 3,
    );
    doc.setDrawColor(150);
    doc.line(PAGE.margin, y + 4.5, PAGE.width - PAGE.margin, y + 4.5);
    this.font(doc, 8);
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
   * @returns {number} altura donde sigue el documento
   */
  private drawLiquidation(doc: jsPDF, liq: AdminLiquidation, top: number): number {
    const right = PAGE.width - PAGE.margin;
    this.font(doc, 12, 'bold');
    const nameLines = this.wrap(doc, liq.userName, CONTENT - 36);
    const role = roleLabel(liq);
    const period = `Período: ${formatIsoDate(liq.weekStart)} al ${formatIsoDate(liq.weekEnd)}`;
    const payment =
      `Pagada el ${formatArgentinaDay(liq.paidAt)}` +
      (liq.paidByName ? ` por ${liq.paidByName}` : '') +
      ` · ${paymentMethodLabel(liq.paymentMethod)}` +
      (liq.transferReference ? ` · Ref. ${pdfText(liq.transferReference)}` : '');
    this.font(doc, 9);
    const infoLines = [role, period, payment].flatMap((text) =>
      text ? this.wrap(doc, text, CONTENT) : [],
    );
    const headerHeight = nameLines.length * 5 + infoLines.length * PAGE.line + 3;

    this.font(doc, 8);
    const rows = (liq.commissions ?? []).map((c) => this.row(doc, c));
    // Líneas finales: total de comisiones, sueldo (y su semana), total y firma.
    const closingHeight = 42;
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
    infoLines.forEach((line, i) => this.write(doc, line, PAGE.margin, y + i * PAGE.line));
    y += infoLines.length * PAGE.line;

    const tableHead = (): void => {
      this.tableHead(doc, COLUMNS, y);
      y += TABLE_HEAD;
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
        this.cells(doc, COLUMNS, row.cells, y + 3);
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
    if (hasSalary(liq)) amount(this.salaryLabel(liq), liq.salaryAmount);
    amount('Total pagado', liq.totalPaid, true);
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

  private salaryLabel(liq: AdminLiquidation): string {
    const week = salaryWeek(liq);
    return week ? `Sueldo (semana ${week})` : 'Sueldo';
  }

  private cells(doc: jsPDF, columns: readonly Column[], cells: string[][], y: number): void {
    let x: number = PAGE.margin;
    columns.forEach((column, i) => {
      cells[i].forEach((line, n) =>
        column.right
          ? this.write(doc, line, x + column.width - 2, y + n * PAGE.line, { align: 'right' })
          : this.write(doc, line, x, y + n * PAGE.line),
      );
      x += column.width;
    });
  }

  private async newBook(): Promise<Workbook> {
    const module = await this.load(this.importExcel);
    const ExcelJS = (module as unknown as { default?: typeof module }).default ?? module;
    return new ExcelJS.Workbook();
  }

  private async toBlob(book: Workbook): Promise<Blob> {
    return new Blob([await book.xlsx.writeBuffer()], { type: XLSX_TYPE });
  }

  /** Una sola hoja: datos arriba, una fila por comisión y los totales al final. */
  private async excelOne(liq: AdminLiquidation, company: CompanyData | null): Promise<Blob> {
    const book = await this.newBook();
    const sheet = book.addWorksheet('Liquidación');
    sheet.columns = [42, 40, 18, 18, 16, 14, 14].map((width) => ({ width }));

    const header: [string, Cell][] = [
      ...companyFields(company),
      ['Folio', folio(liq)],
      ['Empleado', liq.userName],
      ['Rol', roleLabel(liq)],
      ['Período desde', excelDate(liq.weekStart)],
      ['Período hasta', excelDate(liq.weekEnd)],
      ['Fecha de pago', excelDate(argentinaDay(liq.paidAt))],
      ['Pagada por', liq.paidByName],
      ['Medio de pago', paymentMethodLabel(liq.paymentMethod)],
      ['Referencia', liq.transferReference],
    ];
    for (const [label, value] of header) {
      if (value) this.addRow(sheet, [label, value]).getCell(1).font = { bold: true };
    }

    sheet.addRow([]);
    this.addRow(sheet, [
      'Cliente',
      'Productos',
      'Venta',
      'Comisión',
      'Cuotas cobradas',
      'Semana desde',
      'Semana hasta',
    ]).font = { bold: true };
    if (isUnlinked(liq)) this.addRow(sheet, [UNLINKED_LEGEND]);
    for (const c of liq.commissions ?? []) this.addRow(sheet, this.commissionValues(c));

    const total = (label: string, value: number): void => {
      this.addRow(sheet, [label, null, null, value]).font = { bold: true };
    };
    total('Total comisiones', liq.commissionsTotal);
    if (hasSalary(liq)) total(this.salaryLabel(liq), liq.salaryAmount);
    total('Total pagado', liq.totalPaid);

    return this.toBlob(book);
  }

  private commissionValues(c: Commission): Cell[] {
    return [
      c.customerName,
      c.products?.length ? this.products.transform(c.products) : null,
      c.saleAmount,
      c.amount,
      c.installmentsTotal ? `${c.installmentsPaid ?? 0} de ${c.installmentsTotal}` : null,
      excelDate(c.weekStart),
      excelDate(c.weekEnd),
    ];
  }

  private async excelList(items: AdminLiquidation[]): Promise<Blob> {
    const book = await this.newBook();

    const summary = this.sheet(book, 'Liquidaciones', [
      ['Empleado', 30],
      ['Rol', 20],
      ['Folio', 12],
      ['Período desde', 15],
      ['Período hasta', 15],
      ['Fecha de pago', 15],
      ['Pagada por', 24],
      ['Medio de pago', 16],
      ['Referencia', 22],
      ['Comisiones', 18],
      ['Sueldo', 18],
      ['Semana del sueldo', 26],
      ['Total', 18],
      ['Observación', 60],
    ]);
    const detail = this.sheet(book, 'Comisiones', [
      ['Folio', 12],
      ['Fecha de pago', 15],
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
      const paidOn = excelDate(argentinaDay(liq.paidAt));
      this.addRow(summary, [
        liq.userName,
        roleLabel(liq),
        folio(liq),
        excelDate(liq.weekStart),
        excelDate(liq.weekEnd),
        paidOn,
        liq.paidByName,
        paymentMethodLabel(liq.paymentMethod),
        liq.transferReference,
        liq.commissionsTotal,
        liq.salaryAmount,
        salaryWeek(liq),
        liq.totalPaid,
        isUnlinked(liq) ? UNLINKED_LEGEND : null,
      ]);
      const key: Cell[] = [folio(liq), paidOn, liq.userName];
      if (isUnlinked(liq)) this.addRow(detail, [...key, UNLINKED_LEGEND]);
      for (const c of liq.commissions ?? []) {
        this.addRow(detail, [...key, ...this.commissionValues(c)]);
      }
    }
    this.addRow(summary, [
      'Total',
      ...Array<null>(8).fill(null),
      sum(items, (l) => l.commissionsTotal),
      sum(items, (l) => l.salaryAmount),
      null,
      sum(items, (l) => l.totalPaid),
    ]).font = { bold: true };

    return this.toBlob(book);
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
  private addRow(sheet: Worksheet, values: Cell[]) {
    const row = sheet.addRow(values);
    row.eachCell((cell) => {
      if (typeof cell.value === 'number') cell.numFmt = MONEY_FORMAT;
      else if (cell.value instanceof Date) cell.numFmt = DATE_FORMAT;
      else cell.numFmt = '@';
    });
    return row;
  }
}
