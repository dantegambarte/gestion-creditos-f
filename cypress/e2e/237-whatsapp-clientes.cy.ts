/**
 * SUITE: WhatsApp button in the client lists (#237).
 *
 * The seller list gets the button (desktop table and mobile card) and both lists
 * open wa.me with the normalized Argentine number. Mocked API, desktop and
 * mobile (375x667).
 */

const WITH_PHONE = {
  id: 'cust-001',
  full_name: 'Ana García',
  dni: '12345678',
  phone: '381 000-0000',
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
const WITHOUT_PHONE = {
  ...WITH_PHONE,
  id: 'cust-002',
  full_name: 'Bruno Díaz',
  dni: '22333444',
  phone: null,
};

const WHATSAPP_URL = 'https://wa.me/5493810000000?text=Hola%20Ana%20Garc%C3%ADa!%20';

const VIEWPORTS: Array<[string, number, number]> = [
  ['desktop', 1280, 720],
  ['mobile', 375, 667],
];

/** Stubs what both lists load. */
function stubApi(): void {
  cy.intercept('GET', /\/api\/customers(\?.*)?$/, {
    statusCode: 200,
    body: { ok: true, data: [WITH_PHONE, WITHOUT_PHONE] },
  }).as('customersList');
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
  const suffix = mobile ? '-mobile' : '';
  /** The table row or mobile card of a client on the current layout. */
  const sellerItem = (dni: string) => cy.contains(mobile ? 'article' : 'tr', dni);

  describe(`WhatsApp button in the client lists (${label})`, () => {
    beforeEach(() => {
      cy.viewport(width, height);
      stubApi();
    });

    it('seller: only a client with phone has the button and it opens the normalized number', () => {
      cy.loginAs('SELLER', '/seller/clients');
      cy.wait('@customersList');
      cy.window().then((win) => cy.stub(win, 'open').as('open'));

      sellerItem(WITHOUT_PHONE.dni)
        .find(`[data-cy="seller-clients-whatsapp-action${suffix}"]`)
        .should('not.exist');
      sellerItem(WITH_PHONE.dni)
        .find(`[data-cy="seller-clients-whatsapp-action${suffix}"] button`)
        .should('be.visible')
        .click();

      cy.get('@open').should(
        'have.been.calledOnceWith',
        WHATSAPP_URL,
        '_blank',
        'noopener,noreferrer',
      );
    });

    if (mobile) {
      it('seller: both card buttons fit inside the card without horizontal overflow', () => {
        cy.loginAs('SELLER', '/seller/clients');
        cy.wait('@customersList');

        sellerItem(WITH_PHONE.dni).then(($card) => {
          const card = $card[0].getBoundingClientRect();
          [
            'seller-clients-view-detail-action-mobile',
            'seller-clients-whatsapp-action-mobile',
          ].forEach((id) => {
            const button = $card.find(`[data-cy="${id}"] button`)[0].getBoundingClientRect();
            expect(button.left, id).to.be.at.least(card.left);
            expect(button.right, id).to.be.at.most(card.right);
          });
          const whatsapp = $card
            .find('[data-cy="seller-clients-whatsapp-action-mobile"] button')[0]
            .getBoundingClientRect();
          expect(whatsapp.width).to.be.at.least(48);
          expect(whatsapp.height).to.be.at.least(48);
        });
        cy.document().then((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(width);
        });
      });
    }

    it('admin: the button opens the normalized number', () => {
      cy.loginAs('ADMIN', '/admin/clients');
      cy.wait('@customersList');
      cy.window().then((win) => cy.stub(win, 'open').as('open'));

      cy.get('.p-button-whatsapp:visible').should('have.length', 1).click();

      cy.get('@open').should(
        'have.been.calledOnceWith',
        WHATSAPP_URL,
        '_blank',
        'noopener,noreferrer',
      );
    });
  });
});
