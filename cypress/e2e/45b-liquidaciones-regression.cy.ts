/**
 * SUITE: Liquidaciones — Regresión LI-01, LI-02, LI-03
 *
 * LI-01: Guardar sueldo fijo actualiza la tabla sin refresh manual.
 * LI-02: Editor de sueldo se limpia después de guardar.
 * LI-03: La lista a liquidar muestra el detalle de ventas individuales.
 */

// ── Mock data ────────────────────────────────────────────────────────────────

const MOCK_COLLECTOR_USER = {
  id: 'col-001',
  full_name: 'María González',
  email: 'cobrador@test.com',
  dni: '22222222',
  role: 'COLLECTOR',
  status: 'ACTIVE',
  created_at: '2026-01-01T00:00:00Z',
  last_login_at: null,
  is_temp_password: false,
  failed_attempts: 0,
  locked_at: null,
};

const MOCK_LIQUIDATIONS = { ok: true, data: [] };

const MOCK_SALARY_CURRENT = {
  ok: true,
  data: { user_id: 'col-001', weekly_amount: 20000, active: true },
};

const MOCK_SALARY_SAVED = {
  ok: true,
  data: { user_id: 'col-001', weekly_amount: 35000, active: true },
};

const MOCK_COMMISSIONS_PENDING = {
  ok: true,
  data: [
    {
      id: 'com-001',
      user_id: 'col-001',
      credit_id: 'cred-001',
      amount: 8000,
      status: 'PENDING',
      week_start: '2026-05-19',
      week_end: '2026-05-25',
      created_at: '2026-05-20T00:00:00Z',
      user_name: 'María González',
      user_role: 'COLLECTOR',
      credit_type: 'SALE',
      credit_amount: 100000,
      customer_name: 'Luciana Ramírez',
    },
    {
      id: 'com-002',
      user_id: 'col-001',
      credit_id: 'cred-002',
      amount: 12000,
      status: 'PENDING',
      week_start: '2026-05-19',
      week_end: '2026-05-25',
      created_at: '2026-05-21T00:00:00Z',
      user_name: 'María González',
      user_role: 'COLLECTOR',
      credit_type: 'SALE',
      credit_amount: 150000,
      customer_name: 'Diego Fernández',
    },
  ],
};

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Intercepta todos los endpoints base del módulo de liquidaciones.
 */
function setupBaseIntercepts(): void {
  cy.intercept('GET', /\/api\/commissions\?/, {
    statusCode: 200,
    body: MOCK_COMMISSIONS_PENDING,
  }).as('getCommissionsList');

  cy.intercept('GET', '**/api/commissions/liquidations*', {
    statusCode: 200,
    body: MOCK_LIQUIDATIONS,
  }).as('getLiquidations');

  cy.intercept('GET', '**/api/users*', {
    statusCode: 200,
    body: { ok: true, data: [MOCK_COLLECTOR_USER] },
  }).as('getUsers');
}

// ── LI-01 + LI-02: Sueldo Fijo ───────────────────────────────────────────────

describe('LI-01/LI-02 — Sueldo Fijo: actualización y limpieza del editor (Admin)', () => {
  beforeEach(() => {
    setupBaseIntercepts();

    cy.intercept('GET', '**/api/commissions/salary/*', {
      statusCode: 200,
      body: MOCK_SALARY_CURRENT,
    }).as('getSalary');

    cy.intercept('PUT', '**/api/commissions/salary/*', {
      statusCode: 200,
      body: MOCK_SALARY_SAVED,
    }).as('putSalary');

    cy.viewport(1280, 720);
    cy.loginAs('ADMIN', '/admin/commissions');
    cy.wait('@getCommissionsList');
    cy.wait('@getLiquidations');
  });

  it('LI-01 — la tabla de cobradores refleja el nuevo sueldo sin refresh manual', () => {
    // Ir a tab Sueldo fijo
    cy.contains('button', 'Sueldo fijo').click();

    // Abrir editor haciendo click en "Editar" del cobrador
    cy.contains('td button', 'Editar').click();
    cy.wait('@getSalary');

    // El inputNumber del editor debe aparecer
    cy.get('p-inputNumber input').should('be.visible');

    // Limpiar y escribir el nuevo sueldo (35000)
    cy.get('p-inputNumber input').clear().type('35000');

    // Guardar
    cy.contains('p-button[label="Guardar"] button, button', /^Guardar$/).click();
    cy.wait('@putSalary');

    // La tabla debe mostrar el nuevo monto sin reload
    cy.contains('td', /\$\s*35\.000|35000|35,000/).should('exist');
  });

  it('LI-02 — el editor de sueldo queda limpio después de guardar', () => {
    // Ir a tab Sueldo fijo
    cy.contains('button', 'Sueldo fijo').click();

    // Abrir editor
    cy.contains('td button', 'Editar').click();
    cy.wait('@getSalary');

    // El editor tiene el cobrador seleccionado y el input visible
    cy.get('p-inputNumber input').should('be.visible');

    // Guardar
    cy.get('p-inputNumber input').clear().type('35000');
    cy.contains('p-button[label="Guardar"] button, button', /^Guardar$/).click();
    cy.wait('@putSalary');

    // Después del save: el editor de sueldo (p-inputNumber) debe desaparecer
    // porque selectedCollectorId y currentSalary se resetearon a null
    cy.get('p-inputNumber input').should('not.exist');

    // El dropdown del editor debe mostrar el placeholder (sin cobrador seleccionado)
    cy.contains('Seleccioná un cobrador').should('be.visible');
  });
});

// ── LI-03: la lista a liquidar muestra ventas ─────────────────────────────────

describe('LI-03 — La lista a liquidar muestra el detalle de ventas (Admin)', () => {
  beforeEach(() => {
    setupBaseIntercepts();
    cy.viewport(1280, 720);
    cy.loginAs('ADMIN', '/admin/commissions');
    cy.wait('@getCommissionsList');
  });

  it('LI-03 — muestra la tabla con las ventas individuales', () => {
    cy.get('[data-cy="admin-commissions-checklist-table"]').within(() => {
      cy.contains('th', 'Cliente').should('exist');
      cy.contains('th', 'Venta').should('exist');
      cy.contains('th', 'Comisión').should('exist');
      cy.contains('td', 'Luciana Ramírez').should('exist');
      cy.contains('td', 'Diego Fernández').should('exist');
    });
  });

  it('LI-03 — muestra el estado vacío si no hay comisiones', () => {
    cy.intercept('GET', /\/api\/commissions\?/, { statusCode: 200, body: { ok: true, data: [] } });
    cy.get('app-commissions-available-tab p-button[icon="pi pi-refresh"] button').click();
    cy.contains('No hay comisiones para liquidar').should('be.visible');
  });
});
