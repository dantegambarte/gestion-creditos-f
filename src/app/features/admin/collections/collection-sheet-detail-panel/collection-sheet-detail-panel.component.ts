import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { Subject } from 'rxjs';
import { finalize, takeUntil } from 'rxjs/operators';
import { FormatService } from '../../../../core/services/format.service';
import { CurrencyArsPipe } from '../../../../core/pipes/currency-ars.pipe';
import { CollectionsService } from '../../../collector/collections.service';
import {
  COLLECTION_FILTER_LABELS,
  CollectionFilter,
  CollectionSheetDetail,
  CollectionSheetItem,
  CustomerItemGroup,
  customerDebtText,
  groupItemsByCustomer,
  INCLUSION_REASON_LABELS,
  InclusionReason,
} from '../../../collector/models/collection.model';
import {
  MANAGEMENT_EVENT_LABELS,
  ManagementEventType,
  ManagementLogEntry,
} from '../../../collector/models/management-log.model';
import { InstallmentsService } from '../../../seller/operations/installments.service';
import { CollectionPdfService } from '../collection-pdf.service';
import { CollectionSheet } from '../../../collector/models/collection.model';
import { FfBackTopFabComponent } from '../../../../shared/components/back-top-fab/ff-back-top-fab.component';
import { formatIsoDate } from '../../../../shared/utils/date-format.util';

export type DetailTab = 'ALL' | 'PENDING' | 'OVERDUE' | 'PARTIAL' | 'PAID';

@Component({
  selector: 'app-collection-sheet-detail-panel',
  imports: [
    DatePipe,
    FormsModule,
    CurrencyArsPipe,
    ButtonModule,
    InputTextModule,
    ProgressSpinnerModule,
    SkeletonModule,
    NgTemplateOutlet,
    TagModule,
    TooltipModule,
    FfBackTopFabComponent,
  ],
  templateUrl: './collection-sheet-detail-panel.component.html',
  styleUrl: './collection-sheet-detail-panel.component.scss',
})
export class CollectionSheetDetailPanelComponent implements OnChanges, OnDestroy {
  @Input() sheetMeta: CollectionSheet | null = null;
  /** Two-way binding para el estado colapsado del panel izquierdo. */
  @Input() collapsed = false;
  @Output() collapsedChange = new EventEmitter<boolean>();
  /** Emite cuando el usuario cierra el panel derecho. */
  @Output() closed = new EventEmitter<void>();

  /** Tab a abrir tras la primera carga — usado para navegación por URL. */
  @Input() set openTab(v: DetailTab | null) {
    this._pendingTab = v;
  }

  private readonly collectionsService = inject(CollectionsService);
  private readonly installmentsService = inject(InstallmentsService);
  private readonly pdfSvc = inject(CollectionPdfService);
  private readonly router = inject(Router);
  readonly format = inject(FormatService);
  private destroy$ = new Subject<void>();

  selectedSheet: CollectionSheetDetail | null = null;
  loadingDetail = false;
  activeTab: DetailTab = 'ALL';
  searchTerm = '';

  expandedLogItemId: string | null = null;
  managementLogs: Record<string, ManagementLogEntry[]> = {};
  loadingLogItemId: string | null = null;

  private _pendingTab: DetailTab | null = null;

  /**
   * True si la planilla es solo lectura (fue regenerada).
   */
  get isReadonly(): boolean {
    return this.sheetMeta?.status === 'REGENERATED';
  }

  /**
   * Items del detalle filtrados por la tab activa.
   */
  get filteredItems(): CollectionSheetItem[] {
    if (!this.selectedSheet) return [];
    const byTab =
      this.activeTab === 'ALL'
        ? this.selectedSheet.items
        : this.selectedSheet.items.filter((i) => i.installmentStatus === this.activeTab);
    const term = this.normalizeText(this.searchTerm);

    if (!term) return byTab;

    return byTab.filter((item) =>
      [
        item.customerName,
        item.customerDni,
        item.customerPhone,
        item.customerAddress,
        item.collectionReference,
        String(item.installmentNumber),
      ].some((value) => this.normalizeText(value).includes(term)),
    );
  }

  /**
   * Items filtrados agrupados en una tarjeta por cliente (#197), sin depender del
   * orden del back: cada tarjeta toma la posición de la primera aparición del cliente.
   */
  get customerGroups(): CustomerItemGroup<CollectionSheetItem>[] {
    return groupItemsByCustomer(this.filteredItems);
  }

  /**
   * Aviso de deuda de la tarjeta: "Tiene N cuotas vencidas" (oculto con N = 0) o el
   * "adeuda N más" anterior cuando el back no manda el total del cliente.
   * @param group Tarjeta del cliente
   * @returns el texto del aviso, o null si no corresponde mostrarlo
   */
  customerNotice(group: CustomerItemGroup<CollectionSheetItem>): string | null {
    const first = group.items[0];
    return first ? customerDebtText(first) : null;
  }

  /**
   * Teléfono y domicilio del cliente unidos con " · ", para mostrarlos una sola vez.
   * @param item Cualquier item del cliente
   */
  customerContact(item: CollectionSheetItem): string {
    return [item.customerPhone, item.customerAddress].filter(Boolean).join(' · ');
  }

  /**
   * Recarga el detalle cuando cambia la planilla seleccionada.
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['sheetMeta'] && this.sheetMeta) {
      this.loadDetail();
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Carga el breakdown completo de la planilla seleccionada.
   */
  private loadDetail(): void {
    if (!this.sheetMeta) return;
    this.selectedSheet = null;
    this.loadingDetail = true;
    this.activeTab = 'ALL';
    this.searchTerm = '';
    this.expandedLogItemId = null;
    this.collectionsService
      .getById(this.sheetMeta.id)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.loadingDetail = false)),
      )
      .subscribe({
        next: (detail) => {
          this.selectedSheet = detail;
          if (this._pendingTab) {
            this.activeTab = this._pendingTab;
            this._pendingTab = null;
          }
        },
        error: () => {},
      });
  }

  /**
   * Limpia el buscador de cuotas del detalle sin alterar la tab activa.
   */
  clearSearch(): void {
    this.searchTerm = '';
  }

  /**
   * Recarga el detalle de la planilla actual para reflejar cambios recientes.
   */
  reloadDetail(): void {
    if (!this.sheetMeta) return;
    this.loadingDetail = true;
    this.collectionsService
      .getById(this.sheetMeta.id)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.loadingDetail = false)),
      )
      .subscribe({
        next: (detail) => (this.selectedSheet = detail),
        error: () => {},
      });
  }

  /**
   * Descarga la planilla como PDF imprimible.
   */
  downloadPdf(): void {
    if (!this.selectedSheet) return;
    this.pdfSvc.generate(this.selectedSheet);
  }

  /**
   * Navega al detalle del crédito con contexto de retorno.
   * @param creditId ID del crédito a navegar
   */
  goToCredit(creditId: string | null | undefined): void {
    if (!creditId) return;
    this.router.navigate(['/admin/operations', creditId], {
      queryParams: {
        returnTo: 'admin-collections',
        sheetId: this.sheetMeta?.id ?? null,
        openTab: this.activeTab,
      },
    });
  }

  /**
   * Abre/cierra el panel de log de gestión para una cuota. Carga si no está en cache.
   * @param installmentId ID de la cuota
   */
  toggleLog(installmentId: string): void {
    if (this.expandedLogItemId === installmentId) {
      this.expandedLogItemId = null;
      return;
    }
    this.expandedLogItemId = installmentId;
    if (!this.managementLogs[installmentId]) {
      this.loadingLogItemId = installmentId;
      this.installmentsService
        .getManagementLog(installmentId)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (log) => {
            this.managementLogs[installmentId] = log;
            this.loadingLogItemId = null;
          },
          error: () => {
            this.managementLogs[installmentId] = [];
            this.loadingLogItemId = null;
          },
        });
    }
  }

  isLogExpanded(installmentId: string): boolean {
    return this.expandedLogItemId === installmentId;
  }

  /**
   * Cuenta items por estado de cuota para mostrar en las tabs.
   * @param status Estado a contar
   */
  countByStatus(status: string): number {
    if (!this.selectedSheet) return 0;
    return this.selectedSheet.items.filter((i) => i.installmentStatus === status).length;
  }

  /**
   * Alterna el estado colapsado del panel izquierdo.
   */
  toggleCollapse(): void {
    this.collapsed = !this.collapsed;
    this.collapsedChange.emit(this.collapsed);
  }

  eventTypeLabel(type: ManagementEventType): string {
    return MANAGEMENT_EVENT_LABELS[type];
  }

  eventSeverity(type: ManagementEventType): 'success' | 'warning' | 'secondary' {
    const map: Record<ManagementEventType, 'success' | 'warning' | 'secondary'> = {
      PAYMENT: 'success',
      NO_PAYMENT: 'warning',
      NOT_FOUND: 'secondary',
      SCHEDULED_VISIT: 'secondary',
    };
    return map[type];
  }

  /**
   * Severidad de color según el estado de la cuota.
   * @param status Estado de la cuota
   */
  installmentSeverity(status: string): 'success' | 'info' | 'warning' | 'danger' | 'secondary' {
    const map: Record<string, 'success' | 'info' | 'warning' | 'danger' | 'secondary'> = {
      PENDING: 'info',
      OVERDUE: 'danger',
      PAID: 'success',
      PARTIAL: 'warning',
    };
    return map[status] ?? 'secondary';
  }

  /**
   * Etiqueta legible del estado de la cuota.
   * @param status Estado de la cuota
   */
  installmentLabel(status: string): string {
    const map: Record<string, string> = {
      PENDING: 'Pendiente',
      OVERDUE: 'En mora',
      PAID: 'Cobrado',
      PARTIAL: 'Cob. pend.',
    };
    return map[status] ?? status;
  }

  /**
   * Normaliza texto para buscar sin depender de mayúsculas, tildes o espacios.
   * @param value Valor original del item o del input.
   */
  private normalizeText(value: string | number | null | undefined): string {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  /** Etiqueta amigable del motivo de inclusión. */
  inclusionReasonLabel(reason: InclusionReason | null | undefined): string {
    if (!reason) return '';
    return INCLUSION_REASON_LABELS[reason] ?? '';
  }

  /** Color de fondo del chip según el motivo de inclusión. */
  inclusionReasonBg(reason: InclusionReason | null | undefined): string {
    switch (reason) {
      case 'OVERDUE':
      case 'OVERDUE_UNSCHEDULED':
        return '#fee2e2';
      case 'DUE_TODAY':
        return '#dbeafe';
      case 'SCHEDULED_VISIT':
        return '#ede9fe';
      default:
        return '#f3f4f6';
    }
  }

  /** Color de texto del chip según el motivo de inclusión. */
  inclusionReasonFg(reason: InclusionReason | null | undefined): string {
    switch (reason) {
      case 'OVERDUE':
      case 'OVERDUE_UNSCHEDULED':
        return '#991b1b';
      case 'DUE_TODAY':
        return '#1e40af';
      case 'SCHEDULED_VISIT':
        return '#6d28d9';
      default:
        return '#4b5563';
    }
  }

  /**
   * Etiqueta del filtro de cobro.
   * @param f Filtro aplicado
   */
  filterLabel(f: CollectionFilter): string {
    return COLLECTION_FILTER_LABELS[f];
  }

  /**
   * Formatea una fecha ISO a dd/mm/yyyy.
   * @param iso Fecha en formato ISO
   */
  formatDate(iso: string): string {
    return formatIsoDate(iso);
  }

  /**
   * Formatea un número como moneda ARS.
   * @param value Monto a formatear
   */
  formatCurrency(value: number): string {
    return this.format.currency(value);
  }
}
