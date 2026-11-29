// #132 — Las conversiones de medio de Caja General (COMPANY) no generan
// movimiento pero mueven el saldo por medio: el reporte las lista aparte.

const cases: Array<{ name: string; width: number; height: number }> = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile', width: 375, height: 667 },
];

/** Fondea Caja General en efectivo y convierte 1.500 a transferencia. */
const seedCompanyConversion = (): Cypress.Chainable<unknown> =>
  cy.getAuthToken('ADMIN').then((token) =>
    cy.apiRequest('GET', '/cash-accounts', null, token).then((accRes) => {
      const accounts = (accRes.body?.data ?? []) as Array<Record<string, unknown>>;
      const general = accounts.find((a) => a['type'] === 'GENERAL_CASH');
      expect(general, 'Caja General').to.exist;
      return cy
        .apiRequest(
          'POST',
          `/cash-accounts/${String(general?.['id'])}/movements`,
          {
            movement_type: 'MANUAL_INCOME',
            amount: 5000,
            amount_cash: 5000,
            amount_transfer: 0,
            description: 'Fondeo E2E conversiones',
          },
          token,
        )
        .then((movRes) => {
          expect(movRes.status, 'ingreso a Caja General').to.be.oneOf([200, 201]);
          return cy.apiRequest(
            'POST',
            '/cash-register/conversions',
            { amount: 1500, source_method: 'CASH', criteria: 'COMPANY' },
            token,
          );
        })
        .then((convRes) => {
          expect(convRes.status, 'conversión COMPANY').to.be.oneOf([200, 201]);
        });
    }),
  );

describe('Conversiones de medio en el reporte de Caja General (real)', () => {
  cases.forEach(({ name, width, height }) => {
    it(`lista la conversión en el reporte (${name})`, () => {
      cy.viewport(width, height);
      seedCompanyConversion();
      cy.loginReal('ADMIN', '/admin/reports');
      cy.visit('/admin/reports?tab=cashMovements');

      cy.contains('button', 'Caja General', { timeout: 20000 }).click();
      cy.contains('button', 'Buscar movimientos').click();

      cy.get('[data-cy="cash-movements-general-conversions"]', { timeout: 20000 })
        .scrollIntoView()
        .should('be.visible')
        .find('[data-cy="cash-movements-general-conversion"]')
        .should('have.length.greaterThan', 0)
        .first()
        .should('contain.text', '→');
    });
  });
});
