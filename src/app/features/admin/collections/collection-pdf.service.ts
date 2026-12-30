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
    gapAfter: 1.5,
  },
  /** Cabecera de una línea de las hojas siguientes; las tarjetas arrancan en gapBelowMargin. */
  shortHeader: { textY: 3.5, gap: 4, gapBelowMargin: 6 },
  columns: { gap: 3, textInset: 1.5 },
  /** Franja gris: el alto es textY + (líneas - 1) * lineStep + paddingBottom. */
  customerHeader: { textY: 3, lineStep: 2.9, paddingBottom: 0.9, gap: 2 },
  /**
   * Fila de cuota. La zona izquierda (zoneWidth) lleva referencia, vencimiento, estado y
   * monto; bottomOffset es la distancia de la línea base inferior al pie de la fila.
   */
  row: {
    height: 9.4,
    referenceY: 3,
    lineStep: 3.1,
    bottomOffset: 2.1,
    zoneWidth: 53,
    statusX: 18,
    air: 1,
  },
  /**
   * Renglones para escribir a mano: "Cobrado:" tiene posición fija desde el tope de la fila
   * y "Obs:" acompaña la línea base inferior.
   */
  handwriting: {
    collectedLabelY: 3.5,
    collectedRuleY: 4,
    notesRuleOffset: 0.7,
    collectedLineX: 11,
    notesLineX: 7,
  },
  /**
   * Recuadro de cada cliente. Entre los bordes de dos clientes queda gap + 2*insetY;
   * el inset es medio trazo para que la tinta no salga del bloque, y gap se presupuesta.
   */
  customerFrame: { lineWidth: 0.4, insetY: 0.2, gap: 0.4 },
  font: {
    title: 11,
    folio: 7.5,
    subtitle: 7.5,
    info: 8,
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

/** Formas cortas, solo para el PDF, de las etiquetas que no entran en la zona de estado. */
export const PDF_STATUS_SHORT_LABELS: Partial<Record<InstallmentStatus, string>> = {
  REFINANCED: 'Refinanc.',
  PLAN_CHANGE_CANCELLED: 'Anulada',
};

/**
 * Texto de estado que se imprime junto al vencimiento. Un estado desconocido o vacío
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
 * Reparte los bloques del PDF en columnas sin partir un cliente (#197): si el bloque
 * completo entra en la columna actual o en la siguiente, no se corta. Si es más alto,
 * solo se garantiza que el encabezado vaya con su primera fila.
 * @param blocks encabezados de cliente y filas, en orden
 * @param budget alto disponible en cada columna, fijo o según su índice
 * @param spacing alto extra a presupuestar: gap entre clientes de una misma columna y
 * continuationHeight al tope de una columna que continúa un cliente
 * @returns los bloques agrupados por columna; una queda vacía si el cliente solo entra
 * entero en la siguiente
 */
export function paginatePlanillaBlocks<T extends PdfPageBlock>(
  blocks: T[],
  budget: number | ((bucketIndex: number) => number),
  spacing: { gap?: number; continuationHeight?: number } = {},
): T[][] {
  const { gap = 0, continuationHeight = 0 } = spacing;
  const budgetOf = typeof budget === 'number' ? (): number => budget : budget;
  const buckets: T[][] = [];
  let bucket: T[] = [];
  let used = 0;
  /** Cierra la columna actual y abre la siguiente. */
  const next = (): void => {
    buckets.push(bucket);
    bucket = [];
    used = 0;
  };
  /** Separación previa: solo un encabezado que no abre la columna. */
  const gapBefore = (b: T): number => (b.kind === 'header' && bucket.length > 0 ? gap : 0);
  for (const b of blocks) {
    let required = b.height;
    if (b.kind === 'header') {
      const whole = b.groupHeight ?? b.height;
      const fitsHere = whole <= budgetOf(buckets.length);
      const fitsNext = whole <= budgetOf(buckets.length + 1);
      required = fitsHere || fitsNext ? whole : b.height + (b.pairedRowHeight ?? 0);
      // Columna vacía más baja que el cliente: se saltea para no partirlo.
      if (!fitsHere && fitsNext && bucket.length === 0) next();
    }
    if (used + gapBefore(b) + required > budgetOf(buckets.length) && bucket.length > 0) {
      next();
      if (b.kind === 'row') used = continuationHeight;
    }
    used += gapBefore(b) + b.height;
    bucket.push(b);
  }
  if (bucket.length > 0) buckets.push(bucket);
  return buckets;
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
    const { page: PAGE, pageHeader: HEAD, shortHeader: SHORT, columns: COLUMNS } = PDF_LAYOUT;
    const { customerHeader: CUSTOMER, row: ROW, handwriting: HAND, font: FONT } = PDF_LAYOUT;
    const { customerFrame: FRAME } = PDF_LAYOUT;
    const PAGE_W = doc.internal.pageSize.getWidth();
    const PAGE_H = doc.internal.pageSize.getHeight();
    const MARGIN_X = PAGE.marginX;
    const MARGIN_TOP = PAGE.marginTop;
    const CONTENT_W = PAGE_W - MARGIN_X * 2;
    const INSET = COLUMNS.textInset;
    const COL_W = (CONTENT_W - COLUMNS.gap) / 2;
    /** Ancho útil para texto dentro de una tarjeta. */
    const CARD_TEXT_W = COL_W - INSET * 2;
    const BAND_BASE_H = CUSTOMER.textY + CUSTOMER.paddingBottom;
    const FIRST_PAGE_Y = MARGIN_TOP + HEAD.height + HEAD.gapAfter;
    const NEXT_PAGE_Y = MARGIN_TOP + SHORT.gapBelowMargin;
    const BOTTOM_Y = PAGE_H - PAGE.marginBottom - PAGE.footerHeight;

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

    /**
     * Recorta un texto con "…" para que entre en el ancho, con la fuente activa.
     * @returns el texto entero, o recortado
     */
    const truncate = (text: string, maxW: number): string => {
      if (doc.getTextWidth(text) <= maxW) return text;
      let cut = text;
      while (cut && doc.getTextWidth(`${cut}…`) > maxW) cut = cut.slice(0, -1);
      return `${cut.trimEnd()}…`;
    };

    /** Dibuja la cabecera de una línea de las hojas siguientes, recortando el cobrador. */
    const drawShortHeader = (): void => {
      const y = MARGIN_TOP + SHORT.textY;
      const title = 'PLANILLA DE COBRANZA';
      setFont(FONT.customerName, 'bold');
      setColor(COLOR_TEXT);
      doc.text(title, MARGIN_X, y);
      const infoX = MARGIN_X + doc.getTextWidth(title) + SHORT.gap;
      setFont(FONT.folio, 'normal');
      setColor(COLOR_MUTED);
      const folioText = `Folio  ${folio}`;
      const folioW = doc.getTextWidth(folioText);
      doc.text(folioText, MARGIN_X + CONTENT_W, y, { align: 'right' });
      setFont(FONT.info, 'normal');
      setColor(COLOR_TEXT);
      const rest = `     ${this.formatDate(result.fecha)}     ${filterLabel}`;
      const nameW = MARGIN_X + CONTENT_W - folioW - SHORT.gap - infoX - doc.getTextWidth(rest);
      doc.text(`${truncate(result.collectorName ?? '', nameW)}${rest}`, infoX, y);
    };

    type RowMeasure = { height: number; refLines: string[]; statusOwnLine: boolean };

    /**
     * Mide una fila: referencia (máximo dos líneas) y si el estado necesita línea propia
     * porque no entra entre el vencimiento y el monto.
     * @param entry Fila del PDF
     * @returns líneas de referencia, ubicación del estado y alto de la fila
     */
    const measureRow = (entry: PlanillaEntry): RowMeasure => {
      setFont(FONT.reference, 'normal');
      const ref = entry.collectionReference || `Cuota ${entry.installmentNumber} · —`;
      let refLines = (doc.splitTextToSize(ref, ROW.zoneWidth - INSET * 2) as string[]).slice(0, 2);
      // Con back viejo, "Además adeuda N más" ocupa la 2ª línea; con el total del
      // cliente, el aviso "Tiene N cuotas vencidas" va en el encabezado (#197).
      const extra = planillaRowFallbackText(entry);
      if (extra) refLines = [refLines[0], extra];
      setFont(FONT.dueDate, 'bold');
      const dueEnd = INSET + doc.getTextWidth(this.formatDate(entry.dueDate));
      setFont(FONT.status, 'bold');
      const statusEnd = ROW.statusX + doc.getTextWidth(pdfStatusLabel(entry.paymentStatus));
      setFont(FONT.amount, 'bold');
      const amountStart = ROW.zoneWidth - INSET - doc.getTextWidth(this.fmt.currency(entry.amount));
      const statusOwnLine = dueEnd + ROW.air > ROW.statusX || statusEnd + ROW.air > amountStart;
      const extraLines = refLines.length - 1 + (statusOwnLine ? 1 : 0);
      return { height: ROW.height + extraLines * ROW.lineStep, refLines, statusOwnLine };
    };

    type CustomerHeaderMeasure = {
      height: number;
      customerName: string;
      nameLines: string[];
      contactLines: string[];
      countLabel: string | null;
      /** Ancho reservado a la derecha para el contador, incluida su separación. */
      countW: number;
      notice: string | null;
      /** Línea del aviso y el contador: 0, o la siguiente al nombre si no entran juntos. */
      noticeLine: number;
    };

    /**
     * Mide el encabezado de un cliente: nombre, aviso y contador en una línea si entran;
     * si no, el nombre ocupa las suyas y debajo van aviso y contador. El contacto va
     * completo en las líneas siguientes.
     * @returns textos y posiciones a dibujar, con el alto total del encabezado
     */
    const measureCustomerHeader = (
      customerName: string,
      cuotasCount: number,
      phone: string,
      address: string,
      notice: string | null,
    ): CustomerHeaderMeasure => {
      setFont(FONT.customerMeta, 'normal');
      const countLabel = cuotasCount > 1 ? `${cuotasCount} cuotas` : null;
      const countW = countLabel ? doc.getTextWidth(countLabel) + CUSTOMER.gap : 0;
      let noticeW = 0;
      if (notice) {
        setFont(FONT.customerMeta, 'bold');
        noticeW = doc.getTextWidth(notice) + CUSTOMER.gap;
      }
      setFont(FONT.customerName, 'bold');
      const name = (customerName ?? '').toUpperCase();
      const sameLine = doc.getTextWidth(name) + countW + noticeW <= CARD_TEXT_W;
      const nameLines = sameLine ? [name] : (doc.splitTextToSize(name, CARD_TEXT_W) as string[]);
      const noticeLine = !sameLine && (notice || countLabel) ? nameLines.length : 0;
      setFont(FONT.customerMeta, 'normal');
      const tel = phone ? `Tel: ${phone}` : '';
      const contact = [tel, address].filter(Boolean).join('  ·  ');
      const contactLines = contact ? (doc.splitTextToSize(contact, CARD_TEXT_W) as string[]) : [];
      const lines = nameLines.length + (noticeLine ? 1 : 0) + contactLines.length;

      return {
        height: BAND_BASE_H + (lines - 1) * CUSTOMER.lineStep,
        customerName: name,
        nameLines,
        contactLines,
        countLabel,
        countW,
        notice,
        noticeLine,
      };
    };

    /** Pinta la franja gris del encabezado de una tarjeta. */
    const drawBand = (x: number, yTop: number, height: number): void => {
      doc.setFillColor(COLOR_HEADER_BG[0], COLOR_HEADER_BG[1], COLOR_HEADER_BG[2]);
      // El relleno arranca en el borde del recuadro del cliente para no sobresalir.
      doc.rect(x, yTop + FRAME.insetY, COL_W, height - FRAME.insetY, 'F');
    };

    /** Dibuja el encabezado de un cliente con su aviso, cantidad de cuotas y contacto. */
    const drawCustomerHeader = (x: number, yTop: number, measure: CustomerHeaderMeasure): void => {
      const { height, nameLines, contactLines, countLabel, countW, notice, noticeLine } = measure;
      const leftX = x + INSET;
      const rightX = x + COL_W - INSET;
      /** Línea base de la línea `i` del encabezado. */
      const lineY = (i: number): number => yTop + CUSTOMER.textY + i * CUSTOMER.lineStep;
      drawBand(x, yTop, height);
      setFont(FONT.customerName, 'bold');
      setColor(COLOR_TEXT);
      nameLines.forEach((line, i) => doc.text(line, leftX, lineY(i)));
      if (countLabel) {
        setFont(FONT.customerMeta, 'normal');
        setColor(COLOR_MUTED);
        doc.text(countLabel, rightX, lineY(noticeLine), { align: 'right' });
      }
      if (notice) {
        setFont(FONT.customerMeta, 'bold');
        setColor([185, 28, 28]);
        doc.text(notice, rightX - countW, lineY(noticeLine), { align: 'right' });
      }
      setFont(FONT.customerMeta, 'normal');
      setColor(COLOR_TEXT);
      const first = nameLines.length + (noticeLine ? 1 : 0);
      contactLines.forEach((line, i) => doc.text(line, leftX, lineY(first + i)));
    };

    /** Dibuja el nombre del cliente, en una línea, al tope de la columna que lo continúa. */
    const drawContinuation = (x: number, yTop: number, name: string): void => {
      const suffix = ' (continúa)';
      drawBand(x, yTop, BAND_BASE_H);
      setFont(FONT.customerName, 'bold');
      setColor(COLOR_TEXT);
      const short = truncate(name, CARD_TEXT_W - doc.getTextWidth(suffix));
      doc.text(`${short}${suffix}`, x + INSET, yTop + CUSTOMER.textY);
    };

    /** Dibuja una cuota: referencia, vencimiento, estado, monto y líneas de gestión. */
    const drawRow = (entry: PlanillaEntry, x: number, yTop: number, measure: RowMeasure): void => {
      const { height, refLines, statusOwnLine } = measure;
      const leftX = x + INSET;
      const bottomY = yTop + height - ROW.bottomOffset;

      setStroke(COLOR_BORDER, 0.15);
      doc.line(x, yTop, x + COL_W, yTop);

      setFont(FONT.reference, 'normal');
      setColor(COLOR_TEXT);
      refLines.forEach((line, i) => {
        doc.text(line, leftX, yTop + ROW.referenceY + i * ROW.lineStep);
      });

      setFont(FONT.dueDate, 'bold');
      doc.text(this.formatDate(entry.dueDate), leftX, bottomY);
      setFont(FONT.status, 'bold');
      setColor(statusColor(entry.paymentStatus));
      doc.text(
        pdfStatusLabel(entry.paymentStatus),
        statusOwnLine ? leftX : x + ROW.statusX,
        statusOwnLine ? yTop + ROW.referenceY + refLines.length * ROW.lineStep : bottomY,
      );
      setFont(FONT.amount, 'bold');
      setColor(COLOR_TEXT);
      doc.text(this.fmt.currency(entry.amount), x + ROW.zoneWidth - INSET, bottomY, {
        align: 'right',
      });

      setFont(FONT.management, 'normal');
      setColor(COLOR_MUTED);
      const gesX = x + ROW.zoneWidth;
      const gesLineEnd = x + COL_W - INSET;
      doc.text('Cobrado:', gesX, yTop + HAND.collectedLabelY);
      doc.text('Obs:', gesX, bottomY);
      setStroke(COLOR_BORDER_STRONG, 0.25);
      const collectedY = yTop + HAND.collectedRuleY;
      doc.line(gesX + HAND.collectedLineX, collectedY, gesLineEnd, collectedY);
      const notesY = bottomY + HAND.notesRuleOffset;
      doc.line(gesX + HAND.notesLineX, notesY, gesLineEnd, notesY);
    };

    /**
     * Recuadra el tramo de un cliente en la columna actual, con la tinta dentro de ella.
     * @param x borde izquierdo de la columna
     * @param top altura donde empieza el tramo
     * @param bottom altura donde termina
     */
    const drawCustomerFrame = (x: number, top: number, bottom: number): void => {
      setStroke(COLOR_BORDER_STRONG, FRAME.lineWidth);
      doc.rect(
        x + FRAME.lineWidth / 2,
        top + FRAME.insetY,
        COL_W - FRAME.lineWidth,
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
          measure: RowMeasure;
        };

    const blocks: Block[] = [];
    // Un encabezado por cliente (#197), agrupado igual que la pantalla.
    groupPlanillaEntries(result.entries).forEach((group) => {
      const first = group.entries[0];
      const rows = group.entries.map((e) => measureRow(e));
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
        pairedRowHeight: rows[0].height,
        groupHeight: rows.reduce((sum, row) => sum + row.height, header.height),
        measure: header,
      });
      group.entries.forEach((entry, j) => {
        blocks.push({ kind: 'row', height: rows[j].height, entry, measure: rows[j] });
      });
    });

    // Un bucket por columna: dos por hoja, las de la primera bajo la cabecera completa.
    const columns = paginatePlanillaBlocks(
      blocks,
      (i) => BOTTOM_Y - (i < 2 ? FIRST_PAGE_Y : NEXT_PAGE_Y),
      { gap: FRAME.gap, continuationHeight: BAND_BASE_H },
    );
    const totalPages = Math.max(Math.ceil(columns.length / 2), 1);

    // ── Render por hoja y columna ────────────────────────────────────────────
    // Nombre del último encabezado dibujado, para repetirlo si el cliente continúa.
    let customerName = '';
    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      if (pageIdx > 0) {
        doc.addPage();
        drawShortHeader();
      } else {
        drawPdfHeader();
      }
      columns.slice(pageIdx * 2, pageIdx * 2 + 2).forEach((column, side) => {
        if (column.length === 0) return;
        const x = MARGIN_X + side * (COL_W + COLUMNS.gap);
        let y: number = pageIdx === 0 ? FIRST_PAGE_Y : NEXT_PAGE_Y;
        // Un tramo por cliente: empieza en su encabezado o al tope de la columna si continúa.
        let segmentTop = y;
        column.forEach((b, i) => {
          if (b.kind === 'header') {
            if (i > 0) {
              drawCustomerFrame(x, segmentTop, y);
              y += FRAME.gap;
            }
            segmentTop = y;
            customerName = b.measure.customerName;
            drawCustomerHeader(x, y, b.measure);
          } else {
            if (i === 0) {
              drawContinuation(x, y, customerName);
              y += BAND_BASE_H;
            }
            drawRow(b.entry, x, y, b.measure);
          }
          y += b.height;
        });
        drawCustomerFrame(x, segmentTop, y);
      });
      drawFooter(pageIdx + 1, totalPages);
    }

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
