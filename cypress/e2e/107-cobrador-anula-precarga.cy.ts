/**
 * SUITE: The collector cancels their own pending pre-load (#204).
 *
 * Mocked API, on desktop and mobile (375x667): in "Mis cobros" a pending
 * pre-load has an "Anular" button; confirming sends PATCH /payments/:id/cancel
 * with the optional reason and the reloaded list shows it as "Anulado".
 * If the admin approved it first, the back answers 409: the collector sees the
 * reason and the reloaded list shows it approved, with no "Anular" button.
 */

const COLLECTOR_ID = 'usr-003';

const PENDING = {
  id: 'pay-1',
  installment_id: 'inst-1',
  collector_id: COLLECTOR_ID,
  amount_received: 340000,
  amount_cash: 340000,
  amount_transfer: 0,
  payment_method: 'CASH',
  transfer_reference: null,
  status: 'PENDING',
  rejection_reason: null,
  notes: null,
  created_at: '2026-12-06T10:00:00Z',
  approved_at: null,
  approved_by: null,
  installment_number: 1,
  amount_due: 34000,
  due_date: '2026-12-06',
  credit_id: 'cr-1',
  credit_type: 'LOAN',
  customer_name: 'Juan Pérez',
  customer_dni: '30111222',
  collector_name: 'Cobrador Demo',
  is_reversal: false,
  admin_direct: false,
  parent_payment_id: null,
  reversal_payment_id: null,
  concepto: 'Cobro de cuota',
};

const CANCELLED = {
  ...PENDING,
  status: 'REJECTED',
  rejection_reason: 'Puse un cero de más',
  approved_by: COLLECTOR_ID,
  approved_at: '2026-12-06T10:05:00Z',
};

const APPROVED = {
  ...PENDING,
  status: 'APPROVED',
  approved_by: 'usr-001',
  approved_at: '2026-12-06T10:03:00Z',
};

const VIEWPORTS: Array<[string, number, number]> = [
  ['desktop', 1280, 720],
  ['mobile', 375, 667],
];

VIEWPORTS.forEach(([label, width, height]) => {
  describe(`Collector cancels a pending pre-load (${label})`, () => {
    beforeEach(() => {
      cy.viewport(width, height);
      let cancelled = false;
      cy.intercept('GET', /\/api\/payments(\?.*)?$/, (req) => {
        req.reply({ statusCode: 200, body: { ok: true, data: [cancelled ? CANCELLED : PENDING] } });
      }).as('payments');
      cy.intercept('PATCH', '**/api/payments/pay-1/cancel', (req) => {
        cancelled = true;
        req.reply({ statusCode: 200, body: { ok: true, data: null } });
      }).as('cancel');
      // Against a live backend the mock token gets a 401 here and the session ends.
      cy.intercept('GET', '**/api/notifications/unread-count', {
        statusCode: 200,
        body: { ok: true, data: { count: 0 } },
      });
    });

    it('cancels with the reason and the list shows it as "Anulado"', () => {
      cy.loginAs('COLLECTOR', '/collector/payments');
      cy.wait('@payments');

      cy.get('[data-cy="collector-payment-cancel"]:visible').first().scrollIntoView().click();
      cy.get('[data-cy="collector-payment-cancel-reason"]').type('Puse un cero de más');
      cy.get('[data-cy="collector-payment-cancel-confirm"]').click();

      cy.wait('@cancel').its('request.body').should('deep.equal', { reason: 'Puse un cero de más' });
      cy.wait('@payments');
      cy.contains(':visible', 'Anulado').should('exist');
      cy.get('[data-cy="collector-payment-cancel"]:visible').should('not.exist');
    });

    it('if the admin approved it first, shows the 409 reason and the approved payment', () => {
      // Later intercepts win: this test answers the cancel with 409.
      let approved = false;
      cy.intercept('GET', /\/api\/payments(\?.*)?$/, (req) => {
        req.reply({ statusCode: 200, body: { ok: true, data: [approved ? APPROVED : PENDING] } });
      }).as('payments409');
      cy.intercept('PATCH', '**/api/payments/pay-1/cancel', (req) => {
        approved = true;
        req.reply({
          statusCode: 409,
          body: { ok: false, message: 'Solo se pueden anular cobros pendientes.' },
        });
      }).as('cancel409');

      cy.loginAs('COLLECTOR', '/collector/payments');
      cy.wait('@payments409');

      cy.get('[data-cy="collector-payment-cancel"]:visible').first().scrollIntoView().click();
      cy.get('[data-cy="collector-payment-cancel-confirm"]').click();

      cy.wait('@cancel409');
      cy.contains('Solo se pueden anular cobros pendientes.').should('be.visible');
      cy.wait('@payments409');
      cy.contains(':visible', 'Aprobado').should('exist');
      cy.get('[data-cy="collector-payment-cancel"]:visible').should('not.exist');
    });
  });
});
