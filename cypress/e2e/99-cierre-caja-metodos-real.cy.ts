// #151 — El cierre de caja solo ofrece efectivo y transferencia: el backend
// rechaza MP, QR, cheque y otro (backend #144). No se cierra la caja: solo se
// abre el diálogo y se cancela, para no afectar a los specs siguientes.

const cases: Array<{ name: string; width: number; height: number; list: string }> = [
  { name: 'desktop', width: 1280, height: 720, list: '[data-cy="cash-close-table"]' },
  { name: 'mobile', width: 375, height: 667, list: '[data-cy="cash-close-mobile-list"]' },
];

describe('Métodos del cierre de caja (real)', () => {
  cases.forEach(({ name, width, height, list }) => {
    it(`ofrece solo Efectivo y Transferencia (${name})`, () => {
      cy.viewport(width, height);
      cy.apiEnsureCashSessionOpen();
      cy.intercept('GET', '**/api/cash-sessions/*/snapshot').as('getSnapshot');
      cy.loginReal('ADMIN', '/admin/cash-register');

      cy.contains('button', 'Cierre de Jornada', { timeout: 20000 }).scrollIntoView().click();
      cy.contains('.p-dialog:visible h2', 'Cerrar caja operativa').should('be.visible');
      cy.wait('@getSnapshot');

      cy.get(list)
        .should('be.visible')
        .within(() => {
          cy.contains('Efectivo').should('exist');
          cy.contains('Transferencia').should('exist');
          cy.contains('Mercado Pago').should('not.exist');
          cy.contains(/^\s*QR\s*$/).should('not.exist');
          cy.contains('Cheque').should('not.exist');
          cy.contains(/^\s*Otro\s*$/).should('not.exist');
        });
    });
  });
});
