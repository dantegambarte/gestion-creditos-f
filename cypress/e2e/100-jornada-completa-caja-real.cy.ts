/**
 * #150 — Jornada completa de caja, de punta a punta, contra el backend real.
 *
 * Los E2E de cada pantalla no detectan los bugs "registrado pero no mostrado"
 * (#127): aparecen al combinar las operaciones de un día. Este spec arma un día
 * entero y, después de cada paso, verifica que lo que muestra la pantalla de
 * caja cuadra con el saldo calculado acá, independiente de la app:
 *
 *   1. Abrir la caja del día (UI).
 *   2. Traer fondos de Caja General (UI, back #128 / front #136).
 *   3. Aprobar un préstamo: el desembolso sale del efectivo de la caja.
 *   4. Cobros en efectivo, transferencia y mixto; revertir el de transferencia.
 *   5. Un gasto en efectivo y un ingreso manual por transferencia.
 *   6. Cerrar la caja declarando lo esperado (UI): diferencia 0.
 *   7. Reportes > Movimientos de caja y Reportes > Cajas cuadran con lo anterior.
 *      El fondeo y el ingreso manual no cuentan como cobros (back #182).
 *
 * Las operaciones de los pasos 3 a 5 van por API: cada una tiene su propio E2E
 * de pantalla; acá importa que el saldo de la caja las refleje a todas juntas.
 */

type ApiData<T> = { data: T };

type CreditApi = { id: string; installments: Array<{ id: string }> };
type GeneralBalanceApi = { id: string; current_balance: number };

const viewports: Array<{ name: string; width: number; height: number }> = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile', width: 375, height: 667 },
];

// Montos del día. El esperado se calcula acá, no se lee de la app.
const GENERAL_TOP_UP = 40000; // ingreso a Caja General para tener qué traer
const FUNDING = 40000; // Caja General → caja del día, en efectivo
const LOAN = 30000; // desembolso en efectivo
const PAY_CASH = 3000;
const PAY_TRANSFER = 2000; // se revierte
const PAY_MIXED = { cash: 1000, transfer: 1500 };
const EXPENSE_CASH = 1200;
const INCOME_TRANSFER = 800;

const AFTER_FUNDING = { cash: FUNDING, transfer: 0 };
const AFTER_LOAN = { cash: FUNDING - LOAN, transfer: 0 };
const AFTER_PAYMENTS = {
  cash: AFTER_LOAN.cash + PAY_CASH + PAY_MIXED.cash,
  transfer: PAY_TRANSFER + PAY_MIXED.transfer,
};
const AFTER_REVERSAL = { ...AFTER_PAYMENTS, transfer: AFTER_PAYMENTS.transfer - PAY_TRANSFER };
const END_OF_DAY = {
  cash: AFTER_REVERSAL.cash - EXPENSE_CASH,
  transfer: AFTER_REVERSAL.transfer + INCOME_TRANSFER,
};
// Cobros netos de la caja: los tres cobros menos la reversión.
const NET_COLLECTIONS =
  PAY_CASH + PAY_TRANSFER + PAY_MIXED.cash + PAY_MIXED.transfer - PAY_TRANSFER;
// Ingresos manuales: solo el ingreso del paso 5. No son cobros (back #182).
// El fondeo desde Caja General va aparte, en `fundings` (back #128, front #180).
const MANUAL_INCOMES = INCOME_TRANSFER;

/**
 * Importes es-AR que aparecen en un texto ("$ 12.800", "-$ 30.000,00"), con su signo.
 * @param text - texto visible del elemento
 * @returns los importes encontrados, negativos cuando llevan "-" o "−" delante
 */
const amountsIn = (text: string): number[] =>
  Array.from(text.matchAll(/([-−]\s*)?\$?\s*(\d[\d.]*(?:,\d+)?)/g)).map(([, sign, digits]) => {
    const n = Number(digits.replace(/\./g, '').replace(',', '.'));
    return sign ? -n : n;
  });

/**
 * El elemento muestra un único importe y es exactamente `value`, con su signo.
 * @param value - importe esperado; negativo si la pantalla lo muestra con "-"
 */
const showsAmount =
  (value: number) =>
  ($el: JQuery<HTMLElement>): void => {
    const text = $el.text().trim();
    const found = amountsIn(text);
    expect(found, `"${text}" muestra un solo importe`).to.have.length(1);
    expect(Math.abs(found[0] - value), `"${text}" muestra ${value}`).to.be.lessThan(0.005);
  };

/** YYYY-MM-DD de hoy (hora local Buenos Aires). */
const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

const stamp = (): string => String(Date.now()).slice(-7);

/** Saldo de Caja General leído por API. */
const generalBalance = (token: string): Cypress.Chainable<GeneralBalanceApi> =>
  cy.apiRequest('GET', '/cash-accounts', null, token).then((res) => {
    expect(res.status, 'listar cuentas').to.eq(200);
    const general = (res.body as ApiData<Array<{ id: string; type: string }>>).data.find(
      (a) => a.type === 'GENERAL_CASH',
    );
    expect(general, 'Caja General').to.exist;
    return cy
      .apiRequest('GET', `/cash-accounts/${general!.id}/balance`, null, token)
      .then((bal) => (bal.body as ApiData<GeneralBalanceApi>).data);
  });

/** Abre la pantalla de caja y verifica las tarjetas de saldo. */
const expectCashScreen = (
  daily: { cash: number; transfer: number },
  generalExpected: number,
): void => {
  cy.intercept('GET', '**/api/cash-sessions/*/snapshot').as('snapshot');
  cy.visit('/admin/cash-register');
  cy.wait('@snapshot');
  const kpi = (kind: string, value: number): void => {
    cy.get(`[data-cy="admin-cash-register-kpi-${kind}"] [data-cy="admin-cash-register-kpi-value"]`)
      .scrollIntoView()
      .should(showsAmount(value));
  };
  kpi('cash', daily.cash);
  kpi('transfer', daily.transfer);
  kpi('company', generalExpected);
  cy.window().then((win) => {
    expect(win.document.documentElement.scrollWidth, 'sin scroll horizontal').to.be.lte(
      win.innerWidth,
    );
  });
};

/** Crea un cliente propio y le aprueba un préstamo; devuelve el crédito. */
const approveLoan = (token: string): Cypress.Chainable<CreditApi> => {
  const s = stamp();
  return cy
    .apiRequest(
      'POST',
      '/customers',
      {
        full_name: `Jornada Completa ${s}`,
        dni: `5${s}5`,
        address: `Calle Jornada ${s}`,
        phone: `387${s}`,
      },
      token,
    )
    .then((customerRes) => {
      expect(customerRes.status, 'alta de cliente').to.eq(201);
      return cy.apiRequest(
        'POST',
        '/credits',
        {
          customer_id: (customerRes.body as ApiData<{ id: string }>).data.id,
          type: 'LOAN',
          total_amount: LOAN,
          installments_count: 3,
          payment_frequency: 'MONTHLY',
        },
        token,
      );
    })
    .then((creditRes) => {
      expect(creditRes.status, 'alta de préstamo').to.eq(201);
      const id = (creditRes.body as ApiData<{ id: string }>).data.id;
      return cy.apiRequest('PATCH', `/credits/${id}/approve`, {}, token);
    })
    .then((approveRes) => {
      expect(approveRes.status, `aprobar préstamo ${JSON.stringify(approveRes.body)}`).to.eq(200);
      return (approveRes.body as ApiData<CreditApi>).data;
    });
};

/** Cobro directo de admin (aprobado al registrarse); devuelve el id. */
const directPayment = (
  token: string,
  installmentId: string,
  amounts: { cash?: number; transfer?: number },
): Cypress.Chainable<string> =>
  cy
    .apiRequest(
      'POST',
      '/payments/admin-direct',
      {
        installment_id: installmentId,
        amount_cash: amounts.cash ?? 0,
        amount_transfer: amounts.transfer ?? 0,
        ...(amounts.transfer ? { transfer_reference: `JC-${stamp()}` } : {}),
      },
      token,
    )
    .then((res) => {
      expect(res.status, `cobro ${JSON.stringify(res.body)}`).to.eq(201);
      return (res.body as ApiData<{ id: string }>).data.id;
    });

/**
 * Categoría de gasto propia de esta corrida. El back rechaza un gasto idéntico
 * (usuario, monto, fecha y categoría) dentro de 30 s, y desktop y mobile cargan
 * el mismo gasto con segundos de diferencia.
 */
const expenseCategory = (token: string): Cypress.Chainable<string> =>
  cy
    .apiRequest('POST', '/expense-categories', { name: `Jornada E2E ${stamp()}` }, token)
    .then((res) => {
      expect(res.status, `alta de categoría ${JSON.stringify(res.body)}`).to.eq(201);
      return (res.body as ApiData<{ id: string }>).data.id;
    });

describe('Jornada completa de caja (real, #150)', () => {
  viewports.forEach(({ name, width, height }) => {
    it(`el saldo de la caja cuadra en cada paso y al cierre (${name} ${width}×${height})`, () => {
      cy.viewport(width, height);

      cy.getAuthToken('ADMIN').then((token) => {
        // ── Preparación: jornada limpia y saldo en Caja General ────────────
        cy.apiRequest('DELETE', '/test/business-days/today', null, token).then((res) => {
          expect(res.status, JSON.stringify(res.body)).to.eq(200);
        });
        generalBalance(token).then((general) => {
          cy.apiRequest(
            'POST',
            `/cash-accounts/${general.id}/movements`,
            {
              movement_type: 'MANUAL_INCOME',
              amount: GENERAL_TOP_UP,
              amount_cash: GENERAL_TOP_UP,
              amount_transfer: 0,
              description: 'Fondeo E2E jornada completa',
            },
            token,
          ).then((res) => {
            expect(res.status, `ingreso a Caja General ${JSON.stringify(res.body)}`).to.be.oneOf([
              200, 201,
            ]);
          });
        });

        generalBalance(token).then(({ current_balance: generalStart }) => {
          const generalAfterFunding = generalStart - FUNDING;

          // ── 1. Abrir la caja del día ──────────────────────────────────────
          cy.loginReal('ADMIN', '/admin/cash-register');
          cy.contains('button', 'Abrir Caja').scrollIntoView().click();
          cy.get('#opening-amount').clear().type('0');
          cy.intercept('POST', '**/api/cash-sessions').as('openSession');
          cy.contains('button', 'Abrir caja').click();
          cy.wait('@openSession').then(({ response }) => {
            expect(response?.statusCode, JSON.stringify(response?.body)).to.eq(201);
          });
          expectCashScreen({ cash: 0, transfer: 0 }, generalStart);

          // ── 2. Traer fondos de Caja General ──────────────────────────────
          cy.get('[data-cy="admin-cash-register-funding-cta"]').scrollIntoView().click();
          cy.get('[data-cy="cash-funding-dialog"]').should('be.visible');
          cy.get('[data-cy="cash-funding-method-CASH"]').click();
          cy.get('[data-cy="cash-funding-amount"] input').type(String(FUNDING));
          cy.intercept('POST', '**/api/cash-sessions/*/funding').as('funding');
          cy.get('[data-cy="cash-funding-submit"] button').should('not.be.disabled').click();
          cy.wait('@funding').then(({ response }) => {
            expect(response?.statusCode, JSON.stringify(response?.body)).to.eq(201);
          });
          expectCashScreen(AFTER_FUNDING, generalAfterFunding);

          // ── 3. Préstamo: el desembolso sale del efectivo ──────────────────
          approveLoan(token).then((credit) => {
            expectCashScreen(AFTER_LOAN, generalAfterFunding);

            // ── 4. Cobros y reversión ───────────────────────────────────────
            const installmentId = credit.installments[0].id;
            directPayment(token, installmentId, { cash: PAY_CASH });
            directPayment(token, installmentId, { transfer: PAY_TRANSFER }).then((transferId) => {
              directPayment(token, installmentId, PAY_MIXED);
              expectCashScreen(AFTER_PAYMENTS, generalAfterFunding);

              cy.apiRequest(
                'POST',
                `/payments/${transferId}/reverse`,
                { reason: 'Error de carga E2E' },
                token,
              ).then((res) => {
                expect(res.status, JSON.stringify(res.body)).to.eq(200);
              });
              expectCashScreen(AFTER_REVERSAL, generalAfterFunding);
            });

            // ── 5. Gasto e ingreso manual ───────────────────────────────────
            cy.apiRequest('GET', '/cash-sessions/active', null, token).then((sessionRes) => {
              const session = (sessionRes.body as ApiData<{ id: string; business_day_id: string }>)
                .data;

              expenseCategory(token).then((categoryId) => {
                cy.apiRequest(
                  'POST',
                  '/expenses',
                  {
                    amount: EXPENSE_CASH,
                    description: 'Gasto E2E jornada completa',
                    expense_date: today(),
                    payment_method: 'CASH',
                    category_id: categoryId,
                  },
                  token,
                ).then((res) => {
                  expect(res.status, JSON.stringify(res.body)).to.eq(201);
                });
              });
              cy.apiRequest(
                'POST',
                `/cash-sessions/${session.id}/manual-incomes`,
                {
                  amount: INCOME_TRANSFER,
                  payment_method: 'TRANSFER',
                  description: 'Ingreso E2E jornada completa',
                  receipt_reference: `JC-IN-${stamp()}`,
                },
                token,
              ).then((res) => {
                expect(res.status, JSON.stringify(res.body)).to.eq(201);
              });
              expectCashScreen(END_OF_DAY, generalAfterFunding);

              // ── 6. Cierre declarando lo esperado ──────────────────────────
              cy.get('[data-cy="admin-cash-register-close-day-cta"]').scrollIntoView().click();
              cy.get('[data-cy="cash-close-dialog"]').should('be.visible');
              cy.get('[data-cy="cash-close-declared-CASH"]:visible input').type(
                String(END_OF_DAY.cash),
              );
              cy.get('[data-cy="cash-close-declared-TRANSFER"]:visible input').type(
                String(END_OF_DAY.transfer),
              );
              cy.get('[data-cy="cash-close-total-difference"]:visible').should(showsAmount(0));
              cy.intercept('POST', '**/api/cash-sessions/*/close').as('close');
              cy.get('[data-cy="cash-close-dialog-body"]').scrollTo('bottom', {
                ensureScrollable: false,
              });
              cy.get('[data-cy="cash-close-submit-action"]').scrollIntoView().click();
              cy.wait('@close').then(({ response }) => {
                expect(response?.statusCode, JSON.stringify(response?.body)).to.eq(200);
                expect(response?.body?.data?.status, 'caja cerrada sin diferencia').to.eq('CLOSED');
              });

              // ── 7a. Reportes > Movimientos de caja ────────────────────────
              cy.visit(
                `/admin/reports?tab=cashMovements&businessDayId=${session.business_day_id}&cashSessionId=${session.id}`,
              );
              cy.get('[data-cy="cash-movements-total-collections"]', { timeout: 20000 })
                .scrollIntoView()
                .should(showsAmount(NET_COLLECTIONS));
              cy.get('[data-cy="cash-movements-total-expenses"]').should(showsAmount(EXPENSE_CASH));
              cy.get('[data-cy="cash-movements-total-loans"]').should(showsAmount(-LOAN));

              // ── 7b. Reportes > Cajas: la caja del día cerró sin diferencia ─
              const [y, m, d] = today().split('-');
              cy.visit('/admin/reports?tab=cashSessions');
              cy.contains(
                width < 768
                  ? '[data-cy="admin-cash-sessions-report-mobile-card"]'
                  : '[data-cy="admin-cash-sessions-report-table"] tr',
                `${d}/${m}/${y}`,
                { timeout: 20000 },
              )
                .contains('button', 'Ver detalle')
                .click();
              cy.get('[data-cy="cash-session-summary-collections"]', { timeout: 20000 })
                .scrollIntoView()
                .should(showsAmount(NET_COLLECTIONS));
              cy.get('[data-cy="cash-session-summary-manual-incomes"]').should(
                showsAmount(MANUAL_INCOMES),
              );
              cy.get('[data-cy="cash-session-summary-fundings"]').should(showsAmount(FUNDING));
              cy.get('[data-cy="cash-session-summary-expenses"]').should(showsAmount(EXPENSE_CASH));
              cy.get('[data-cy="cash-session-summary-loans"]').should(showsAmount(LOAN));
              cy.get('[data-cy="cash-session-summary-difference"]').should(showsAmount(0));
            });
          });
        });
      });
    });
  });
});
