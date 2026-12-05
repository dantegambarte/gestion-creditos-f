/**
 * SUITE: Seller-collector collects an installment as a pre-load from the credit detail (#195).
 *
 * Real backend. Every test creates its own ACTIVE credit (created by the
 * seller-collector, approved by the admin) so runs never share state.
 * Covers the happy path, browser back/forward in the middle of the flow,
 * abandoning and re-entering, reloads, double submit and role guards,
 * on desktop and mobile (375x667).
 */

type Inst = { id: string; amount_due: number; installment_number: number };

interface CreditFixture {
  creditId: string;
  installments: Inst[];
}

const VIEWPORTS: Array<[string, number, number]> = [
  ['desktop', 1280, 720],
  ['mobile', 375, 667],
];

/** Width set by the running describe; cy.viewport() does not update Cypress.config. */
let currentWidth = 1280;

/**
 * Pre-load buttons of the schedule for the current layout: the table on
 * desktop, the cards on mobile (they live in an inner scroll container, so
 * Cypress' :visible is not reliable before scrolling).
 * @returns {string} selector of the pre-load buttons
 */
function preloadBtn(): string {
  return currentWidth < 768
    ? '[data-cy="credit-schedule-mobile-card"] [data-cy="installment-preload-payment"]'
    : '[data-cy="credit-schedule-table"] [data-cy="installment-preload-payment"]';
}

/**
 * Builds a DNI that does not collide between runs.
 * @returns {string} 8-digit DNI
 */
function uniqueDni(): string {
  return String(Math.floor(50_000_000 + Math.random() * 40_000_000));
}

/**
 * Creates a customer and an ACTIVE loan owned by the given role, approved by the admin.
 * @param {'SELLER_COLLECTOR' | 'SELLER'} owner - role that creates the credit
 * @returns {Cypress.Chainable<CreditFixture>} credit id and its installments
 */
function createActiveCredit(
  owner: 'SELLER_COLLECTOR' | 'SELLER' = 'SELLER_COLLECTOR',
): Cypress.Chainable<CreditFixture> {
  const dni = uniqueDni();
  return cy
    .apiCreateCustomer({
      full_name: `Precarga E2E ${dni}`,
      dni,
      address: 'Calle Falsa 123',
      phone: '1155550000',
    })
    .then((customer) =>
      cy.getAuthToken(owner).then((token) =>
        cy
          .apiRequest(
            'POST',
            '/credits',
            {
              customer_id: String(customer['id']),
              type: 'LOAN',
              total_amount: 180000,
              installments_count: 4,
              payment_frequency: 'MONTHLY',
            },
            token,
          )
          .then((res) => {
            expect(res.status, 'loan created by API').to.eq(201);
            const creditId = String(res.body?.data?.id);
            return cy.apiApproveCredit(creditId).then((approved) => {
              expect(approved['status'], 'credit ACTIVE').to.eq('ACTIVE');
              return cy.getAuthToken('ADMIN').then((admin) =>
                cy
                  .apiRequest('GET', `/installments?credit_id=${creditId}`, null, admin)
                  .then((instRes) => {
                    const installments = ((instRes.body?.data ?? []) as Inst[])
                      .map((i) => ({ ...i, amount_due: Number(i.amount_due) }))
                      .sort((a, b) => a.installment_number - b.installment_number);
                    expect(installments, 'installments generated').to.have.length(4);
                    return { creditId, installments };
                  }),
              );
            });
          }),
      ),
    );
}

/**
 * Lists every payment (any status, PENDING pre-loads included) of the given
 * installments through the real API. GET /credits/:id/payments only returns
 * APPROVED payments, so pre-loads are read per installment from GET /payments.
 * @param {Inst[]} installments - installments of the credit
 * @returns {Cypress.Chainable<Array<Record<string, unknown>>>} payments found
 */
function creditPayments(installments: Inst[]): Cypress.Chainable<Array<Record<string, unknown>>> {
  return cy.getAuthToken('ADMIN').then((token) => {
    const all: Array<Record<string, unknown>> = [];
    installments.forEach((inst) => {
      cy.apiRequest('GET', `/payments?installment_id=${inst.id}&limit=50`, null, token).then(
        (res) => {
          expect(res.status, `GET /payments?installment_id=${inst.id}`).to.eq(200);
          const data = res.body?.data;
          const rows = Array.isArray(data) ? data : (data?.items ?? data?.rows);
          expect(rows, 'payments payload is a list').to.be.an('array');
          all.push(...(rows as Array<Record<string, unknown>>));
        },
      );
    });
    return cy.wrap(all);
  });
}

/**
 * Opens the credit detail as the seller-collector and waits for it to load.
 * @param {string} creditId - credit to open
 */
function openDetail(creditId: string): void {
  cy.intercept('GET', `**/api/credits/${creditId}`).as('creditDetail');
  cy.loginReal('SELLER_COLLECTOR', `/seller/operations/${creditId}`);
  cy.wait('@creditDetail');
  cy.get('app-error-state').should('not.exist');
}

/**
 * Schedule items (table rows on desktop, cards on mobile) for the current layout.
 * @returns {string} selector of the schedule items
 */
function scheduleItem(): string {
  return currentWidth < 768
    ? '[data-cy="credit-schedule-mobile-card"]'
    : '[data-cy="credit-schedule-table"] tbody tr';
}

/**
 * Approves a pre-load as the admin through the real API.
 * @param {string} paymentId - pre-load to approve
 */
function approvePayment(paymentId: string): void {
  cy.getAuthToken('ADMIN').then((token) => {
    cy.apiRequest('PATCH', `/payments/${paymentId}/approve`, {}, token)
      .its('status')
      .should('eq', 200);
  });
}

/** Opens the pre-load dialog on the first collectable installment. */
function openPreloadDialog(): void {
  cy.get(preloadBtn(), { timeout: 15000 }).first().scrollIntoView().click();
  cy.get('.p-dialog:visible').should('contain.text', 'Registrar Cobro');
}

/**
 * Types the cash amount in the open dialog.
 * @param {number} amount - amount to type
 */
function typeCash(amount: number): void {
  cy.get('.p-dialog:visible p-inputnumber input').first().clear().type(String(amount)).blur();
}

/** Confirms the open dialog. */
function confirm(): void {
  cy.get('.p-dialog:visible').contains('button', 'Confirmar').should('be.enabled').click();
}

VIEWPORTS.forEach(([label, width, height]) => {
  describe(`Seller-collector — pre-load from credit detail (${label})`, () => {
    beforeEach(() => {
      currentWidth = width;
      cy.viewport(width, height);
      cy.apiEnsureCashSessionOpen();
    });

    it('collects a full installment: one PENDING payment, toast and reloaded detail', () => {
      createActiveCredit().then(({ creditId, installments }) => {
        const first = installments[0];
        openDetail(creditId);
        cy.intercept('POST', '**/api/payments').as('createPayment');

        openPreloadDialog();
        cy.get('.p-dialog:visible')
          .should('contain.text', 'Precarga E2E')
          .and('contain.text', 'Cuota 1 de 4');
        typeCash(first.amount_due);
        confirm();

        cy.wait('@createPayment').then(({ request, response }) => {
          expect(request.body.installment_id).to.eq(first.id);
          expect(request.body.amount_cash).to.eq(first.amount_due);
          expect(response?.statusCode).to.be.oneOf([200, 201]);
        });
        cy.get('.p-dialog:visible').should('not.exist');
        cy.get('.p-toast-message:visible').should('exist');
        cy.wait('@creditDetail');
        cy.get('app-error-state').should('not.exist');

        creditPayments(installments).then((payments) => {
          expect(payments, 'exactly one payment').to.have.length(1);
          expect(String(payments[0]['status'])).to.eq('PENDING');
        });
      });
    });

    it('back in the middle of the dialog leaves cleanly; forward re-enters and the flow still works', () => {
      createActiveCredit().then(({ creditId, installments }) => {
        openDetail(creditId);
        cy.visit('/seller/operations');
        cy.location('pathname').should('eq', '/seller/operations');
        cy.visit(`/seller/operations/${creditId}`);
        cy.wait('@creditDetail');

        openPreloadDialog();
        typeCash(installments[0].amount_due);

        cy.go('back');
        cy.location('pathname').should('eq', '/seller/operations');
        cy.get('.p-dialog:visible').should('not.exist');
        cy.get('.p-dialog-mask:visible').should('not.exist');

        cy.go('forward');
        cy.location('pathname').should('eq', `/seller/operations/${creditId}`);
        cy.wait('@creditDetail');
        cy.get('.p-dialog:visible').should('not.exist');

        cy.intercept('POST', '**/api/payments').as('createPayment');
        openPreloadDialog();
        cy.get('.p-dialog:visible p-inputnumber input').first().should('have.value', '');
        typeCash(installments[0].amount_due);
        confirm();
        cy.wait('@createPayment').its('response.statusCode').should('be.oneOf', [200, 201]);
        creditPayments(installments).then((p) => expect(p).to.have.length(1));
      });
    });

    it('back and forward several times, then reload, and fall back into the flow', () => {
      createActiveCredit().then(({ creditId, installments }) => {
        openDetail(creditId);
        cy.visit('/seller/operations');
        cy.visit(`/seller/operations/${creditId}`);
        cy.wait('@creditDetail');

        for (let i = 0; i < 3; i++) {
          cy.go('back');
          cy.location('pathname').should('eq', '/seller/operations');
          cy.go('forward');
          cy.location('pathname').should('eq', `/seller/operations/${creditId}`);
          cy.wait('@creditDetail');
          cy.get(preloadBtn(), { timeout: 15000 }).should('have.length.greaterThan', 0);
        }

        openPreloadDialog();
        cy.reload();
        cy.wait('@creditDetail');
        cy.get('.p-dialog:visible').should('not.exist');

        cy.intercept('POST', '**/api/payments').as('createPayment');
        openPreloadDialog();
        typeCash(installments[0].amount_due);
        confirm();
        cy.wait('@createPayment').its('response.statusCode').should('be.oneOf', [200, 201]);
        creditPayments(installments).then((p) => expect(p).to.have.length(1));
      });
    });

    it('cancelling and reopening does not keep the old amount nor create payments', () => {
      createActiveCredit().then(({ creditId, installments }) => {
        openDetail(creditId);
        openPreloadDialog();
        typeCash(installments[0].amount_due);
        cy.get('body').type('{esc}');
        cy.get('.p-dialog:visible').should('not.exist');

        openPreloadDialog();
        cy.get('.p-dialog:visible p-inputnumber input').first().should('have.value', '');
        cy.get('body').type('{esc}');
        cy.get('.p-dialog:visible').should('not.exist');

        creditPayments(installments).then((p) => expect(p).to.have.length(0));
      });
    });

    it('double click on Confirmar registers a single payment', () => {
      createActiveCredit().then(({ creditId, installments }) => {
        openDetail(creditId);
        cy.intercept('POST', '**/api/payments').as('createPayment');
        openPreloadDialog();
        typeCash(installments[0].amount_due);
        cy.get('.p-dialog:visible').contains('button', 'Confirmar').dblclick();
        cy.wait('@createPayment');
        cy.get('.p-dialog:visible').should('not.exist');
        // Give a hypothetical second POST time to leave before counting.
        cy.wait(1500);
        cy.get('@createPayment.all').should('have.length', 1);
        creditPayments(installments).then((p) => expect(p).to.have.length(1));
      });
    });

    it('after a pre-load, back to the list and forward again: detail loads and a second installment can be pre-loaded', () => {
      createActiveCredit().then(({ creditId, installments }) => {
        openDetail(creditId);
        cy.visit('/seller/operations');
        cy.visit(`/seller/operations/${creditId}`);
        cy.wait('@creditDetail');

        cy.intercept('POST', '**/api/payments').as('createPayment');
        openPreloadDialog();
        typeCash(installments[0].amount_due);
        confirm();
        cy.wait('@createPayment').its('response.statusCode').should('be.oneOf', [200, 201]);
        cy.wait('@creditDetail');

        cy.go('back');
        cy.location('pathname').should('eq', '/seller/operations');
        cy.go('forward');
        cy.wait('@creditDetail');
        cy.get('app-error-state').should('not.exist');
        cy.get('.p-dialog:visible').should('not.exist');

        cy.get(preloadBtn(), { timeout: 15000 }).last().scrollIntoView().click();
        cy.get('.p-dialog:visible').should('contain.text', 'Cuota 4 de 4');
        typeCash(installments[3].amount_due);
        confirm();
        cy.wait('@createPayment').its('response.statusCode').should('be.oneOf', [200, 201]);
        creditPayments(installments).then((p) => expect(p).to.have.length(2));
      });
    });

    it('marks the pre-loaded installment until the admin approves it', () => {
      createActiveCredit().then(({ creditId, installments }) => {
        openDetail(creditId);
        cy.intercept('POST', '**/api/payments').as('createPayment');

        openPreloadDialog();
        typeCash(installments[0].amount_due);
        confirm();
        cy.wait('@createPayment').its('response.statusCode').should('be.oneOf', [200, 201]);
        cy.wait('@creditDetail');

        cy.get(scheduleItem())
          .first()
          .should('have.class', 'inst-precarga')
          .find('[data-cy="installment-pending-precarga"]')
          .should('contain.text', 'Precarga');
        // Fully covered by the pre-load: it can no longer be collected.
        cy.get(scheduleItem())
          .first()
          .find('[data-cy="installment-preload-payment"]')
          .should('not.exist');
        cy.get(scheduleItem()).eq(1).should('not.have.class', 'inst-precarga');

        creditPayments(installments).then((payments) => {
          approvePayment(String(payments[0]['id']));
        });
        cy.reload();
        cy.wait('@creditDetail');
        cy.get(scheduleItem()).first().should('not.have.class', 'inst-precarga');
        cy.get('[data-cy="installment-pending-precarga"]').should('not.exist');
      });
    });

    it('a pure seller does not see the pre-load action', () => {
      createActiveCredit('SELLER').then(({ creditId }) => {
        cy.intercept('GET', `**/api/credits/${creditId}`).as('creditDetail');
        cy.loginReal('SELLER', `/seller/operations/${creditId}`);
        cy.wait('@creditDetail');
        cy.get('app-error-state').should('not.exist');
        cy.get(
          currentWidth < 768
            ? '[data-cy="credit-schedule-mobile-card"]'
            : '[data-cy="credit-schedule-table"]',
        )
          .should('have.length.greaterThan', 0)
          .first()
          .scrollIntoView()
          .should('be.visible');
        cy.get('[data-cy="installment-preload-payment"]').should('not.exist');
      });
    });
  });
});
