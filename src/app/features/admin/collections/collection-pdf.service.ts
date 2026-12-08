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
 * @returns los bloques agrupados por página
 */
export function paginatePlanillaBlocks<T extends PdfPageBlock>(blocks: T[], budget: number): T[][] {
  const pages: T[][] = [];
  let bucket: T[] = [];
  let used = 0;
  for (const b of blocks) {
    let required = b.height;
    if (b.kind === 'header') {
      const whole = b.groupHeight ?? b.height;
      required = whole <= budget ? whole : b.height + (b.pairedRowHeight ?? 0);
    }
    if (used + required > budget && bucket.length > 0) {
      pages.push(bucket);
      bucket = [];
      used = 0;
    }
    bucket.push(b);
    used += b.height;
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
    const doc = new jsPDF('p', 'mm', 'a4');

    // ── Layout constants (mm) ───────────────────────────────────────────────
    const PAGE_W = doc.internal.pageSize.getWidth();
    const PAGE_H = doc.internal.pageSize.getHeight();
    const MARGIN_X = 14;
    const MARGIN_TOP = 18;
    const MARGIN_BOTTOM = 18;
    const CONTENT_W = PAGE_W - MARGIN_X * 2;
    const FOOTER_H = 8;
    const ROW_H_BASE = 14;
    const ROW_H_WRAPPED = 18;
    const TABLE_HEADER_H = 6;
    const HEADER_H = 26;

    const COLS = {
      cli: { x: MARGIN_X, w: 84 },
      ven: { x: MARGIN_X + 84, w: 18 },
      esp: { x: MARGIN_X + 102, w: 24 },
      ges: { x: MARGIN_X + 126, w: 56 },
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

    const calcHeaderH = (): number => 7;

    const drawPdfHeader = (): void => {
      setStroke(COLOR_BORDER, 0.3);
      doc.rect(MARGIN_X, MARGIN_TOP, CONTENT_W, HEADER_H);
      setFont(13, 'bold');
      setColor(COLOR_TEXT);
      doc.text('PLANILLA DE COBRANZA', MARGIN_X + 3, MARGIN_TOP + 6);
      setFont(8, 'normal');
      setColor(COLOR_MUTED);
      doc.text(`Folio  ${folio}`, MARGIN_X + CONTENT_W - 3, MARGIN_TOP + 6, {
        align: 'right',
      });
      setFont(8, 'normal');
      doc.text('Documento operativo de cobranza', MARGIN_X + 3, MARGIN_TOP + 11);
      setStroke(COLOR_BORDER, 0.2);
      doc.line(MARGIN_X + 3, MARGIN_TOP + 13.5, MARGIN_X + CONTENT_W - 3, MARGIN_TOP + 13.5);
      setFont(9, 'normal');
      setColor(COLOR_TEXT);
      doc.text(
        `Cobrador: ${result.collectorName}     Fecha: ${this.formatDate(result.fecha)}     Filtro: ${filterLabel}`,
        MARGIN_X + 3,
        MARGIN_TOP + 18,
      );
      doc.text(
        `Cuotas: ${result.clientCount}     Total esperado: ${this.fmt.currency(result.totalAmount)}`,
        MARGIN_X + 3,
        MARGIN_TOP + 23,
      );
    };

    const drawTableHeader = (yTop: number): void => {
      doc.setFillColor(COLOR_HEADER_BG[0], COLOR_HEADER_BG[1], COLOR_HEADER_BG[2]);
      doc.rect(MARGIN_X, yTop, CONTENT_W, TABLE_HEADER_H, 'F');
      setStroke(COLOR_BORDER_STRONG, 0.4);
      doc.line(MARGIN_X, yTop, MARGIN_X + CONTENT_W, yTop);
      doc.line(MARGIN_X, yTop + TABLE_HEADER_H, MARGIN_X + CONTENT_W, yTop + TABLE_HEADER_H);
      setFont(8, 'bold');
      setColor([55, 65, 81]);
      const textY = yTop + 4.2;
      doc.text('CLIENTE', COLS.cli.x + 1.5, textY);
      doc.text('VENCE', COLS.ven.x + COLS.ven.w / 2, textY, {
        align: 'center',
      });
      doc.text('ESPERADO', COLS.esp.x + COLS.esp.w / 2, textY, {
        align: 'center',
      });
      doc.text('GESTIÓN', COLS.ges.x + 1.5, textY);
    };

    const measureRow = (entry: PlanillaEntry): { height: number; refLines: string[] } => {
      setFont(7.5, 'normal');
      const ref = entry.collectionReference || `Cuota ${entry.installmentNumber} · —`;
      let refLines = (doc.splitTextToSize(ref, COLS.cli.w - 3) as string[]).slice(0, 2);
      // Con back viejo, "Además adeuda N más" ocupa la 2ª línea; con el total del
      // cliente, el aviso "Tiene N cuotas vencidas" va en el encabezado (#197).
      const extra = planillaRowFallbackText(entry);
      if (extra) refLines = [refLines[0], extra];
      return {
        height: refLines.length >= 2 ? ROW_H_WRAPPED : ROW_H_BASE,
        refLines,
      };
    };

    const drawCustomerHeader = (
      yTop: number,
      customerName: string,
      cuotasCount: number,
      phone: string,
      address: string,
      notice: string | null,
    ): void => {
      const hdrH = 7;
      const textY = yTop + 4.8;
      doc.setFillColor(COLOR_HEADER_BG[0], COLOR_HEADER_BG[1], COLOR_HEADER_BG[2]);
      doc.rect(MARGIN_X, yTop, CONTENT_W, hdrH, 'F');
      setStroke(COLOR_BORDER_STRONG, 0.5);
      doc.line(MARGIN_X, yTop + hdrH, MARGIN_X + CONTENT_W, yTop + hdrH);
      setFont(7.5, 'normal');
      setColor(COLOR_MUTED);
      const countLabel = `${cuotasCount} ${cuotasCount === 1 ? 'cuota' : 'cuotas'}`;
      doc.text(countLabel, MARGIN_X + CONTENT_W - 2, textY, { align: 'right' });
      let countW = doc.getTextWidth(countLabel) + 4;
      if (notice) {
        setFont(7.5, 'bold');
        setColor([185, 28, 28]);
        doc.text(notice, MARGIN_X + CONTENT_W - 2 - countW, textY, { align: 'right' });
        countW += doc.getTextWidth(notice) + 4;
      }
      setFont(8.5, 'bold');
      setColor(COLOR_TEXT);
      const nameText = (customerName ?? '').toUpperCase();
      doc.text(nameText, MARGIN_X + 2, textY);
      const nameW = doc.getTextWidth(nameText);
      const contactParts: string[] = [];
      if (phone) contactParts.push(`Tel: ${phone}`);
      if (address) contactParts.push(address);
      if (contactParts.length > 0) {
        setFont(7.5, 'normal');
        setColor(COLOR_MUTED);
        const contactRaw = `  ·  ${contactParts.join('  ·  ')}`;
        const maxW = CONTENT_W - nameW - countW - 4;
        const contactFit = (doc.splitTextToSize(contactRaw, maxW) as string[])[0] ?? contactRaw;
        doc.text(contactFit, MARGIN_X + 2 + nameW, textY);
      }
    };

    const drawRow = (
      entry: PlanillaEntry,
      yTop: number,
      refLines: string[],
      height: number,
    ): void => {
      const innerTop = yTop + 4;
      const innerSecond = yTop + 7.7;

      setStroke(COLOR_BORDER, 0.15);
      doc.line(MARGIN_X, yTop, MARGIN_X + CONTENT_W, yTop);

      setFont(7.5, 'normal');
      setColor(COLOR_TEXT);
      refLines.forEach((line, i) => {
        doc.text(line, COLS.cli.x + 1.5, innerTop + i * 3.7);
      });

      setFont(8.5, 'normal');
      setColor(COLOR_TEXT);
      doc.text(this.formatDate(entry.dueDate), COLS.ven.x + COLS.ven.w / 2, innerTop, {
        align: 'center',
      });
      setFont(7.5, 'bold');
      setColor(statusColor(entry.paymentStatus));
      doc.text(entry.paymentStatus.toUpperCase(), COLS.ven.x + COLS.ven.w / 2, innerSecond, {
        align: 'center',
      });

      setFont(10.5, 'bold');
      setColor(COLOR_TEXT);
      doc.text(
        this.fmt.currency(entry.amount),
        COLS.esp.x + COLS.esp.w / 2,
        yTop + height / 2 + 1.5,
        { align: 'center' },
      );

      setFont(7.5, 'normal');
      setColor(COLOR_MUTED);
      const gesX = COLS.ges.x + 1.5;
      const gesLineEnd = COLS.ges.x + COLS.ges.w - 1.5;
      doc.text('Cobrado:', gesX, innerTop);
      setStroke(COLOR_BORDER_STRONG, 0.25);
      doc.line(gesX + 13, innerTop + 0.5, gesLineEnd, innerTop + 0.5);
      doc.text('Obs/Visita:', gesX, innerSecond);
      doc.line(gesX + 16, innerSecond + 0.5, gesLineEnd, innerSecond + 0.5);
    };

    function statusColor(status: string): readonly [number, number, number] {
      switch (status) {
        case 'EN_MORA':
          return [185, 28, 28];
        case 'PARCIAL':
          return [180, 83, 9];
        case 'COBRADO':
          return [21, 128, 61];
        case 'PENDIENTE':
        default:
          return [55, 65, 81];
      }
    }

    const drawFooter = (pageNum: number, totalPages: number): void => {
      setFont(7, 'normal');
      setColor(COLOR_MUTED);
      const text = `Página ${pageNum} de ${totalPages}  ·  Emitido ${issuedAt}  ·  ${result.collectorName}  ·  ${this.formatDate(result.fecha)}`;
      doc.text(text, PAGE_W / 2, PAGE_H - MARGIN_BOTTOM / 2 - 2, {
        align: 'center',
      });
    };

    // ── Construcción de bloques para paginación ──────────────────────────────
    type RowMeasure = { height: number; refLines: string[] };
    type Block =
      | {
          kind: 'header';
          height: number;
          customerName: string;
          cuotasCount: number;
          pairedRowHeight: number;
          groupHeight: number;
          phone: string;
          address: string;
          notice: string | null;
        }
      | {
          kind: 'row';
          height: number;
          entry: PlanillaEntry;
          measure: RowMeasure;
          globalIdx: number;
        };

    const blocks: Block[] = [];
    // Un encabezado por cliente (#197), agrupado igual que la pantalla.
    let globalIdx = 0;
    groupPlanillaEntries(result.entries).forEach((group) => {
      const first = group.entries[0];
      const measures = group.entries.map((e) => measureRow(e));
      blocks.push({
        kind: 'header',
        height: calcHeaderH(),
        customerName: first.clientName,
        cuotasCount: group.entries.length,
        pairedRowHeight: measures[0].height,
        groupHeight: calcHeaderH() + measures.reduce((sum, m) => sum + m.height, 0),
        phone: first.clientPhone ?? '',
        address: first.clientAddress ?? '',
        notice: group.notice,
      });
      group.entries.forEach((entry, j) => {
        blocks.push({
          kind: 'row',
          height: measures[j].height,
          entry,
          measure: measures[j],
          globalIdx: globalIdx++,
        });
      });
    });

    const TABLE_HEADER_GAP = 2;
    const pageRowsBudget =
      PAGE_H - MARGIN_TOP - HEADER_H - TABLE_HEADER_H - TABLE_HEADER_GAP - MARGIN_BOTTOM - FOOTER_H;
    const pageBuckets = paginatePlanillaBlocks(blocks, pageRowsBudget);
    const totalPages = Math.max(pageBuckets.length, 1);

    // ── Render por página ────────────────────────────────────────────────────
    pageBuckets.forEach((page, pageIdx) => {
      if (pageIdx > 0) doc.addPage();
      drawPdfHeader();
      const tableY = MARGIN_TOP + HEADER_H + 2;
      drawTableHeader(tableY);
      let y = tableY + TABLE_HEADER_H + TABLE_HEADER_GAP;
      page.forEach((b) => {
        if (b.kind === 'header') {
          drawCustomerHeader(y, b.customerName, b.cuotasCount, b.phone, b.address, b.notice);
        } else {
          drawRow(b.entry, y, b.measure.refLines, b.measure.height);
        }
        y += b.height;
      });
      setStroke(COLOR_BORDER_STRONG, 0.4);
      doc.line(MARGIN_X, y, MARGIN_X + CONTENT_W, y);
      drawFooter(pageIdx + 1, totalPages);
    });

    const safeName = (result.collectorName ?? 'cobrador').replace(/\s+/g, '-');
    const safeDate = result.fecha ?? this.dateSvc.toLocalIso(new Date());
    doc.save(`planilla-${safeName}-${safeDate}.pdf`);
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
      paymentStatus: this.mapInstallmentStatus(item.installmentStatus),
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

  private mapInstallmentStatus(status: string): string {
    const map: Record<string, string> = {
      PENDING: 'PENDIENTE',
      OVERDUE: 'EN_MORA',
      PARTIAL: 'PARCIAL',
      PAID: 'COBRADO',
    };
    return map[status] ?? status;
  }

  private formatDate(iso: string): string {
    return formatIsoDate(iso);
  }
}
