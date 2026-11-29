// #135 — El desembolso de un préstamo (LOAN) aprobado se ve como egreso en la
// caja del día y en el reporte de movimientos de caja, con link al crédito.

const cases: Array<{ name: string; width: number; height: number }> = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile', width: 375, height: 667 },
];

type LoanSetup = { creditId: string; customerName: string; sessionId: string; businessDayId: string };

/**
 * Crea un cliente y un LOAN, lo aprueba (desembolso desde la caja activa) y
 * devuelve los ids necesarios para ubicar el movimiento.
 */
const approveLoanInActiveSession = (): Cypress.Chainable<LoanSetup> => {
  const stamp = String(Date.now()).slice(-7);
  const customerName = `Prestamo Caja QA ${stamp}`;
  cy.apiEnsureCashSessionOpen();
  return cy
    .apiCreateCustomer({
      full_name: customerName,
      dni: `6${stamp}6`,
      address: `Calle Caja ${stamp}`,
      phone: `388${stamp}`,
    })
    .then((customer) =>
      cy.getAuthToken('ADMIN').then((token) =>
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
          .then((createRes) => {
            expect(createRes.status, 'alta de préstamo').to.eq(201);
            const creditId = String(createRes.body?.data?.id);
            return cy.apiApproveCredit(creditId).then(() =>
              cy.apiRequest('GET', '/cash-sessions/active', null, token).then((sessionRes) => {
                const session = sessionRes.body?.data ?? {};
                return {
                  creditId,
                  customerName,
                  sessionId: String(session.id),
                  businessDayId: String(session.business_day_id),
                };
              }),
            );
          }),
      ),
    );
};

describe('Egreso de préstamo en caja (real)', () => {
  cases.forEach(({ name, width, height }) => {
    it(`muestra el desembolso en la caja del día y en el reporte (${name})`, () => {
      cy.viewport(width, height);
      approveLoanInActiveSession().then(({ creditId, customerName, sessionId, businessDayId }) => {
        cy.intercept('GET', '**/api/cash-register/sessions/*/movements').as('getMovements');
        cy.loginReal('ADMIN', '/admin/cash-register');
        cy.wait('@getMovements').then((i) => {
          const rows = (i.response?.body?.data ?? i.response?.body ?? []) as Array<Record<string, unknown>>;
          const loan = rows.find((r) => r['credit_id'] === creditId || r['id'] === creditId);
          expect(loan, `movimiento del préstamo en ${JSON.stringify(rows.slice(0, 3))}`).to.exist;
        });

        cy.contains('button', 'Ver todos los movimientos').scrollIntoView().click();
        cy.get('[data-cy="cash-movements-dialog"]')
          .contains('p:visible', new RegExp(`Desembolso préstamo · ${customerName}`, 'i'), { timeout: 15000 })
          .scrollIntoView()
          .should('be.visible')
          .find('[data-cy="movement-credit-link"]')
          .click();
        cy.location('pathname').should('eq', `/admin/operations/${creditId}`);

        cy.visit(
          `/admin/reports?tab=cashMovements&businessDayId=${businessDayId}&cashSessionId=${sessionId}`,
        );
        cy.get('[data-cy="cash-movements-total-loans"]', { timeout: 20000 }).scrollIntoView().should('be.visible');
        cy.contains(':visible', new RegExp(`Desembolso préstamo · ${customerName}`, 'i'), { timeout: 15000 })
          .scrollIntoView()
          .should('be.visible');
        cy.contains(':visible', 'Préstamo').should('exist');
      });
    });
  });
});
