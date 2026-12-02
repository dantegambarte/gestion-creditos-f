/**
 * #136 / back #128 — Traer fondos de Caja General a la caja del día.
 * POST /cash-sessions/:id/funding { amount, payment_method, notes?, client_request_id }.
 */

const SESSION_ID = 'cash-session-funding-1';

const interceptCash = (): void => {
  cy.intercept('GET', '**/api/expense-categories*', { ok: true, data: [] });
  cy.intercept('GET', '**/api/business-days/active', {
    ok: true,
    data: {
      id: 'bd-funding',
      business_date: '2026-11-30',
      status: 'OPEN',
      session_counts: { total_count: 1, open_count: 1, pending_count: 0, closed_count: 0 },
    },
  }).as('businessDay');
  cy.intercept('GET', '**/api/cash-sessions/active', {
    ok: true,
    data: {
      id: SESSION_ID,
      business_day_id: 'bd-funding',
      owner_user_id: 'admin-001',
      status: 'OPEN',
      opening_amount: 0,
      cash_counted: null,
      opened_at: '2026-11-30T09:00:00.000Z',
      opened_by: 'admin-001',
      owner_name: 'QA Admin',
    },
  }).as('activeSession');
  cy.intercept('GET', `**/api/cash-sessions/${SESSION_ID}/snapshot`, {
    ok: true,
    data: {
      session_id: SESSION_ID,
      status: 'OPEN',
      owner_user_id: 'admin-001',
      opened_at: '2026-11-30T09:00:00.000Z',
      opening: { cash: 0, transfer: 0 },
      expected: { cash: 0, transfer: 0 },
      collections: {
        payments: { cash: 0, transfer: 0 },
        down_payments: { cash: 0, transfer: 0 },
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
  });
  cy.intercept('GET', `**/api/cash-sessions/${SESSION_ID}/movements`, { ok: true, data: [] });
  cy.intercept('GET', '**/api/cash-accounts', {
    ok: true,
    data: [
      {
        id: 'acc-general',
        name: 'Caja General',
        type: 'GENERAL_CASH',
        is_active: true,
        current_balance: 6000,
        created_at: '2026-06-01T00:00:00.000Z',
      },
    ],
  });
  cy.intercept('GET', '**/api/cash-accounts/acc-general/balance', {
    ok: true,
    data: {
      id: 'acc-general',
      name: 'Caja General',
      type: 'GENERAL_CASH',
      current_balance: 6000,
      cash_balance: 5000,
      transfer_balance: 1000,
    },
  }).as('balance');
};

const viewports: [string, number, number][] = [
  ['mobile', 375, 667],
  ['desktop', 1280, 720],
];

const openFundingDialog = (): void => {
  cy.loginAs('ADMIN', '/admin/cash-register');
  cy.wait(['@businessDay', '@activeSession']);
  cy.get('[data-cy="admin-cash-register-funding-cta"]').scrollIntoView().click();
  cy.get('[data-cy="cash-funding-dialog"]').should('be.visible');
  cy.get('[data-cy="cash-funding-available-CASH"]').should('contain.text', '5.000,00');
  cy.get('[data-cy="cash-funding-available-TRANSFER"]').should('contain.text', '1.000,00');
};

const noHorizontalScroll = (): void => {
  cy.window().then((win) => {
    expect(win.document.documentElement.scrollWidth).to.be.lte(win.innerWidth);
  });
};

describe('Caja del día — traer fondos de Caja General (#136)', () => {
  viewports.forEach(([name, width, height]) => {
    it(`trae fondos en efectivo y refresca la caja (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);
      interceptCash();
      cy.intercept('POST', `**/api/cash-sessions/${SESSION_ID}/funding`, {
        statusCode: 201,
        body: {
          ok: true,
          data: {
            id: 'inc-1',
            cash_session_id: SESSION_ID,
            amount: 3000,
            payment_method: 'CASH',
            description: 'Fondeo desde Caja General',
            receipt_reference: null,
            created_by: 'admin-001',
            created_at: '2026-11-30T10:00:00.000Z',
          },
        },
      }).as('funding');

      openFundingDialog();

      // Más que el saldo en transferencia: no deja enviar.
      cy.get('[data-cy="cash-funding-method-TRANSFER"]').click();
      cy.get('[data-cy="cash-funding-amount"] input').type('3000');
      cy.get('[data-cy="cash-funding-exceeds"]').should('be.visible');
      cy.get('[data-cy="cash-funding-submit"] button').should('be.disabled');

      cy.get('[data-cy="cash-funding-method-CASH"]').click();
      cy.get('[data-cy="cash-funding-exceeds"]').should('not.exist');
      noHorizontalScroll();
      cy.get('[data-cy="cash-funding-submit"] button').should('not.be.disabled').click();

      cy.wait('@funding')
        .its('request.body')
        .should((body) => {
          expect(body).to.include({ amount: 3000, payment_method: 'CASH' });
          expect(body.client_request_id).to.match(/^[0-9a-f-]{36}$/);
        });
      cy.get('[data-cy="cash-funding-dialog"]').should('not.exist');
      cy.contains('Se sumaron a la caja del día desde Caja General.').should('be.visible');
      cy.wait('@activeSession');
    });

    it(`409 sin saldo: muestra el error sin cerrar el diálogo (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);
      interceptCash();
      cy.intercept('POST', `**/api/cash-sessions/${SESSION_ID}/funding`, {
        statusCode: 409,
        body: {
          ok: false,
          code: 'INSUFFICIENT_CASH',
          message: 'Caja General: Saldo insuficiente en efectivo. Disponible: 500. Monto requerido: 3000.',
        },
      }).as('funding');

      openFundingDialog();
      cy.get('[data-cy="cash-funding-amount"] input').type('3000');
      cy.get('[data-cy="cash-funding-submit"] button').click();

      cy.wait('@funding');
      cy.get('[data-cy="cash-funding-error"]').should('contain.text', 'Saldo insuficiente en efectivo');
      cy.get('[data-cy="cash-funding-dialog"]').should('be.visible');
      noHorizontalScroll();
    });
  });
});
