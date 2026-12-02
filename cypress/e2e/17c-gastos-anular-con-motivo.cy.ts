/**
 * Back #172 — Un gasto no se borra: se anula con motivo
 * (POST /expenses/:id/cancel { reason }).
 *
 * #185: el motivo inválido no habilita el botón, un error del back deja el
 * diálogo abierto con el motivo, y al anular el gasto sale del listado.
 */

const expense = {
  id: '11111111-1111-4111-8111-111111111111',
  amount: 300,
  description: 'Insumos de limpieza',
  payment_method: 'CASH',
  transfer_reference: null,
  category_id: null,
  category_name: null,
  expense_date: new Date().toISOString().slice(0, 10),
  source: 'COMPANY',
  created_at: new Date().toISOString(),
  created_by_name: 'Admin',
};

const viewports: [string, number, number][] = [
  ['mobile', 375, 667],
  ['desktop', 1280, 720],
];

/**
 * Mockea la pantalla de Gastos con el gasto de prueba en el listado (alias `@expenses`).
 */
const interceptExpenses = (): void => {
  cy.intercept('GET', '**/api/expenses?*', {
    ok: true,
    data: { rows: [expense], total: 1 },
  }).as('expenses');
  cy.intercept('GET', '**/api/expense-categories*', { ok: true, data: [] });
  cy.intercept('GET', '**/api/cash-sessions/active*', { ok: true, data: null });
  cy.intercept('GET', '**/api/cash-accounts*', { ok: true, data: [] });
};

/**
 * Abre el diálogo de anulación del gasto de prueba.
 * @param width - ancho del viewport: mobile lista tarjetas; desktop, la tabla.
 */
const openCancelDialog = (width: number): void => {
  cy.loginAs('ADMIN', '/admin/expenses');
  cy.wait('@expenses');
  if (width < 768) cy.get('[data-cy="expenses-mobile-card"]').first().click();
  else cy.contains('tr', expense.description).click();
  cy.get('[data-cy="expense-cancel-open"] button').scrollIntoView().click();
};

describe('Gastos — anular con motivo (back #172)', () => {
  viewports.forEach(([name, width, height]) => {
    it(`pide el motivo, lo envía y el gasto sale del listado (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);
      interceptExpenses();
      // Después de anular, el back ya no devuelve el gasto en el listado.
      let cancelled = false;
      cy.intercept('GET', '**/api/expenses?*', (req) => {
        req.reply({
          ok: true,
          data: cancelled ? { rows: [], total: 0 } : { rows: [expense], total: 1 },
        });
      }).as('expenses');
      cy.intercept('POST', `**/api/expenses/${expense.id}/cancel`, (req) => {
        cancelled = true;
        req.reply({ ok: true, data: null });
      }).as('cancel');

      openCancelDialog(width);

      cy.get('[data-cy="expense-cancel-reason"]').should('have.class', 'p-inputtextarea');
      cy.get('[data-cy="expense-cancel-confirm"] button').should('be.disabled');
      cy.get('[data-cy="expense-cancel-reason"]').type('Cargado dos veces');
      cy.get('[data-cy="expense-cancel-confirm"] button').should('not.be.disabled').click();

      cy.wait('@cancel').its('request.body').should('deep.equal', { reason: 'Cargado dos veces' });
      cy.contains('Gasto anulado.').should('be.visible');
      cy.wait('@expenses').its('response.body.data.total').should('eq', 0);
      cy.contains(expense.description).should('not.exist');

      cy.window().then((win) => {
        expect(win.document.documentElement.scrollWidth).to.be.lte(win.innerWidth);
      });
    });

    it(`motivo de menos de 3 caracteres o solo espacios no habilita Anular (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);
      interceptExpenses();
      cy.intercept('POST', `**/api/expenses/${expense.id}/cancel`, cy.spy().as('cancelSpy'));

      openCancelDialog(width);

      ['ab', '     ', '  a  '].forEach((reason) => {
        cy.get('[data-cy="expense-cancel-reason"]').clear().type(reason);
        cy.get('[data-cy="expense-cancel-confirm"] button').should('be.disabled');
      });
      cy.get('@cancelSpy').should('not.have.been.called');
    });

    it(`si el back rechaza, muestra el error y el diálogo queda abierto con el motivo (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);
      interceptExpenses();
      cy.intercept('POST', `**/api/expenses/${expense.id}/cancel`, {
        statusCode: 409,
        body: {
          ok: false,
          code: 'CASH_SESSION_NOT_OPEN',
          message: 'La caja de este gasto ya tiene el arqueo declarado: no se puede anular.',
        },
      }).as('cancel');

      openCancelDialog(width);
      cy.get('[data-cy="expense-cancel-reason"]').type('Cargado dos veces');
      cy.get('[data-cy="expense-cancel-confirm"] button').click();

      cy.wait('@cancel');
      cy.contains('ya tiene el arqueo declarado').should('be.visible');
      cy.get('[data-cy="expense-cancel-reason"]')
        .should('be.visible')
        .and('have.value', 'Cargado dos veces');
      cy.get('[data-cy="expense-cancel-confirm"] button').should('not.be.disabled');
    });
  });
});
