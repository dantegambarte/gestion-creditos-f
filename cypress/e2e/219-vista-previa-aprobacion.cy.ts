/**
 * #219 — Vista previa antes de aprobar: el admin ve "Así quedaría el crédito" en la
 * zona del cronograma de un crédito pendiente. Endpoint stubbeado: préstamo, venta
 * financiada con enganche y cuotas adelantadas, venta de contado y el 409 del back.
 * Desktop y mobile (375x667), sin scroll horizontal.
 */

const CREDIT_ID = 'cred-219';

const PENDING_CREDIT = {
  id: CREDIT_ID,
  type: 'LOAN',
  payment_condition: null,
  total_amount: 30000,
  installments_count: 3,
  payment_frequency: 'WEEKLY',
  interest_rate: null,
  status: 'PENDING_APPROVAL',
  created_at: '2026-12-01T00:00:00Z',
  approved_at: null,
  customer_id: 'cust-219',
  customer_name: 'Cliente Vista Previa',
  customer_dni: '40219219',
  created_by_id: null,
  created_by_name: null,
  rejection_reason: null,
  notes: null,
  approved_by: null,
  customer_phone: null,
  units: [],
  installments: [],
  down_payment: 0,
  financed_amount: 30000,
  down_payment_method: null,
  down_payment_transfer_reference: null,
  settled_at: null,
  settlement_amount: null,
  settlement_type: null,
};

const LOAN_PREVIEW = {
  type: 'LOAN',
  payment_condition: null,
  payment_frequency: 'WEEKLY',
  total_amount: 30000,
  down_payment: 0,
  financed_amount: 30000,
  products: [],
  prepaid_installments: 0,
  installments_count: 3,
  installment_amount: 11000,
  total_to_return: 33000,
  schedule: [
    { installment_number: 1, due_date: '2027-03-01', amount: 11000, prepaid: false },
    { installment_number: 2, due_date: '2027-03-08', amount: 11000, prepaid: false },
    { installment_number: 3, due_date: '2027-03-15', amount: 11000, prepaid: false },
  ],
};

const SALE_PREVIEW = {
  type: 'SALE',
  payment_condition: 'FINANCED',
  payment_frequency: 'MONTHLY',
  total_amount: 100000,
  down_payment: 20000,
  financed_amount: 80000,
  products: [{ title: 'Heladera No Frost 360 litros Blanca', amount: 100000 }],
  prepaid_installments: 2,
  installments_count: 4,
  installment_amount: 30000,
  total_to_return: 120000,
  schedule: [
    { installment_number: 1, due_date: '2026-12-09', amount: 30000, prepaid: true },
    { installment_number: 2, due_date: '2026-12-09', amount: 30000, prepaid: true },
    { installment_number: 3, due_date: '2027-03-01', amount: 30000, prepaid: false },
    { installment_number: 4, due_date: '2027-04-01', amount: 30000, prepaid: false },
  ],
};

const CASH_PREVIEW = {
  ...SALE_PREVIEW,
  payment_condition: 'CASH',
  down_payment: 0,
  financed_amount: 100000,
  prepaid_installments: 0,
  installments_count: 1,
  installment_amount: 100000,
  total_to_return: 100000,
  schedule: [{ installment_number: 1, due_date: '2026-12-09', amount: 100000, prepaid: true }],
};

const APPROVED_SALE = {
  ...PENDING_CREDIT,
  type: 'SALE',
  status: 'ACTIVE',
  approved_at: '2026-12-09T15:00:00Z',
  approved_by: 'QA Admin',
  installments: [
    {
      id: 'inst-219-1',
      installment_number: 1,
      due_date: '2027-03-01',
      original_due_date: null,
      amount_due: 30000,
      amount_paid: 0,
      penalty_amount: 0,
      status: 'PENDING',
      paid_at: null,
      generation_type: null,
      paid_method: null,
      paid_by_name: null,
      next_visit_date: null,
      next_visit_scheduled_by_name: null,
      pending_precarga_amount: 0,
    },
  ],
};

const VIEWPORTS = [
  { name: 'Desktop', width: 1280, height: 900 },
  { name: 'Mobile', width: 375, height: 667 },
] as const;

const preview = () => cy.get('[data-cy="approval-preview"]');
const field = (cy_: string) => cy.get(`[data-cy="approval-preview-${cy_}"]`);
const rows = () => cy.get('[data-cy="approval-preview-row"]');

/**
 * Abre el detalle del crédito pendiente como admin con la vista previa stubbeada.
 * @param previewResponse - respuesta del endpoint (body + status)
 * @param creditType - LOAN o SALE, para el detalle
 * @param cashSession - caja activa (null = cerrada; Aprobar queda deshabilitado)
 */
function openPendingCredit(
  previewResponse: { statusCode: number; body: object },
  creditType: 'LOAN' | 'SALE' = 'LOAN',
  cashSession: object | null = null,
): void {
  cy.intercept('GET', new RegExp(`/api/credits/${CREDIT_ID}$`), {
    statusCode: 200,
    body: { ok: true, data: { ...PENDING_CREDIT, type: creditType } },
  }).as('getCredit');
  cy.intercept('GET', `**/api/credits/${CREDIT_ID}/approval-preview`, previewResponse).as(
    'getPreview',
  );
  // Contra un back levantado, el token simulado recibe 401 en estas y se cierra la sesión.
  cy.intercept('GET', '**/api/notifications/unread-count', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
  cy.intercept('GET', '**/api/cash-sessions/active', {
    statusCode: 200,
    body: { ok: true, data: cashSession },
  });
  cy.loginAs('ADMIN', `/admin/operations/${CREDIT_ID}`);
  cy.wait(['@getCredit', '@getPreview']);
  // En mobile el panel queda debajo de los datos del crédito.
  preview().scrollIntoView().should('be.visible');
}

const ok = (data: object) => ({ statusCode: 200, body: { ok: true, message: '', data } });

/** La página no se puede correr de costado. */
function expectNoHorizontalScroll(withPanel = true): void {
  cy.document().then((doc) => {
    expect(doc.documentElement.scrollWidth, 'page').to.be.lte(doc.documentElement.clientWidth);
  });
  if (!withPanel) return;
  preview().then(($p) => {
    expect($p[0].scrollWidth, 'panel').to.be.lte($p[0].clientWidth + 1);
  });
}

VIEWPORTS.forEach((vp) => {
  describe(`#219 Vista previa antes de aprobar — ${vp.name}`, () => {
    beforeEach(() => {
      cy.viewport(vp.width, vp.height);
    });

    it('préstamo: operación, monto, cuotas y cada vencimiento', () => {
      openPendingCredit(ok(LOAN_PREVIEW));

      field('operation').should('contain.text', 'Préstamo');
      field('amount').should('contain.text', '30.000');
      field('installments')
        .should('contain.text', '3 cuotas semanales')
        .and('contain.text', '11.000');
      field('total')
        .should('contain.text', 'Total a pagar en cuotas')
        .and('contain.text', '33.000');
      field('products').should('not.exist');
      field('down-payment').should('not.exist');
      rows().should('have.length', 3);
      rows().first().should('contain.text', '01/03/2027').and('contain.text', '11.000');
      expectNoHorizontalScroll();
    });

    it('venta financiada: producto, enganche y las adelantadas marcadas', () => {
      openPendingCredit(ok(SALE_PREVIEW), 'SALE');

      field('operation').should('contain.text', 'Venta');
      field('products').should('contain.text', 'Heladera No Frost 360 litros Blanca');
      field('down-payment').should('contain.text', '20.000').and('contain.text', '80.000');
      field('installments').should('contain.text', '4 cuotas mensuales');
      rows().should('have.length', 4);
      rows().eq(0).should('contain.text', 'Adelantada');
      rows().eq(1).should('contain.text', 'Adelantada');
      rows().eq(2).should('not.contain.text', 'Adelantada');
      expectNoHorizontalScroll();
    });

    it('venta de contado: un pago, sin hablar de cuotas', () => {
      openPendingCredit(ok(CASH_PREVIEW), 'SALE');

      field('operation').should('contain.text', 'Venta de contado');
      field('installments').should('contain.text', 'Un pago de').and('not.contain.text', 'cuotas');
      field('total').should('contain.text', '100.000').and('not.contain.text', 'cuotas');
      rows().should('have.length', 1);
      expectNoHorizontalScroll();
    });

    it('con el cronograma vacío muestra un aviso en lugar de una tabla sin filas', () => {
      openPendingCredit(ok({ ...LOAN_PREVIEW, schedule: [] }));

      field('empty-schedule').should('be.visible').and('contain.text', 'Sin cuotas para mostrar.');
      field('schedule').should('not.exist');
      expectNoHorizontalScroll();
    });

    it('si el error no trae mensaje muestra uno por defecto', () => {
      openPendingCredit({ statusCode: 500, body: { ok: false } });

      field('error').should('be.visible').and('contain.text', 'No se pudo armar la vista previa.');
      rows().should('not.exist');
      expectNoHorizontalScroll();
    });

    it('si el back no puede armarla (409) muestra su mensaje', () => {
      openPendingCredit({
        statusCode: 409,
        body: {
          ok: false,
          message: 'No existe tasa de interés activa para esta combinación y monto.',
        },
      });

      field('error').should('contain.text', 'No existe tasa de interés activa');
      rows().should('not.exist');
      expectNoHorizontalScroll();
    });

    it('al aprobar desaparece la vista previa y vuelve el cronograma', () => {
      cy.intercept('PATCH', `**/api/credits/${CREDIT_ID}/approve`, {
        statusCode: 200,
        body: { ok: true, message: '', data: APPROVED_SALE },
      }).as('approve');
      // Caja abierta: sin ella el botón Aprobar queda deshabilitado.
      openPendingCredit(ok(SALE_PREVIEW), 'SALE', {
        id: 'cs-219',
        business_day_id: 'bd-219',
        status: 'OPEN',
        opening_amount: 100000,
        opened_at: '2026-12-09T13:00:00.000Z',
        opened_by: 'admin-001',
        owner_name: 'QA Admin',
      });

      cy.contains('button', 'Aprobar').scrollIntoView().click();
      cy.contains('.p-dialog:visible .p-dialog-footer button', 'Confirmar').click();
      cy.wait('@approve');

      preview().should('not.exist');
      cy.get('app-credit-schedule-panel').should('exist');
      expectNoHorizontalScroll(false);
    });
  });
});
