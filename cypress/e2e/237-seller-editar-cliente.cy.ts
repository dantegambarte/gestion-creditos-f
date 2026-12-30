/**
 * SUITE: Seller and mixed roles edit a customer from the detail page (#237).
 *
 * Mocked API, on desktop and mobile (375x667). Fake data only.
 */

const CUSTOMER = {
  id: 'cust-001',
  full_name: 'Cliente Prueba',
  dni: '12345678',
  phone: '3810000000',
  email: 'cliente@example.com',
  address: 'Calle Falsa 123',
  status: 'ACTIVE',
  collector_id: 'col-1',
  collector_name: 'Cobrador Uno',
  portal_enabled: true,
  portal_is_temp_password: false,
  portal_failed_attempts: 0,
  portal_locked_at: null,
  created_at: '2024-01-15T00:00:00Z',
  updated_at: '2024-01-15T00:00:00Z',
};

const COLLECTOR = {
  id: 'col-1',
  full_name: 'Cobrador Uno',
  dni: '11111111',
  role: 'COLLECTOR',
  status: 'ACTIVE',
};

const VIEWPORTS: Array<[string, number, number]> = [
  ['desktop', 1280, 720],
  ['mobile', 375, 667],
];

/** Stubs a stateful detail: the PUT answers without collector, portal or creation date. */
function stubApi(): void {
  let stored = { ...CUSTOMER };
  cy.intercept('GET', /\/api\/customers\/cust-001$/, (req) => {
    req.reply({ statusCode: 200, body: { ok: true, data: stored } });
  }).as('customerDetail');
  cy.intercept('PUT', /\/api\/customers\/cust-001$/, (req) => {
    stored = { ...stored, ...req.body };
    const partial: Partial<typeof CUSTOMER> = { ...stored };
    delete partial.collector_id;
    delete partial.collector_name;
    delete partial.portal_enabled;
    delete partial.created_at;
    req.reply({ statusCode: 200, body: { ok: true, data: partial } });
  }).as('updateCustomer');
  cy.intercept('GET', /\/api\/credits/, { statusCode: 200, body: { ok: true, data: [] } });
  cy.intercept('GET', '**/api/users*', {
    statusCode: 200,
    body: { ok: true, data: [COLLECTOR] },
  }).as('users');
  // Against a live backend the mock token gets a 401 here and the session ends.
  cy.intercept('GET', '**/api/notifications/unread-count', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
}

/** Opens the edit form from the read-only view. */
function openEdit(): void {
  cy.get('[data-cy="seller-client-detail-edit-action"] button').should('be.enabled').click();
  cy.get('[data-cy="seller-client-detail-edit-form"]').should('exist');
}

/** Replaces the value of a form field. */
function fill(selector: string, value: string): void {
  cy.get(selector).scrollIntoView().clear().type(value);
}

/** Submits the edit form. */
function save(): void {
  cy.get('[data-cy="seller-client-detail-save-action"] button').scrollIntoView().click();
}

VIEWPORTS.forEach(([label, width, height]) => {
  describe(`Edit customer by role (${label}, #237)`, () => {
    beforeEach(() => {
      cy.viewport(width, height);
      stubApi();
    });

    it('seller: edits and saves without collector field, users call or assigned collector', () => {
      cy.loginAs('SELLER', '/seller/clients/cust-001');
      cy.wait('@customerDetail');
      openEdit();
      cy.get('#editCollector').should('not.exist');
      cy.screenshot(`237-seller-edit-${label}-top`, { capture: 'viewport' });

      cy.get('[data-cy="seller-client-detail-edit-dni-input"]').clear().type('87654321');
      cy.contains('portal habilitado').should('be.visible');
      fill('[data-cy="seller-client-detail-edit-fullname-input"]', 'Cliente Editado');
      cy.get('[data-cy="seller-client-detail-save-action"]').scrollIntoView();
      cy.screenshot(`237-seller-edit-${label}-bottom`, { capture: 'viewport' });
      save();

      cy.wait('@updateCustomer').its('request.body').should((body) => {
        expect(body).to.include({
          full_name: 'Cliente Editado',
          dni: '87654321',
          address: 'Calle Falsa 123',
          phone: '3810000000',
        });
        expect(body).not.to.have.property('assigned_collector_id');
      });
      cy.wait('@customerDetail');
      cy.contains('h2', 'Cliente Editado').should('exist');
      cy.contains('Cobrador Uno').should('exist');
      cy.get('[data-cy="seller-client-detail-status-action"]').should('not.exist');
      cy.get('@users.all').should('have.length', 0);
    });

    it('seller-collector: sees and edits the address', () => {
      cy.loginAs('SELLER_COLLECTOR', '/seller/clients/cust-001');
      cy.wait('@customerDetail');
      cy.contains('Calle Falsa 123').should('exist');
      openEdit();
      cy.get('#editAddress').should('have.value', 'Calle Falsa 123');
      fill('#editAddress', 'Calle Nueva 456');
      save();

      cy.wait('@updateCustomer').its('request.body').should((body) => {
        expect(body.address).to.eq('Calle Nueva 456');
        expect(body).not.to.have.property('assigned_collector_id');
      });
      cy.wait('@customerDetail');
      cy.contains('Calle Nueva 456').should('exist');
    });

    it('collector: has no Edit button', () => {
      cy.loginAs('COLLECTOR', '/seller/clients/cust-001');
      cy.wait('@customerDetail');
      cy.contains('h2', 'Cliente Prueba').should('exist');
      cy.get('[data-cy="seller-client-detail-edit-action"]').should('not.exist');
    });

    it('admin: two consecutive edits keep the collector', () => {
      cy.loginAs('ADMIN', '/seller/clients/cust-001');
      cy.wait('@customerDetail');

      ['Primera Edicion', 'Segunda Edicion'].forEach((name) => {
        openEdit();
        cy.get('#editCollector').should('exist');
        cy.contains('p-dropdown', 'Cobrador Uno').should('exist');
        fill('[data-cy="seller-client-detail-edit-fullname-input"]', name);
        save();
        cy.wait('@updateCustomer')
          .its('request.body.assigned_collector_id')
          .should('eq', 'col-1');
        cy.wait('@customerDetail');
        cy.contains('h2', name).should('exist');
        cy.contains('Cobrador Uno').should('exist');
      });
    });
  });
});
