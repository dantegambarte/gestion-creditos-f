// #139 — Las planillas cerradas o canceladas muestran su estado en el listado
// de cobranza (antes solo se mostraba "Regenerada").

const sheet = (id: string, status: string, collector: string) => ({
  id,
  sheet_date: '2026-11-27',
  filter_used: 'OVERDUE',
  status,
  created_at: '2026-11-27T09:00:00Z',
  sent_at: null,
  collector_id: `usr-${id}`,
  collector_name: collector,
  total_items: 2,
});

const stubSheets = (): void => {
  cy.intercept('GET', /\/api\/users(\?.*)?$/, { ok: true, data: [] });
  cy.intercept('GET', /\/api\/collections(\?.*)?$/, {
    ok: true,
    data: [
      sheet('sheet-closed', 'CLOSED', 'Cobrador Cerrada'),
      sheet('sheet-cancelled', 'CANCELLED', 'Cobrador Cancelada'),
    ],
  }).as('sheetList');
};

describe('Estados de planilla en el listado de cobranza', () => {
  it('desktop: muestra "Cerrada" y "Cancelada"', () => {
    cy.viewport(1280, 720);
    stubSheets();
    cy.loginAs('ADMIN', '/admin/collections');
    cy.wait('@sheetList');

    cy.contains('tr', 'Cobrador Cerrada')
      .find('[data-cy="admin-collections-sheet-status"]')
      .should('contain.text', 'Cerrada');
    cy.contains('tr', 'Cobrador Cancelada')
      .find('[data-cy="admin-collections-sheet-status"]')
      .should('contain.text', 'Cancelada');
  });

  it('mobile: muestra "Cerrada" y "Cancelada"', () => {
    cy.viewport(375, 667);
    stubSheets();
    cy.loginAs('ADMIN', '/admin/collections');
    cy.wait('@sheetList');

    cy.contains('[data-cy="admin-collections-mobile-card"]', 'Cobrador Cerrada')
      .find('[data-cy="admin-collections-mobile-sheet-status"]')
      .should('be.visible')
      .and('contain.text', 'Cerrada');
    cy.contains('[data-cy="admin-collections-mobile-card"]', 'Cobrador Cancelada')
      .find('[data-cy="admin-collections-mobile-sheet-status"]')
      .should('contain.text', 'Cancelada');
  });
});
