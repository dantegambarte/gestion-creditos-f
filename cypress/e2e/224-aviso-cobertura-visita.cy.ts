/**
 * #224 — Aviso al cargar una visita: debajo de la fecha, el diálogo informa a
 * cuántas otras cuotas vencidas del cliente se aplica, en todos sus créditos. Endpoint de cobertura stubbeado.
 * Cubre "Programar visita" del detalle del crédito (admin) y el cobro parcial de
 * la planilla del cobrador, en desktop (1280x900) y mobile (375x667), sin
 * scroll horizontal.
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

/** Elige en el calendario visible el último día habilitado del mes. */
function pickVisitDate(): void {
  cy.get('.p-dialog:visible .p-calendar input').click();
  cy.get('.p-datepicker:visible td:not(.p-datepicker-other-month) span:not(.p-disabled)')
    .last()
    .click();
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

VIEWPORTS.forEach((vp) => {
  describe(`#224 Aviso de cobertura de la visita — ${vp.name}`, () => {
    beforeEach(() => {
      cy.viewport(vp.width, vp.height);
      stubSession();
    });

    it('Programar visita (admin) muestra a cuántas cuotas del cliente se aplica la fecha', () => {
      cy.intercept('GET', new RegExp(`/api/credits/${CREDIT_ID}$`), {
        statusCode: 200,
        body: { ok: true, data: ACTIVE_CREDIT },
      }).as('getCredit');
      cy.loginAs('ADMIN', `/admin/operations/${CREDIT_ID}`);
      cy.wait('@getCredit');

      // Desktop: botón de la tabla (puede quedar fuera del scroll horizontal);
      // mobile: el de la card de la cuota.
      const scheduleBtn =
        vp.width < 768
          ? '[data-cy="credit-schedule-mobile-card"] [data-cy="installment-schedule-visit"]'
          : 'tr [data-cy="installment-schedule-visit"]';
      cy.get(scheduleBtn).first().scrollIntoView().click();
      notice().should('not.exist');

      pickVisitDate();
      cy.wait('@coverage').its('request.query.installment_id').should('eq', 'inst-224-1');
      notice()
        .should('be.visible')
        .and('contain.text', 'El cliente tiene 2 cuotas vencidas más, en 2 créditos')
        .and('contain.text', 'ese día el cobrador lo visita por todas');
      expectNoHorizontalScroll();
    });

    it('crédito sin vencidas: programar la última cuota no muestra aviso', () => {
      const noOverdue = {
        ...ACTIVE_CREDIT,
        installments: [
          rawInstallment(1, isoFromToday(2), 'PENDING'),
          rawInstallment(2, isoFromToday(9), 'PENDING'),
          rawInstallment(3, isoFromToday(16), 'PENDING'),
        ],
      };
      cy.intercept('GET', new RegExp(`/api/credits/${CREDIT_ID}$`), {
        statusCode: 200,
        body: { ok: true, data: noOverdue },
      }).as('getCredit');
      cy.intercept('GET', '**/api/collection-attempts/visit-coverage*', {
        ok: true,
        data: { visit_date: isoFromToday(20), overdue_installments: 0, credits_count: 0 },
      }).as('coverage');
      cy.loginAs('ADMIN', `/admin/operations/${CREDIT_ID}`);
      cy.wait('@getCredit');

      const scheduleBtn =
        vp.width < 768
          ? '[data-cy="credit-schedule-mobile-card"] [data-cy="installment-schedule-visit"]'
          : 'tr [data-cy="installment-schedule-visit"]';
      cy.get(scheduleBtn).last().scrollIntoView().click();
      pickVisitDate();
      cy.wait('@coverage').its('request.query.installment_id').should('eq', 'inst-224-3');
      cy.get('.p-dialog:visible').should('contain.text', 'Programar visita');
      notice().should('not.exist');
    });

    it('cobro parcial del cobrador muestra el aviso debajo de la próxima visita', () => {
      cy.intercept('GET', '**/api/collections/sheet-224', SHEET).as('sheet');
      cy.loginAs('COLLECTOR', '/collector/route/sheet-224');
      cy.wait('@sheet');

      // Desktop y mobile son árboles separados: se busca la fila en el visible.
      const row =
        vp.width < 768
          ? '[data-cy="sheet-detail-mobile-list"] [data-cy="sheet-credit-row"]'
          : '[data-cy="sheet-detail-table"] [data-cy="sheet-detail-table-row"]';
      cy.get(row).first().scrollIntoView().click();
      cy.contains('button', 'Registrar pre-carga').scrollIntoView().click();
      cy.get('.p-dialog:visible .p-inputnumber input').first().clear().type('2000');
      cy.contains('.p-dialog:visible', 'El cobro es parcial').should('be.visible');

      pickVisitDate();
      cy.wait('@coverage').its('request.query.installment_id').should('eq', 'inst-s1');
      notice()
        .should('be.visible')
        .and('contain.text', 'El cliente tiene 2 cuotas vencidas más');
      expectNoHorizontalScroll();
    });
  });
});
