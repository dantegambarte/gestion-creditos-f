/**
 * back #182 / #190 — Reportes > Cajas: "Cobros" no incluye los ingresos manuales
 * ni los enganches.
 *
 * El resumen de la caja trae `collections` (solo cobros de cuotas, como
 * "Cobros" en Movimientos de caja) y, aparte, `down_payments` (enganches, back
 * #190), `manual_incomes` (ingresos manuales) y `fundings` (fondeo desde Caja
 * General, front #180). El detalle de la jornada y el diálogo "Ver cierre"
 * (que arma los totales desde el closure_snapshot) los muestran en tarjetas
 * separadas.
 */

const BUSINESS_DAY = {
  id: 'bd-182',
  business_date: '2026-11-30',
  branch_id: 'branch-hq',
  branch_name: 'Casa central',
  status: 'CLOSED',
  opened_at: '2026-11-30T12:00:00.000Z',
};

const SESSION = {
  id: 'cs-182',
  business_day_id: BUSINESS_DAY.id,
  owner_user_id: 'admin-001',
  owner_name: 'QA Admin',
  opened_at: '2026-11-30T12:00:00.000Z',
  opened_by: 'admin-001',
  opening_amount: 0,
  status: 'CLOSED',
  closed_at: '2026-11-30T22:00:00.000Z',
  closure_total_difference: 0,
  closure_difference_status: 'EXACT',
  summary: {
    collections: 5500,
    down_payments: 700,
    manual_incomes: 800,
    fundings: 40000,
    expenses: 1200,
    loans: 30000,
    drops: 0,
    difference: 0,
  },
};

const CLOSURE_SNAPSHOT = {
  opening: { cash: 0, transfer: 0 },
  collections: {
    payments: { cash: 4000, transfer: 1500 },
    down_payments: { cash: 700, transfer: 0 },
    manual_incomes: { cash: 0, transfer: 800 },
    fundings: { cash: 40000, transfer: 0 },
  },
  outflows: {
    expenses: { cash: 1200, transfer: 0 },
    commissions: { cash: 0, transfer: 0 },
    loans: { cash: 30000, transfer: 0 },
  },
  conversions: { cash_delta: 0, transfer_delta: 0 },
  drops: { cash: 0, transfer: 0, items: [] },
  expected: { cash: 13500, transfer: 2300 },
};

const interceptReport = (): void => {
  cy.intercept('GET', '**/api/business-days?*', { ok: true, data: [BUSINESS_DAY] }).as('days');
  cy.intercept('GET', `**/api/business-days/${BUSINESS_DAY.id}`, {
    ok: true,
    data: {
      ...BUSINESS_DAY,
      session_counts: { total_count: 1, open_count: 0, pending_count: 0, closed_count: 1 },
      sessions: [SESSION],
    },
  }).as('day');
  cy.intercept('GET', '**/api/cash-sessions?*', { ok: true, data: [SESSION] }).as('sessions');
  cy.intercept('GET', `**/api/cash-sessions/${SESSION.id}`, {
    ok: true,
    data: { ...SESSION, closure_snapshot: CLOSURE_SNAPSHOT, closure_details: [], drops: [] },
  }).as('sessionDetail');
};

/**
 * Importe que muestra una tarjeta de totales, como número (lee el `p.font-mono`).
 * @param selector - selector de la tarjeta
 */
const amountOf = (selector: string): Cypress.Chainable<number> =>
  cy
    .get(`${selector} p.font-mono`)
    .invoke('text')
    .then((text) =>
      Number(
        String(text)
          .replace(/[^\d,-]/g, '')
          .replace(',', '.'),
      ),
    );

const viewports: Array<[string, number, number]> = [
  ['desktop', 1280, 720],
  ['mobile', 375, 667],
];

describe('Reportes > Cajas — cobros, enganches e ingresos por separado (back #182, #190)', () => {
  viewports.forEach(([name, width, height]) => {
    it(`muestra Enganches e Ingresos aparte de Cobros (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);
      interceptReport();
      cy.loginAs('ADMIN', '/admin/reports');
      cy.get('[data-cy="admin-reports-tabs"]')
        .contains('button', /^\s*Cajas\s*$/)
        .scrollIntoView()
        .click();
      cy.wait('@days');

      cy.get(
        width < 768
          ? '[data-cy="admin-cash-sessions-report-mobile-card"]'
          : '[data-cy="admin-cash-sessions-report-table"] tr',
      )
        .contains('button', 'Ver detalle')
        .click();
      cy.wait(['@day', '@sessions']);

      cy.get('[data-cy="cash-session-summary-collections"]')
        .scrollIntoView()
        .should('contain.text', 'Cobros')
        .and('contain.text', '5.500')
        .and('not.contain.text', '46.300');
      cy.get('[data-cy="cash-session-summary-down-payments"]').should('contain.text', 'Enganches');
      amountOf('[data-cy="cash-session-summary-down-payments"]').should('eq', 700);
      cy.get('[data-cy="cash-session-summary-manual-incomes"]').should('contain.text', 'Ingresos');
      amountOf('[data-cy="cash-session-summary-manual-incomes"]').should('eq', 800);
      cy.get('[data-cy="cash-session-summary-fundings"]').should('contain.text', 'Fondeos');
      amountOf('[data-cy="cash-session-summary-fundings"]').should('eq', 40000);
      cy.get('[data-cy="cash-session-summary-expenses"]').should('contain.text', '1.200');
      cy.get('[data-cy="cash-session-summary-difference"] p.font-mono')
        .invoke('text')
        .should('match', /^\s*\$\s*0(,00)?\s*$/);

      // Diálogo "Ver cierre": mismos totales, calculados desde el snapshot.
      cy.contains('button', 'Ver cierre').scrollIntoView().click();
      cy.wait('@sessionDetail');
      // Cobros del snapshot: solo payments (4000 + 1500), sin el enganche de 700.
      amountOf('[data-cy="cash-session-detail-collections"]').should('eq', 5500);
      cy.get('[data-cy="cash-session-detail-down-payments"]').should('contain.text', 'Enganches');
      amountOf('[data-cy="cash-session-detail-down-payments"]').should('eq', 700);
      cy.get('[data-cy="cash-session-detail-manual-incomes"]').should('contain.text', 'Ingresos');
      amountOf('[data-cy="cash-session-detail-manual-incomes"]').should('eq', 800);
      cy.get('[data-cy="cash-session-detail-fundings"]').should('contain.text', 'Fondeos');
      amountOf('[data-cy="cash-session-detail-fundings"]').should('eq', 40000);

      cy.window().then((win) => {
        expect(win.document.documentElement.scrollWidth).to.be.lte(win.innerWidth);
      });
    });
  });
});
