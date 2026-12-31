/**
 * SUITE REAL: Liquidaciones × Caja Fuerte Central — escenarios límite (backend real).
 *
 * ⚠️ Corrección de modelo respecto al pedido original:
 * `commissions.service.js#liquidate` imputa SIEMPRE a Caja General
 * (`cash_accounts`, vía `insertMovementWithBalance`) y nunca a la caja operativa
 * de la jornada (`cash_sessions`). No exige `cash_session` activa (no hay chequeo
 * `NO_ACTIVE_SESSION` en esa ruta) — por diseño, sueldos/comisiones/proveedores
 * SOLO salen de Caja General (ver CLAUDE.md backend, sección "Caja — Modelo
 * Operativo V4"). Por eso:
 *   - CASO 1 fondea y verifica Caja General, no el "Saldo Estimado" de la caja
 *     operativa.
 *   - CASO 2 fuerza saldo insuficiente en Caja General (no en la caja operativa).
 *   - CASO 3 documenta el comportamiento real: con la jornada CERRADA (sin
 *     `cash_session`), la liquidación de todos modos sucede en 201 mientras
 *     Caja General tenga fondos — no hay rechazo por falta de caja operativa.
 */

type ApiData<T> = { data: T };

interface CashAccountApi {
  id: string;
  type: string;
  current_balance: number;
}

interface CommissionApi {
  id: string;
  user_id: string;
  amount: number;
  status: string;
}

interface SaleFixture {
  unitId: string;
  installmentsCount: number;
  paymentFrequency: string;
}

const unique = () => Date.now().toString().slice(-8);

function adminToken(): Cypress.Chainable<string> {
  return cy.getAuthToken('ADMIN');
}

/** Devuelve el id del usuario autenticado (vía /auth/me). */
function meId(token: string): Cypress.Chainable<string> {
  return cy.apiRequest('GET', '/auth/me', null, token).then((res) => {
    expect(res.status, 'auth/me').to.eq(200);
    return (res.body as ApiData<{ id: string }>).data.id;
  });
}

/** Resetea la jornada de hoy (borra business_day + cash_sessions de hoy). */
function resetToday(token: string): Cypress.Chainable<unknown> {
  return cy
    .apiRequest('DELETE', '/test/business-days/today', null, token)
    .then((res) => {
      expect(res.status, 'reset jornada').to.eq(200);
      return res;
    });
}

/** Abre una caja operativa para la jornada de hoy. */
function openSession(
  token: string,
  openingAmount: number,
): Cypress.Chainable<string> {
  return cy
    .apiRequest(
      'POST',
      '/cash-sessions',
      { opening_amount: openingAmount },
      token,
    )
    .then((res) => {
      expect(res.status, 'abrir caja').to.eq(201);
      return (res.body as ApiData<{ id: string }>).data.id;
    });
}

/** Busca la cuenta GENERAL_CASH (Caja General / tesorería). */
function getGeneralCashAccount(
  token: string,
): Cypress.Chainable<CashAccountApi> {
  return cy.apiRequest('GET', '/cash-accounts', null, token).then((res) => {
    expect(res.status, 'listar cash-accounts').to.eq(200);
    const accounts = (res.body as ApiData<CashAccountApi[]>).data ?? [];
    const general = accounts.find((a) => a.type === 'GENERAL_CASH');
    expect(general, 'cuenta GENERAL_CASH').to.exist;
    return general as CashAccountApi;
  });
}

type CashMethod = 'CASH' | 'TRANSFER';

interface GeneralCashBalance {
  cash_balance: number;
  transfer_balance: number;
}

/**
 * Lee el saldo de Caja General separado por método (backend#99).
 * @returns Saldos de efectivo y transferencia.
 */
function getGeneralCashBalance(
  token: string,
  accountId: string,
): Cypress.Chainable<GeneralCashBalance> {
  return cy
    .apiRequest('GET', `/cash-accounts/${accountId}/balance`, null, token)
    .then((res) => {
      expect(res.status, 'balance Caja General').to.eq(200);
      const data = (res.body as ApiData<GeneralCashBalance>).data;
      return {
        cash_balance: Number(data.cash_balance),
        transfer_balance: Number(data.transfer_balance),
      };
    });
}

/**
 * Ajusta (IN/OUT) el saldo de Caja General por método de pago. Desde backend#99
 * un OUT exige payment_method y un IN sin método cae en CASH, así que siempre se envía.
 * Falla el test si el backend rechaza el ajuste (antes fallaba en silencio).
 */
function adjustGeneralCash(
  token: string,
  accountId: string,
  direction: 'IN' | 'OUT',
  amount: number,
  paymentMethod: CashMethod = 'CASH',
): Cypress.Chainable<unknown> {
  if (amount <= 0) return cy.wrap(null);
  return cy
    .apiRequest(
      'POST',
      `/cash-accounts/${accountId}/movements`,
      {
        movement_type: 'ADJUSTMENT',
        direction,
        amount,
        payment_method: paymentMethod,
        description: `Ajuste E2E liquidaciones (${direction} ${paymentMethod})`,
      },
      token,
    )
    .then((res) => {
      expect(
        res.status,
        `ajuste ${direction} ${paymentMethod}: ${JSON.stringify(res.body)}`,
      ).to.be.oneOf([200, 201]);
      return res;
    });
}

/**
 * Lleva cada método de Caja General al saldo objetivo con ajustes IN/OUT.
 * @param target - saldos objetivo por método
 */
function setGeneralCashBalance(
  token: string,
  accountId: string,
  target: GeneralCashBalance,
): Cypress.Chainable<unknown> {
  return getGeneralCashBalance(token, accountId).then((current) => {
    const cashDiff = target.cash_balance - current.cash_balance;
    const transferDiff = target.transfer_balance - current.transfer_balance;
    return adjustGeneralCash(token, accountId, cashDiff > 0 ? 'IN' : 'OUT', Math.abs(cashDiff), 'CASH').then(
      () =>
        adjustGeneralCash(
          token,
          accountId,
          transferDiff > 0 ? 'IN' : 'OUT',
          Math.abs(transferDiff),
          'TRANSFER',
        ),
    );
  });
}

/** Vacía Caja General a $0 en efectivo y transferencia (para forzar saldo insuficiente). */
function drainGeneralCashToZero(
  token: string,
): Cypress.Chainable<CashAccountApi> {
  return getGeneralCashAccount(token).then((account) =>
    setGeneralCashBalance(token, account.id, { cash_balance: 0, transfer_balance: 0 }).then(() =>
      getGeneralCashAccount(token),
    ),
  );
}

/** Crea un cliente propio para el spec (DNI y teléfono únicos por corrida). */
function ensureCustomer(token: string): Cypress.Chainable<string> {
  return cy.wrap(null, { log: false }).then(() => {
    // Siempre un cliente propio: otro spec del shard puede haber bloqueado o
    // castigado al primer cliente del seed.

    return cy
      .apiRequest(
        'POST',
        '/customers',
        {
          full_name: 'Cliente Liquidaciones E2E',
          dni: `8${unique()}`.slice(0, 8),
          address: 'Calle E2E 456',
          phone: `381${unique()}`.slice(0, 10),
        },
        token,
      )
      .then((createRes) => {
        expect(createRes.status, 'crear cliente fallback').to.eq(201);
        return (createRes.body as ApiData<{ id: string }>).data.id;
      });
  });
}

/**
 * Crea una venta (SALE) como SELLER y la aprueba como ADMIN, generando una
 * comisión PENDING para el seller (`credit.created_by`). Sin enganche ni
 * cuotas adelantadas → no requiere caja operativa abierta para aprobarse.
 */
function createApprovedSaleCommission(
  adminTok: string,
  sellerTok: string,
  fixture: SaleFixture,
): Cypress.Chainable<string> {
  return ensureCustomer(adminTok).then((customerId) =>
    cy
      .apiRequest(
        'POST',
        '/credits',
        {
          customer_id: customerId,
          type: 'SALE',
          unit_ids: [fixture.unitId],
          installments_count: fixture.installmentsCount,
          payment_frequency: fixture.paymentFrequency,
        },
        sellerTok,
      )
      .then((createRes) => {
        expect(
          createRes.status,
          `crear venta — ${JSON.stringify(createRes.body)}`,
        ).to.eq(201);
        const creditId = (createRes.body as ApiData<{ id: string }>).data.id;
        return cy
          .apiRequest('PATCH', `/credits/${creditId}/approve`, {}, adminTok)
          .then((approveRes) => {
            expect(approveRes.status, 'aprobar venta').to.eq(200);
            return creditId;
          });
      }),
  );
}

/** Suma el total PENDING de comisiones de un usuario. */
function pendingCommissionsTotal(
  token: string,
  userId: string,
): Cypress.Chainable<number> {
  return cy
    .apiRequest(
      'GET',
      `/commissions?user_id=${userId}&status=PENDING`,
      null,
      token,
    )
    .then((res) => {
      expect(res.status, 'listar comisiones pendientes').to.eq(200);
      const commissions = (res.body as ApiData<CommissionApi[]>).data ?? [];
      return commissions.reduce((sum, c) => sum + Number(c.amount), 0);
    });
}

/**
 * Asegura al menos una comisión PENDING > 0 para el seller, creando una venta
 * aprobada si no hay stock/tasa disponible para generar una nueva (en cuyo
 * caso el test que lo invoque debe abortar con skip).
 */
function ensurePendingCommission(
  adminTok: string,
  sellerTok: string,
  sellerUserId: string,
): Cypress.Chainable<number> {
  // Sin catálogo vendible el caso no prueba nada: fallar en vez de pasar en
  // verde salteando las aserciones (antes ocultaba que el fixture nunca servía).
  return cy
    .apiCreateSaleUnit()
    .then((fixture) => createApprovedSaleCommission(adminTok, sellerTok, fixture))
    .then(() => pendingCommissionsTotal(adminTok, sellerUserId))
    .then((total) => {
      expect(total, 'comisión PENDING generada por la venta del test').to.be.greaterThan(0);
      return total;
    });
}

describe('Liquidaciones × Caja Fuerte Central — escenarios límite (real)', () => {
  let adminTok = '';
  let sellerTok = '';
  let sellerId = '';
  let initialGeneralBalance: GeneralCashBalance | null = null;

  before(function () {
    if (!Cypress.env('realAuthEnabled')) this.skip();
    adminToken().then((t) =>
      getGeneralCashAccount(t).then((account) =>
        getGeneralCashBalance(t, account.id).then((balance) => {
          initialGeneralBalance = balance;
        }),
      ),
    );
  });

  // Devuelve Caja General al saldo previo a la suite (CASO 2 la vacía y los
  // ajustes IN de cada caso la mueven), pase o falle cada test.
  // Una corrida fallida puede dejar su unidad de E2E sin vender.
  after(() => {
    cy.apiDeactivateLeftoverSaleUnits();
  });

  after(() => {
    if (initialGeneralBalance === null) return;
    const target = initialGeneralBalance;
    adminToken().then((t) =>
      getGeneralCashAccount(t).then((account) => setGeneralCashBalance(t, account.id, target)),
    );
  });

  // Los casos abren una caja de $10.000 en la jornada de hoy: sin este reset,
  // specs posteriores que desembolsan préstamos chocan con 409 por fondos.
  after(() => {
    adminToken().then((t) => resetToday(t));
  });

  // Cada test usa un vendedor nuevo: sus comisiones y liquidaciones no chocan
  // con corridas previas (UNIQUE user_id + week_start) ni con otros casos.
  // Un usuario nuevo no tiene sueldo fijo, así que totalNet = solo comisiones.
  beforeEach(function () {
    if (!Cypress.env('realAuthEnabled')) this.skip();

    adminToken().then((t) => {
      adminTok = t;
      cy.apiCreateActiveUser('SELLER').then((seller) => {
        sellerTok = seller.token;
        sellerId = seller.id;
      });
    });
  });

  it('CASO 1 — fondos suficientes en Caja General: liquidación EFECTIVO baja el saldo y marca comisiones PAID', () => {
    resetToday(adminTok).then(() => openSession(adminTok, 10000));

    ensurePendingCommission(adminTok, sellerTok, sellerId).then(
      (pendingTotal) => {
        if (pendingTotal <= 0) {
          cy.log(
            'Sin catálogo vendible (producto+tasa+stock) — saltando CASO 1',
          );
          return;
        }

        getGeneralCashAccount(adminTok).then((before) => {
          adjustGeneralCash(adminTok, before.id, 'IN', pendingTotal).then(
            () => {
              cy.apiRequest(
                'POST',
                '/commissions/liquidate',
                { user_id: sellerId, payment_method: 'CASH' },
                adminTok,
              ).then((liquidateRes) => {
                expect(
                  liquidateRes.status,
                  `liquidar — ${JSON.stringify(liquidateRes.body)}`,
                ).to.eq(201);
                const liquidation = (
                  liquidateRes.body as ApiData<{
                    id: string;
                    total_paid: number;
                    cash_session_id: string | null;
                  }>
                ).data;
                expect(Number(liquidation.total_paid)).to.be.closeTo(
                  pendingTotal,
                  0.01,
                );
                // Documenta el modelo real: la liquidación NUNCA se imputa a la
                // caja operativa de la jornada.
                expect(liquidation.cash_session_id).to.be.null;

                getGeneralCashAccount(adminTok).then((after) => {
                  expect(after.current_balance).to.be.closeTo(
                    before.current_balance,
                    0.01,
                  );
                });

                pendingCommissionsTotal(adminTok, sellerId).then(
                  (remaining) => {
                    expect(
                      remaining,
                      'no debe quedar pendiente lo ya liquidado',
                    ).to.eq(0);
                  },
                );
              });
            },
          );
        });
      },
    );
  });

  it('CASO 2 — Caja General sin fondos: liquidación rechaza 409 INSUFFICIENT_BALANCE y revierte (comisiones siguen PENDING)', () => {
    resetToday(adminTok).then(() => openSession(adminTok, 10000));

    ensurePendingCommission(adminTok, sellerTok, sellerId).then(
      (pendingTotal) => {
        if (pendingTotal <= 0) {
          cy.log(
            'Sin catálogo vendible (producto+tasa+stock) — saltando CASO 2',
          );
          return;
        }

        drainGeneralCashToZero(adminTok).then(() => {
          cy.apiRequest(
            'POST',
            '/commissions/liquidate',
            { user_id: sellerId, payment_method: 'CASH' },
            adminTok,
          ).then((liquidateRes) => {
            expect(
              liquidateRes.status,
              JSON.stringify(liquidateRes.body),
            ).to.eq(409);
            expect(liquidateRes.body.message).to.match(/saldo insuficiente/i);

            // La transacción debe revertir por completo: comisiones vuelven a PENDING.
            pendingCommissionsTotal(adminTok, sellerId).then((stillPending) => {
              expect(stillPending).to.be.closeTo(pendingTotal, 0.01);
            });

            getGeneralCashAccount(adminTok).then((account) => {
              expect(account.current_balance).to.eq(0);
            });
          });
        });
      },
    );
  });

  it('CASO 3 — jornada CERRADA (sin caja operativa): la liquidación de todos modos sucede en 201 porque imputa a Caja General, no a la caja operativa', () => {
    ensurePendingCommission(adminTok, sellerTok, sellerId).then(
      (pendingTotal) => {
        // Resetea DESPUÉS de generar la comisión (aprobar la venta abre caja
        // operativa) y NO abre caja: no queda business_day ni cash_session hoy.
        resetToday(adminTok);

        // Confirma la precondición: no hay caja operativa activa.
        cy.apiRequest('GET', '/cash-sessions/active', null, adminTok).then(
          (activeRes) => {
            const activeSession = (
              activeRes.body as ApiData<{ opened_at: string } | null>
            )?.data;
            // La base compartida puede tener una caja vieja olvidada abierta;
            // lo que importa es que la jornada de HOY no tenga caja operativa.
            const openedToday =
              !!activeSession &&
              new Date(activeSession.opened_at).toDateString() ===
                new Date().toDateString();
            expect(openedToday, 'no debe haber caja operativa abierta hoy').to.eq(
              false,
            );
          },
        );

        getGeneralCashAccount(adminTok).then((before) => {
          adjustGeneralCash(adminTok, before.id, 'IN', pendingTotal).then(
            () => {
              cy.apiRequest(
                'POST',
                '/commissions/liquidate',
                { user_id: sellerId, payment_method: 'CASH' },
                adminTok,
              ).then((liquidateRes) => {
                // Comportamiento real documentado: liquidate no valida caja
                // operativa (no hay chequeo NO_ACTIVE_SESSION en esa ruta).
                expect(
                  liquidateRes.status,
                  `liquidar con jornada cerrada — ${JSON.stringify(liquidateRes.body)}`,
                ).to.eq(201);

                pendingCommissionsTotal(adminTok, sellerId).then(
                  (remaining) => {
                    expect(remaining).to.eq(0);
                  },
                );
              });
            },
          );
        });
      },
    );
  });

  // Se aceptan 409 y 201 en la segunda liquidación mientras el cambio de
  // backend (#228) no esté en main/producción. En ninguno puede haber doble pago.
  it('CASO 4 — segunda liquidación en la misma semana: nunca repite el sueldo ni las comisiones ya pagadas', () => {
    const SALARY = 12345;
    const liquidate = () =>
      cy.apiRequest(
        'POST',
        '/commissions/liquidate',
        { user_id: sellerId, payment_method: 'CASH' },
        adminTok,
      );
    type Liquidation = ApiData<{
      commissions_total: number;
      salary_amount: number;
      total_paid: number;
    }>;

    resetToday(adminTok).then(() => openSession(adminTok, 10000));
    cy.apiRequest('PUT', `/commissions/salary/${sellerId}`, { weekly_amount: SALARY }, adminTok)
      .its('status')
      .should('eq', 200);

    ensurePendingCommission(adminTok, sellerTok, sellerId).then((firstPending) => {
      getGeneralCashAccount(adminTok).then((account) => {
        adjustGeneralCash(adminTok, account.id, 'IN', firstPending + SALARY);
        liquidate().then((res) => {
          expect(res.status, JSON.stringify(res.body)).to.eq(201);
          const { data } = res.body as Liquidation;
          expect(Number(data.salary_amount)).to.be.closeTo(SALARY, 0.01);
          expect(Number(data.commissions_total)).to.be.closeTo(firstPending, 0.01);
          expect(Number(data.total_paid)).to.be.closeTo(firstPending + SALARY, 0.01);
        });
        pendingCommissionsTotal(adminTok, sellerId).then((remaining) => {
          expect(remaining, 'la primera comisión quedó paga').to.eq(0);
        });

        // Segunda comisión en la misma semana. Se fondea también el sueldo para
        // que un pago repetido no quede oculto por un rechazo de saldo.
        ensurePendingCommission(adminTok, sellerTok, sellerId).then((secondPending) => {
          adjustGeneralCash(adminTok, account.id, 'IN', secondPending + SALARY);
          getGeneralCashAccount(adminTok).then((before) => {
            liquidate().then((res) => {
              expect(res.status, JSON.stringify(res.body)).to.be.oneOf([201, 409]);

              if (res.status === 409) {
                expect(res.body.message).to.match(/ya fue liquidado/i);
                getGeneralCashAccount(adminTok).then((after) => {
                  expect(Number(after.current_balance)).to.be.closeTo(
                    Number(before.current_balance),
                    0.01,
                  );
                });
                pendingCommissionsTotal(adminTok, sellerId).then((remaining) => {
                  expect(remaining).to.be.closeTo(secondPending, 0.01);
                });
                return;
              }

              const { data } = res.body as Liquidation;
              const expectedBalance = Number(before.current_balance) - secondPending;
              expect(Number(data.salary_amount), 'el sueldo no se repite').to.eq(0);
              expect(Number(data.commissions_total)).to.be.closeTo(secondPending, 0.01);
              expect(Number(data.total_paid)).to.be.closeTo(secondPending, 0.01);
              getGeneralCashAccount(adminTok).then((after) => {
                expect(Number(after.current_balance)).to.be.closeTo(expectedBalance, 0.01);
              });
              pendingCommissionsTotal(adminTok, sellerId).then((remaining) => {
                expect(remaining).to.eq(0);
              });

              // Sin comisiones nuevas, una tercera liquidación no paga nada.
              liquidate().then((third) => {
                expect(third.status, JSON.stringify(third.body)).to.eq(409);
              });
              getGeneralCashAccount(adminTok).then((after) => {
                expect(Number(after.current_balance)).to.be.closeTo(expectedBalance, 0.01);
              });
            });
          });
        });
      });
    });
  });

  it('CASO 5 — rol no liquidable (ADMIN): 409 "Solo se pueden liquidar Vendedores y Cobradores"', () => {
    meId(adminTok).then((adminId) => {
      cy.apiRequest(
        'POST',
        '/commissions/liquidate',
        { user_id: adminId, payment_method: 'CASH' },
        adminTok,
      ).then((res) => {
        expect(res.status, JSON.stringify(res.body)).to.eq(409);
        expect(res.body.message).to.match(/Vendedores y Cobradores/i);
      });
    });
  });

  it('CASO 6 — usuario inexistente: 404 "Usuario no encontrado o inactivo"', () => {
    cy.apiRequest(
      'POST',
      '/commissions/liquidate',
      {
        user_id: '00000000-0000-4000-8000-000000000000',
        payment_method: 'CASH',
      },
      adminTok,
    ).then((res) => {
      expect(res.status, JSON.stringify(res.body)).to.eq(404);
      expect(res.body.message).to.match(/no encontrado/i);
    });
  });

  it('CASO 7 — total neto $0 (sin comisiones pendientes ni sueldo): 409 "No hay monto positivo a liquidar"', () => {
    const dni = `9${unique()}`.slice(0, 8);
    cy.apiCreateUser({
      full_name: 'Cobrador Sin Comisiones E2E',
      dni,
      email: `liq-e2e-${dni}@test.com`,
      address: 'Calle E2E 789',
      role: 'COLLECTOR',
    }).then((created) => {
      const user = (created as { user: { id: string } }).user;

      cy.apiRequest(
        'POST',
        '/commissions/liquidate',
        { user_id: user.id, payment_method: 'CASH' },
        adminTok,
      ).then((res) => {
        expect(res.status, JSON.stringify(res.body)).to.eq(409);
        expect(res.body.message).to.match(/no hay monto positivo/i);
      });
    });
  });

  it('CASO 8 — payment_method TRANSFER: liquida igual contra Caja General y persiste el método', () => {
    resetToday(adminTok).then(() => openSession(adminTok, 10000));

    ensurePendingCommission(adminTok, sellerTok, sellerId).then(
      (pendingTotal) => {
        if (pendingTotal <= 0) {
          cy.log(
            'Sin catálogo vendible (producto+tasa+stock) — saltando CASO 8',
          );
          return;
        }

        getGeneralCashAccount(adminTok).then((before) => {
          adjustGeneralCash(adminTok, before.id, 'IN', pendingTotal, 'TRANSFER').then(
            () => {
              cy.apiRequest(
                'POST',
                '/commissions/liquidate',
                {
                  user_id: sellerId,
                  payment_method: 'TRANSFER',
                  transfer_reference: 'LIQ-TRANSFER-E2E',
                },
                adminTok,
              ).then((res) => {
                expect(res.status, JSON.stringify(res.body)).to.eq(201);
                const liquidation = (
                  res.body as ApiData<{ payment_method: string }>
                ).data;
                expect(liquidation.payment_method).to.eq('TRANSFER');

                getGeneralCashAccount(adminTok).then((after) => {
                  expect(after.current_balance).to.be.closeTo(
                    before.current_balance,
                    0.01,
                  );
                });
              });
            },
          );
        });
      },
    );
  });

  it('CASO 9 — sueldo fijo + comisiones: total_paid suma ambos componentes', () => {
    resetToday(adminTok).then(() => openSession(adminTok, 10000));
    const SALARY = 12345;

    cy.apiRequest(
      'PUT',
      `/commissions/salary/${sellerId}`,
      { weekly_amount: SALARY },
      adminTok,
    )
      .its('status')
      .should('eq', 200);

    ensurePendingCommission(adminTok, sellerTok, sellerId).then(
      (pendingTotal) => {
        if (pendingTotal <= 0) {
          cy.log(
            'Sin catálogo vendible (producto+tasa+stock) — saltando CASO 9',
          );
          return;
        }

        const expectedTotal = pendingTotal + SALARY;

        getGeneralCashAccount(adminTok).then((before) => {
          adjustGeneralCash(adminTok, before.id, 'IN', expectedTotal).then(
            () => {
              cy.apiRequest(
                'POST',
                '/commissions/liquidate',
                { user_id: sellerId, payment_method: 'CASH' },
                adminTok,
              ).then((res) => {
                expect(res.status, JSON.stringify(res.body)).to.eq(201);
                const liquidation = (
                  res.body as ApiData<{
                    commissions_total: number;
                    salary_amount: number;
                    total_paid: number;
                  }>
                ).data;
                expect(Number(liquidation.salary_amount)).to.be.closeTo(
                  SALARY,
                  0.01,
                );
                expect(Number(liquidation.total_paid)).to.be.closeTo(
                  expectedTotal,
                  0.01,
                );

                // Se sumó expectedTotal (ajuste IN) y la liquidación lo
                // descontó: el saldo vuelve al valor leído antes del ajuste.
                getGeneralCashAccount(adminTok).then((after) => {
                  expect(after.current_balance).to.be.closeTo(
                    before.current_balance,
                    0.01,
                  );
                });
              });
            },
          );
        });
      },
    );
  });

  it('CASO 10 — payment_method inválido (MIXED no soportado en liquidación): 400 validación', () => {
    cy.apiRequest(
      'POST',
      '/commissions/liquidate',
      { user_id: sellerId, payment_method: 'MIXED' },
      adminTok,
    ).then((res) => {
      expect(res.status, JSON.stringify(res.body)).to.eq(400);
    });
  });

  // CASO NO CUBIERTO — Caja General inactiva (ACCOUNT_INACTIVE, 409): no existe
  // endpoint público para desactivar cash_accounts (cashAccounts.routes.js no
  // expone PATCH .../deactivate). Requeriría tocar la BD directamente, fuera
  // del alcance de un test E2E por API.
});
