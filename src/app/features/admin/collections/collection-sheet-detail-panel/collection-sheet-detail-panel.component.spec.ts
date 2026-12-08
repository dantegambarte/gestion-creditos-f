import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { FormatService } from '../../../../core/services/format.service';
import { CollectionsService } from '../../../collector/collections.service';
import {
  CollectionSheetDetail,
  CollectionSheetItem,
} from '../../../collector/models/collection.model';
import { InstallmentsService } from '../../../seller/operations/installments.service';
import { CollectionPdfService } from '../collection-pdf.service';
import { CollectionSheetDetailPanelComponent } from './collection-sheet-detail-panel.component';

describe('CollectionSheetDetailPanelComponent', () => {
  let fixture: ComponentFixture<CollectionSheetDetailPanelComponent>;
  let component: CollectionSheetDetailPanelComponent;

  const detail: CollectionSheetDetail = {
    id: 'sheet-1',
    sheetDate: '2026-07-07',
    filterUsed: 'TODAY_AND_OVERDUE',
    status: 'ACTIVE',
    createdAt: '2026-07-07T00:00:00.000Z',
    sentAt: null,
    collectorId: 'collector-1',
    collectorName: 'Cobrador Demo',
    generatedByName: 'Admin Demo',
    totalItems: 2,
    items: [
      {
        orderNumber: 1,
        plannedAmount: 1000,
        inclusionCriteria: 'DUE_DATE',
        inclusionReason: 'DUE_TODAY',
        opPriority: 3,
        remainingAmount: 1000,
        antecedentId: null,
        antecedentType: null,
        antecedentDate: null,
        antecedentNotes: null,
        nextVisitDate: null,
        hasPendingPayment: false,
        installmentId: 'installment-1',
        installmentNumber: 1,
        dueDate: '2026-07-07',
        amountDue: 1000,
        amountPaid: 0,
        penaltyAmount: 0,
        installmentStatus: 'PENDING',
        creditId: 'credit-1',
        creditType: 'SALE',
        collectionReference: 'Cuota 1 de 3 - celular',
        customerName: 'Alejandro Ibanez',
        customerPhone: '3411111111',
        customerAddress: 'Corrientes 345',
        customerDni: '27678901',
        managementStatus: 'PENDING',
        additionalInstallmentsCount: 0,
        customerId: null,
        customerOverdueInstallmentsCount: null,
        live: null,
      },
      {
        orderNumber: 2,
        plannedAmount: 2000,
        inclusionCriteria: 'DUE_DATE',
        inclusionReason: 'OVERDUE',
        opPriority: 2,
        remainingAmount: 2000,
        antecedentId: null,
        antecedentType: null,
        antecedentDate: null,
        antecedentNotes: null,
        nextVisitDate: null,
        hasPendingPayment: false,
        installmentId: 'installment-2',
        installmentNumber: 2,
        dueDate: '2026-07-07',
        amountDue: 2000,
        amountPaid: 0,
        penaltyAmount: 100,
        installmentStatus: 'OVERDUE',
        creditId: 'credit-2',
        creditType: 'LOAN',
        collectionReference: 'Cuota 2 de 4 - préstamo',
        customerName: 'Maria Gonzalez',
        customerPhone: '3412222222',
        customerAddress: 'Chacabuco 456',
        customerDni: '30111222',
        managementStatus: 'PENDING',
        additionalInstallmentsCount: 0,
        customerId: null,
        customerOverdueInstallmentsCount: null,
        live: null,
      },
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CollectionSheetDetailPanelComponent],
      providers: [
        provideRouter([]),
        { provide: CollectionsService, useValue: { getById: () => of(detail) } },
        { provide: InstallmentsService, useValue: { getManagementLog: () => of([]) } },
        { provide: CollectionPdfService, useValue: { generate: () => undefined } },
        { provide: FormatService, useValue: { currency: (value: number) => `$ ${value}` } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CollectionSheetDetailPanelComponent);
    component = fixture.componentInstance;
    component.sheetMeta = detail;
    component.selectedSheet = detail;
    fixture.detectChanges();
  });

  it('filtra cuotas por DNI del cliente', () => {
    component.searchTerm = '27678901';

    expect(component.filteredItems.length).toBe(1);
    expect(component.filteredItems[0].customerName).toBe('Alejandro Ibanez');
  });

  it('filtra cuotas por domicilio y limpia la búsqueda', () => {
    component.searchTerm = 'chacabuco';

    expect(component.filteredItems.length).toBe(1);
    expect(component.filteredItems[0].customerName).toBe('Maria Gonzalez');

    component.clearSearch();

    expect(component.searchTerm).toBe('');
    expect(component.filteredItems.length).toBe(2);
  });

  describe('tarjeta por cliente (#197)', () => {
    /** Clona el item base con overrides para armar planillas mezcladas. */
    const make = (
      id: string,
      customerId: string | null,
      overrides: Partial<CollectionSheetItem> = {},
    ): CollectionSheetItem => ({
      ...detail.items[0],
      installmentId: id,
      customerId,
      ...overrides,
    });

    /** Carga una planilla con los items dados y renderiza. */
    const load = (items: CollectionSheetItem[]): void => {
      component.selectedSheet = { ...detail, items, totalItems: items.length };
      fixture.detectChanges();
    };

    it('agrupa los créditos del cliente aunque vengan separados (orden mezclado)', () => {
      load([
        make('i1', 'c-ana', { customerName: 'Ana', customerOverdueInstallmentsCount: 3 }),
        make('i2', 'c-beto', { customerName: 'Beto', customerOverdueInstallmentsCount: 0 }),
        make('i3', 'c-ana', { customerName: 'Ana', customerOverdueInstallmentsCount: 3 }),
      ]);

      expect(component.customerGroups.map((g) => g.key)).toEqual(['c-ana', 'c-beto']);
      const desktop: HTMLElement = fixture.nativeElement.querySelector(
        '[data-cy="sheet-detail-table"]',
      );
      const cards = desktop.querySelectorAll('[data-cy="sheet-customer-card"]');
      expect(cards.length).toBe(2);
      expect(cards[0].querySelectorAll('[data-cy="sheet-credit-row"]').length).toBe(2);
      expect(cards[1].querySelectorAll('[data-cy="sheet-credit-row"]').length).toBe(1);
    });

    it('muestra "Tiene N cuotas vencidas" y lo oculta con N = 0', () => {
      load([
        make('i1', 'c-ana', { customerOverdueInstallmentsCount: 3 }),
        make('i2', 'c-beto', { customerOverdueInstallmentsCount: 0 }),
      ]);

      const desktop: HTMLElement = fixture.nativeElement.querySelector(
        '[data-cy="sheet-detail-table"]',
      );
      const cards = desktop.querySelectorAll('[data-cy="sheet-customer-card"]');
      expect(cards[0].querySelector('[data-cy="sheet-customer-notice"]')?.textContent?.trim()).toBe(
        'Tiene 3 cuotas vencidas',
      );
      expect(cards[1].querySelector('[data-cy="sheet-customer-notice"]')).toBeNull();
    });

    it('sin total del cliente muestra el "adeuda N más" anterior', () => {
      load([
        make('i1', null, {
          customerOverdueInstallmentsCount: null,
          additionalInstallmentsCount: 2,
        }),
      ]);

      const notice = fixture.nativeElement.querySelector('[data-cy="sheet-customer-notice"]');
      expect(notice?.textContent?.trim()).toBe('Además adeuda 2 cuotas más.');
    });

    it('muestra el badge de razón en cada fila de crédito', () => {
      load([
        make('i1', 'c-ana', { inclusionReason: 'SCHEDULED_VISIT' }),
        make('i2', 'c-ana', { inclusionReason: 'OVERDUE' }),
      ]);

      const desktop: HTMLElement = fixture.nativeElement.querySelector(
        '[data-cy="sheet-detail-table"]',
      );
      expect(desktop.querySelectorAll('[data-cy="sheet-credit-reason"]').length).toBe(2);
    });
  });
});
