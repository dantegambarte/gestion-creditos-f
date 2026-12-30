/**
 * SUITE: Liquidaciones de comisiones (#243), API simulada.
 *
 * Guardar, liquidar ahora, editar, pagar agregando el sueldo y cancelar, en
 * escritorio y móvil, sin scroll horizontal y con la caja cerrada.
 */

const SALARY = 20000;
/** Miércoles: la semana en curso empieza el lunes 28/12/2026. */
const NOW = new Date('2026-12-30T12:00:00-03:00').getTime();
const WEEK = '2026-12-28';
const LATE_WEEK = '2026-12-21';

const commission = (
  id: string,
  customer: string,
  amount: number,
  liquidationId: string | null,
) => ({
  id,
  user_id: 'u-1',
  credit_id: `cr-${id}`,
  amount,
  status: 'PENDING',
  week_start: '2026-12-07',
  week_end: '2026-12-12',
  created_at: '2026-12-07T10:00:00Z',
  user_name: 'Vera Quintana',
  user_role: 'SELLER',
  credit_type: 'SALE',
  credit_amount: 100000,
  sale_amount: 150000,
  customer_name: customer,
  products: [{ title: 'Heladera', color: null, size: null, capacity: null, quantity: 1 }],
  liquidation_id: liquidationId,
  installments_paid: 3,
  installments_total: 12,
});

const liquidation = (over: Record<string, unknown> = {}) => ({
  id: 'liq-1',
  user_id: 'u-1',
  user_name: 'Vera Quintana',
  user_role: 'SELLER',
  status: 'PENDING',
  week_start: '2026-12-07',
  week_end: '2026-12-12',
  commissions_total: 8000,
  salary_amount: 0,
  total_paid: 8000,
  commissions_count: 1,
  salary_week_start: null,
  payment_method: null,
  transfer_reference: null,
  paid_at: null,
  paid_by: null,
  paid_by_name: null,
  created_by: 'admin-1',
  created_at: '2026-12-13T10:00:00Z',
  cancelled_by: null,
  cancelled_at: null,
  cancel_reason: null,
  ...over,
});

const available = [
  commission('c1', 'Nadia Ferreyra', 12000, null),
  commission('c2', 'Bruno Salvatierra', 4500.5, null),
];

const VIEWPORTS: [string, number, number][] = [
  ['escritorio', 1280, 720],
  ['móvil', 375, 667],
];

/** Simula la API; las rutas declaradas después tienen prioridad. */
function stubApi(): void {
  cy.intercept('**/api/**', { statusCode: 200, body: { ok: true, data: [] } });
  cy.intercept('GET', '**/api/cash-sessions/active*', { body: { ok: true, data: null } });
  cy.intercept('GET', '**/api/users*', {
    body: {
      ok: true,
      data: [{ id: 'u-1', full_name: 'Vera Quintana', role: 'SELLER', status: 'ACTIVE' }],
    },
  });
  cy.intercept('GET', '**/api/commissions/salary/*', {
    body: { ok: true, data: { user_id: 'u-1', weekly_amount: SALARY, active: true } },
  });
  cy.intercept('GET', /\/api\/commissions\?/, { body: { ok: true, data: available } }).as(
    'commissions',
  );
  cy.intercept('GET', '**/api/commissions/liquidations?*', {
    body: { ok: true, data: [liquidation()], summary: { total_to_pay: 8000 } },
  }).as('liquidations');
  cy.intercept('GET', '**/api/commissions/liquidations/liq-1', {
    body: {
      ok: true,
      data: liquidation({ commissions: [commission('c9', 'Iván Lozano', 8000, 'liq-1')] }),
    },
  });
  cy.intercept('POST', '**/api/commissions/liquidations', {
    statusCode: 201,
    body: { ok: true, data: liquidation() },
  }).as('create');
  cy.intercept('PUT', '**/api/commissions/liquidations/liq-1', {
    body: { ok: true, data: liquidation() },
  }).as('update');
  cy.intercept('POST', '**/api/commissions/liquidations/liq-1/pay', {
    body: { ok: true, data: liquidation({ status: 'PAID' }) },
  }).as('pay');
  cy.intercept('PATCH', '**/api/commissions/liquidations/liq-1/cancel', {
    body: { ok: true, data: liquidation({ status: 'CANCELLED' }) },
  }).as('cancel');
}

function noHorizontalScroll(): void {
  cy.window().then((win) => {
    expect(win.document.documentElement.scrollWidth).to.be.lte(win.innerWidth);
    const main = win.document.querySelector('.ff-shell__main');
    if (main) expect(main.scrollWidth).to.be.lte(main.clientWidth);
  });
}

function chooseEmployee(): void {
  cy.get('[data-cy="available-employee-filter"] .p-dropdown').click();
  cy.contains('.p-dropdown-item', 'Vera Quintana').click();
  cy.wait('@commissions');
}

function selectAll(): void {
  cy.get('[data-cy="commissions-select-all"]').check();
}

function openLiquidations(): void {
  cy.contains('.ff-tab', 'Liquidaciones').click();
}

/** El texto del selector cerrado se ve completo, sin puntos suspensivos. */
function labelFits(): void {
  cy.get('[data-cy="salary-week"] .p-dropdown-label').should(([label]) => {
    expect(label.scrollWidth).to.be.lte(label.clientWidth);
  });
}

function chooseWeek(label: string): void {
  cy.get('[data-cy="salary-week"] .p-dropdown').click();
  cy.contains('.p-dropdown-item', label).click();
}

/** Botón de acción visible (tabla en escritorio, tarjeta en móvil). */
function rowAction(name: string) {
  // En móvil la tarjeta puede quedar debajo del pliegue: se desplaza hasta ella.
  return cy
    .get(`[data-cy="liquidation-${name}"] button`)
    .filter((_, el) => el.getClientRects().length > 0)
    .first()
    .scrollIntoView();
}

/** Elige un día del mes en curso en el calendario "from" o "to". */
function pickDay(which: 'from' | 'to', day: number): void {
  cy.get(`[data-cy="liquidations-date-${which}"] input`).click();
  cy.get('.p-datepicker-calendar td:not(.p-datepicker-other-month) > span')
    .contains(new RegExp(`^\\s*${day}\\s*$`))
    .click();
  cy.get('.p-datepicker').should('not.exist');
}

/** Espera a que el último pedido del listado de liquidadas tenga esos parámetros. */
function lastPaidRequest(...params: string[]): void {
  cy.get('@paidList.all').should((calls) => {
    const all = calls as unknown as { request: { url: string } }[];
    const url = all[all.length - 1]?.request.url ?? '';
    params.forEach((param) => expect(url).to.include(param));
  });
}

describe('Liquidaciones de comisiones (#243)', () => {
  VIEWPORTS.forEach(([label, width, height]) => {
    describe(`${label} ${width}×${height}`, () => {
      beforeEach(() => {
        cy.viewport(width, height);
        stubApi();
        cy.clock(NOW, ['Date']);
        cy.loginAs('ADMIN', '/admin/commissions');
        cy.wait('@commissions');
        cy.wait('@liquidations');
      });

      it('sin empleado muestra todas, sin checks y con aviso', () => {
        cy.get('[data-cy="choose-employee-hint"]').should('be.visible');
        cy.get('[data-cy="commission-check"]').should('not.exist');
        cy.contains(':visible', '3 de 12').should('exist');
        noHorizontalScroll();
      });

      it('guarda una liquidación', () => {
        chooseEmployee();
        cy.get('[data-cy="save-liquidation"] button').should('be.disabled');
        selectAll();
        cy.get('[data-cy="selected-total"]').should('contain.text', '16.500,50');
        noHorizontalScroll();
        cy.get('[data-cy="save-liquidation"] button').click();
        cy.wait('@create')
          .its('request.body')
          .should('deep.equal', {
            user_id: 'u-1',
            commission_ids: ['c1', 'c2'],
            include_salary: false,
          });
      });

      it('después de guardar no permite repetir el borrador de sueldo', () => {
        let posts = 0;
        cy.intercept('POST', '**/api/commissions/liquidations', (req) => {
          posts++;
          req.reply({ statusCode: 201, body: { ok: true, data: liquidation() } });
        }).as('createOnce');
        chooseEmployee();
        selectAll();
        cy.get('[data-cy="include-salary"]').check();
        // La recarga tarda: la limpieza no puede depender de ella.
        cy.intercept('GET', /\/api\/commissions\?/, {
          delay: 3000,
          body: { ok: true, data: available },
        });
        cy.get('[data-cy="save-liquidation"] button').click();
        cy.wait('@createOnce');
        cy.get('[data-cy="include-salary"]', { timeout: 1000 }).should('not.be.checked');
        cy.get('[data-cy="save-liquidation"] button').should('be.disabled');
        cy.get('[data-cy="pay-now"] button')
          .should('be.disabled')
          .then(() => expect(posts).to.eq(1));
      });

      it('liquida ahora con el total mostrado', () => {
        chooseEmployee();
        selectAll();
        cy.get('[data-cy="include-salary"]').check();
        cy.get('[data-cy="pay-now"] button').click();
        cy.get('[data-cy="confirm-total"]').should('contain.text', '36.500,50');
        cy.get('[data-cy="confirm-submit"] button').click();
        cy.wait('@create')
          .its('request.body')
          .should('deep.equal', {
            user_id: 'u-1',
            commission_ids: ['c1', 'c2'],
            include_salary: true,
            salary_week_start: WEEK,
            payment: { payment_method: 'CASH', expected_total: 36500.5 },
          });
      });

      it('paga la semana atrasada y la actual como dos liquidaciones, una solo sueldo', () => {
        chooseEmployee();
        selectAll();
        cy.get('[data-cy="salary-week"]').should('not.exist');
        cy.get('[data-cy="include-salary"]').check();
        cy.get('[data-cy="salary-week"]').should(
          'contain.text',
          'Actual: 28/12/2026 al 03/01/2027',
        );
        labelFits();
        cy.get('[data-cy="salary-week"] .p-dropdown').invoke('outerHeight').should('be.gte', 40);
        if (width < 768) {
          cy.get('[data-cy="salary-week"] .p-dropdown').invoke('outerHeight').should('be.gte', 44);
        }
        chooseWeek('21/12/2026 al 27/12/2026');
        noHorizontalScroll();
        cy.get('[data-cy="salary-week"]').scrollIntoView();
        cy.screenshot(`semana-sueldo-${width}`, { capture: 'viewport' });
        cy.get('[data-cy="save-liquidation"] button').click();
        cy.wait('@create')
          .its('request.body')
          .should('deep.equal', {
            user_id: 'u-1',
            commission_ids: ['c1', 'c2'],
            include_salary: true,
            salary_week_start: LATE_WEEK,
          });
        // La segunda es solo sueldo y vuelve a la semana en curso.
        cy.get('[data-cy="include-salary"]').should('not.be.checked').check();
        cy.get('[data-cy="salary-week"]').should('contain.text', 'Actual:');
        cy.get('[data-cy="pay-now"] button').click();
        cy.get('[data-cy="confirm-dialog"] [data-cy="salary-week"]')
          .should('contain.text', 'Actual: 28/12/2026 al 03/01/2027')
          .scrollIntoView();
        labelFits();
        noHorizontalScroll();
        cy.screenshot(`semana-sueldo-confirmacion-${width}`, { capture: 'viewport' });
        cy.get('[data-cy="confirm-submit"] button').click();
        cy.wait('@create')
          .its('request.body')
          .should('deep.equal', {
            user_id: 'u-1',
            commission_ids: [],
            include_salary: true,
            salary_week_start: WEEK,
            payment: { payment_method: 'CASH', expected_total: SALARY },
          });
      });

      it('si la semana está tomada muestra el mensaje y deja elegir otra', () => {
        cy.intercept('POST', '**/api/commissions/liquidations/liq-1/pay', {
          statusCode: 409,
          body: {
            ok: false,
            code: 'SALARY_WEEK_TAKEN',
            message: 'Otra liquidación pendiente ya tiene esa semana',
          },
        }).as('taken');
        openLiquidations();
        rowAction('pay').click();
        cy.get('[data-cy="confirm-add-salary"]').check();
        cy.get('[data-cy="confirm-submit"] button').click();
        cy.wait('@taken');
        cy.contains('Otra liquidación pendiente ya tiene esa semana').should('be.visible');
        cy.get('[data-cy="confirm-add-salary"]').should('be.checked');
        cy.get('[data-cy="salary-week"] .p-dropdown').should('not.have.class', 'p-disabled');
      });

      it('en la edición entra la semana y el primer Escape cierra solo la lista', () => {
        openLiquidations();
        rowAction('edit').click();
        cy.get('[data-cy="edit-include-salary"]').check();
        cy.get('[data-cy="salary-week"]').should('contain.text', 'Actual:').scrollIntoView();
        labelFits();
        cy.screenshot(`semana-sueldo-edicion-${width}`, { capture: 'viewport' });
        cy.get('[data-cy="salary-week"] .p-dropdown').click();
        cy.get('.p-dropdown-panel').should('be.visible');
        // Clic en el borde de la lista: el foco queda en el body.
        cy.get('.p-overlay-content').click(1, 1);
        cy.get('body').type('{esc}');
        cy.get('.p-dropdown-panel').should('not.exist');
        cy.get('[data-cy="edit-include-salary"]').should('be.checked');
        cy.get('[data-cy="salary-week"] [role="combobox"]').focus().type('{esc}');
        cy.get('[data-cy="edit-dialog"]').should('not.exist');
      });

      it('edita una pendiente', () => {
        openLiquidations();
        noHorizontalScroll();
        if (width < 768) {
          ['view', 'edit', 'pay', 'cancel'].forEach((action) =>
            rowAction(action).invoke('outerHeight').should('be.gte', 44),
          );
        }
        rowAction('edit').click();
        cy.get('[data-cy="edit-total"]').should('contain.text', '8.000');
        cy.get('[data-cy="edit-dialog"] [data-cy="commissions-select-all"]').check();
        cy.get('[data-cy="edit-submit"] button').click();
        cy.wait('@update')
          .its('request.body')
          .should('deep.equal', { commission_ids: ['c9', 'c1', 'c2'], include_salary: false });
      });

      it('paga una pendiente agregando el sueldo, con la caja cerrada', () => {
        openLiquidations();
        rowAction('pay').click();
        cy.get('[data-cy="confirm-total"]').should('contain.text', '8.000');
        cy.get('[data-cy="confirm-add-salary"]').check();
        cy.get('[data-cy="confirm-total"]').should('contain.text', '28.000');
        cy.get('[data-cy="confirm-submit"] button').click();
        cy.wait('@pay').its('request.body').should('deep.equal', {
          payment_method: 'CASH',
          expected_total: 28000,
          include_salary: true,
          salary_week_start: WEEK,
        });
        cy.wait('@liquidations');
      });

      it('avisa si el sueldo cambió y paga con el nuevo total', () => {
        cy.intercept('GET', '**/api/commissions/liquidations?*', {
          body: {
            ok: true,
            data: [liquidation({ salary_amount: 15000, total_paid: 23000 })],
            summary: { total_to_pay: 23000 },
          },
        });
        cy.intercept('GET', '**/api/commissions/liquidations/liq-1', {
          body: { ok: true, data: liquidation({ salary_amount: 15000, total_paid: 23000 }) },
        });
        openLiquidations();
        rowAction('pay').click();
        cy.get('[data-cy="confirm-salary-changed"]')
          .should('contain.text', '15.000')
          .and('contain.text', '20.000');
        cy.get('[data-cy="confirm-total"]').should('contain.text', '28.000');
        noHorizontalScroll();
        cy.get('[data-cy="confirm-submit"] button').click();
        cy.wait('@pay').its('request.body').should('deep.equal', {
          payment_method: 'CASH',
          expected_total: 28000,
          salary_week_start: WEEK,
        });
      });

      it('cancela una pendiente con motivo obligatorio', () => {
        openLiquidations();
        rowAction('cancel').click();
        cy.get('[data-cy="confirm-submit"] button').should('be.disabled');
        cy.get('[data-cy="confirm-reason"]').type('Cargada dos veces');
        cy.get('[data-cy="confirm-submit"] button').click();
        cy.wait('@cancel')
          .its('request.body')
          .should('deep.equal', { reason: 'Cargada dos veces' });
      });

      it('muestra el aviso si la liquidada no trae detalle', () => {
        const paid = liquidation({
          status: 'PAID',
          payment_method: 'CASH',
          paid_at: '2026-12-14T10:00:00Z',
          paid_by_name: 'Admin Demo',
        });
        cy.intercept('GET', '**/api/commissions/liquidations?*', {
          body: { ok: true, data: [paid], summary: { total_to_pay: 0 } },
        });
        cy.intercept('GET', '**/api/commissions/liquidations/liq-1', {
          body: { ok: true, data: { ...paid, commissions: [] } },
        });
        openLiquidations();
        cy.get('[data-cy="liquidations-status-filter"] .p-dropdown').click();
        cy.contains('.p-dropdown-item', 'Liquidadas').click();
        cy.get('[data-cy="liquidation-edit"]').should('not.exist');
        rowAction('view').click();
        cy.contains('Liquidación anterior al nuevo sistema: sin detalle de comisiones').should(
          'be.visible',
        );
        noHorizontalScroll();
      });

      it('sin empleado no deja exportar el listado y el filtro espera a las liquidadas', () => {
        openLiquidations();
        cy.contains('Elegí un empleado para exportar su listado').should('be.visible');
        cy.get('[data-cy="export-list-pdf"] button').should('be.disabled');
        cy.get('[data-cy="export-list-excel"] button').should('be.disabled');
        cy.get('[data-cy="liquidations-date-filter"] input').should('be.disabled');
        cy.get('[data-cy="date-filter-hint"]').should('be.visible');
        if (width < 768) {
          cy.get('[data-cy^="export-list-"] button').then((buttons) => {
            const [pdf, excel] = buttons.toArray().map((b) => b.getBoundingClientRect());
            expect(pdf.height).to.be.gte(44);
            expect(excel.height).to.eq(pdf.height);
          });
          cy.get('[data-cy^="export-list-"] .p-button-label').each((label) => {
            const lineHeight = parseFloat(getComputedStyle(label[0]).lineHeight);
            const fontSize = parseFloat(getComputedStyle(label[0]).fontSize);
            expect(label[0].getBoundingClientRect().height).to.be.lt(
              2 * (lineHeight || fontSize * 1.2),
            );
          });
        }
        noHorizontalScroll();
      });

      it('filtra por fecha de pago y descarga el listado en PDF y Excel', () => {
        const paid = liquidation({
          status: 'PAID',
          payment_method: 'CASH',
          paid_at: '2026-12-14T10:00:00Z',
          paid_by_name: 'Admin Demo',
        });
        cy.intercept('GET', '**/api/commissions/liquidations?*', (req) => {
          const data = req.query['include_commissions']
            ? [{ ...paid, commissions: [commission('c9', 'Iván Lozano', 8000, 'liq-1')] }]
            : [paid];
          req.reply({ body: { ok: true, data, summary: { total_to_pay: 0 } } });
        }).as('paidList');
        cy.intercept('GET', '**/api/commissions/liquidations/liq-1', {
          body: {
            ok: true,
            data: { ...paid, commissions: [commission('c9', 'Iván Lozano', 8000, 'liq-1')] },
          },
        });
        openLiquidations();
        cy.get('[data-cy="liquidations-status-filter"] .p-dropdown').click();
        cy.contains('.p-dropdown-item', 'Liquidadas').click();
        cy.wait('@paidList');
        cy.get('[data-cy="liquidations-employee-filter"] .p-dropdown').click();
        cy.contains('.p-dropdown-item', 'Vera Quintana').click();
        cy.wait('@paidList');
        pickDay('from', 1);
        lastPaidRequest('date_from=2026-12-01');
        pickDay('to', 20);
        lastPaidRequest('date_to=2026-12-20');
        cy.get('[data-cy="paid-total"]').should('contain.text', '8.000');
        noHorizontalScroll();

        const name = 'cypress/downloads/liquidaciones-vera-quintana-2026-12-01-2026-12-20';
        cy.get('[data-cy="export-list-pdf"] button').click();
        lastPaidRequest('include_commissions=true', 'user_id=u-1', 'date_to=2026-12-20');
        cy.readFile(`${name}.pdf`, 'latin1', { timeout: 15000 })
          .should('contain', 'Recib')
          .and('contain', 'Total general');
        cy.get('[data-cy="export-list-excel"] button').should('be.enabled').click();
        cy.readFile(`${name}.xlsx`, 'latin1', { timeout: 15000 }).should('match', /^PK/);

        rowAction('pdf').click();
        cy.readFile('cypress/downloads/liquidacion-vera-quintana-2026-12-14-liq-1.pdf', 'latin1', {
          timeout: 15000,
        }).should('contain', 'Recib');
      });
    });
  });
});
