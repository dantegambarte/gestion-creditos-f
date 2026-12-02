/**
 * SUITE: CA-04 + CA-05 — register_date en enganches y gastos (Jornada Comercial)
 *
 * Raíz del bug:
 *   credit_down_payments y expenses usaban DEFAULT NOW() para inferir la jornada.
 *   Post-medianoche, los registros caían en el nuevo día calendario y eran excluidos
 *   del dashboard y pre-cierre de la jornada activa.
 *
 * Fix: columna register_date DATE seteada vía getActiveJornadaDate() al momento de
 *   crear el registro. Todas las queries de caja filtran por register_date en lugar
 *   de created_at::date. Desde back #150 el gasto se imputa a la caja activa de la
 *   jornada y se lee del snapshot V4 (`/cash-sessions/:id/snapshot`).
 *
 * Cobertura:
 *   - CA-05 real backend: el gasto creado entra una sola vez en la caja de la jornada
 *     activa (snapshot y movimientos), y el snapshot desagrega gastos y enganches por medio.
 *   - CA-04 mock: la pantalla Caja carga con enganches de una jornada anterior
 *     (post-medianoche simulado).
 *   - CA-04 + CA-05 mock: el cierre de caja de una jornada anterior muestra el esperado
 *     con enganches y gastos.
 */

// ── Helpers de fecha ──────────────────────────────────────────────────────────

/** YYYY-MM-DD desplazada N días desde hoy (hora local Buenos Aires). */
function dateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  });
}

const TODAY = dateOffset(0);
const YESTERDAY = dateOffset(-1);

// ── Mock data ─────────────────────────────────────────────────────────────────

const MOCK_ACTIVE_BUSINESS_DAY = {
  ok: true,
  data: {
    id: 'business-day-001',
    business_date: YESTERDAY,
    branch_id: 'branch-hq',
    status: 'OPEN',
    opened_at: `${YESTERDAY}T12:00:00.000Z`,
    session_counts: {
      open_count: 1,
      pending_count: 0,
      closed_count: 0,
      total_count: 1,
    },
  },
};

const MOCK_ACTIVE_SESSION = {
  ok: true,
  data: {
    id: 'cash-session-001',
    business_day_id: 'business-day-001',
    owner_user_id: 'admin-001',
    opened_at: `${YESTERDAY}T12:00:00.000Z`,
    opened_by: 'admin-001',
    opening_amount: 0,
    status: 'OPEN',
    cash_counted: null,
    closure_total_difference: null,
  },
};

const MOCK_SESSION_MOVEMENTS = { ok: true, data: [] };

const MOCK_SESSION_SNAPSHOT = {
  ok: true,
  data: {
    session_id: 'cash-session-001',
    status: 'OPEN',
    owner_user_id: 'admin-001',
    opened_at: `${YESTERDAY}T12:00:00.000Z`,
    opening: { cash: 0, transfer: 0 },
    collections: {
      payments: { cash: 45000, transfer: 20000 },
      down_payments: { cash: 8000, transfer: 2000 },
      manual_incomes: { cash: 0, transfer: 0 },
    },
    outflows: {
      expenses: { cash: 3000, transfer: 1500 },
      commissions: { cash: 0, transfer: 0 },
    },
    conversions: { cash_delta: 0, transfer_delta: 0 },
    drops: { cash: 0, transfer: 0, items: [] },
    expected: { cash: 50000, transfer: 20500 },
  },
};

// ── CA-05 real backend ─────────────────────────────────────────────────────────

type ApiData<T> = { data: T };

interface SessionSnapshotApi {
  outflows: { expenses: { cash: number; transfer: number } };
  collections: { down_payments: { cash: number; transfer: number } };
}

/** Fila de GET /cash-sessions/:id/movements (campos que usa esta suite). */
interface SessionMovementApi {
  id: string;
  tipo: string;
  monto: number;
}

/** Snapshot V4 de la caja de la jornada. */
function getSnapshot(sessionId: string, token: string): Cypress.Chainable<SessionSnapshotApi> {
  return cy.apiRequest('GET', `/cash-sessions/${sessionId}/snapshot`, null, token).then((res) => {
    expect(res.status, 'snapshot de la caja').to.eq(200);
    return (res.body as ApiData<SessionSnapshotApi>).data;
  });
}

/** Movimientos de la caja (cobros, gastos, ingresos, conversiones). */
function getMovements(sessionId: string, token: string): Cypress.Chainable<SessionMovementApi[]> {
  return cy.apiRequest('GET', `/cash-sessions/${sessionId}/movements`, null, token).then((res) => {
    expect(res.status, 'movimientos de la caja').to.eq(200);
    return (res.body as ApiData<SessionMovementApi[]>).data;
  });
}

/** Verifica que un bloque del snapshot traiga efectivo y transferencia numéricos. */
function expectByMethod(block: { cash: number; transfer: number }, label: string): void {
  expect(block, label).to.have.property('cash').that.is.a('number');
  expect(block, label).to.have.property('transfer').that.is.a('number');
}

describe('CA-05 real — gasto creado hoy queda en la caja de la jornada activa (register_date)', () => {
  const GASTO_AMOUNT = 1337;
  let createdExpenseId: string | null = null;

  beforeEach(function () {
    if (!Cypress.env('realAuthEnabled')) this.skip();
  });

  it('CA-05 — gasto POST retorna 201 y entra una sola vez en el snapshot y en los movimientos de la caja', function () {
    cy.getAuthToken('ADMIN').then((token) => {
      // opening_amount > GASTO_AMOUNT para que el gasto en efectivo nunca
      // dispare el chequeo de efectivo disponible (409 INSUFFICIENT_CASH).
      cy.apiResetAndOpenCashSession(GASTO_AMOUNT * 10).then((sessionId) => {
        // category_id es requerido en el validador.
        cy.apiRequest('GET', '/expense-categories', null, token).then((catRes) => {
          expect(catRes.status).to.eq(200);
          const categories: { id: string }[] = catRes.body.data ?? [];
          if (categories.length === 0) {
            // Precondición de datos reales: sin categorías no se puede crear el gasto.
            this.skip();
          }

          getSnapshot(sessionId, token).then((before) => {
            // Estructura del snapshot: gastos y enganches por medio, como números.
            // Va acá y no en un test aparte para no resetear otra jornada.
            expectByMethod(before.outflows.expenses, 'outflows.expenses');
            expectByMethod(before.collections.down_payments, 'collections.down_payments');
            // Caja recién abierta: sin gastos ni enganches todavía.
            expect(before.outflows.expenses).to.deep.equal({ cash: 0, transfer: 0 });
            expect(before.collections.down_payments).to.deep.equal({ cash: 0, transfer: 0 });

            cy.apiRequest(
              'POST',
              '/expenses',
              {
                amount: GASTO_AMOUNT,
                description: '[CA-05 test] gasto register_date',
                expense_date: TODAY,
                payment_method: 'CASH',
                category_id: categories[0].id,
              },
              token,
            ).then((createRes) => {
              expect(createRes.status, `POST /expenses — ${JSON.stringify(createRes.body)}`).to.eq(
                201,
              );
              createdExpenseId = (createRes.body.data as { id: string }).id;

              getSnapshot(sessionId, token).then((after) => {
                expect(
                  after.outflows.expenses.cash,
                  'gastos en efectivo de la caja deben incluir el nuevo gasto',
                ).to.be.closeTo(before.outflows.expenses.cash + GASTO_AMOUNT, 0.005);
              });

              // Cantidad: el gasto aparece una sola vez en los movimientos de la caja,
              // y es el único egreso de una caja recién abierta.
              getMovements(sessionId, token).then((movements) => {
                const egresos = movements.filter((m) => m.tipo === 'EGRESO');
                expect(egresos, 'egresos de la caja').to.have.length(1);
                expect(egresos[0]).to.include({ id: createdExpenseId, monto: GASTO_AMOUNT });
              });
            });
          });
        });
      });
    });
  });

  afterEach(() => {
    // Limpieza: anular el gasto (baja lógica, back #172). 409 = la caja ya
    // cerró o el arqueo está declarado; el gasto queda, pero no es un error del
    // test. Un 404 sí falla: el gasto que se acaba de crear tiene que existir.
    if (!createdExpenseId) return;
    const id = createdExpenseId;
    createdExpenseId = null;
    cy.getAuthToken('ADMIN').then((token) => {
      cy.apiRequest('POST', `/expenses/${id}/cancel`, { reason: 'Limpieza E2E CA-05' }, token).then(
        (res) => {
          expect([200, 409], `cleanup expense ${id} — ${JSON.stringify(res.body)}`).to.include(
            res.status,
          );
        },
      );
    });
  });
});

// ── CA-04 mock — pantalla Caja con enganches de jornada anterior ──────────────

describe('CA-04 mock — la pantalla Caja muestra la jornada anterior con enganches', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/api/business-days/active', {
      statusCode: 200,
      body: MOCK_ACTIVE_BUSINESS_DAY,
    }).as('getActiveBusinessDay');

    cy.intercept('GET', '**/api/cash-sessions/active', {
      statusCode: 200,
      body: MOCK_ACTIVE_SESSION,
    }).as('getActiveSession');

    cy.intercept('GET', '**/api/cash-sessions/*/movements', {
      statusCode: 200,
      body: MOCK_SESSION_MOVEMENTS,
    }).as('getSessionMovements');

    cy.intercept('GET', '**/api/cash-sessions/*/snapshot', {
      statusCode: 200,
      body: MOCK_SESSION_SNAPSHOT,
    }).as('getSessionSnapshot');

    cy.viewport(1280, 720);
    cy.loginAs('ADMIN', '/admin/cash-register');
    cy.wait('@getActiveBusinessDay');
    cy.wait('@getActiveSession');
  });

  it('CA-04 — la pantalla Caja carga sin error con enganches en una jornada anterior', () => {
    cy.get('app-error-state').should('not.exist');
    cy.get('[data-cy="admin-cash-register-kpis"]').should('be.visible');
  });

  it('CA-04 — el badge de jornada anterior está visible junto con los KPIs de la caja', () => {
    // La jornada activa es AYER → debe mostrarse el badge
    const [y, m, d] = YESTERDAY.split('-');
    cy.contains(`${d}/${m}/${y}`).should('be.visible');
    // Los KPIs de la caja se renderizan (no 0 ni error)
    cy.get('[data-cy="admin-cash-register-kpis"]').should('be.visible');
  });
});

// ── CA-04 + CA-05 mock — cierre de caja de jornada anterior con enganches y gastos ─

describe('CA-04 + CA-05 mock — el cierre de caja de una jornada anterior muestra enganches y gastos', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/api/business-days/active', {
      statusCode: 200,
      body: MOCK_ACTIVE_BUSINESS_DAY,
    }).as('getActiveBusinessDay');

    cy.intercept('GET', '**/api/cash-sessions/active', {
      statusCode: 200,
      body: MOCK_ACTIVE_SESSION,
    }).as('getActiveSession');

    cy.intercept('GET', '**/api/cash-sessions/*/movements', {
      statusCode: 200,
      body: MOCK_SESSION_MOVEMENTS,
    }).as('getSessionMovements');

    cy.intercept('GET', '**/api/cash-sessions/*/snapshot', {
      statusCode: 200,
      body: MOCK_SESSION_SNAPSHOT,
    }).as('getSessionSnapshot');

    cy.viewport(1280, 720);
    cy.loginAs('ADMIN', '/admin/cash-register');
    cy.wait('@getActiveBusinessDay');
    cy.wait('@getActiveSession');

    // Abrir el cierre de la caja operativa.
    cy.get('[data-cy="admin-cash-register-close-day-cta"]').scrollIntoView().click();
    cy.wait('@getSessionSnapshot');
    cy.contains('Cerrar caja operativa', { timeout: 10000 }).should('be.visible');
  });

  it('CA-04 — el cierre V4 muestra esperado de efectivo con enganches de jornada anterior', () => {
    cy.get('.p-dialog:visible').contains('Efectivo').should('be.visible');
    cy.get('.p-dialog:visible')
      .contains(/50[\.,]000|50000/)
      .should('exist');
  });

  it('CA-04 — el cierre V4 muestra esperado de transferencia con enganches de jornada anterior', () => {
    cy.get('.p-dialog:visible').contains('Transferencia').should('be.visible');
    cy.get('.p-dialog:visible')
      .contains(/20[\.,]500|20500/)
      .should('exist');
  });

  it('CA-04 + CA-05 — el total esperado descuenta los gastos registrados', () => {
    // El tfoot "Total" queda debajo del scroll interno del diálogo a 720px de alto.
    cy.get('.p-dialog:visible').contains('td', 'Total').scrollIntoView().should('be.visible');
    cy.get('.p-dialog:visible')
      .contains(/70[\.,]500|70500/)
      .should('exist');
  });

  it('CA-05 — el cierre V4 permite declarar montos físicos contra el snapshot', () => {
    cy.get('.p-dialog:visible').contains('Declarado').should('be.visible');
    cy.get('.p-dialog:visible').contains('Diferencia').should('be.visible');
  });

  it('CA-04 + CA-05 — la jornada del cierre corresponde al día anterior (no hoy)', () => {
    const [y, m, d] = YESTERDAY.split('-');
    const formatted = `${d}/${m}/${y}`;
    // La fecha de jornada aparece en el badge fuera del close-section
    cy.contains(formatted).should('exist');
  });
});
