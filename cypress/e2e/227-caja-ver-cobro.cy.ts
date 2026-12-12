/**
 * #227 — En Caja, "Ver cobro" de un cobro de cuota abre el detalle del cobro (el mismo
 * de Cobros) sin salir de la pantalla. Anticipos y desembolsos siguen con "Ver operación".
 */

const SESSION_ID = 'cash-session-227';

const PAYMENT_DETAIL = {
  id: 'pay-227',
  installment_id: 'inst-227',
  installment_number: 3,
  credit_id: 'cred-227',
  amount_received: 15000,
  amount_cash: 15000,
  amount_transfer: 0,
  payment_method: 'CASH',
  transfer_reference: null,
  status: 'APPROVED',
  is_reversal: false,
  reversal_reason: null,
  admin_direct: false,
  parent_payment_id: null,
  reversal_payment_id: null,
  collector_id: 'col-227',
  collector_name: 'Cobrador QA',
  customer_name: 'Cliente Ver Cobro',
  customer_dni: '20000000',
  customer_id: 'cust-227',
  notes: null,
  amount_due: 15000,
  penalty_amount: 0,
  rejected_by: null,
  rejection_reason: null,
  created_at: '2026-12-11T10:00:00Z',
  approved_at: '2026-12-11T10:05:00Z',
  approved_by: 'admin-001',
};

const MOVEMENTS = [
  {
    id: 'pay-227',
    concepto: 'Cobro de cuota',
    fecha_hora: '2026-12-11T10:05:00.000Z',
    responsable: 'QA Admin',
    tipo: 'INGRESO',
    monto: 15000,
    metodo_pago: 'EFECTIVO',
    credit_id: 'cred-227',
    payment_id: 'pay-227',
  },
  {
    id: 'dp-227',
    concepto: 'Anticipo / venta',
    fecha_hora: '2026-12-11T09:30:00.000Z',
    responsable: 'QA Admin',
    tipo: 'INGRESO',
    monto: 20000,
    metodo_pago: 'EFECTIVO',
    credit_id: 'cred-dp-227',
    payment_id: null,
  },
];

/** Caja con jornada y caja abiertas, y los dos movimientos (cobro y anticipo). */
const interceptCash = (): void => {
  cy.intercept('GET', '**/api/notifications/unread-count*', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
  cy.intercept('GET', '**/api/expense-categories*', { statusCode: 200, body: { ok: true, data: [] } });
  cy.intercept('GET', '**/api/business-days/active', {
    statusCode: 200,
    body: {
      ok: true,
      data: {
        id: 'bd-227',
        business_date: '2026-12-11',
        status: 'OPEN',
        session_counts: { total_count: 1, open_count: 1, pending_count: 0, closed_count: 0 },
      },
    },
  });
  cy.intercept('GET', '**/api/cash-sessions/active', {
    statusCode: 200,
    body: {
      ok: true,
      data: {
        id: SESSION_ID,
        business_day_id: 'bd-227',
        owner_user_id: 'admin-001',
        status: 'OPEN',
        opening_amount: 10000,
        cash_counted: null,
        opened_at: '2026-12-11T09:00:00.000Z',
        opened_by: 'admin-001',
        owner_name: 'QA Admin',
      },
    },
  });
  cy.intercept('GET', `**/api/cash-sessions/${SESSION_ID}/snapshot`, {
    statusCode: 200,
    body: {
      ok: true,
      data: {
        session_id: SESSION_ID,
        status: 'OPEN',
        owner_user_id: 'admin-001',
        opened_at: '2026-12-11T09:00:00.000Z',
        opening: { cash: 10000, transfer: 0 },
        expected: { cash: 45000, transfer: 0 },
        collections: {
          payments: { cash: 15000, transfer: 0 },
          down_payments: { cash: 20000, transfer: 0 },
          manual_incomes: { cash: 0, transfer: 0 },
        },
        outflows: {
          expenses: { cash: 0, transfer: 0 },
          commissions: { cash: 0, transfer: 0 },
          loans: { cash: 0, transfer: 0 },
        },
        conversions: { cash_delta: 0, transfer_delta: 0 },
        drops: { cash: 0, transfer: 0, items: [] },
      },
    },
  });
  cy.intercept('GET', `**/api/cash-sessions/${SESSION_ID}/movements`, {
    statusCode: 200,
    body: { ok: true, data: MOVEMENTS },
  }).as('movements');
  cy.intercept('GET', '**/api/cash-accounts*', { statusCode: 200, body: { ok: true, data: [] } });
  cy.intercept('GET', '**/api/payments/pay-227', {
    statusCode: 200,
    body: { ok: true, data: PAYMENT_DETAIL },
  }).as('paymentDetail');
};

const paymentLink = '[data-cy="movement-payment-link"]:visible';
const creditLink = '[data-cy="movement-credit-link"]:visible';

[
  { name: 'desktop', size: [1280, 720] as const },
  { name: 'mobile', size: [375, 667] as const },
].forEach(({ name, size }) => {
  describe(`Caja — "Ver cobro" abre el detalle del cobro (#227) — ${name}`, () => {
    beforeEach(() => {
      cy.viewport(size[0], size[1]);
      interceptCash();
      cy.loginAs('ADMIN', '/admin/cash-register');
      cy.wait('@movements');
      // Los links quedan fuera del área scrolleable hasta bajar a la sección.
      cy.get('[data-cy="admin-cash-register-history-section"]').scrollIntoView();
    });

    it('el cobro dice "Ver cobro" y el anticipo sigue con "Ver operación"', () => {
      cy.get(paymentLink).should('have.length', 1).and('have.text', ' Ver cobro ');
      cy.get(creditLink).should('have.length', 1).and('contain.text', 'Ver operación');
    });

    it('"Ver cobro" abre el detalle del cobro sin salir de Caja', () => {
      cy.get(paymentLink).scrollIntoView().click();
      cy.wait('@paymentDetail');

      cy.get('[data-cy="payment-detail-dialog"]').should('be.visible');
      cy.get('[data-cy="payment-detail-dialog-body"]')
        .should('contain.text', 'Cliente Ver Cobro')
        .and('contain.text', '15.000');
      cy.location('pathname').should('eq', '/admin/cash-register');
      // El detalle entra en la pantalla (sin scroll horizontal).
      cy.document().then((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.lte(doc.documentElement.clientWidth);
      });

      cy.get('[data-cy="payment-detail-dialog-close"]').click();
      cy.get('[data-cy="payment-detail-dialog"]').should('not.exist');
      cy.location('pathname').should('eq', '/admin/cash-register');
    });

    it('desde "Ver todos", "Ver cobro" abre el detalle encima del listado', () => {
      cy.contains('button', 'Ver todos los movimientos').scrollIntoView().click();
      cy.get('[data-cy="cash-movements-dialog"]').should('be.visible');
      cy.get('[data-cy="cash-movements-dialog"]')
        .find('[data-cy="movement-payment-link"]:visible')
        .should('have.length', 1)
        .scrollIntoView()
        .click();
      cy.wait('@paymentDetail');

      // El detalle queda adelante: el punto central de su panel le pertenece a él,
      // no al listado de movimientos que sigue abierto atrás.
      cy.get('[data-cy="payment-detail-dialog"]')
        .should('be.visible')
        .then(($d) => {
          const r = $d[0].getBoundingClientRect();
          const top = $d[0].ownerDocument.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          expect(top?.closest('[data-cy="payment-detail-dialog"]'), 'detalle encima').to.exist;
        });
      cy.get('[data-cy="payment-detail-dialog-body"]').should('contain.text', 'Cliente Ver Cobro');

      // Al cerrar el detalle se vuelve al listado, que sigue abierto.
      cy.get('[data-cy="payment-detail-dialog-close"]').click();
      cy.get('[data-cy="payment-detail-dialog"]').should('not.exist');
      cy.get('[data-cy="cash-movements-dialog"]').should('be.visible');
      cy.location('pathname').should('eq', '/admin/cash-register');
    });

    it('revertir el cobro desde Caja recarga los movimientos', () => {
      cy.intercept('POST', '**/api/payments/pay-227/reverse', {
        statusCode: 200,
        body: { ok: true, data: { ...PAYMENT_DETAIL, reversal_payment_id: 'pay-227-r' } },
      }).as('reverse');

      cy.get(paymentLink).scrollIntoView().click();
      cy.wait('@paymentDetail');
      cy.contains('button', 'Revertir cobro').scrollIntoView().click();
      cy.get('textarea:visible').type('Cobro registrado por error');
      cy.contains('.p-dialog:visible button', /^\s*Revertir cobro\s*$/)
        .last()
        .click();

      cy.wait('@reverse').its('request.body').should('deep.include', {
        reason: 'Cobro registrado por error',
      });
      cy.wait('@movements');
      cy.contains('Cobro revertido').should('be.visible');
      cy.location('pathname').should('eq', '/admin/cash-register');
    });

    it('"Ver operación" del anticipo sigue llevando al crédito', () => {
      cy.intercept('GET', '**/api/credits/cred-dp-227*', {
        statusCode: 404,
        body: { ok: false, message: 'no' },
      });
      cy.get(creditLink).scrollIntoView().click();
      cy.location('pathname').should('eq', '/admin/operations/cred-dp-227');
    });
  });
});
