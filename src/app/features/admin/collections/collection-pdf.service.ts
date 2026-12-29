import { Injectable, inject } from '@angular/core';
import { jsPDF } from 'jspdf';
import {
  additionalDebtText,
  customerDebtText,
  COLLECTION_FILTER_LABELS,
  CollectionSheetDetail,
} from '../../collector/models/collection.model';
import { DateService } from '../../../core/services/date.service';
import { FormatService } from '../../../core/services/format.service';
import { GeneratedPlanillaResult, PlanillaEntry } from '../models/interface/sheet';
import { formatIsoDate } from '../../../shared/utils/date-format.util';
import {
  INSTALLMENT_STATUS_LABELS,
  InstallmentStatus,
} from '../../../shared/models/installment-status';

/** Medidas del PDF de la planilla: distancias en mm y tamaños de fuente en pt. */
export const PDF_LAYOUT = {
  page: { marginX: 10, marginTop: 10, marginBottom: 10, footerHeight: 5, footerBaseline: 10 },
  pageHeader: {
    height: 18,
    paddingX: 3,
    titleY: 4.8,
    subtitleY: 8,
    ruleY: 9.6,
    line1Y: 13,
    line2Y: 16.4,
  },
  tableHeader: { gapBefore: 1, height: 5, textY: 3.5, gapAfter: 0.5 },
  /** La columna de gestión ocupa el ancho restante. */
  columns: { customer: 84, dueDate: 18, expected: 24, textInset: 1.5 },
  customerHeader: { height: 5, textY: 3.5, paddingX: 2, gap: 4, extraLineStep: 3.2 },
  row: {
    height: 9.4,
    firstLineY: 3.7,
    secondLineY: 7.7,
    referenceLineStep: 3.1,
    amountOffsetY: 1.5,
  },
  handwriting: { collectedLineX: 12, notesLineX: 15, lineOffsetY: 0.5 },
  /**
   * Recuadro de cada cliente. Entre los bordes de dos clientes queda gap + 2*insetY;
   * el inset no suma alto y gap se presupuesta en la paginación.
   */
  customerFrame: { lineWidth: 0.4, insetY: 0.3, gap: 0.5 },
  font: {
    title: 11,
    folio: 7.5,
    subtitle: 7.5,
    info: 8,
    tableHeader: 7,
    customerName: 8,
    customerMeta: 7,
    reference: 7,
    dueDate: 8.5,
    status: 7,
    amount: 9.5,
    management: 7,
    footer: 7,
  },
} as const;

/** Formas cortas, solo para el PDF, de las etiquetas que no entran en la columna VENCE. */
export const PDF_STATUS_SHORT_LABELS: Partial<Record<InstallmentStatus, string>> = {
  REFINANCED: 'Refinanc.',
  PLAN_CHANGE_CANCELLED: 'Anulada',
};

/**
 * Texto de estado que se imprime bajo el vencimiento. Un estado desconocido o vacío
 * se imprime como "—" para no mostrar el código interno.
 * @param status estado de cuota tal como lo manda el back
 * @returns la etiqueta en mayúsculas, o "—"
 */
function pdfStatusLabel(status: string): string {
  if (!Object.prototype.hasOwnProperty.call(INSTALLMENT_STATUS_LABELS, status)) return '—';
  const known = status as InstallmentStatus;
  return (PDF_STATUS_SHORT_LABELS[known] ?? INSTALLMENT_STATUS_LABELS[known]).toUpperCase();
}

/** Bloque del PDF con las filas de un mismo cliente y su aviso de deuda. */
export interface PdfCustomerGroup {
  key: string;
  entries: PlanillaEntry[];
  /** "Tiene N cuotas vencidas" del encabezado; null si N = 0 o el back no manda el total. */
  notice: string | null;
}

/** Bloque mínimo que necesita la paginación del PDF. */
export interface PdfPageBlock {
  kind: 'header' | 'row';
  height: number;
  /** Solo en encabezados: alto de la primera fila del cliente. */
  pairedRowHeight?: number;
  /** Solo en encabezados: alto del encabezado más todas las filas del cliente. */
  groupHeight?: number;
}

/**
 * Reparte los bloques del PDF en páginas sin partir un cliente (#197): si el
 * bloque completo del cliente entra en una página, no se corta. Si es más alto
 * que una página, solo se garantiza que el encabezado vaya con su primera fila.
 * @param blocks encabezados de cliente y filas, en orden
 * @param budget alto disponible para filas en cada página
 * @param spacing alto extra a presupuestar: gap entre clientes de una misma página y
 * continuationHeight al tope de una página que continúa un cliente
 * @returns los bloques agrupados por página
 */
export function paginatePlanillaBlocks<T extends PdfPageBlock>(
  blocks: T[],
  budget: number,
  spacing: { gap?: number; continuationHeight?: number } = {},
): T[][] {
  const { gap = 0, continuationHeight = 0 } = spacing;
  const pages: T[][] = [];
  let bucket: T[] = [];
  let used = 0;
  for (const b of blocks) {
    let required = b.height;
    if (b.kind === 'header') {
      const whole = b.groupHeight ?? b.height;
      required = whole <= budget ? whole : b.height + (b.pairedRowHeight ?? 0);
    }
    /** Separación previa: solo un encabezado que no abre la página. */
    const gapBefore = (): number => (b.kind === 'header' && bucket.length > 0 ? gap : 0);
    if (used + gapBefore() + required > budget && bucket.length > 0) {
      pages.push(bucket);
      bucket = [];
      used = b.kind === 'row' ? continuationHeight : 0;
    }
    used += gapBefore() + b.height;
    bucket.push(b);
  }
  if (bucket.length > 0) pages.push(bucket);
  return pages;
}

/**
 * Agrupa las filas del PDF por cliente igual que la pantalla (#197): sin depender del
 * orden, cada grupo toma la posición de la primera aparición. Sin customerId (back
 * viejo) se mantiene el criterio anterior: filas consecutivas con el mismo nombre.
 * @param entries Filas del PDF
 * @returns grupos en orden de primera aparición
 */
export function groupPlanillaEntries(entries: readonly PlanillaEntry[]): PdfCustomerGroup[] {
  const groups = new Map<string, PdfCustomerGroup>();
  let fallbackKey: string | null = null;
  entries.forEach((entry, i) => {
    const prev = entries[i - 1];
    if (!entry.customerId) {
      const continues = !!prev && !prev.customerId && prev.clientName === entry.clientName;
      if (!continues || !fallbackKey) fallbackKey = `entry:${i}`;
    }
    const key = entry.customerId ?? (fallbackKey as string);
    const group = groups.get(key);
    if (group) {
      group.entries.push(entry);
      return;
    }
    const total = entry.customerOverdueInstallmentsCount;
    const notice =
      total === null || total === undefined
        ? null
        : customerDebtText({
            customerOverdueInstallmentsCount: total,
            additionalInstallmentsCount: entry.additionalInstallmentsCount,
          });
    groups.set(key, { key, entries: [entry], notice });
  });
  return [...groups.values()];
}

/**
 * Texto extra de la 2ª línea de una fila: solo con back viejo (sin total del cliente)
 * se mantiene el "Además adeuda N más" por crédito.
 * @param entry Fila del PDF
 * @returns el texto de respaldo, o null
 */
export function planillaRowFallbackText(entry: PlanillaEntry): string | null {
  const total = entry.customerOverdueInstallmentsCount;
  if (total !== null && total !== undefined) return null;
  return additionalDebtText(entry.additionalInstallmentsCount);
}

/**
 * Genera y descarga la planilla de cobranza en formato PDF A4.
 */
@Injectable({ providedIn: 'root' })
export class CollectionPdfService {
  private readonly fmt = inject(FormatService);
  private readonly dateSvc = inject(DateService);

  /**
   * Genera el PDF de la planilla y lo descarga en el navegador.
   * @param detail Detalle completo de la planilla seleccionada
   */
  generate(detail: CollectionSheetDetail): void {
    const result = this.mapDetailToResult(detail);
    const doc = this.buildDocument(detail);
    const safeName = (result.collectorName ?? 'cobrador').replace(/\s+/g, '-');
    const safeDate = result.fecha ?? this.dateSvc.toLocalIso(new Date());
    doc.save(`planilla-${safeName}-${safeDate}.pdf`);
  }

  /**
   * Dibuja el PDF de la planilla sin descargarlo.
   * @param detail Detalle completo de la planilla seleccionada
   * @returns el documento listo para guardar o inspeccionar
   */
  buildDocument(detail: CollectionSheetDetail): jsPDF {
    const result = this.mapDetailToResult(detail);
    const doc = new jsPDF('p', 'mm', 'a4');

    // ── Layout constants (mm) ───────────────────────────────────────────────
    const { page: PAGE, pageHeader: HEAD, tableHeader: TABLE, columns: COLUMNS } = PDF_LAYOUT;
    const { customerHeader: CUSTOMER, row: ROW, handwriting: HAND, font: FONT } = PDF_LAYOUT;
    const { customerFrame: FRAME } = PDF_LAYOUT;
    const PAGE_W = doc.internal.pageSize.getWidth();
    const PAGE_H = doc.internal.pageSize.getHeight();
    const MARGIN_X = PAGE.marginX;
    const MARGIN_TOP = PAGE.marginTop;
    const CONTENT_W = PAGE_W - MARGIN_X * 2;
    const INSET = COLUMNS.textInset;

    const venX = MARGIN_X + COLUMNS.customer;
    const espX = venX + COLUMNS.dueDate;
    const gesColX = espX + COLUMNS.expected;
    const COLS = {
      cli: { x: MARGIN_X, w: COLUMNS.customer },
      ven: { x: venX, w: COLUMNS.dueDate },
      esp: { x: espX, w: COLUMNS.expected },
      ges: { x: gesColX, w: MARGIN_X + CONTENT_W - gesColX },
    };

    const COLOR_TEXT = [33, 37, 41] as const;
    const COLOR_MUTED = [108, 117, 125] as const;
    const COLOR_BORDER = [220, 220, 224] as const;
    const COLOR_BORDER_STRONG = [120, 120, 130] as const;
    const COLOR_HEADER_BG = [245, 247, 250] as const;

    const folio = (result.sheetId ?? '').slice(0, 8) || '—';
    const issuedAt = (() => {
      const d = new Date();
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    })();
    const filterLabel = COLLECTION_FILTER_LABELS[detail.filterUsed] ?? '—';

    // ── Helpers ─────────────────────────────────────────────────────────────
    const setFont = (size: number, weight: 'normal' | 'bold' = 'normal') => {
      doc.setFont('helvetica', weight);
      doc.setFontSize(size);
    };
    const setColor = (rgb: readonly [number, number, number]) => {
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    };
    const setStroke = (rgb: readonly [number, number, number], width: number) => {
      doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
      doc.setLineWidth(width);
    };

    /** Dibuja el recuadro superior con los datos de la planilla. */
    const drawPdfHeader = (): void => {
      setStroke(COLOR_BORDER, 0.3);
      doc.rect(MARGIN_X, MARGIN_TOP, CONTENT_W, HEAD.height);
      setFont(FONT.title, 'bold');
      setColor(COLOR_TEXT);
      doc.text('PLANILLA DE COBRANZA', MARGIN_X + HEAD.paddingX, MARGIN_TOP + HEAD.titleY);
      setFont(FONT.folio, 'normal');
      setColor(COLOR_MUTED);
      doc.text(`Folio  ${folio}`, MARGIN_X + CONTENT_W - HEAD.paddingX, MARGIN_TOP + HEAD.titleY, {
        align: 'right',
      });
      setFont(FONT.subtitle, 'normal');
      doc.text(
        'Documento operativo de cobranza',
        MARGIN_X + HEAD.paddingX,
        MARGIN_TOP + HEAD.subtitleY,
      );
      setStroke(COLOR_BORDER, 0.2);
      doc.line(
        MARGIN_X + HEAD.paddingX,
        MARGIN_TOP + HEAD.ruleY,
        MARGIN_X + CONTENT_W - HEAD.paddingX,
        MARGIN_TOP + HEAD.ruleY,
      );
      setFont(FONT.info, 'normal');
      setColor(COLOR_TEXT);
      doc.text(
        `Cobrador: ${result.collectorName}     Fecha: ${this.formatDate(result.fecha)}     Filtro: ${filterLabel}`,
        MARGIN_X + HEAD.paddingX,
        MARGIN_TOP + HEAD.line1Y,
      );
      doc.text(
        `Cuotas: ${result.clientCount}     Total esperado: ${this.fmt.currency(result.totalAmount)}`,
        MARGIN_X + HEAD.paddingX,
        MARGIN_TOP + HEAD.line2Y,
      );
    };

    /** Dibuja los títulos de columna a partir de la altura indicada. */
    const drawTableHeader = (yTop: number): void => {
      doc.setFillColor(COLOR_HEADER_BG[0], COLOR_HEADER_BG[1], COLOR_HEADER_BG[2]);
      doc.rect(MARGIN_X, yTop, CONTENT_W, TABLE.height, 'F');
      setStroke(COLOR_BORDER_STRONG, 0.4);
      doc.line(MARGIN_X, yTop, MARGIN_X + CONTENT_W, yTop);
      doc.line(MARGIN_X, yTop + TABLE.height, MARGIN_X + CONTENT_W, yTop + TABLE.height);
      setFont(FONT.tableHeader, 'bold');
      setColor([55, 65, 81]);
      const textY = yTop + TABLE.textY;
      doc.text('CLIENTE', COLS.cli.x + INSET, textY);
      doc.text('VENCE', COLS.ven.x + COLS.ven.w / 2, textY, {
        align: 'center',
      });
      doc.text('ESPERADO', COLS.esp.x + COLS.esp.w / 2, textY, {
        align: 'center',
      });
      doc.text('GESTIÓN', COLS.ges.x + INSET, textY);
    };

    /**
     * Arma las líneas de referencia de una fila (máximo dos).
     * @param entry Fila del PDF
     * @returns las líneas a imprimir en la columna del cliente
     */
    const measureRow = (entry: PlanillaEntry): string[] => {
      setFont(FONT.reference, 'normal');
      const ref = entry.collectionReference || `Cuota ${entry.installmentNumber} · —`;
      const refLines = (doc.splitTextToSize(ref, COLS.cli.w - INSET * 2) as string[]).slice(0, 2);
      // Con back viejo, "Además adeuda N más" ocupa la 2ª línea; con el total del
      // cliente, el aviso "Tiene N cuotas vencidas" va en el encabezado (#197).
      const extra = planillaRowFallbackText(entry);
      return extra ? [refLines[0], extra] : refLines;
    };

    type CustomerHeaderMeasure = {
      height: number;
      inlineContact: string;
      extraLines: string[];
      nameText: string;
      nameW: number;
      countLabel: string;
      /** Ancho reservado a la derecha para el contador, incluida su separación. */
      countW: number;
      notice: string | null;
    };

    /**
     * Mide el encabezado de un cliente: el contacto que no entra junto al nombre pasa,
     * completo, a líneas adicionales.
     * @returns textos y anchos a dibujar, con el alto total del encabezado
     */
    const measureCustomerHeader = (
      customerName: string,
      cuotasCount: number,
      phone: string,
      address: string,
      notice: string | null,
    ): CustomerHeaderMeasure => {
      setFont(FONT.customerMeta, 'normal');
      const countLabel = `${cuotasCount} ${cuotasCount === 1 ? 'cuota' : 'cuotas'}`;
      const countW = doc.getTextWidth(countLabel) + CUSTOMER.gap;
      let noticeW = 0;
      if (notice) {
        setFont(FONT.customerMeta, 'bold');
        noticeW = doc.getTextWidth(notice) + CUSTOMER.gap;
      }
      setFont(FONT.customerName, 'bold');
      const nameText = (customerName ?? '').toUpperCase();
      const nameW = doc.getTextWidth(nameText);
      const fullW = CONTENT_W - CUSTOMER.paddingX * 2;
      const freeW = fullW - nameW - countW - noticeW;

      setFont(FONT.customerMeta, 'normal');
      /** Indica si el texto entra entero en el espacio libre de la línea del nombre. */
      const fits = (text: string): boolean =>
        freeW > 0 && (doc.splitTextToSize(text, freeW) as string[]).length === 1;
      const tel = phone ? `Tel: ${phone}` : '';
      const contact = [tel, address].filter(Boolean).join('  ·  ');
      let inlineContact = '';
      let overflow = contact;
      if (contact && fits(`  ·  ${contact}`)) {
        inlineContact = `  ·  ${contact}`;
        overflow = '';
      } else if (tel && fits(`  ·  ${tel}`)) {
        inlineContact = `  ·  ${tel}`;
        overflow = address;
      }
      const extraLines = overflow ? (doc.splitTextToSize(overflow, fullW) as string[]) : [];

      return {
        height: CUSTOMER.height + extraLines.length * CUSTOMER.extraLineStep,
        inlineContact,
        extraLines,
        nameText,
        nameW,
        countLabel,
        countW,
        notice,
      };
    };

    /** Dibuja la franja gris de un encabezado de cliente, con su línea inferior y el nombre. */
    const drawNameBand = (yTop: number, height: number, name: string): void => {
      doc.setFillColor(COLOR_HEADER_BG[0], COLOR_HEADER_BG[1], COLOR_HEADER_BG[2]);
      // El relleno arranca en el borde del recuadro del cliente para no sobresalir.
      doc.rect(MARGIN_X, yTop + FRAME.insetY, CONTENT_W, height - FRAME.insetY, 'F');
      setStroke(COLOR_BORDER_STRONG, 0.5);
      doc.line(MARGIN_X, yTop + height, MARGIN_X + CONTENT_W, yTop + height);
      setFont(FONT.customerName, 'bold');
      setColor(COLOR_TEXT);
      doc.text(name, MARGIN_X + CUSTOMER.paddingX, yTop + CUSTOMER.textY);
    };

    /** Dibuja el encabezado de un cliente con su contacto, aviso y cantidad de cuotas. */
    const drawCustomerHeader = (yTop: number, measure: CustomerHeaderMeasure): void => {
      const { height, inlineContact, extraLines, nameText, nameW, countLabel, countW, notice } =
        measure;
      const textY = yTop + CUSTOMER.textY;
      const leftX = MARGIN_X + CUSTOMER.paddingX;
      const rightX = MARGIN_X + CONTENT_W - CUSTOMER.paddingX;
      drawNameBand(yTop, height, nameText);
      setFont(FONT.customerMeta, 'normal');
      setColor(COLOR_MUTED);
      doc.text(countLabel, rightX, textY, { align: 'right' });
      if (notice) {
        setFont(FONT.customerMeta, 'bold');
        setColor([185, 28, 28]);
        doc.text(notice, rightX - countW, textY, { align: 'right' });
      }
      setFont(FONT.customerMeta, 'normal');
      setColor(COLOR_TEXT);
      if (inlineContact) doc.text(inlineContact, leftX + nameW, textY);
      extraLines.forEach((line, i) => {
        doc.text(line, leftX, textY + (i + 1) * CUSTOMER.extraLineStep);
      });
    };

    /** Dibuja una cuota: referencia, vencimiento, estado, monto y líneas de gestión. */
    const drawRow = (entry: PlanillaEntry, yTop: number, refLines: string[]): void => {
      const innerTop = yTop + ROW.firstLineY;
      const innerSecond = yTop + ROW.secondLineY;

      setStroke(COLOR_BORDER, 0.15);
      doc.line(MARGIN_X, yTop, MARGIN_X + CONTENT_W, yTop);

      setFont(FONT.reference, 'normal');
      setColor(COLOR_TEXT);
      refLines.forEach((line, i) => {
        doc.text(line, COLS.cli.x + INSET, innerTop + i * ROW.referenceLineStep);
      });

      setFont(FONT.dueDate, 'bold');
      setColor(COLOR_TEXT);
      doc.text(this.formatDate(entry.dueDate), COLS.ven.x + COLS.ven.w / 2, innerTop, {
        align: 'center',
      });
      setFont(FONT.status, 'bold');
      setColor(statusColor(entry.paymentStatus));
      doc.text(pdfStatusLabel(entry.paymentStatus), COLS.ven.x + COLS.ven.w / 2, innerSecond, {
        align: 'center',
      });

      setFont(FONT.amount, 'bold');
      setColor(COLOR_TEXT);
      doc.text(
        this.fmt.currency(entry.amount),
        COLS.esp.x + COLS.esp.w / 2,
        yTop + ROW.height / 2 + ROW.amountOffsetY,
        { align: 'center' },
      );

      setFont(FONT.management, 'normal');
      setColor(COLOR_MUTED);
      const gesX = COLS.ges.x + INSET;
      const gesLineEnd = COLS.ges.x + COLS.ges.w - INSET;
      doc.text('Cobrado:', gesX, innerTop);
      setStroke(COLOR_BORDER_STRONG, 0.25);
      doc.line(
        gesX + HAND.collectedLineX,
        innerTop + HAND.lineOffsetY,
        gesLineEnd,
        innerTop + HAND.lineOffsetY,
      );
      doc.text('Obs/Visita:', gesX, innerSecond);
      doc.line(
        gesX + HAND.notesLineX,
        innerSecond + HAND.lineOffsetY,
        gesLineEnd,
        innerSecond + HAND.lineOffsetY,
      );
    };

    /**
     * Recuadra el tramo de un cliente en la página actual, con la tinta dentro del
     * ancho de contenido.
     * @param top altura donde empieza el tramo
     * @param bottom altura donde termina
     */
    const drawCustomerFrame = (top: number, bottom: number): void => {
      setStroke(COLOR_BORDER_STRONG, FRAME.lineWidth);
      doc.rect(
        MARGIN_X + FRAME.lineWidth / 2,
        top + FRAME.insetY,
        CONTENT_W - FRAME.lineWidth,
        bottom - top - FRAME.insetY * 2,
        'S',
      );
    };

    function statusColor(status: string): readonly [number, number, number] {
      switch (status) {
        case 'OVERDUE':
          return [185, 28, 28];
        case 'PARTIAL':
          return [180, 83, 9];
        case 'PAID':
          return [21, 128, 61];
        default:
          return [55, 65, 81];
      }
    }

    /** Dibuja el pie con número de página, hora de emisión, cobrador y fecha. */
    const drawFooter = (pageNum: number, totalPages: number): void => {
      setFont(FONT.footer, 'normal');
      setColor(COLOR_MUTED);
      const text = `Página ${pageNum} de ${totalPages}  ·  Emitido ${issuedAt}  ·  ${result.collectorName}  ·  ${this.formatDate(result.fecha)}`;
      doc.text(text, PAGE_W / 2, PAGE_H - PAGE.footerBaseline, {
        align: 'center',
      });
    };

    // ── Construcción de bloques para paginación ──────────────────────────────
    type Block =
      | {
          kind: 'header';
          height: number;
          pairedRowHeight: number;
          groupHeight: number;
          measure: CustomerHeaderMeasure;
        }
      | {
          kind: 'row';
          height: number;
          entry: PlanillaEntry;
          refLines: string[];
          globalIdx: number;
        };

    const blocks: Block[] = [];
    // Un encabezado por cliente (#197), agrupado igual que la pantalla.
    let globalIdx = 0;
    groupPlanillaEntries(result.entries).forEach((group) => {
      const first = group.entries[0];
      const rowRefLines = group.entries.map((e) => measureRow(e));
      const header = measureCustomerHeader(
        first.clientName,
        group.entries.length,
        first.clientPhone ?? '',
        first.clientAddress ?? '',
        group.notice,
      );
      blocks.push({
        kind: 'header',
        height: header.height,
        pairedRowHeight: ROW.height,
        groupHeight: header.height + ROW.height * group.entries.length,
        measure: header,
      });
      group.entries.forEach((entry, j) => {
        blocks.push({
          kind: 'row',
          height: ROW.height,
          entry,
          refLines: rowRefLines[j],
          globalIdx: globalIdx++,
        });
      });
    });

    const pageRowsBudget =
      PAGE_H -
      MARGIN_TOP -
      HEAD.height -
      TABLE.gapBefore -
      TABLE.height -
      TABLE.gapAfter -
      PAGE.marginBottom -
      PAGE.footerHeight;
    const pageBuckets = paginatePlanillaBlocks(blocks, pageRowsBudget, {
      gap: FRAME.gap,
      continuationHeight: CUSTOMER.height,
    });
    const totalPages = Math.max(pageBuckets.length, 1);

    // ── Render por página ────────────────────────────────────────────────────
    // Nombre del último encabezado dibujado, para repetirlo si el cliente sigue en otra hoja.
    let customerName = '';
    pageBuckets.forEach((page, pageIdx) => {
      if (pageIdx > 0) doc.addPage();
      drawPdfHeader();
      const tableY = MARGIN_TOP + HEAD.height + TABLE.gapBefore;
      drawTableHeader(tableY);
      let y = tableY + TABLE.height + TABLE.gapAfter;
      // Un tramo por cliente: empieza en su encabezado o al tope de la página si continúa.
      let segmentTop = y;
      page.forEach((b, i) => {
        if (b.kind === 'header') {
          if (i > 0) {
            drawCustomerFrame(segmentTop, y);
            y += FRAME.gap;
          }
          segmentTop = y;
          customerName = b.measure.nameText;
          drawCustomerHeader(y, b.measure);
        } else {
          if (i === 0) {
            drawNameBand(y, CUSTOMER.height, `${customerName} (continúa)`);
            y += CUSTOMER.height;
          }
          drawRow(b.entry, y, b.refLines);
        }
        y += b.height;
      });
      drawCustomerFrame(segmentTop, y);
      drawFooter(pageIdx + 1, totalPages);
    });

    return doc;
  }

  /**
   * Mapea el detalle de la planilla al modelo del PDF. El total esperado suma el mismo
   * monto que se imprime por fila (saldo restante), para que encabezado y filas coincidan.
   * @returns Resultado listo para dibujar el PDF.
   */
  mapDetailToResult(detail: CollectionSheetDetail): GeneratedPlanillaResult {
    const entries: PlanillaEntry[] = detail.items.map((item) => ({
      clientName: item.customerName,
      clientDni: 'N/D',
      clientPhone: item.customerPhone,
      clientAddress: item.customerAddress,
      creditId: item.creditId,
      creditType: item.creditType,
      installmentNumber: item.installmentNumber,
      amount: item.remainingAmount ?? item.amountDue,
      paidAmount: item.amountPaid,
      dueDate: item.dueDate,
      // Estado del back: la etiqueta y el color se resuelven al dibujar.
      paymentStatus: item.installmentStatus ?? '',
      collectionReference: item.collectionReference,
      additionalInstallmentsCount: item.additionalInstallmentsCount,
      customerId: item.customerId,
      customerOverdueInstallmentsCount: item.customerOverdueInstallmentsCount,
    }));
    return {
      collectorId: detail.collectorId,
      collectorName: detail.collectorName,
      fecha: detail.sheetDate,
      clientCount: detail.items.length,
      totalAmount: entries.reduce((sum, e) => sum + e.amount, 0),
      sheetId: detail.id,
      entries,
    };
  }

  private formatDate(iso: string): string {
    return formatIsoDate(iso);
  }
}
