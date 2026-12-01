/**
 * Back #172 — Un gasto no se borra: se anula con motivo
 * (POST /expenses/:id/cancel { reason }).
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

describe('Gastos — anular con motivo (back #172)', () => {
  viewports.forEach(([name, width, height]) => {
    it(`pide el motivo y lo envía al anular (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);
      cy.intercept('GET', '**/api/expenses?*', {
        ok: true,
        data: { rows: [expense], total: 1 },
      }).as('expenses');
      cy.intercept('GET', '**/api/expense-categories*', { ok: true, data: [] });
      cy.intercept('GET', '**/api/cash-sessions/active*', { ok: true, data: null });
      cy.intercept('GET', '**/api/cash-accounts*', { ok: true, data: [] });
      cy.intercept('POST', `**/api/expenses/${expense.id}/cancel`, { ok: true, data: null }).as(
        'cancel',
      );

      cy.loginAs('ADMIN', '/admin/expenses');
      cy.wait('@expenses');

      // Mobile lista tarjetas; desktop, la tabla.
      if (width < 768) cy.get('[data-cy="expenses-mobile-card"]').first().click();
      else cy.contains('tr', expense.description).click();
      cy.get('[data-cy="expense-cancel-open"] button').scrollIntoView().click();

      cy.get('[data-cy="expense-cancel-confirm"] button').should('be.disabled');
      cy.get('[data-cy="expense-cancel-reason"]').type('Cargado dos veces');
      cy.get('[data-cy="expense-cancel-confirm"] button').should('not.be.disabled').click();

      cy.wait('@cancel').its('request.body').should('deep.equal', { reason: 'Cargado dos veces' });
      cy.contains('Gasto anulado.').should('be.visible');

      cy.window().then((win) => {
        expect(win.document.documentElement.scrollWidth).to.be.lte(win.innerWidth);
      });
    });
  });
});
