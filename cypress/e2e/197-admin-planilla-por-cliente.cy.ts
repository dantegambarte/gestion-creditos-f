/**
 * SUITE: Admin — Planilla con una tarjeta por cliente (#197)
 *
 * Cubre (stubs con cy.intercept, desktop y mobile 375x667):
 *  - Cliente con 2 créditos → una tarjeta con 2 filas; cliente con 1 crédito → 1 fila
 *  - Agrupación aunque el back mande los créditos del cliente separados
 *  - Aviso "Tiene N cuotas vencidas", oculto con N = 0
 *  - Fallback "Además adeuda N más" cuando el back no manda el total
 *  - Badge de razón por fila de crédito
 *  - Página de detalle /admin/collections/:id con el mismo agrupado
 */

/**
 * Devuelve la fecha local en formato ISO.
 */
const localIsoDate = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const SHEET_ID = 'sheet-197';

const collectorResponse = {
  ok: true,
  data: [
    {
      id: 'collector-197',
      full_name: 'Cobrador 197',
      dni: '40111999',
      email: 'collector.197@finflow.test',
      role: 'COLLECTOR',
      status: 'ACTIVE',
      is_temp_password: false,
      failed_attempts: 0,
      locked_at: null,
      last_login_at: null,
      created_at: '2026-06-01T12:00:00.000Z',
    },
  ],
};

const sheetsResponse = {
  ok: true,
  data: [
    {
      id: SHEET_ID,
      sheet_date: localIsoDate(),
      filter_used: 'TODAY_AND_OVERDUE',
      status: 'ACTIVE',
      created_at: '2026-12-01T10:00:00.000Z',
      sent_at: null,
      collector_id: 'collector-197',
      collector_name: 'Cobrador 197',
      total_items: 4,
    },
  ],
};

/**
 * Arma un item crudo (snake_case) de la planilla.
 */
const rawItem = (
  order: number,
  customer: { id: string | null; name: string; overdue: number | null; additional?: number },
  reason: 'OVERDUE' | 'SCHEDULED_VISIT' | 'DUE_TODAY',
) => ({
  order_number: order,
  installment_id: `inst-197-${order}`,
  installment_number: 2,
  due_date: '2026-11-20',
  amount_due: 1000 * order,
  amount_paid: 0,
  penalty_amount: 0,
  installment_status: reason === 'DUE_TODAY' ? 'PENDING' : 'OVERDUE',
  credit_id: `credit-197-${order}`,
  credit_type: 'LOAN',
  customer_id: customer.id,
  customer_overdue_installments_count: customer.overdue,
  customer_name: customer.name,
  customer_phone: '1137890123',
  customer_address: 'Las Flores 123',
  customer_dni: '30111222',
  next_visit_date: null,
  has_pending_payment: false,
  collection_reference: `Cuota 2 de 3 · crédito ${order}`,
  planned_amount: 1000 * order,
  remaining_amount: 1000 * order,
  inclusion_criteria: 'DUE_DATE',
  inclusion_reason: reason,
  op_priority: 2,
  antecedent_id: null,
  antecedent_type: null,
  antecedent_date: null,
  antecedent_notes: null,
  management_status: 'PENDING',
  additional_installments_count: customer.additional ?? 0,
  live: null,
});

const osvaldo = { id: 'cust-osvaldo', name: 'Osvaldo Medina', overdue: 7 };
const nicolas = { id: 'cust-nicolas', name: 'Nicolás Herrera', overdue: 0 };
const legacy = { id: null, name: 'Cliente Back Viejo', overdue: null, additional: 2 };

// Osvaldo llega separado (orden 1 y 3) para validar la agrupación sin depender del orden.
const detailResponse = {
  ok: true,
  data: {
    id: SHEET_ID,
    sheet_date: localIsoDate(),
    filter_used: 'TODAY_AND_OVERDUE',
    status: 'ACTIVE',
    created_at: '2026-12-01T10:00:00.000Z',
    closed_at: null,
    closed_by: null,
    snapshot_version: 1,
    sent_at: null,
    sent_by: null,
    collector_id: 'collector-197',
    collector_name: 'Cobrador 197',
    generated_by_name: 'QA Admin',
    items: [
      rawItem(1, osvaldo, 'SCHEDULED_VISIT'),
      rawItem(2, nicolas, 'DUE_TODAY'),
      rawItem(3, osvaldo, 'OVERDUE'),
      rawItem(4, legacy, 'OVERDUE'),
    ],
  },
};

/**
 * Registra los stubs del listado y del detalle de planillas.
 */
const interceptSheets = (): void => {
  cy.intercept('GET', '**/api/users*', collectorResponse).as('collectors197');
  cy.intercept({ method: 'GET', url: /\/api\/collections(\?.*)?$/ }, sheetsResponse).as(
    'sheets197',
  );
  cy.intercept('GET', /\/api\/collections\/[^/?]+$/, detailResponse).as('detail197');
};

/**
 * Valida el agrupado por cliente dentro de un contenedor visible.
 * @param container selector del contenedor (desktop o mobile)
 */
const assertGrouped = (container: string): void => {
  cy.get(container).should('be.visible');
  cy.get(`${container} [data-cy="sheet-customer-card"]`).should('have.length', 3);

  cy.get(`${container} [data-cy="sheet-customer-card"]`)
    .eq(0)
    .within(() => {
      cy.contains('Osvaldo Medina').should('be.visible');
      cy.get('[data-cy="sheet-credit-row"]').should('have.length', 2);
      cy.get('[data-cy="sheet-customer-notice"]')
        .should('be.visible')
        .invoke('text')
        .should('match', /^\s*Tiene 7 cuotas vencidas\s*$/);
      cy.get('[data-cy="sheet-credit-reason"]').should('have.length', 2);
      cy.contains('[data-cy="sheet-credit-reason"]', 'Visita pactada')
        .scrollIntoView()
        .should('be.visible');
      cy.contains('[data-cy="sheet-credit-reason"]', 'Vencida')
        .scrollIntoView()
        .should('be.visible');
    });

  cy.get(`${container} [data-cy="sheet-customer-card"]`)
    .eq(1)
    .within(() => {
      cy.contains('Nicolás Herrera').should('be.visible');
      cy.get('[data-cy="sheet-credit-row"]').should('have.length', 1);
      cy.get('[data-cy="sheet-customer-notice"]').should('not.exist');
    });

  cy.get(`${container} [data-cy="sheet-customer-card"]`)
    .eq(2)
    .within(() => {
      cy.get('[data-cy="sheet-customer-notice"]').should('contain', 'Además adeuda 2 cuotas más.');
    });
};

describe('Admin — Planilla con una tarjeta por cliente (#197)', () => {
  it('Desktop — panel de detalle agrupa por cliente con aviso y badges', () => {
    cy.viewport(1280, 800);
    interceptSheets();
    cy.loginAs('ADMIN', '/admin/collections');
    cy.wait('@sheets197');

    cy.get('[data-cy="admin-collections-table"]').contains('td', 'Cobrador 197').click();
    cy.wait('@detail197');

    assertGrouped('[data-cy="sheet-detail-table"]');
    cy.get('[data-cy="sheet-detail-mobile-list"]').should('not.be.visible');
  });

  it('Mobile — panel de detalle agrupa por cliente con aviso y badges', () => {
    cy.viewport(375, 667);
    interceptSheets();
    cy.loginAs('ADMIN', '/admin/collections');
    cy.wait('@sheets197');

    cy.get('[data-cy="admin-collections-mobile-view-action"]').first().click();
    cy.wait('@detail197');

    assertGrouped('[data-cy="sheet-detail-mobile-list"]');
    cy.get('[data-cy="sheet-detail-mobile-card"]').should('have.length', 3);
    cy.get('[data-cy="sheet-detail-table"]').should('not.be.visible');
  });

  [
    { label: 'Desktop', width: 1280, height: 800 },
    { label: 'Mobile', width: 375, height: 667 },
  ].forEach(({ label, width, height }) => {
    it(`${label} — página /admin/collections/:id agrupa por cliente`, () => {
      cy.viewport(width, height);
      interceptSheets();
      cy.loginAs('ADMIN', `/admin/collections/${SHEET_ID}`);
      cy.wait('@detail197');

      cy.get('[data-cy="sheet-customer-card"]').should('have.length', 3);
      cy.get('[data-cy="sheet-customer-card"]')
        .eq(0)
        .within(() => {
          cy.get('[data-cy="sheet-credit-row"]').should('have.length', 2);
          cy.get('[data-cy="sheet-customer-notice"]').should('contain', 'Tiene 7 cuotas vencidas');
          cy.get('[data-cy="sheet-credit-reason"]').should('have.length', 2);
        });
      cy.get('[data-cy="sheet-customer-card"]')
        .eq(1)
        .find('[data-cy="sheet-customer-notice"]')
        .should('not.exist');
      cy.get('body').then(($body) => {
        expect($body[0].scrollWidth, 'sin scroll horizontal').to.be.at.most(width + 1);
      });
    });
  });
});
