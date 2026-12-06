/**
 * SUITE: Operations list keeps the search and filters when coming back from a
 * credit's detail (#200).
 *
 * The search and filters live in the URL query params, so going back (the
 * detail's back button uses location.back) restores them. Mocked API, on
 * desktop and mobile (375x667), for the admin list and the seller list.
 */

const CREDIT = {
  id: 'cred-001',
  type: 'LOAN',
  payment_condition: null,
  total_amount: 30000,
  installments_count: 4,
  payment_frequency: 'WEEKLY',
  interest_rate: 0.2,
  effective_rate: 0.2,
  total_to_return: 36000,
  status: 'ACTIVE',
  created_at: '2026-11-01T00:00:00.000Z',
  approved_at: '2026-11-01T00:00:00.000Z',
  customer_id: 'cust-001',
  customer_name: 'Ana García',
  customer_dni: '12345678',
  created_by_id: 'seller-1',
  created_by_name: 'Vendedor Demo',
  collector_name: null,
};

// Another customer: it must hide while the search "ana" is applied.
const OTHER = {
  ...CREDIT,
  id: 'cred-002',
  customer_id: 'cust-002',
  customer_name: 'Bruno Díaz',
  customer_dni: '33444555',
};

/** Search boxes of the admin and the seller operations lists. */
const ADMIN_SEARCH = '[data-cy="operations-search-input"]';
const SELLER_SEARCH = '[data-cy="credits-list-search-input"]';

const VIEWPORTS: Array<[string, number, number]> = [
  ['desktop', 1280, 720],
  ['mobile', 375, 667],
];

/** Stubs the credit list. The detail is not stubbed: only the way back matters. */
function stubApi(): void {
  cy.intercept('GET', /\/api\/credits(\?.*)?$/, {
    statusCode: 200,
    body: { ok: true, data: [CREDIT, OTHER] },
  }).as('creditsList');
  // Against a live backend the mock token gets a 401 here and the session ends.
  cy.intercept('GET', '**/api/notifications/unread-count', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
}

VIEWPORTS.forEach(([label, width, height]) => {
  const mobile = width < 768;

  describe(`Operations list keeps search and filters (${label})`, () => {
    beforeEach(() => {
      cy.viewport(width, height);
      stubApi();
    });

    it('admin: search and filter, open a credit and come back → both are still there', () => {
      cy.loginAs('ADMIN', '/admin/operations?status=ACTIVE');
      cy.wait('@creditsList');

      cy.get(ADMIN_SEARCH).type('ana');
      cy.location('search').should('contain', 'q=ana').and('contain', 'status=ACTIVE');
      cy.contains(':visible', 'Bruno Díaz').should('not.exist');

      if (mobile) {
        cy.get('[data-cy="operations-mobile-detail-action"]').first().scrollIntoView().click();
      } else {
        cy.get('[data-cy="operations-table"] button[aria-label="Ver detalle"]').first().click();
      }
      cy.location('pathname').should('eq', '/admin/operations/cred-001');
      cy.go('back');

      cy.location('pathname').should('eq', '/admin/operations');
      cy.get(ADMIN_SEARCH).should('have.value', 'ana');
      cy.location('search').should('contain', 'status=ACTIVE');
      // The restored search really filters the rows.
      cy.contains(':visible', 'Ana García').should('exist');
      cy.contains(':visible', 'Bruno Díaz').should('not.exist');

      // Forward to the credit and back again: the search is still applied.
      cy.go('forward');
      cy.location('pathname').should('eq', '/admin/operations/cred-001');
      cy.go('back');
      cy.location('search').should('contain', 'q=ana');
      cy.contains(':visible', 'Bruno Díaz').should('not.exist');
    });

    it('admin: clearing the search with the cross removes it from the URL', () => {
      cy.loginAs('ADMIN', '/admin/operations?q=ana');
      cy.wait('@creditsList');

      cy.get('[data-cy="operations-search-clear"]').click();

      cy.location('search').should('not.contain', 'q=');
      cy.get(ADMIN_SEARCH).should('have.value', '');
      cy.contains(':visible', 'Bruno Díaz').should('exist');
    });

    it('seller: search, open a credit and come back → the search and type stay', () => {
      cy.loginAs('SELLER', '/seller/operations?type=LOAN');
      cy.wait('@creditsList').its('request.url').should('contain', 'type=LOAN');

      cy.get(SELLER_SEARCH).type('ana');
      cy.location('search').should('contain', 'q=ana').and('contain', 'type=LOAN');
      cy.contains(':visible', 'Bruno Díaz').should('not.exist');

      if (mobile) {
        cy.get('[data-cy="credits-list-mobile-detail-action"]').first().scrollIntoView().click();
      } else {
        cy.get('[data-cy="credits-list-table"] tbody tr').first().click();
      }
      cy.location('pathname').should('eq', '/seller/operations/cred-001');
      cy.go('back');

      cy.location('pathname').should('eq', '/seller/operations');
      cy.location('search').should('contain', 'q=ana').and('contain', 'type=LOAN');
      cy.get(SELLER_SEARCH).should('have.value', 'ana');
      cy.wait('@creditsList').its('request.url').should('contain', 'type=LOAN');
      cy.contains(':visible', 'Ana García').should('exist');
      cy.contains(':visible', 'Bruno Díaz').should('not.exist');
    });
  });
});
