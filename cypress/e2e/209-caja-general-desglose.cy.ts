/**
 * Intercepta Caja Central con jornada/caja activa para probar modales en viewport chico.
 */
const interceptCashCentral = (): void => {
  cy.intercept('GET', '**/api/expense-categories*', {
    statusCode: 200,
    body: {
      ok: true,
      data: [
        {
          id: 'cat-mobile-modal-1',
          name: 'Operativo',
          color: '#ef4444',
          is_active: true,
          created_at: '2026-06-01T00:00:00.000Z',
        },
      ],
    },
  }).as('cashModalExpenseCategories');

  cy.intercept('GET', '**/api/business-days/active', {
    statusCode: 200,
    body: {
      ok: true,
      data: {
        id: 'business-day-cash-modal',
        business_date: '2026-06-23',
        status: 'OPEN',
        session_counts: {
          total_count: 1,
          open_count: 1,
          pending_count: 0,
          closed_count: 0,
        },
      },
    },
  }).as('cashModalBusinessDay');

  cy.intercept('GET', '**/api/cash-sessions/active', {
    statusCode: 200,
    body: {
      ok: true,
      data: {
        id: 'cash-session-modal-1',
        business_day_id: 'business-day-cash-modal',
        owner_user_id: 'admin-001',
        status: 'OPEN',
        opening_amount: 10000,
        cash_counted: null,
        opened_at: '2026-06-23T09:00:00.000Z',
        opened_by: 'admin-001',
        owner_name: 'QA Admin',
      },
    },
  }).as('cashModalActiveSession');

  cy.intercept('GET', '**/api/cash-sessions/cash-session-modal-1/snapshot', {
    statusCode: 200,
    body: {
      ok: true,
      data: {
        session_id: 'cash-session-modal-1',
        status: 'OPEN',
        owner_user_id: 'admin-001',
        opened_at: '2026-06-23T09:00:00.000Z',
        opening: { cash: 10000, transfer: 0 },
        expected: { cash: 132000, transfer: 93000 },
        collections: {
          payments: { cash: 90000, transfer: 65000 },
          down_payments: { cash: 20000, transfer: 12000 },
          manual_incomes: { cash: 22000, transfer: 16000 },
        },
        outflows: {
          expenses: { cash: 8000, transfer: 4000 },
          commissions: { cash: 2000, transfer: 1000 },
          loans: { cash: 0, transfer: 0 },
        },
        conversions: { cash_delta: 0, transfer_delta: 0 },
        drops: { cash: 0, transfer: 0, items: [] },
      },
    },
  }).as('cashModalSnapshot');

  cy.intercept(
    'GET',
    '**/api/cash-sessions/cash-session-modal-1/movements',
    {
      statusCode: 200,
      body: {
        ok: true,
        data: [
          {
            id: 'mov-modal-1',
            concepto: 'Cobro cuota #4',
            fecha_hora: '2026-06-23T10:30:00.000Z',
            responsable: 'Cobrador Modal',
            tipo: 'INGRESO',
            monto: 57000,
            metodo_pago: 'EFECTIVO',
          },
          {
            id: 'mov-modal-2',
            concepto: 'Gasto operativo largo',
            fecha_hora: '2026-06-23T11:30:00.000Z',
            responsable: 'QA Admin',
            tipo: 'EGRESO',
            monto: 12000,
            metodo_pago: 'TRANSFERENCIA',
          },
        ],
      },
    },
  ).as('cashModalMovements');

  cy.intercept('GET', '**/api/cash-accounts*', {
    statusCode: 200,
    body: {
      ok: true,
      data: [
        {
          id: 'general-cash-modal',
          name: 'Caja General',
          type: 'GENERAL_CASH',
          is_active: true,
          current_balance: 450000,
          created_at: '2026-06-01T00:00:00.000Z',
        },
      ],
    },
  }).as('cashModalAccounts');

  cy.intercept('POST', '**/api/expenses', {
    statusCode: 200,
    body: { ok: true, data: { id: 'expense-modal-1' } },
  }).as('createExpenseModal');
};

/**
 * Saldo de Caja General con su desglose por medio (#209), o error si falla.
 * @param ok - false responde 500 para probar el caso "saldo no disponible"
 */
const interceptGeneralBalance = (ok = true): void => {
  cy.intercept(
    'GET',
    '**/api/cash-accounts/general-cash-modal/balance',
    ok
      ? {
          statusCode: 200,
          body: {
            ok: true,
            data: {
              account_id: 'general-cash-modal',
              current_balance: 450000,
              cash_balance: 300000,
              transfer_balance: 150000,
            },
          },
        }
      : { statusCode: 500, body: { ok: false, message: 'boom' } },
  ).as('generalBalance');
};

const company = '[data-cy="admin-cash-register-kpi-company"]';

[
  { name: 'desktop', size: [1280, 720] as const },
  { name: 'mobile', size: [375, 667] as const },
].forEach(({ name, size }) => {
  describe(`Caja General — desglose efectivo/transferencia (#209) — ${name}`, () => {
    beforeEach(() => {
      cy.viewport(size[0], size[1]);
      interceptCashCentral();
    });

    it('muestra el total y debajo efectivo y transferencia que suman el total', () => {
      interceptGeneralBalance();
      cy.loginAs('ADMIN', '/admin/cash-register');
      cy.wait('@generalBalance');

      cy.get(company).scrollIntoView().should('be.visible');
      cy.get(company).find('[data-cy="admin-cash-register-kpi-value"]').should('contain', '450.000');
      cy.get(company)
        .find('[data-cy="admin-cash-register-kpi-company-cash"]')
        .should('be.visible')
        .and('contain', 'Efectivo')
        .and('contain', '300.000');
      cy.get(company)
        .find('[data-cy="admin-cash-register-kpi-company-transfer"]')
        .should('be.visible')
        .and('contain', 'Transferencia')
        .and('contain', '150.000');
      // La tarjeta no se desborda del viewport.
      cy.get(company).then(($el) => {
        expect($el[0].getBoundingClientRect().right).to.be.at.most(size[0]);
      });
    });

    it('si el saldo falla, no muestra $ 0 ni el desglose', () => {
      interceptGeneralBalance(false);
      cy.loginAs('ADMIN', '/admin/cash-register');
      cy.wait('@generalBalance');

      cy.get(company)
        .scrollIntoView()
        .find('[data-cy="admin-cash-register-kpi-value"]')
        .should('have.text', '—');
      cy.get('[data-cy="admin-cash-register-kpi-company-breakdown"]').should('not.exist');
    });
  });
});
