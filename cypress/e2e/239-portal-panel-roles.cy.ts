/**
 * SUITE: #239 — Panel "Portal del cliente" para todos los roles internos (mock)
 *
 * Cubre, en desktop y mobile:
 *  - ADMIN, SELLER, COLLECTOR y SELLER_COLLECTOR ven el panel y sus cuatro acciones
 *  - Desactivar solo ADMIN
 *  - Error del backend en una acción
 *  - COLLECTOR llega a Clientes desde el sidebar y desde "Más"
 *  - COLLECTOR no accede al listado de operaciones
 */

type Role = 'ADMIN' | 'SELLER' | 'COLLECTOR' | 'SELLER_COLLECTOR';

const ROLES: Role[] = ['ADMIN', 'SELLER', 'COLLECTOR', 'SELLER_COLLECTOR'];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile', width: 375, height: 667 },
];
const PANEL = 'app-client-portal-panel';
const PASSWORD = 'Temp-0000';

const CUSTOMER = {
  id: 'cust-001',
  full_name: 'Cliente De Prueba',
  dni: '00000001',
  phone: '0000000000',
  email: 'cliente@example.com',
  address: null,
  status: 'ACTIVE',
  collector_id: null,
  collector_name: null,
  portal_enabled: false,
  portal_is_temp_password: false,
  portal_failed_attempts: 0,
  portal_locked_at: null,
  created_at: '2024-01-15T12:00:00Z',
  updated_at: '2024-01-15T12:00:00Z',
};

const DISABLED = {};
const ENABLED = { portal_enabled: true };
const LOCKED = { portal_enabled: true, portal_locked_at: '2024-01-15T12:00:00Z' };

const ACTIONS = [
  { button: 'Habilitar portal', accept: 'Habilitar', endpoint: 'enable-portal', state: DISABLED, password: true },
  { button: 'Deshabilitar portal', accept: 'Deshabilitar', endpoint: 'disable-portal', state: ENABLED, toast: 'Portal deshabilitado' },
  { button: 'Resetear contraseña', accept: 'Resetear', endpoint: 'reset-portal-password', state: ENABLED, password: true },
  { button: 'Desbloquear', accept: 'Desbloquear', endpoint: 'unlock-portal', state: LOCKED, toast: 'Portal desbloqueado' },
];

/**
 * Declara los endpoints simulados de la ficha y del listado.
 * @param {object} state - campos del cliente que cambian según el caso
 */
function stubApi(state: object = {}): void {
  const customer = { ...CUSTOMER, ...state };
  // Base: ninguna llamada no prevista debe llegar a un backend real.
  // Se excluye /auth/: la sesión la resuelve cy.loginAs (mock o real).
  cy.intercept(/\/api\/(?!auth\/)/, { body: { ok: true, data: [] } });
  cy.intercept('GET', /\/api\/customers(\?.*)?$/, { body: { ok: true, data: [customer] } });
  cy.intercept('GET', '**/api/customers/cust-001', { body: { ok: true, data: customer } }).as('detail');
}

/**
 * Abre la ficha del cliente con el rol dado y espera el panel.
 * @param {Role} role - rol autenticado
 * @param {object} state - campos del cliente que cambian según el caso
 */
function openDetail(role: Role, state: object = {}): void {
  stubApi(state);
  const module = role === 'ADMIN' ? 'admin' : 'seller';
  cy.loginAs(role, `/${module}/clients/cust-001`);
  cy.wait('@detail');
  cy.get(PANEL).scrollIntoView().should('be.visible');
}

/**
 * Pulsa una acción del panel y acepta su confirmación.
 * @param {string} button - texto del botón del panel
 * @param {string} accept - texto del botón de confirmación
 */
function runAction(button: string, accept: string): void {
  cy.contains(`${PANEL} button`, button).scrollIntoView().click();
  cy.contains('.p-confirm-dialog button', accept).click();
}

/** Comprueba que no haya scroll horizontal y que los botones del panel entren en el ancho. */
function assertFitsWidth(): void {
  cy.document().should((doc) => {
    const root = doc.documentElement;
    expect(root.scrollWidth).to.be.at.most(root.clientWidth);
  });
  cy.get(`${PANEL} button`).should(($buttons) => {
    $buttons.each((_, button) => {
      const rect = button.getBoundingClientRect();
      expect(rect.left).to.be.at.least(0);
      expect(rect.right).to.be.at.most(Cypress.config('viewportWidth'));
    });
  });
}

VIEWPORTS.forEach(({ name, width, height }) => {
  describe(`#239 Panel del portal — ${name}`, { viewportWidth: width, viewportHeight: height }, () => {
    ROLES.forEach((role) => {
      it(`${role} ve el panel; Desactivar solo ADMIN`, () => {
        openDetail(role, LOCKED);
        const expected = role === 'ADMIN' ? 'exist' : 'not.exist';
        cy.get('[data-cy="seller-client-detail-status-action"]').should(expected);
        if (name === 'mobile') assertFitsWidth();
      });

      ACTIONS.forEach((action) => {
        it(`${role}: ${action.button}`, () => {
          openDetail(role, action.state);
          cy.intercept('PATCH', `**/api/customers/cust-001/${action.endpoint}`, {
            body: { ok: true, data: action.password ? { tempPassword: PASSWORD } : null },
          }).as('action');

          runAction(action.button, action.accept);

          cy.wait('@action');
          if (action.password) {
            cy.contains('.p-dialog', PASSWORD).should('be.visible');
          } else {
            cy.contains('.p-toast-message', action.toast!).should('be.visible');
          }
        });
      });
    });

    it('un 404 del backend muestra el mensaje en un toast de error', () => {
      openDetail('COLLECTOR');
      cy.intercept('PATCH', '**/api/customers/cust-001/enable-portal', {
        statusCode: 404,
        body: { ok: false, message: 'Cliente no encontrado' },
      }).as('action');

      runAction('Habilitar portal', 'Habilitar');

      cy.wait('@action');
      cy.contains('.p-toast-message-error', 'Cliente no encontrado').should('be.visible');
    });
  });
});

describe('#239 Navegación del cobrador a Clientes', () => {
  it('/seller/operations no muestra el listado y lo devuelve a Mi Ruta', () => {
    stubApi();
    cy.loginAs('COLLECTOR', '/collector/route');

    cy.visit('/seller/operations');

    cy.location('pathname').should('eq', '/collector/route');
    cy.get('app-credits-list').should('not.exist');
  });

  it('desktop: sidebar → Clientes → Ver → ficha con panel', () => {
    cy.viewport(1280, 720);
    stubApi();
    cy.loginAs('COLLECTOR', '/collector/route');

    cy.contains('aside a', 'Clientes').scrollIntoView().click();
    cy.location('pathname').should('eq', '/seller/clients');
    cy.get('[data-cy="seller-clients-view-detail-action"]').contains('Ver').click();

    cy.location('pathname').should('eq', '/seller/clients/cust-001');
    cy.get(PANEL).should('be.visible');
  });

  it('mobile: "Más" → Clientes → Ver cliente → ficha con panel', () => {
    cy.viewport(375, 667);
    stubApi();
    cy.loginAs('COLLECTOR', '/collector/route');

    cy.get('.mobile-bottom-nav').should('be.visible').and('not.contain', 'Clientes');
    cy.get('.mobile-bottom-nav__item--menu').click();
    cy.contains('#mobile-navigation-menu a', 'Clientes').scrollIntoView().should('be.visible').click();
    cy.location('pathname').should('eq', '/seller/clients');
    cy.get('[data-cy="seller-clients-view-detail-action-mobile"]').contains('Ver cliente').click();

    cy.location('pathname').should('eq', '/seller/clients/cust-001');
    cy.get(PANEL).scrollIntoView().should('be.visible');
  });
});
