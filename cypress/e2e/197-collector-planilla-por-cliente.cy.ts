/**
 * SUITE: Collector — Planilla con una tarjeta por cliente (#197)
 *
 * Cubre (desktop 1280x720 y mobile 375x667):
 *  - Cliente con 2 créditos → una tarjeta con 2 filas; cliente con 1 crédito → 1 fila,
 *    aunque el back mande los créditos del cliente separados.
 *  - Aviso "Tiene N cuotas vencidas" en la cabecera; oculto con N = 0.
 *  - Badge de razón por fila de crédito.
 *  - Tarjeta parcialmente gestionada queda en Por gestionar con la fila marcada;
 *    con todo gestionado pasa entera a Gestionadas.
 *  - Búsqueda por cliente trae la tarjeta entera.
 *  - Diálogo "No pagó" muestra el aviso de cobertura (#224) y al guardar
 *    se recarga la planilla (todas las filas del cliente).
 */

/**
 * Fecha local de hoy en formato YYYY-MM-DD (la planilla solo es operable si es del día).
 * @returns la fecha de hoy en hora local
 */
function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Arma un item crudo de planilla (formato del back) con valores operables.
 * @param overrides - campos a pisar
 */
function rawItem(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    order_number: 1,
    planned_amount: 5000,
    inclusion_criteria: 'DUE_DATE',
    inclusion_reason: 'OVERDUE',
    op_priority: 2,
    remaining_amount: 5000,
    antecedent_id: null,
    antecedent_type: null,
    antecedent_date: null,
    antecedent_notes: null,
    next_visit_date: null,
    has_pending_payment: false,
    installment_id: 'inst-x',
    installment_number: 2,
    due_date: '2026-03-25',
    amount_due: 5000,
    amount_paid: 0,
    penalty_amount: 0,
    installment_status: 'OVERDUE',
    credit_id: 'cred-x',
    credit_type: 'LOAN',
    collection_reference: 'Cuota 2 de 3 · préstamo de $90.000',
    customer_name: 'Cliente',
    customer_phone: '1137890123',
    customer_address: 'Las Flores 123',
    customer_dni: '20111222',
    management_status: 'PENDING',
    additional_installments_count: 0,
    customer_id: 'cust-x',
    customer_overdue_installments_count: 0,
    live: {
      installment_status: 'OVERDUE',
      amount_due: 5000,
      amount_paid: 0,
      penalty_amount: 0,
      has_pending_payment: false,
      today_attempt_id: null,
      today_attempt_type: null,
    },
    ...overrides,
  };
}

/**
 * Respuesta del detalle: Osvaldo con 2 créditos mandados separados (orden 1 y 3),
 * Marta con 1 crédito y 0 vencidas extra, Rita con todo gestionado.
 * @param osvaldoSecondManaged - si el segundo crédito de Osvaldo ya fue gestionado
 */
function sheetResponse(osvaldoSecondManaged = false): Record<string, unknown> {
  const items = [
    rawItem({
      order_number: 1,
      installment_id: 'inst-o1',
      credit_id: 'cred-o1',
      customer_id: 'cust-osvaldo',
      customer_name: 'Osvaldo Medina',
      customer_overdue_installments_count: 7,
      inclusion_reason: 'SCHEDULED_VISIT',
    }),
    rawItem({
      order_number: 2,
      installment_id: 'inst-m1',
      credit_id: 'cred-m1',
      customer_id: 'cust-marta',
      customer_name: 'Marta Ruiz',
      customer_phone: '3815550000',
      customer_overdue_installments_count: 0,
      inclusion_reason: 'DUE_TODAY',
      installment_status: 'PENDING',
      collection_reference: 'Cuota 1 de 6 · crédito de Heladera',
    }),
    rawItem({
      order_number: 3,
      installment_id: 'inst-o2',
      credit_id: 'cred-o2',
      customer_id: 'cust-osvaldo',
      customer_name: 'Osvaldo Medina',
      customer_overdue_installments_count: 7,
      collection_reference: 'Cuota 3 de 4 · crédito de Smart TV',
      management_status: osvaldoSecondManaged ? 'NO_PAYMENT' : 'PENDING',
    }),
    rawItem({
      order_number: 4,
      installment_id: 'inst-r1',
      credit_id: 'cred-r1',
      customer_id: 'cust-rita',
      customer_name: 'Rita Gómez',
      customer_overdue_installments_count: 1,
      management_status: 'PAID',
    }),
  ];
  return {
    ok: true,
    data: {
      id: 'sheet-197',
      sheet_date: todayIso(),
      filter_used: 'TODAY_AND_OVERDUE',
      status: 'ACTIVE',
      created_at: `${todayIso()}T09:00:00Z`,
      sent_at: null,
      sent_by: null,
      collector_id: 'usr-003',
      collector_name: 'Juan Pedraza',
      generated_by_name: 'Carlos López',
      total_items: items.length,
      items,
    },
  };
}

/**
 * Abre la planilla stub en el viewport indicado.
 * @param width - ancho del viewport
 * @param height - alto del viewport
 */
function visitSheet(width: number, height: number): void {
  viewportWidth = width;
  cy.viewport(width, height);
  cy.intercept('GET', '**/api/collections/sheet-197', sheetResponse()).as('sheet');
  cy.loginAs('COLLECTOR', '/collector/route/sheet-197');
  cy.wait('@sheet');
}

let viewportWidth = 1280;

/**
 * Contenedor activo según el viewport: desktop y mobile son árboles separados
 * y `:visible` descarta lo que queda fuera del scroll en 375px.
 */
function scope(): string {
  return viewportWidth < 768
    ? '[data-cy="sheet-detail-mobile-list"]'
    : '[data-cy="sheet-detail-table"]';
}

/**
 * Devuelve la tarjeta visible del cliente indicado.
 * @param name - nombre del cliente
 */
function customerCard(name: string): Cypress.Chainable<JQuery<HTMLElement>> {
  return cy.contains(`${scope()} [data-cy="sheet-customer-card"]`, name);
}

/** Casos comunes para desktop y mobile; `rowSelector` apunta a la fila clickeable. */
function sharedCases(width: number, height: number, rowSelector: string): void {
  it('agrupa por cliente: 2 créditos → 1 tarjeta con 2 filas; 1 crédito → 1 fila', () => {
    visitSheet(width, height);
    cy.get(`${scope()} [data-cy="sheet-customer-card"]`).should('have.length', 2);
    customerCard('Osvaldo Medina').find(rowSelector).should('have.length', 2);
    customerCard('Marta Ruiz').find(rowSelector).should('have.length', 1);
    customerCard('Osvaldo Medina').should('contain', '#1').and('contain', '#3');
  });

  it('muestra el aviso con el total de vencidas y lo oculta con N = 0', () => {
    visitSheet(width, height);
    customerCard('Osvaldo Medina')
      .find('[data-cy="sheet-customer-notice"]')
      .should('be.visible')
      .and('have.text', 'Tiene 7 cuotas vencidas');
    customerCard('Marta Ruiz').find('[data-cy="sheet-customer-notice"]').should('not.exist');
    cy.contains('Además adeuda').should('not.exist');
  });

  it('muestra solo el badge de visita programada; no repite Vencida', () => {
    visitSheet(width, height);
    customerCard('Osvaldo Medina').within(() => {
      cy.get('[data-cy="sheet-credit-reason"]').should('have.length', 1);
      cy.contains('[data-cy="sheet-credit-reason"]', 'Visita programada').should('exist');
      cy.contains('[data-cy="sheet-credit-reason"]', 'Vencida').should('not.exist');
    });
  });

  it('todo gestionado pasa a Gestionadas; búsqueda por cliente trae la tarjeta entera', () => {
    visitSheet(width, height);
    cy.contains('.sheet-tab', 'Gestionadas (1)').click();
    cy.get(`${scope()} [data-cy="sheet-customer-card"]`).should('have.length', 1);
    customerCard('Rita Gómez').should('exist');

    cy.contains('.sheet-tab', 'Por gestionar').click();
    cy.get('.sheet-search__input').type('osvaldo');
    cy.get(`${scope()} [data-cy="sheet-customer-card"]`).should('have.length', 1);
    customerCard('Osvaldo Medina').find(rowSelector).should('have.length', 2);
  });

  it('el diálogo No pagó informa que la visita aplica al cliente y al guardar recarga sus filas', () => {
    visitSheet(width, height);
    cy.intercept('POST', '**/api/collection-attempts', {
      statusCode: 201,
      body: { ok: true, data: { id: 'att-1' } },
    }).as('attempt');
    // #224: el aviso de cobertura reemplaza al texto fijo.
    cy.intercept('GET', '**/api/collection-attempts/visit-coverage*', {
      statusCode: 200,
      body: { ok: true, data: { visit_date: '2099-01-01', overdue_installments: 6, credits_count: 2 } },
    }).as('coverage');

    customerCard('Osvaldo Medina').find(rowSelector).eq(1).click();
    cy.contains('button:visible', 'No pagó').click();

    cy.intercept('GET', '**/api/collections/sheet-197', sheetResponse(true)).as('sheetReload');
    cy.get('.p-dialog:visible input[maxlength="200"]').type('Sin plata');
    cy.get('.p-dialog:visible .p-calendar input').click();
    cy.get('.p-datepicker:visible td:not(.p-datepicker-other-month) span:not(.p-disabled)')
      .last()
      .click();
    cy.wait('@coverage');
    cy.get('.p-dialog:visible [data-cy="visit-coverage-notice"]')
      .should('be.visible')
      .and('contain', 'El cliente tiene 6 cuotas vencidas más, en 2 créditos');
    cy.contains('.p-dialog:visible button', 'Confirmar').click();

    cy.wait('@attempt');
    cy.wait('@sheetReload');
    // La tarjeta sigue entera en Por gestionar, con la fila gestionada marcada.
    customerCard('Osvaldo Medina').within(() => {
      cy.get(rowSelector).should('have.length', 2);
      cy.get('[data-cy="sheet-credit-managed"]').should('have.length', 1);
    });
  });
}

describe('Collector — Planilla por cliente (#197) · Desktop', () => {
  sharedCases(1280, 720, '[data-cy="sheet-detail-table-row"]');
});

describe('Collector — Planilla por cliente (#197) · Mobile', () => {
  sharedCases(375, 667, '[data-cy="sheet-credit-row"]');

  it('mobile: la tarjeta no desborda horizontalmente', () => {
    visitSheet(375, 667);
    customerCard('Osvaldo Medina').should('be.visible');
    cy.window().then((win) => {
      expect(win.document.documentElement.scrollWidth).to.be.lte(win.innerWidth);
    });
  });
});
