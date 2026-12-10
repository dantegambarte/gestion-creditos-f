/**
 * #224 — Aviso al cargar una visita: debajo de la fecha, el diálogo informa a
 * cuántas otras cuotas vencidas del cliente se aplica, en todos sus créditos.
 * Endpoint de cobertura stubbeado. Cubre los cuatro diálogos que cargan una
 * visita ("Programar visita" y la pre-carga parcial del detalle del crédito;
 * "No pagó" y el cobro parcial de la planilla del cobrador), el crédito sin
 * vencidas (sin aviso) y el back caído (sin aviso, el diálogo sigue andando).
 * Desktop (1280x900) y mobile (375x667): sin scroll horizontal y, en mobile, con
 * el botón del footer a la vista.
 */

const CREDIT_ID = 'cred-224';

/**
 * Fecha local en formato YYYY-MM-DD, corrida N días.
 * @param days - días desde hoy
 */
function isoFromToday(days = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const rawInstallment = (n: number, due: string, status: string) => ({
  id: `inst-224-${n}`,
  installment_number: n,
  due_date: due,
  original_due_date: null,
  amount_due: 10000,
  amount_paid: 0,
  penalty_amount: 0,
  status,
  paid_at: null,
  generation_type: null,
  paid_method: null,
  paid_by_name: null,
  next_visit_date: null,
  next_visit_scheduled_by_name: null,
  pending_precarga_amount: 0,
});

const ACTIVE_CREDIT = {
  id: CREDIT_ID,
  type: 'LOAN',
  payment_condition: null,
  total_amount: 30000,
  installments_count: 3,
  payment_frequency: 'WEEKLY',
  interest_rate: 10,
  status: 'ACTIVE',
  created_at: '2026-11-01T00:00:00Z',
  approved_at: '2026-11-01T00:00:00Z',
  customer_id: 'cust-224',
  customer_name: 'Cliente Aviso Visita',
  customer_dni: '40224224',
  created_by_id: null,
  created_by_name: null,
  rejection_reason: null,
  notes: null,
  approved_by: 'Admin',
  customer_phone: null,
  units: [],
  installments: [
    rawInstallment(1, isoFromToday(-14), 'OVERDUE'),
    rawInstallment(2, isoFromToday(-7), 'OVERDUE'),
    rawInstallment(3, isoFromToday(7), 'PENDING'),
  ],
  down_payment: 0,
  financed_amount: 30000,
  down_payment_method: null,
  down_payment_transfer_reference: null,
  settled_at: null,
  settlement_amount: null,
  settlement_type: null,
};

const COVERAGE = {
  ok: true,
  data: {
    visit_date: isoFromToday(10),
    overdue_installments: 2,
    credits_count: 2,
  },
};

const VIEWPORTS = [
  { name: 'Desktop', width: 1280, height: 900 },
  { name: 'Mobile', width: 375, height: 667 },
] as const;

const notice = () => cy.get('.p-dialog:visible [data-cy="visit-coverage-notice"]');

/** Stubs comunes: con el token simulado el back real respondería 401. */
function stubSession(): void {
  cy.intercept('GET', '**/api/notifications/unread-count', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
  cy.intercept('GET', '**/api/cash-sessions/active', {
    statusCode: 200,
    body: { ok: true, data: null },
  });
  cy.intercept('GET', '**/api/collection-attempts/visit-coverage*', COVERAGE).as('coverage');
}

/**
 * Elige en el calendario visible el día 15 del mes siguiente: una fecha fija,
 * siempre futura y posterior a los vencimientos del stub, sin depender del día
 * en que corre el test.
 */
function pickVisitDate(): void {
  cy.get('.p-dialog:visible .p-calendar input').click();
  cy.get('.p-datepicker:visible .p-datepicker-next').click();
  cy.contains('.p-datepicker:visible td:not(.p-datepicker-other-month) span', /^15$/).click();
}

/** Selector del botón "Programar visita" según el viewport. */
const scheduleBtn = (width: number) =>
  width < 768
    ? '[data-cy="credit-schedule-mobile-card"] [data-cy="installment-schedule-visit"]'
    : 'tr [data-cy="installment-schedule-visit"]';

/** Selector del botón de cobro (pre-carga del admin) según el viewport. */
const paymentBtn = (width: number) =>
  width < 768
    ? '[data-cy="credit-schedule-mobile-card"] [data-cy="installment-direct-payment"]'
    : 'tr [data-cy="installment-direct-payment"]';

/** Fila de la planilla del cobrador según el viewport (árboles separados). */
const sheetRow = (width: number) =>
  width < 768
    ? '[data-cy="sheet-detail-mobile-list"] [data-cy="sheet-credit-row"]'
    : '[data-cy="sheet-detail-table"] [data-cy="sheet-detail-table-row"]';

/** El botón principal del footer del diálogo queda dentro de la pantalla. */
function expectFooterButtonOnScreen(label: string): void {
  cy.contains('.p-dialog:visible .p-dialog-footer button', label).then(($b) => {
    const rect = $b[0].getBoundingClientRect();
    cy.window().then((win) => {
      expect(rect.bottom, 'footer button bottom').to.be.lte(win.innerHeight);
      expect(rect.top, 'footer button top').to.be.gte(0);
    });
  });
}

/** La página no se puede correr de costado. */
function expectNoHorizontalScroll(): void {
  cy.document().then((doc) => {
    expect(doc.documentElement.scrollWidth, 'page').to.be.lte(doc.documentElement.clientWidth);
  });
}

/**
 * Item crudo de planilla (formato del back), operable y con saldo 5000.
 * @param overrides - campos a pisar
 */
function rawSheetItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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
    installment_id: 'inst-s1',
    installment_number: 2,
    due_date: isoFromToday(-5),
    amount_due: 5000,
    amount_paid: 0,
    penalty_amount: 0,
    installment_status: 'OVERDUE',
    credit_id: 'cred-s1',
    credit_type: 'LOAN',
    collection_reference: 'Cuota 2 de 3 · préstamo de $90.000',
    customer_name: 'Osvaldo Medina',
    customer_phone: '1137890123',
    customer_address: 'Las Flores 123',
    customer_dni: '20111222',
    management_status: 'PENDING',
    additional_installments_count: 0,
    customer_id: 'cust-s1',
    customer_overdue_installments_count: 3,
    live: {
      installment_status: 'OVERDUE',
      amount_due: 5000,
      amount_paid: 0,
      penalty_amount: 0,
      has_pending_payment: false,
      credit_pending_balance: 15000,
      today_attempt_id: null,
      today_attempt_type: null,
    },
    ...overrides,
  };
}

const SHEET = {
  ok: true,
  data: {
    id: 'sheet-224',
    sheet_date: isoFromToday(0),
    filter_used: 'TODAY_AND_OVERDUE',
    status: 'ACTIVE',
    created_at: `${isoFromToday(0)}T09:00:00Z`,
    sent_at: null,
    sent_by: null,
    collector_id: 'usr-003',
    collector_name: 'Juan Pedraza',
    generated_by_name: 'Carlos López',
    total_items: 1,
    items: [rawSheetItem()],
  },
};

/** Abre el detalle del crédito stub como admin. */
function openCredit(credit: object = ACTIVE_CREDIT): void {
  cy.intercept('GET', new RegExp(`/api/credits/${CREDIT_ID}$`), {
    statusCode: 200,
    body: { ok: true, data: credit },
  }).as('getCredit');
  cy.loginAs('ADMIN', `/admin/operations/${CREDIT_ID}`);
  cy.wait('@getCredit');
}

/** Abre la planilla stub del cobrador. */
function openSheet(): void {
  cy.intercept('GET', '**/api/collections/sheet-224', SHEET).as('sheet');
  cy.loginAs('COLLECTOR', '/collector/route/sheet-224');
  cy.wait('@sheet');
}

VIEWPORTS.forEach((vp) => {
  describe(`#224 Aviso de cobertura de la visita — ${vp.name}`, () => {
    beforeEach(() => {
      cy.viewport(vp.width, vp.height);
      stubSession();
    });

    it('Programar visita (admin): aviso con las vencidas del cliente y footer a la vista', () => {
      openCredit();
      cy.get(scheduleBtn(vp.width)).first().scrollIntoView().click();
      notice().should('not.exist');

      pickVisitDate();
      cy.wait('@coverage').its('request.query.installment_id').should('eq', 'inst-224-1');
      notice()
        .should('be.visible')
        .and('contain.text', 'El cliente tiene 2 cuotas vencidas más, en 2 créditos')
        .and('contain.text', 'ese día el cobrador lo visita por todas');
      expectFooterButtonOnScreen('Programar');
      expectNoHorizontalScroll();
    });

    it('crédito sin vencidas: programar la última cuota no muestra aviso', () => {
      openCredit({
        ...ACTIVE_CREDIT,
        installments: [
          rawInstallment(1, isoFromToday(2), 'PENDING'),
          rawInstallment(2, isoFromToday(9), 'PENDING'),
          rawInstallment(3, isoFromToday(16), 'PENDING'),
        ],
      });
      cy.intercept('GET', '**/api/collection-attempts/visit-coverage*', {
        ok: true,
        data: { visit_date: isoFromToday(30), overdue_installments: 0, credits_count: 0 },
      }).as('coverage');

      cy.get(scheduleBtn(vp.width)).last().scrollIntoView().click();
      pickVisitDate();
      cy.wait('@coverage').its('request.query.installment_id').should('eq', 'inst-224-3');
      cy.get('.p-dialog:visible').should('contain.text', 'Programar visita');
      notice().should('not.exist');
    });

    it('con el back caído (500) no hay aviso y la visita se programa igual', () => {
      cy.intercept('GET', '**/api/collection-attempts/visit-coverage*', {
        statusCode: 500,
        body: { ok: false, message: 'Error interno' },
      }).as('coverage');
      cy.intercept('POST', '**/api/collection-attempts', {
        statusCode: 201,
        body: { ok: true, data: { id: 'att-224' } },
      }).as('schedule');
      openCredit();

      cy.get(scheduleBtn(vp.width)).first().scrollIntoView().click();
      pickVisitDate();
      cy.wait('@coverage');
      notice().should('not.exist');
      cy.get('.p-dialog:visible textarea').type('El cliente avisó que paga el 15');
      cy.contains('.p-dialog:visible .p-dialog-footer button', 'Programar').click();
      cy.wait('@schedule');
      cy.get('.p-dialog:visible').should('not.exist');
    });

    it('pre-carga parcial desde el detalle (admin): aviso debajo de la próxima visita', () => {
      openCredit();
      cy.get(paymentBtn(vp.width)).first().scrollIntoView().click();
      cy.get('[data-cy="seller-direct-payment-amount"] input').clear().type('2000');
      cy.get('[data-cy="seller-direct-next-visit"]').should('exist');

      pickVisitDate();
      cy.wait('@coverage').its('request.query.installment_id').should('eq', 'inst-224-1');
      notice().should('be.visible').and('contain.text', 'El cliente tiene 2 cuotas vencidas más');
      expectNoHorizontalScroll();
    });

    it('No pagó (cobrador): un solo texto, el aviso, debajo de la próxima visita', () => {
      openSheet();
      cy.get(sheetRow(vp.width)).first().scrollIntoView().click();
      cy.contains('button', 'No pagó').scrollIntoView().click();
      cy.get('.p-dialog:visible input[maxlength="200"]').type('Sin plata');

      pickVisitDate();
      cy.wait('@coverage').its('request.query.installment_id').should('eq', 'inst-s1');
      notice().should('be.visible').and('contain.text', 'El cliente tiene 2 cuotas vencidas más');
      cy.get('[data-cy="attempt-visit-customer-info"]').should('not.exist');
      expectFooterButtonOnScreen('Confirmar');
      expectNoHorizontalScroll();
    });

    it('cobro parcial del cobrador: aviso debajo de la próxima visita', () => {
      openSheet();
      cy.get(sheetRow(vp.width)).first().scrollIntoView().click();
      cy.contains('button', 'Registrar pre-carga').scrollIntoView().click();
      cy.get('.p-dialog:visible .p-inputnumber input').first().clear().type('2000');
      cy.contains('.p-dialog:visible', 'El cobro es parcial').should('be.visible');

      pickVisitDate();
      cy.wait('@coverage').its('request.query.installment_id').should('eq', 'inst-s1');
      notice().should('be.visible').and('contain.text', 'El cliente tiene 2 cuotas vencidas más');
      expectNoHorizontalScroll();
    });
  });
});
