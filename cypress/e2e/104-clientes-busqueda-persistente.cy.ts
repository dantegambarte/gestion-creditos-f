/**
 * SUITE: Clients list keeps the search and filters when coming back from a
 * client's detail (#198).
 *
 * The search and filters live in the URL query params, so the detail's back
 * button (location.back) and the browser back restore them. Mocked API, on
 * desktop and mobile (375x667), for the admin list and the seller list.
 */

const CUSTOMER = {
  id: 'cust-001',
  full_name: 'Ana García',
  dni: '12345678',
  phone: '3811234567',
  email: null,
  address: 'Av. Principal 100',
  status: 'ACTIVE',
  collector_id: null,
  collector_name: null,
  portal_enabled: false,
  portal_is_temp_password: false,
  portal_failed_attempts: 0,
  portal_locked_at: null,
  created_at: '2024-01-15T00:00:00Z',
  updated_at: '2024-01-15T00:00:00Z',
  delinquency: 'sin mora',
};

// The admin list filters on the client: these two must hide when the search
// ("ana") and the risk filter ("sin mora") are restored.
const OVERDUE_ANA = {
  ...CUSTOMER,
  id: 'cust-002',
  full_name: 'Ana Torres',
  dni: '22333444',
  delinquency: 'con mora',
};
const OTHER = { ...CUSTOMER, id: 'cust-003', full_name: 'Bruno Díaz', dni: '33444555' };

const VIEWPORTS: Array<[string, number, number]> = [
  ['desktop', 1280, 720],
  ['mobile', 375, 667],
];

/** Stubs the list, the detail and what the detail loads. */
function stubApi(): void {
  cy.intercept('GET', /\/api\/customers(\?.*)?$/, {
    statusCode: 200,
    body: { ok: true, data: [CUSTOMER, OVERDUE_ANA, OTHER] },
  }).as('customersList');
  cy.intercept('GET', /\/api\/customers\/cust-001$/, {
    statusCode: 200,
    body: { ok: true, data: CUSTOMER },
  }).as('customerDetail');
  cy.intercept('GET', /\/api\/credits/, { statusCode: 200, body: { ok: true, data: [] } });
  cy.intercept('GET', '**/api/users*', { statusCode: 200, body: { ok: true, data: [] } });
  // Against a live backend the mock token gets a 401 here and the session ends.
  cy.intercept('GET', '**/api/notifications/unread-count', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
}

VIEWPORTS.forEach(([label, width, height]) => {
  const mobile = width < 768;
  /** The admin row of a client, by DNI, on the current layout. */
  const adminRow = (dni: string) =>
    cy.get(`[data-cy="${mobile ? 'btn-ver-mobile-' : 'btn-ver-'}${dni}"]:visible`);

  describe(`Clients list keeps search and filters (${label})`, () => {
    beforeEach(() => {
      cy.viewport(width, height);
      stubApi();
    });

    it('admin: search, open a client and come back → the search is still there', () => {
      cy.loginAs('ADMIN', '/admin/clients');
      cy.wait('@customersList');

      cy.get('[data-cy="input-buscar-cliente"]').type('ana');
      cy.location('search').should('contain', 'q=ana');
      adminRow('33444555').should('not.exist');

      adminRow('12345678').first().click();
      cy.wait('@customerDetail');
      cy.get('[data-cy="seller-client-detail-back-action"]').click();

      cy.location('pathname').should('eq', '/admin/clients');
      cy.location('search').should('contain', 'q=ana');
      cy.get('[data-cy="input-buscar-cliente"]').should('have.value', 'ana');
      adminRow('12345678').should('exist');
      adminRow('33444555').should('not.exist');

      // Forward to the detail and back again: the search is still applied.
      cy.go('forward');
      cy.location('pathname').should('eq', '/admin/clients/cust-001');
      cy.go('back');
      cy.location('search').should('contain', 'q=ana');
      adminRow('33444555').should('not.exist');
    });

    it('admin: the risk filter in the URL is restored', () => {
      cy.loginAs('ADMIN', '/admin/clients?q=ana&risk=sin%20mora');
      cy.wait('@customersList');

      cy.get('[data-cy="input-buscar-cliente"]').should('have.value', 'ana');
      cy.get('[data-cy="dropdown-filtro-clientes"]').should('contain.text', 'Sin mora');
      // Restored search and risk really filter: only the Ana without overdue stays.
      adminRow('12345678').should('exist');
      adminRow('22333444').should('not.exist');
      adminRow('33444555').should('not.exist');
    });

    it('seller: search, open a client and come back with the browser → search and status stay', () => {
      cy.loginAs('SELLER', '/seller/clients?status=ACTIVE');
      cy.wait('@customersList');

      cy.get('[data-cy="seller-clients-search-input"]').type('ana');
      cy.wait('@customersList').its('request.url').should('contain', 'search=ana');
      cy.location('search').should('contain', 'q=ana').and('contain', 'status=ACTIVE');

      cy.get(
        `[data-cy="${mobile ? 'seller-clients-view-detail-action-mobile' : 'seller-clients-view-detail-action'}"]:visible`,
      )
        .first()
        .click();
      cy.wait('@customerDetail');
      cy.go('back');

      cy.location('pathname').should('eq', '/seller/clients');
      cy.get('[data-cy="seller-clients-search-input"]').should('have.value', 'ana');
      cy.get('[data-cy="seller-clients-status-filter"]').should('contain.text', 'Activo');
      cy.wait('@customersList').its('request.url').should('contain', 'search=ana');
    });
  });
});
