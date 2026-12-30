/**
 * SUITE: Comisiones — Seller, Collector y Admin (real backend)
 *
 * Cubre:
 *  - Título "Mis comisiones" en ambos roles
 *  - Dropdown de filtro por estado
 *  - Botón refresh
 *  - Tabla, vacío o estado carga (no error)
 *  - Admin: módulo de liquidaciones (CommissionsComponent)
 */

describe('Seller — Mis Comisiones', () => {
  beforeEach(() => {
    cy.viewport(1280, 720);
    cy.loginReal('SELLER', '/seller/commissions');
  });

  it('muestra el título "Mis comisiones"', () => {
    cy.contains('h1', 'Mis comisiones').should('be.visible');
  });

  it('muestra el subtítulo de ventas', () => {
    cy.contains('ventas').should('exist');
  });

  it('existe acción de refresh', () => {
    cy.get('p-button[icon*="refresh"], p-button[icon*="sync"], button .pi-refresh, button .pi-sync').should('exist');
  });

  it('muestra dropdown de filtro por estado', () => {
    cy.get('p-dropdown').should('exist');
  });

  // Vacío = <p>Sin comisiones registradas.</p> desde dffd5f5; carga = skeleton.
  it('muestra tabla o vacío tras la carga (no error)', () => {
    cy.get('[data-cy="seller-commissions-skeleton"]', { timeout: 15000 }).should('not.exist');
    cy.get('[data-cy="seller-commissions-table"], p:contains("Sin comisiones registradas.")').should('exist');
    cy.get('app-error-state').should('not.exist');
  });
});

describe('Collector — Mis Comisiones', () => {
  beforeEach(() => {
    cy.viewport(1280, 720);
    cy.loginReal('COLLECTOR', '/collector/commissions');
  });

  it('muestra el título "Mis comisiones"', () => {
    cy.contains('h1', 'Mis comisiones').should('be.visible');
  });

  it('muestra el subtítulo de cobros', () => {
    cy.contains('cobros').should('exist');
  });

  it('existe acción de refresh', () => {
    cy.get('p-button[icon*="refresh"], p-button[icon*="sync"], button .pi-refresh, button .pi-sync').should('exist');
  });

  // Vacío = <p>Sin comisiones registradas.</p> desde dffd5f5; carga = skeleton.
  it('muestra tabla o vacío tras la carga (no error)', () => {
    cy.get('[data-cy="collector-commissions-skeleton"]', { timeout: 15000 }).should('not.exist');
    cy.get('[data-cy="collector-commissions-table"], p:contains("Sin comisiones registradas.")').should('exist');
    cy.get('app-error-state').should('not.exist');
  });
});

describe('Admin — Gestión de Comisiones (liquidaciones)', () => {
  beforeEach(() => {
    cy.viewport(1280, 720);
    cy.loginReal('ADMIN', '/admin/commissions');
  });

  it('renderiza sin error', () => {
    cy.get('app-error-state').should('not.exist');
  });

  it('muestra las tabs de comisiones a liquidar y liquidaciones', () => {
    cy.contains('.ff-tab', 'Comisiones a liquidar').should('exist');
    cy.contains('.ff-tab', 'Liquidaciones').should('exist');
  });

  it('muestra la lista, el vacío o la carga en la tab activa', () => {
    cy.get(
      '[data-cy="admin-commissions-checklist-table"], p-skeleton, p:contains("No hay comisiones para liquidar")',
    ).should('exist');
  });
});
