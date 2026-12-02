/**
 * front #177 — Caja > Desglose del día: los préstamos cuentan en "Egresos del día"
 * y los envíos a Caja General van en fila propia.
 *
 * El back descuenta del esperado los préstamos desembolsados y los envíos; el
 * desglose tiene que mostrarlos para que apertura + cobros + ingresos manuales
 * + fondeo − egresos + conversiones − envíos dé el "Esperado en caja del día".
 * Los ingresos manuales van en fila propia, aparte de cobros y enganches (#183).
 */

const SESSION_ID = 'cs-177';

/**
 * Apertura 100.000 + cobros 3.000 + ingresos manuales 320.000 + fondeo 5.000
 * − egresos 421.200 − conversión 500 − envío 1.000 = 5.300 (fondeo: front #180).
 */
const SNAPSHOT = {
  session_id: SESSION_ID,
  status: 'OPEN',
  owner_user_id: 'admin-001',
  opened_at: '2026-11-28T13:00:00.000Z',
  opening: { cash: 100000, transfer: 0 },
  collections: {
    payments: { cash: 3000, transfer: 1500 },
    down_payments: { cash: 0, transfer: 0 },
    manual_incomes: { cash: 320000, transfer: 0 },
    fundings: { cash: 5000, transfer: 0 },
  },
  outflows: {
    expenses: { cash: 1200, transfer: 300 },
    commissions: { cash: 0, transfer: 0 },
    loans: { cash: 420000, transfer: 0 },
  },
  conversions: { cash_delta: -500, transfer_delta: 500 },
  drops: {
    cash: 1000,
    transfer: 0,
    items: [{ id: 'drop-1', amount: 1000, payment_method: 'CASH', destination: 'GENERAL_CASH' }],
  },
  expected: { cash: 5300, transfer: 1700 },
};

/** Mockea los endpoints que la pantalla de Caja consulta al cargar. */
const interceptCashRegister = (): void => {
  cy.intercept('GET', '**/api/expense-categories*', { ok: true, data: [] });
  cy.intercept('GET', '**/api/business-days/active', {
    ok: true,
    data: {
      id: 'bd-177',
      business_date: '2026-11-28',
      status: 'OPEN',
      session_counts: { total_count: 1, open_count: 1, pending_count: 0, closed_count: 0 },
    },
  }).as('activeDay');
  cy.intercept('GET', '**/api/cash-sessions/active', {
    ok: true,
    data: {
      id: SESSION_ID,
      business_day_id: 'bd-177',
      status: 'OPEN',
      opening_amount: 100000,
      opened_at: '2026-11-28T13:00:00.000Z',
      opened_by: 'admin-001',
      owner_name: 'QA Admin',
    },
  }).as('activeSession');
  cy.intercept('GET', `**/api/cash-sessions/${SESSION_ID}/snapshot`, {
    ok: true,
    data: SNAPSHOT,
  }).as('snapshot');
  cy.intercept('GET', `**/api/cash-sessions/${SESSION_ID}/movements*`, { ok: true, data: [] });
  cy.intercept('GET', '**/api/cash-accounts*', {
    ok: true,
    data: [
      {
        id: 'general-cash',
        type: 'GENERAL_CASH',
        name: 'Caja General',
        current_balance: 450000,
        status: 'ACTIVE',
      },
    ],
  });
};

/** Monto que muestra la celda, como número (admite "-$ 1.200" o "$ 1.200,00"). */
const amountOf = (text: string): number => {
  const negative = text.includes('-');
  const digits = text.replace(/[^\d,]/g, '').replace(',', '.');
  const n = Number(digits || '0');
  return negative ? -n : n;
};

/** Arma el selector de la celda de un medio de pago dentro de una fila del desglose. */
const cellOf = (rowSelector: string, cell: 'cash' | 'transfer'): string =>
  `${rowSelector} [data-cy="cash-breakdown-${cell}"]`;

/** Espera (con reintentos) a que la celda muestre el monto dado. */
const expectCell = (rowSelector: string, cell: 'cash' | 'transfer', amount: number): void => {
  cy.get(cellOf(rowSelector, cell)).should(($el) => {
    expect(amountOf($el.text()), `${rowSelector} ${cell}`).to.eq(amount);
  });
};

/** Lee el monto de la celda una vez (usar después de un expectCell que ya esperó los datos). */
const readCell = (rowSelector: string, cell: 'cash' | 'transfer'): Cypress.Chainable<number> =>
  cy.get(cellOf(rowSelector, cell)).invoke('text').then(amountOf);

const viewports: Array<[string, number, number, string]> = [
  ['desktop', 1280, 720, '[data-cy="cash-breakdown-'],
  ['mobile', 375, 667, '[data-cy="cash-breakdown-mobile-'],
];

describe('Caja — desglose del día con préstamos y envíos (front #177)', () => {
  viewports.forEach(([name, width, height, prefix]) => {
    it(`egresos incluye préstamos, envíos en fila propia y las filas cierran (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);
      interceptCashRegister();
      cy.loginAs('ADMIN', '/admin/cash-register');
      cy.wait(['@activeDay', '@activeSession', '@snapshot']);

      const row = (key: string): string => `${prefix}${key}"]`;

      cy.get(row('opening')).scrollIntoView().should('be.visible').and('contain.text', 'Apertura');
      cy.get(row('outflow')).scrollIntoView().should('be.visible').and('contain.text', 'Egresos');
      cy.get(row('drops'))
        .scrollIntoView()
        .should('be.visible')
        .and('contain.text', 'Envíos a Caja General');

      expectCell(row('outflow'), 'cash', -421200);
      expectCell(row('outflow'), 'transfer', -300);
      expectCell(row('drops'), 'cash', -1000);
      expectCell(row('opening'), 'cash', 100000);
      expectCell(row('fundings'), 'cash', 5000);
      // #183: los ingresos manuales no se mezclan con los cobros.
      cy.get(row('collections')).should('contain.text', 'Cobros y enganches');
      expectCell(row('collections'), 'cash', 3000);
      expectCell(row('collections'), 'transfer', 1500);
      cy.get(row('manual-incomes')).should('contain.text', 'Ingresos manuales');
      expectCell(row('manual-incomes'), 'cash', 320000);
      expectCell(row('manual-incomes'), 'transfer', 0);

      // Las filas firmadas suman el esperado que muestra la pantalla, por medio.
      (['cash', 'transfer'] as const).forEach((cell) => {
        const keys = [
          'opening',
          'collections',
          'manual-incomes',
          'fundings',
          'outflow',
          'conversions',
          'drops',
        ];
        let total = 0;
        keys.forEach((k) => readCell(row(k), cell).then((v) => (total += v)));
        cy.then(() => {
          readCell(row('expected'), cell).then((shown) => {
            expect(shown, `esperado ${cell}`).to.eq(SNAPSHOT.expected[cell]);
            expect(Math.round(total * 100) / 100, `filas ${cell}`).to.eq(shown);
          });
        });
      });

      cy.window().then((win) => {
        expect(win.document.documentElement.scrollWidth).to.be.lte(win.innerWidth);
      });
    });
  });
});
