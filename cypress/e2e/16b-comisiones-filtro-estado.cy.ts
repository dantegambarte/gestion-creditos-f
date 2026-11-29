/**
 * #160 — El filtro por estado de "Mis comisiones" ofrece solo Pendiente y Pagada.
 * REVERSED no se usa (back #149): la falta de pago no afecta las comisiones.
 */

const empty = { ok: true, data: [] };

const roles: ['SELLER' | 'COLLECTOR', string][] = [
  ['SELLER', '/seller/commissions'],
  ['COLLECTOR', '/collector/commissions'],
];

const viewports: [string, number, number][] = [
  ['mobile', 375, 667],
  ['desktop', 1280, 720],
];

describe('Mis comisiones — filtro por estado sin "Revertida" (#160)', () => {
  roles.forEach(([role, path]) => {
    viewports.forEach(([name, width, height]) => {
      it(`${role}: ofrece solo Pendiente y Pagada (${name} ${width}×${height})`, () => {
        cy.viewport(width, height);
        cy.intercept('GET', '**/api/commissions/liquidations*', empty).as('liquidations');
        cy.intercept('GET', '**/api/commissions?*', empty).as('commissions');
        cy.intercept('GET', '**/api/commissions', empty);

        cy.loginAs(role, path);
        cy.wait('@liquidations');

        cy.get('p-dropdown').first().scrollIntoView().should('be.visible').click();
        cy.get('.p-dropdown-panel .p-dropdown-item')
          .should('have.length', 2)
          .then(($items) => {
            const labels = [...$items].map((el) => el.textContent?.trim());
            expect(labels).to.deep.eq(['Pendiente', 'Pagada']);
          });
        cy.get('.p-dropdown-panel').should('not.contain.text', 'Revertida');

        cy.window().then((win) => {
          expect(win.document.documentElement.scrollWidth).to.be.lte(win.innerWidth);
        });
      });
    });
  });
});
