const ADMIN_ME = {
  ok: true,
  data: {
    id: 'usr-001',
    full_name: 'Carlos López',
    dni: '12345678',
    role: 'ADMIN',
    is_temp_password: false,
    force_relogin_at: null,
  },
};

const ACTIVE_CASH_DASHBOARD = {
  ok: true,
  data: {
    date: '2026-06-15',
    is_closed: false,
    cash_amount: 10000,
    transfer_amount: 10000,
    total_collected: 0,
    total_outflows: 0,
    approved_count: 0,
    pending_count: 0,
  },
};

const CLOSED_CASH_DASHBOARD = {
  ok: true,
  data: { ...ACTIVE_CASH_DASHBOARD.data, is_closed: true },
};

const CREDIT_DETAIL = {
  id: 'cred-mixed-ui',
  type: 'LOAN',
  total_amount: 30000,
  installments_count: 3,
  payment_frequency: 'MONTHLY',
  interest_rate: 0.89,
  status: 'ACTIVE',
  created_at: '2026-06-15T10:00:00Z',
  approved_at: '2026-06-15T10:05:00Z',
  approved_by: 'usr-001',
  rejection_reason: null,
  notes: null,
  customer_id: 'cust-001',
  customer_name: 'Ana García',
  customer_dni: '12345678',
  customer_phone: '3811234567',
  created_by_id: 'usr-002',
  created_by_name: 'María Sánchez',
  financed_amount: 30000,
  down_payment: 0,
  down_payment_method: null,
  down_payment_transfer_reference: null,
  prepaid_installments: 0,
  prepaid_installments_method: null,
  prepaid_installments_transfer_reference: null,
  settled_at: null,
  settlement_amount: null,
  settlement_type: null,
  refinanced_from_credit_id: null,
  products: [],
  units: [],
  installments: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      installment_number: 1,
      due_date: '2026-07-15',
      amount_due: 10000,
      amount_paid: 0,
      penalty_amount: 0,
      status: 'PENDING',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      installment_number: 2,
      due_date: '2026-08-15',
      amount_due: 10000,
      amount_paid: 0,
      penalty_amount: 0,
      status: 'PENDING',
    },
  ],
};

/**
 * Devuelve una fecha local futura (YYYY-MM-DD); el calendario de próxima visita bloquea días pasados.
 * @param {number} daysAhead - días a sumar a hoy
 * @returns {string} fecha local en formato ISO corto
 */
function localIsoDaysAhead(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Normaliza el valor mostrado por un p-inputNumber de moneda a sólo dígitos enteros
 * (descarta símbolo, separadores de miles y decimales ",00").
 * @param {unknown} value - valor crudo del input
 * @returns {string} dígitos de la parte entera
 */
function amountDigits(value: unknown): string {
  return String(value ?? '').replace(/,\d{1,2}$/, '').replace(/\D/g, '');
}

function visitWithAdminSession(path: string): void {
  cy.intercept('GET', '**/auth/me', ADMIN_ME).as('authMe');
  cy.stubSessionRefresh('mock_admin_token');
  cy.visit(path, {
    onBeforeLoad(win) {
      win.localStorage.setItem('sgcf_token', 'mock_admin_token');
      win.localStorage.setItem(
        'sgcf_user',
        JSON.stringify({
          id: 'usr-001',
          full_name: 'Carlos López',
          name: 'Carlos López',
          dni: '12345678',
          email: 'admin@siscreditos.com',
          roles: ['ADMIN'],
          is_temp_password: false,
          force_relogin_at: null,
          token: 'mock_admin_token',
        }),
      );
    },
  });
  cy.wait('@authMe');
}

function visitWithSellerSession(path: string): void {
  cy.intercept('GET', '**/auth/me', {
    ok: true,
    data: {
      id: 'usr-003',
      full_name: 'María Sánchez',
      dni: '20202020',
      role: 'SELLER',
      is_temp_password: false,
      force_relogin_at: null,
    },
  }).as('authMe');
  cy.stubSessionRefresh('mock_seller_token');
  cy.visit(path, {
    onBeforeLoad(win) {
      win.localStorage.setItem('sgcf_token', 'mock_seller_token');
      win.localStorage.setItem(
        'sgcf_user',
        JSON.stringify({
          id: 'usr-003',
          full_name: 'María Sánchez',
          name: 'María Sánchez',
          dni: '20202020',
          email: 'seller@siscreditos.com',
          roles: ['SELLER'],
          is_temp_password: false,
          force_relogin_at: null,
          token: 'mock_seller_token',
        }),
      );
    },
  });
  cy.wait('@authMe');
}

function selectDropdownValue(dropdownSelector: string, label: string): void {
  cy.get(dropdownSelector)
    .find('.p-dropdown-trigger, .p-select-dropdown')
    .click({ force: true });
  cy.contains('.p-dropdown-item, .p-select-option', label).click({
    force: true,
  });
}

function stubCreditDetail(
  dashboard: typeof ACTIVE_CASH_DASHBOARD = ACTIVE_CASH_DASHBOARD,
): void {
  // V4: el bloqueo de caja se decide con la caja operativa activa.
  cy.intercept('GET', '**/api/cash-sessions/active', {
    ok: true,
    data: dashboard.data.is_closed ? null : { id: 'sess-ui', status: 'OPEN' },
  }).as('getActiveSession');
  cy.intercept('GET', '**/api/credits/cred-mixed-ui', {
    ok: true,
    data: CREDIT_DETAIL,
  }).as('getCredit');
  // Aviso de cobertura de la visita (#224): sin stub, con la sesión simulada el back
  // real responde 401 y la app cierra la sesión. Sin otras vencidas, no hay aviso.
  cy.intercept('GET', '**/api/collection-attempts/visit-coverage*', {
    ok: true,
    data: { visit_date: null, overdue_installments: 0, credits_count: 0 },
  }).as('visitCoverage');
  cy.intercept('GET', '**/api/credits/cred-mixed-ui/payments', {
    ok: true,
    data: [],
  }).as('getCreditPayments');
}

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile', width: 375, height: 667 },
];

VIEWPORTS.forEach((vp) => {
  describe(`Contratos UI mixtos — dialogs financieros (${vp.name})`, () => {
    beforeEach(() => {
      cy.viewport(vp.width, vp.height);
    });

    it('admin payments: botón "Cobro directo" lleva al listado de operaciones', () => {
      cy.intercept('GET', '**/api/users*', { ok: true, data: [] }).as('getUsers');
      cy.intercept('GET', '**/api/payments', { ok: true, data: [] }).as(
        'getPayments',
      );
      cy.intercept('GET', '**/api/credits*', { ok: true, data: [] }).as(
        'getOperations',
      );

      visitWithAdminSession('/admin/payments');
      cy.wait('@getPayments');

      cy.contains('button', 'Cobro directo').click();
      cy.url().should('include', '/admin/operations');
    });

    it('detalle de crédito: cobro directo mixto envía split al backend (admin-direct)', () => {
      stubCreditDetail();
      cy.intercept('POST', '**/api/payments/admin-direct', (req) => {
        expect(req.body).to.include({
          installment_id: '11111111-1111-4111-8111-111111111111',
          amount_cash: 4000,
          amount_transfer: 6000,
          transfer_reference: 'PAY-UI-MIX',
        });
        expect(req.body.payment_method).to.eq(undefined);
        req.reply({ ok: true, data: { id: 'pay-direct-ui' } });
      }).as('postAdminDirect');

      visitWithAdminSession('/seller/operations/cred-mixed-ui');
      cy.wait('@getCredit');
      cy.get('[data-cy="installment-direct-payment"]')
        .first()
        .find('button')
        .click({ force: true });

      cy.get('[data-cy="seller-direct-mode-direct"]').click();
      selectDropdownValue(
        '[data-cy="seller-direct-payment-method"]',
        'Efectivo + transferencia',
      );
      cy.get('[data-cy="seller-direct-cash-amount"] input').clear().type('4000');
      cy.get('[data-cy="seller-direct-transfer-amount"] input')
        .clear()
        .type('6000');
      cy.get('[data-cy="seller-direct-transfer-reference"]').type('PAY-UI-MIX');
      cy.get('[data-cy="seller-direct-submit"] button').click();

      cy.wait('@postAdminDirect');
    });

    it('detalle de crédito: cancelación anticipada mixta envía split total', () => {
      stubCreditDetail();
      cy.intercept(
        'PATCH',
        '**/api/credits/cred-mixed-ui/early-settlement',
        (req) => {
          expect(req.body).to.include({
            amount_cash: 8000,
            amount_transfer: 12000,
            transfer_reference: 'SET-UI-MIX',
          });
          expect(req.body.payment_method).to.eq(undefined);
          req.reply({
            ok: true,
            data: {
              credit_id: 'cred-mixed-ui',
              settlement_amount: 20000,
              payment_method: 'MIXED',
            },
          });
        },
      ).as('patchSettlement');

      visitWithAdminSession('/seller/operations/cred-mixed-ui');
      cy.wait('@getCredit');
      cy.contains('button', 'Pago total').click();
      cy.wait('@getCreditPayments');

      selectDropdownValue(
        '[data-cy="settlement-payment-method"]',
        'Efectivo + transferencia',
      );
      cy.get('[data-cy="settlement-cash-amount"] input').clear().type('8000');
      cy.get('[data-cy="settlement-transfer-amount"] input')
        .clear()
        .type('12000');
      cy.get('[data-cy="settlement-transfer-reference"]').type('SET-UI-MIX');
      cy.get('[data-cy="settlement-submit"] button').click();

      cy.wait('@patchSettlement');
    });
  });

  describe(`Cronograma de cuotas — toggle pre-carga / cobro directo (admin, ${vp.name})`, () => {
    beforeEach(() => {
      cy.viewport(vp.width, vp.height);
    });

    it('el modo por defecto es pre-carga y no exige caja abierta', () => {
      stubCreditDetail(CLOSED_CASH_DASHBOARD);
      cy.intercept('POST', '**/api/payments', (req) => {
        expect(req.body).to.include({
          installment_id: '11111111-1111-4111-8111-111111111111',
          amount_received: 10000,
          payment_method: 'CASH',
        });
        req.reply({
          ok: true,
          data: { id: 'pay-precarga-ui', status: 'PENDING' },
        });
      }).as('postPrecarga');

      visitWithAdminSession('/seller/operations/cred-mixed-ui');
      cy.wait('@getCredit');
      cy.get('[data-cy="installment-direct-payment"]')
        .first()
        .find('button')
        .click({ force: true });

      cy.get('[data-cy="seller-direct-submit"] button').click();

      cy.wait('@postPrecarga');
      cy.contains('pendiente de aprobación').should('be.visible');
    });

    it('en modo cobro directo, si la caja está cerrada no se registra el cobro', () => {
      stubCreditDetail(CLOSED_CASH_DASHBOARD);
      let adminDirectCalled = false;
      cy.intercept('POST', '**/api/payments/admin-direct', () => {
        adminDirectCalled = true;
      }).as('postAdminDirectBlocked');

      visitWithAdminSession('/seller/operations/cred-mixed-ui');
      cy.wait('@getCredit');
      cy.get('[data-cy="installment-direct-payment"]')
        .first()
        .find('button')
        .click({ force: true });

      cy.get('[data-cy="seller-direct-mode-direct"]').click();
      cy.get('[data-cy="seller-direct-submit"] button').click();
      cy.wait('@getActiveSession');

      cy.contains('Caja Cerrada').should('be.visible');
      cy.then(() => expect(adminDirectCalled).to.eq(false));
    });

    it('en modo cobro directo, si falla la consulta de caja no se registra el cobro', () => {
      stubCreditDetail();
      cy.intercept('GET', '**/api/cash-sessions/active', {
        statusCode: 500,
        body: { ok: false, message: 'boom' },
      }).as('getActiveSessionError');
      let adminDirectCalled = false;
      cy.intercept('POST', '**/api/payments/admin-direct', () => {
        adminDirectCalled = true;
      });

      visitWithAdminSession('/seller/operations/cred-mixed-ui');
      cy.wait('@getCredit');
      cy.get('[data-cy="installment-direct-payment"]')
        .first()
        .find('button')
        .click({ force: true });

      cy.get('[data-cy="seller-direct-mode-direct"]').click();
      cy.get('[data-cy="seller-direct-submit"] button').click();

      cy.contains('Estado de caja desconocido').should('be.visible');
      cy.then(() => expect(adminDirectCalled).to.eq(false));
    });

    it('cobro parcial en modo pre-carga exige fecha de próxima visita antes de habilitar el envío', () => {
      const nextVisit = localIsoDaysAhead(7);
      stubCreditDetail();
      cy.intercept('POST', '**/api/payments', (req) => {
        expect(req.body).to.include({
          installment_id: '11111111-1111-4111-8111-111111111111',
          amount_received: 4000,
          payment_method: 'CASH',
          next_visit_date: nextVisit,
        });
        req.reply({
          ok: true,
          data: { id: 'pay-partial-ui', status: 'PENDING' },
        });
      }).as('postPartial');

      visitWithAdminSession('/seller/operations/cred-mixed-ui');
      cy.wait('@getCredit');
      cy.get('[data-cy="installment-direct-payment"]')
        .first()
        .find('button')
        .click({ force: true });

      // El diálogo precarga el saldo de la cuota stubbeada (10.000) al abrir:
      // esperar ese valor antes de reemplazarlo, o la precarga pisa lo tipeado.
      // El monto debe quedar EXACTAMENTE en 4000 (< saldo => parcial): la regex
      // anterior /4.?000/ también aceptaba restos como "10.0004.000" (sobrepago),
      // que ocultan el campo de próxima visita. Se selecciona todo y se reemplaza.
      cy.get('[data-cy="seller-direct-payment-amount"] input')
        .should('not.have.value', '')
        .invoke('val')
        .should((v) => expect(amountDigits(v)).to.eq('10000'));
      cy.get('[data-cy="seller-direct-payment-amount"] input')
        .focus()
        .type('{selectall}{backspace}4000');
      // El diálogo ya no mueve el foco al abrir (#213); el blur confirma el monto.
      cy.get('[data-cy="seller-direct-payment-amount"] input').blur({ force: true });
      cy.get('[data-cy="seller-direct-payment-amount"] input')
        .invoke('val')
        .should((v) => expect(amountDigits(v)).to.eq('4000'));
      cy.get('[data-cy="seller-direct-submit"] button').should('be.disabled');
      // El campo sólo existe con registerMode PRE_CARGA && monto < saldo.
      cy.get('[data-cy="seller-direct-next-visit"]', { timeout: 10000 }).should('exist');

      cy.get('[data-cy="seller-direct-next-visit"] input').type(
        `${nextVisit}{enter}`,
      );
      cy.get('[data-cy="seller-direct-submit"] button').should('be.enabled');
      cy.get('[data-cy="seller-direct-submit"] button').click();

      cy.wait('@postPartial');
    });

    it('un seller no ve el botón "Cobrar cuota" — acción exclusiva de admin', () => {
      stubCreditDetail();
      visitWithSellerSession('/seller/operations/cred-mixed-ui');
      cy.wait('@getCredit');
      cy.get('[data-cy="installment-direct-payment"]').should('not.exist');
    });
  });
});
