/**
 * SUITE: Each commission shows what was sold (#202).
 *
 * Mocked API, on desktop and mobile (375x667): the seller's and the
 * seller-collector's commissions screens and the admin's liquidation dialog
 * list the products of every sale, and show as "Venta" the sale total the
 * commission was computed on.
 */

const COMMISSION = {
  id: 'com-1',
  user_id: 'u-seller',
  credit_id: 'cr-1',
  amount: 12000,
  status: 'PENDING',
  week_start: '2026-12-07',
  week_end: '2026-12-12',
  created_at: '2026-12-07T10:00:00Z',
  user_name: 'Vendedor Demo',
  user_role: 'SELLER',
  credit_type: 'SALE',
  credit_amount: 100000,
  // Base de la comisión (#206): es lo que se muestra como "Venta", no el precio de contado.
  sale_amount: 150000,
  customer_name: 'Juan Pérez',
  products: [
    { title: 'Bicicleta R29', color: 'Roja', size: null, capacity: null, quantity: 2 },
    { title: 'Celular X', color: null, size: null, capacity: '128 GB', quantity: 1 },
  ],
};

const EXPECTED = 'Bicicleta R29 Roja ×2, Celular X 128 GB';

/** The text of an element with whitespace collapsed, so template formatting does not matter. */
function normalizedText($el: JQuery<HTMLElement>): string {
  return $el.text().replace(/\s+/g, ' ').trim();
}

const VIEWPORTS: Array<[string, number, number]> = [
  ['desktop', 1280, 720],
  ['mobile', 375, 667],
];

/** Stubs the commissions endpoints and the notifications polling. */
function stubApi(): void {
  cy.intercept('GET', /\/api\/commissions(\?.*)?$/, {
    statusCode: 200,
    body: { ok: true, data: [COMMISSION] },
  }).as('commissions');
  cy.intercept('GET', '**/api/commissions/weekly-summary', {
    statusCode: 200,
    body: {
      ok: true,
      data: {
        employees: [
          {
            user_id: 'u-seller',
            full_name: 'Vendedor Demo',
            role: 'SELLER',
            commissions_total: 12000,
            earliest_week: '2026-12-07',
            latest_week: '2026-12-12',
            salary_amount: 0,
            total_net: 12000,
          },
        ],
      },
    },
  }).as('weeklySummary');
  cy.intercept('GET', '**/api/commissions/liquidations*', {
    statusCode: 200,
    body: { ok: true, data: [] },
  });
  cy.intercept('GET', '**/api/cash-sessions/active*', {
    statusCode: 200,
    body: { ok: true, data: null },
  });
  cy.intercept('GET', '**/api/users*', { statusCode: 200, body: { ok: true, data: [] } });
  // Against a live backend the mock token gets a 401 on these and the session ends.
  cy.intercept('GET', '**/api/notifications/unread-count', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
}

VIEWPORTS.forEach(([label, width, height]) => {
  describe(`Commissions show what was sold (${label})`, () => {
    beforeEach(() => {
      cy.viewport(width, height);
      stubApi();
    });

    (
      [
        ['seller', 'SELLER', '/seller/commissions', 'seller-commissions-table'],
        [
          'seller-collector',
          'SELLER_COLLECTOR',
          '/collector/commissions',
          'collector-commissions-table',
        ],
      ] as const
    ).forEach(([who, role, url, table]) => {
      it(`${who}: each commission lists the products and the sale total as "Venta"`, () => {
        cy.loginAs(role, url);
        cy.wait('@commissions');

        cy.get('[data-cy="commission-products"]:visible')
          .first()
          .should(($el) => expect(normalizedText($el)).to.eq(EXPECTED));
        cy.contains(':visible', '150.000').should('exist');
        cy.contains(':visible', '100.000').should('not.exist');
        if (width >= 768) {
          cy.get(`[data-cy="${table}"] th:visible`).then(($th) => {
            const headers = [...$th].map((th) => th.textContent?.trim());
            expect(headers).to.include('Venta');
            expect(headers).not.to.include('Crédito');
          });
        }
      });
    });

    it('admin: the liquidation dialog lists the products of each sale', () => {
      cy.loginAs('ADMIN', '/admin/commissions');
      cy.wait('@weeklySummary');

      cy.get(
        width < 768
          ? '[data-cy="admin-commissions-summary-mobile-card"]'
          : '[data-cy="admin-commissions-summary-table"]',
      )
        .first()
        .contains('button', 'Liquidar')
        .scrollIntoView()
        .click();
      cy.wait('@commissions');

      cy.get('.p-dialog:visible [data-cy="commission-products"]')
        .filter(':visible')
        .first()
        .invoke('text')
        .should('contain', EXPECTED);
    });
  });
});
