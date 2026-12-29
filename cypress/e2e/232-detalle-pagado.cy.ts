/**
 * #232 — Franja de contexto del detalle de operación, en desktop (1280x900) y
 * mobile (375x667): el nombre del cliente se ve más grande y, al lado de "Falta
 * pagar", el total pagado en verde (cuotas + anticipo). En desktop la franja no
 * se monta sobre las pestañas Cronograma / Cobros.
 */

const CREDIT_ID = 'cred-232';

const rawInstallment = (n: number, due: string, paid: number, status: string) => ({
  id: `inst-232-${n}`,
  installment_number: n,
  due_date: due,
  original_due_date: null,
  amount_due: 60000,
  amount_paid: paid,
  penalty_amount: 0,
  status,
  paid_at: null,
  generation_type: null,
  paid_method: null,
  paid_by_name: null,
  next_visit_date: null,
  next_visit_scheduled_by_name: null,
  pending_precarga_amount: 0,
});

/** Venta con anticipo de $ 20.000, una cuota pagada y otra parcial: pagado $ 100.000. */
const CREDIT = {
  id: CREDIT_ID,
  type: 'SALE',
  payment_condition: 'FINANCED',
  total_amount: 200000,
  installments_count: 3,
  payment_frequency: 'MONTHLY',
  interest_rate: 0,
  status: 'ACTIVE',
  created_at: '2026-10-01T00:00:00Z',
  approved_at: '2026-10-01T00:00:00Z',
  customer_id: 'cust-232',
  customer_name: 'Cliente Pagado',
  customer_dni: '40232232',
  created_by_id: 'seller-232',
  created_by_name: 'Vendedor Demo',
  rejection_reason: null,
  notes: null,
  approved_by: 'Admin',
  customer_phone: null,
  units: [],
  installments: [
    rawInstallment(1, '2026-11-01', 60000, 'PAID'),
    rawInstallment(2, '2026-12-01', 20000, 'PARTIAL'),
    rawInstallment(3, '2027-01-01', 0, 'PENDING'),
  ],
  down_payment: 20000,
  financed_amount: 180000,
  down_payment_method: 'CASH',
  down_payment_transfer_reference: null,
  settled_at: null,
  settlement_amount: null,
  settlement_type: null,
};

const VIEWPORTS = [
  { name: 'Desktop', width: 1280, height: 900 },
  { name: 'Mobile', width: 375, height: 667 },
] as const;

/** Texto de un elemento con los espacios normalizados (el ARS usa espacio duro). */
const normalized = (el: JQuery<HTMLElement>): string => el.text().replace(/\s+/g, ' ').trim();

VIEWPORTS.forEach((vp) => {
  describe(`#232 Total pagado en el detalle de operación — ${vp.name}`, () => {
    beforeEach(() => {
      cy.viewport(vp.width, vp.height);
      // Con el token simulado el back real respondería 401 en estas.
      cy.intercept('GET', '**/api/notifications/unread-count', {
        statusCode: 200,
        body: { ok: true, data: { count: 0 } },
      });
      cy.intercept('GET', '**/api/cash-sessions/active', {
        statusCode: 200,
        body: { ok: true, data: null },
      });
      cy.intercept('GET', new RegExp(`/api/credits/${CREDIT_ID}$`), {
        statusCode: 200,
        body: { ok: true, data: CREDIT },
      }).as('getCredit');
      cy.loginAs('ADMIN', `/admin/operations/${CREDIT_ID}`);
      cy.wait('@getCredit');
    });

    it('muestra el nombre del cliente en 18 px', () => {
      cy.get('[data-cy="credit-schedule-customer"]')
        .should('have.text', 'Cliente Pagado')
        .and('have.css', 'font-size', '18px');
    });

    it('muestra "Pagado" en verde al lado de "Falta pagar", con cuotas y anticipo', () => {
      // En mobile la franja queda debajo del encabezado del crédito.
      cy.get('[data-cy="credit-schedule-owed"]')
        .scrollIntoView()
        .should('be.visible')
        .then((el) => expect(normalized(el)).to.eq('Falta pagar $ 100.000'));
      cy.get('[data-cy="credit-schedule-paid"]')
        .scrollIntoView()
        .should('be.visible')
        .then((el) => expect(normalized(el)).to.eq('Pagado $ 100.000'));
    });

    if (vp.width >= 1024) {
      it('la franja de contexto no se monta sobre las pestañas', () => {
        // Sigue a las pestañas: a la derecha si entra o en la línea de abajo si no.
        cy.contains('button', 'Cobros').then((tab) => {
          const t = tab[0].getBoundingClientRect();
          cy.get('[data-cy="credit-schedule-context"]').then((ctx) => {
            const c = ctx[0].getBoundingClientRect();
            const overlaps =
              c.left < t.right && c.right > t.left && c.top < t.bottom && c.bottom > t.top;
            expect(overlaps, 'la franja se superpone con la pestaña Cobros').to.be.false;
          });
        });
      });
    }
  });
});
