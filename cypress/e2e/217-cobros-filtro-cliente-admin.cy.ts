/**
 * #217 — Filtros de Cobros: buscar por cliente (nombre o DNI, con o sin puntos) y
 * elegir un administrador en el filtro de cobrador ("X (Admin)"). Desktop (tabla
 * paginada) y mobile 375x667 (lista). Endpoints stubbeados.
 */

const ADMIN_ID = 'adm-217';

/** Cobro mínimo con los campos que usa la pantalla. */
function payment(n: number, customerName: string, customerDni: string, collector = 'col-217') {
  return {
    id: `pay-217-${n}`,
    installment_id: `inst-217-${n}`,
    installment_number: 1,
    credit_id: `cred-217-${n}`,
    credit_type: 'LOAN',
    amount_received: 10000 + n,
    payment_method: 'CASH',
    transfer_reference: null,
    status: 'APPROVED',
    is_reversal: false,
    reversal_reason: null,
    admin_direct: collector === ADMIN_ID,
    parent_payment_id: null,
    reversal_payment_id: null,
    collector_id: collector,
    collector_name: collector === ADMIN_ID ? 'Ana Administradora' : 'Juan Cobrador',
    customer_name: customerName,
    customer_dni: customerDni,
    notes: null,
    due_date: '2026-12-01',
    created_at: '2026-12-01T10:00:00Z',
    approved_at: '2026-12-01T10:05:00Z',
    approved_by: 'usr-001',
  };
}

// 34 cobros de relleno (3 páginas de 15) y uno buscable que queda en la página 3.
const FILLER = Array.from({ length: 34 }, (_, i) =>
  payment(i + 1, `Cliente Relleno ${i + 1}`, String(20000000 + i)),
);
const TARGET = payment(99, 'María José Núñez', '30111222');
const ALL = [...FILLER, TARGET];
const BY_ADMIN = [payment(50, 'Cliente Del Admin', '27999888', ADMIN_ID)];

const USERS = [
  {
    id: 'col-217',
    full_name: 'Juan Cobrador',
    dni: '11111111',
    role: 'COLLECTOR',
    status: 'ACTIVE',
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: ADMIN_ID,
    full_name: 'Ana Administradora',
    dni: '22222222',
    role: 'ADMIN',
    status: 'ACTIVE',
    created_at: '2026-01-01T00:00:00Z',
  },
];

const VIEWPORTS = [
  { name: 'Desktop', width: 1280, height: 900, row: '[data-cy="admin-payments-table"] tbody tr' },
  { name: 'Mobile', width: 375, height: 667, row: '[data-cy="admin-payments-mobile-card"]' },
] as const;

const search = () => cy.get('[data-cy="admin-payments-filter-customer-input"]');

function openPayments(): void {
  cy.intercept('GET', '**/api/users*', { statusCode: 200, body: { ok: true, data: USERS } }).as(
    'users',
  );
  cy.intercept('GET', /\/api\/payments(\?.*)?$/, (req) => {
    const data = String(req.url).includes(`collector_id=${ADMIN_ID}`) ? BY_ADMIN : ALL;
    req.reply({ statusCode: 200, body: { ok: true, data } });
  }).as('payments');
  // Contra un back levantado, el token simulado recibe 401 acá y se cierra la sesión.
  cy.intercept('GET', '**/api/notifications/unread-count', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
  cy.loginAs('ADMIN', '/admin/payments');
  cy.wait(['@users', '@payments']);
}

VIEWPORTS.forEach((vp) => {
  describe(`#217 Cobros: filtro por cliente y por admin — ${vp.name}`, () => {
    beforeEach(() => {
      cy.viewport(vp.width, vp.height);
      openPayments();
    });

    it('buscar por nombre, sin tildes ni mayúsculas, deja solo ese cliente', () => {
      search().type('maria jose nunez');
      cy.get(vp.row).should('have.length', 1).first().should('contain.text', 'María José Núñez');
      search().clear();
      cy.get(vp.row).should('have.length.greaterThan', 1);
    });

    it('buscar por DNI, con o sin puntos, encuentra al cliente', () => {
      search().type('30111222');
      cy.get(vp.row).should('have.length', 1).first().should('contain.text', 'María José Núñez');
      search().clear().type('30.111.222');
      cy.get(vp.row).should('have.length', 1).first().should('contain.text', 'María José Núñez');
    });

    it('el filtro de cobrador muestra al admin como "(Admin)" y trae sus cobros', () => {
      cy.get('[data-cy="admin-payments-filter-collector"] p-dropdown').click();
      cy.get('.p-dropdown-item').should('contain.text', 'Juan Cobrador');
      cy.contains('.p-dropdown-item', 'Ana Administradora (Admin)').click();
      cy.wait('@payments').its('request.url').should('include', `collector_id=${ADMIN_ID}`);
      cy.get(vp.row).should('have.length', 1).first().should('contain.text', 'Cliente Del Admin');
    });
  });
});

describe('#217 Cobros: el buscador vuelve a la primera página — Desktop', () => {
  it('desde la página 3, buscar un DNI muestra el resultado', () => {
    cy.viewport(1280, 900);
    openPayments();
    cy.get('[data-cy="admin-payments-table"] .p-paginator-page').contains('3').click();
    cy.get('[data-cy="admin-payments-table"] .p-paginator-page.p-highlight').should(
      'contain.text',
      '3',
    );

    search().type('30111222');

    cy.get('[data-cy="admin-payments-table"] tbody tr')
      .should('have.length', 1)
      .first()
      .should('contain.text', 'María José Núñez');
  });
});
