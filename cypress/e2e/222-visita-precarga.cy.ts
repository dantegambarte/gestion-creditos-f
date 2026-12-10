/**
 * #222 — "Programar visita" con pre-carga pendiente, en desktop (1280x900) y
 * mobile (375x667). Una cuota cuyas pre-cargas cubren todo el saldo no ofrece la
 * visita en la tabla, en la card ni en el detalle de la cuota. Con una pre-carga
 * parcial la cuota sigue debiendo y sí la ofrece.
 */

const CREDIT_ID = 'cred-222';

/**
 * Fecha local en formato YYYY-MM-DD, corrida N días.
 * @param days - días desde hoy
 */
function isoFromToday(days = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const rawInstallment = (n: number, due: string, pending: number) => ({
  id: `inst-222-${n}`,
  installment_number: n,
  due_date: due,
  original_due_date: null,
  amount_due: 10000,
  amount_paid: 0,
  penalty_amount: 0,
  status: 'OVERDUE',
  paid_at: null,
  generation_type: null,
  paid_method: null,
  paid_by_name: null,
  next_visit_date: null,
  next_visit_scheduled_by_name: null,
  pending_precarga_amount: pending,
});

const CREDIT = {
  id: CREDIT_ID,
  type: 'LOAN',
  payment_condition: null,
  total_amount: 20000,
  installments_count: 2,
  payment_frequency: 'WEEKLY',
  interest_rate: 10,
  status: 'ACTIVE',
  created_at: '2026-11-01T00:00:00Z',
  approved_at: '2026-11-01T00:00:00Z',
  customer_id: 'cust-222',
  customer_name: 'Cliente Pre-carga',
  customer_dni: '40222222',
  created_by_id: null,
  created_by_name: null,
  rejection_reason: null,
  notes: null,
  approved_by: 'Admin',
  customer_phone: null,
  units: [],
  installments: [
    // Cuota 1: pre-carga por todo el saldo. Cuota 2: pre-carga parcial.
    rawInstallment(1, isoFromToday(-14), 10000),
    rawInstallment(2, isoFromToday(-7), 3000),
  ],
  down_payment: 0,
  financed_amount: 20000,
  down_payment_method: null,
  down_payment_transfer_reference: null,
  settled_at: null,
  settlement_amount: null,
  settlement_type: null,
};

const VIEWPORTS = [
  { name: 'Desktop', width: 1280, height: 900 },
  { name: 'Mobile', width: 375, height: 667 },
] as const;

VIEWPORTS.forEach((vp) => {
  describe(`#222 Visita con pre-carga pendiente — ${vp.name}`, () => {
    const isMobile = vp.width < 768;
    /** Fila de la tabla (desktop) o card (mobile) de la cuota N (1-based). */
    const item = (n: number) =>
      cy
        .get(
          isMobile
            ? '[data-cy="credit-schedule-mobile-card"]'
            : '[data-cy="credit-schedule-table"] tbody tr',
        )
        .eq(n - 1);
    const detailButton = '[data-cy="installment-detail-schedule-visit"]';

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

    it('pre-carga por todo el saldo: sin "Programar visita" en la lista ni en el detalle', () => {
      item(1).scrollIntoView().find('[data-cy="installment-schedule-visit"]').should('not.exist');
      item(1).click();
      cy.get(detailButton).should('not.exist');
    });

    it('pre-carga parcial: ofrece "Programar visita" en la lista y en el detalle', () => {
      item(2).scrollIntoView().find('[data-cy="installment-schedule-visit"]').should('exist');
      item(2).click();
      cy.get(detailButton).scrollIntoView().should('be.visible');
    });
  });
});
