/**
 * #215 / PR #216 — Loan disbursement split (cash / transfer / mixed) in the new-operation wizard.
 * Stress coverage for the mixed amounts: no total, select-on-focus, alternating edits,
 * overflow, total changes and method switches. Desktop and mobile (375x667).
 */

const CUSTOMER = {
  id: 'customer-216',
  full_name: 'Cliente Entrega Mixta',
  dni: '40216216',
  phone: '1133334444',
  email: 'entrega-216@finflow.test',
  status: 'ACTIVE',
  active_credits: 0,
  active_credits_count: 0,
  activeCredits: 0,
  delinquency: 'sin mora',
  payment_capacity: 0,
  paymentCapacity: 0,
  address: 'Calle 216',
  collector_id: null,
  collector_name: null,
  collectorName: null,
  portal_enabled: false,
  created_at: '2026-01-01T00:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const VIEWPORTS = [
  { name: 'Desktop', width: 1280, height: 900, next: '[data-cy="btn-siguiente"]' },
  { name: 'Mobile', width: 375, height: 667, next: '[data-cy="btn-siguiente-mobile"]' },
] as const;

const cashInput = () => cy.get('[data-cy="loan-disbursement-cash"] input');
const transferInput = () => cy.get('[data-cy="loan-disbursement-transfer"] input');
const balance = () => cy.get('[data-cy="loan-disbursement-balance"]');
const totalInput = () => cy.get('app-step-products p-inputNumber input').first();

/** Parses an es-AR currency string like "$ 12.000" into 12000. */
function toNumber(text: string): number {
  const digits = text.replace(/[^\d,]/g, '').replace(',', '.');
  return digits === '' ? 0 : Number(digits);
}

/** Asserts the two mixed inputs show the given amounts. */
function expectAmounts(cash: number, transfer: number): void {
  cashInput().should(($i) => expect(toNumber(String($i.val()))).to.eq(cash));
  transferInput().should(($i) => expect(toNumber(String($i.val()))).to.eq(transfer));
}

/** Clicks an amount input and types, like a user would (no programmatic clear). */
function typeInto(input: () => Cypress.Chainable<JQuery<HTMLElement>>, value: string): void {
  input().click();
  cy.focused().type(value);
  cy.focused().blur();
}

/** Opens the wizard as SELLER, picks LOAN and the customer, and lands on the amount step. */
function reachLoanStep(next: string): void {
  cy.intercept('GET', '**/api/customers*', { ok: true, data: [CUSTOMER] }).as('customers');
  cy.loginAs('SELLER', '/seller/operations/new');
  cy.wait('@customers');
  cy.get('[data-cy="btn-type-loan"]').click();
  cy.contains('[data-cy^="client-card-"]', CUSTOMER.full_name).scrollIntoView().click();
  cy.get(next).filter(':visible').first().click();
  cy.get('[data-cy="loan-disbursement"]').should('be.visible');
}

function setTotal(value: number): void {
  totalInput().clear().type(String(value)).blur();
}

function chooseMethod(label: 'Efectivo' | 'Transferencia' | 'Mixto'): void {
  cy.contains('[data-cy="loan-disbursement-method"] .p-button', label).click();
}

VIEWPORTS.forEach((vp) => {
  describe(`#216 Entrega del préstamo en mixto — ${vp.name}`, () => {
    beforeEach(() => {
      cy.viewport(vp.width, vp.height);
      reachLoanStep(vp.next);
    });

    it('los tres medios entran en una fila y solo el elegido queda resaltado', () => {
      cy.get('[data-cy="loan-disbursement-method"] .p-button').then(($buttons) => {
        const tops = [...$buttons].map((b) => Math.round(b.getBoundingClientRect().top));
        expect(new Set(tops).size, 'one row').to.eq(1);
        [...$buttons].forEach((b) => expect(b.scrollWidth).to.be.lte(b.clientWidth + 1));
      });
      cy.get('[data-cy="loan-disbursement-method"] .p-highlight').should('have.length', 1);
      chooseMethod('Mixto');
      cy.get('[data-cy="loan-disbursement-method"] .p-highlight')
        .should('have.length', 1)
        .and('contain.text', 'Mixto');
    });

    it('sin monto total los montos quedan deshabilitados hasta cargarlo', () => {
      chooseMethod('Mixto');
      cashInput().should('be.disabled');
      transferInput().should('be.disabled');
      balance().should('contain.text', 'Cargá el monto total');
      expectAmounts(0, 0);

      setTotal(50000);
      cashInput().should('not.be.disabled');
      transferInput().should('not.be.disabled');
      expectAmounts(0, 0);
      balance().should('contain.text', 'Faltan');
      cy.get(vp.next).filter(':visible').first().find('button').should('be.disabled');
    });

    it('al entrar a un monto lo que se escribe lo reemplaza y el otro se completa', () => {
      setTotal(50000);
      chooseMethod('Mixto');
      expectAmounts(0, 0);

      typeInto(cashInput, '12000');
      expectAmounts(12000, 38000);

      // Before the fix the cursor went to the end and this became 380.005.
      typeInto(transferInput, '5000');
      expectAmounts(45000, 5000);

      typeInto(cashInput, '20000');
      expectAmounts(20000, 30000);
      balance().should('contain.text', 'Suma el total');
    });

    it('alternar muchas veces entre los dos montos siempre suma el total', () => {
      const total = 100000;
      setTotal(total);
      chooseMethod('Mixto');
      const steps: Array<['cash' | 'transfer', number]> = [
        ['cash', 1],
        ['transfer', 99999],
        ['cash', 33333],
        ['transfer', 50000],
        ['cash', 0],
        ['transfer', 0],
        ['cash', 100000],
        ['transfer', 12345],
        ['cash', 87654],
        ['transfer', 7],
      ];
      steps.forEach(([field, value]) => {
        typeInto(field === 'cash' ? cashInput : transferInput, String(value));
        const cash = field === 'cash' ? value : total - value;
        expectAmounts(cash, total - cash);
        // A zero part is not mixed: it asks for both amounts instead of accepting it.
        const onePart = cash === 0 || cash === total;
        balance().should(
          'contain.text',
          onePart ? 'Para mixto cargá efectivo y transferencia' : 'Suma el total',
        );
        cy.get(vp.next)
          .filter(':visible')
          .first()
          .find('button')
          .should(onePart ? 'be.disabled' : 'not.be.disabled');
      });
    });

    it('si un monto supera el total el otro queda en 0, avisa que sobra y no deja seguir', () => {
      setTotal(50000);
      chooseMethod('Mixto');
      typeInto(cashInput, '80000');
      expectAmounts(80000, 0);
      balance().should('contain.text', 'Sobran');
      cy.get(vp.next).filter(':visible').first().find('button').should('be.disabled');

      typeInto(cashInput, '30000');
      expectAmounts(30000, 20000);
      cy.get(vp.next).filter(':visible').first().find('button').should('not.be.disabled');
    });

    it('vaciar un monto deja todo en el otro', () => {
      setTotal(50000);
      chooseMethod('Mixto');
      typeInto(cashInput, '12000');
      cashInput().click();
      cy.focused().type('{backspace}');
      cy.focused().blur();
      expectAmounts(0, 50000);
      balance().should('contain.text', 'Para mixto cargá efectivo y transferencia');
      cy.get(vp.next).filter(':visible').first().find('button').should('be.disabled');
    });

    it('si cambia el total conserva el efectivo, aunque se escriba tecla por tecla', () => {
      setTotal(50000);
      chooseMethod('Mixto');
      typeInto(cashInput, '12000');
      expectAmounts(12000, 38000);

      setTotal(70000);
      expectAmounts(12000, 58000);

      setTotal(8000);
      expectAmounts(12000, 0);
      balance().should('contain.text', 'Sobran');
    });

    it('cambiar de medio y volver a mixto recupera el reparto anterior', () => {
      setTotal(50000);
      chooseMethod('Mixto');
      typeInto(transferInput, '20000');
      expectAmounts(30000, 20000);

      chooseMethod('Transferencia');
      cy.get('[data-cy="loan-disbursement-cash"]').should('not.exist');
      cy.get('[data-cy="loan-disbursement-reference"]').should('be.visible');

      chooseMethod('Efectivo');
      cy.get('[data-cy="loan-disbursement-reference"]').should('not.exist');

      chooseMethod('Mixto');
      expectAmounts(30000, 20000);
      balance().should('contain.text', 'Suma el total');
      cy.get(vp.next).filter(':visible').first().find('button').should('not.be.disabled');
    });

    it('si cambia el total fuera de mixto, volver a mixto arranca con los montos vacíos', () => {
      setTotal(50000);
      chooseMethod('Mixto');
      typeInto(transferInput, '20000');
      expectAmounts(30000, 20000);

      chooseMethod('Efectivo');
      setTotal(60000);

      chooseMethod('Mixto');
      expectAmounts(0, 0);
      balance().should('contain.text', 'Faltan');
    });
  });
});
