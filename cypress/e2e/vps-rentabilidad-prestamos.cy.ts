/**
 * Reportes → Rentabilidad (vpsClaudio): préstamos activos, período elegido,
 * tortas con porcentajes y evolución, en desktop y mobile.
 */

const REPORT = {
  date_from: '2026-12-01',
  date_to: '2026-12-31',
  group_by: 'week',
  period: {
    disbursed: { count: 3, amount: 4000000, expected_interest: 900000 },
    collected: { capital: 1540000, interest: 385000, penalty: 50000, renewals: 400000, total: 2375000 },
    profit: { interest: 385000, penalty: 50000, renewals: 400000, total: 835000 },
    write_offs: { count: 1, balance: 625000, capital_lost: 500000 },
  },
  portfolio: {
    active_loans: 4,
    capital_lent: 4300000,
    capital_recovered: 1540000,
    capital_outstanding: 2760000,
    interest_expected: 960000,
    interest_collected: 385000,
    interest_pending: 575000,
    penalty_pending: 40000,
    overdue_pending: 975000,
    upcoming_30_days: 2400000,
    aging: [
      { bucket: 'CURRENT', loans: 1, capital: 2000000 },
      { bucket: '1_30', loans: 1, capital: 260000 },
      { bucket: '31_60', loans: 1, capital: 300000 },
      { bucket: '61_90', loans: 1, capital: 200000 },
      { bucket: '90_PLUS', loans: 0, capital: 0 },
    ],
  },
  series: [
    {
      period_start: '2026-11-30',
      disbursed_count: 1,
      disbursed: 1000000,
      capital: 500000,
      interest: 125000,
      penalty: 50000,
      renewals: 0,
    },
    {
      period_start: '2026-12-07',
      disbursed_count: 2,
      disbursed: 3000000,
      capital: 1040000,
      interest: 260000,
      penalty: 0,
      renewals: 400000,
    },
  ],
};

const stubPage = (): void => {
  cy.intercept('GET', '**/api/notifications/unread-count*', {
    statusCode: 200,
    body: { ok: true, data: { count: 0 } },
  });
  cy.intercept('GET', '**/api/cash-sessions/active', { statusCode: 200, body: { ok: true, data: null } });
  cy.intercept('GET', '**/api/reports/loans-profitability*', (req) => {
    req.reply({
      statusCode: 200,
      body: {
        ok: true,
        data: {
          ...REPORT,
          date_from: req.query['date_from'],
          date_to: req.query['date_to'],
          group_by: req.query['group_by'],
        },
      },
    });
  }).as('report');
};

const expectNoHorizontalScroll = (): void => {
  cy.document().then((doc) => {
    expect(doc.documentElement.scrollWidth, 'sin scroll horizontal').to.be.lte(
      doc.documentElement.clientWidth,
    );
  });
};

[
  { name: 'desktop', size: [1280, 800] as const },
  { name: 'mobile', size: [375, 667] as const },
].forEach(({ name, size }) => {
  describe(`Reportes — Rentabilidad de préstamos — ${name}`, () => {
    beforeEach(() => {
      cy.viewport(size[0], size[1]);
      stubPage();
      cy.loginAs('ADMIN', '/admin/reports?tab=loansProfitability');
      cy.wait('@report');
    });

    it('arranca en el mes actual agrupado por semana y muestra los totales', () => {
      cy.get('@report.all').should('have.length', 1);
      cy.get('@report').its('request.query.group_by').should('eq', 'week');
      cy.get('[data-cy="lp-kpi-capital-lent"]').should('contain', '4.300.000');
      cy.get('[data-cy="lp-kpi-interest-expected"]').should('contain', '960.000');
      cy.get('[data-cy="lp-kpi-interest-collected"]').should('contain', '385.000');
      cy.get('[data-cy="lp-kpi-total"]').should('contain', '5.260.000');
      cy.get('[data-cy="lp-kpi-period-profit"]').should('contain', '835.000');
      expectNoHorizontalScroll();
    });

    it('dibuja los cuatro gráficos con su leyenda en porcentajes', () => {
      ['collected', 'debt'].forEach((pie) => {
        cy.get(`[data-cy="lp-pie-${pie}"]`)
          .scrollIntoView()
          .find('[data-cy="lp-stacked-bar"]')
          .should('be.visible');
      });
      cy.get('[data-cy="lp-pie-profit"]')
        .scrollIntoView()
        .find('[data-cy="lp-meter"]')
        .should('be.visible')
        .and('have.attr', 'aria-valuenow', '40.1');
      cy.get('[data-cy="lp-pie-aging"]')
        .scrollIntoView()
        .find('[data-cy="lp-bar-fill"]')
        .should('have.length', 5);
      cy.get('[data-cy="lp-pie-debt"] [data-cy="lp-legend-item"]')
        .first()
        .should('contain', 'Capital en la calle')
        .and('contain', '81,8%');
      cy.get('[data-cy="lp-pie-collected"] [data-cy="lp-legend-item"]').should('have.length', 4);
      expectNoHorizontalScroll();
    });

    it('"Año" pide el año completo agrupado por mes y las flechas lo recorren', () => {
      cy.get('[data-cy="lp-granularity-year"]').click();
      cy.wait('@report').its('request.query').should('include', { group_by: 'month' });
      cy.get('[data-cy="lp-period-label"]').invoke('text').should('match', /^\s*\d{4}\s*$/);

      cy.get('[data-cy="lp-period-label"]')
        .invoke('text')
        .then((year) => {
          cy.get('[data-cy="lp-prev"]').click();
          cy.wait('@report')
            .its('request.query.date_from')
            .should('eq', `${Number(year.trim()) - 1}-01-01`);
        });
      cy.get('[data-cy="lp-today"]').click();
      cy.wait('@report');
      expectNoHorizontalScroll();
    });

    it('mientras llega el período nuevo atenúa los números y avisa', () => {
      cy.intercept('GET', '**/api/reports/loans-profitability*', (req) => {
        req.reply({ delay: 800, statusCode: 200, body: { ok: true, data: REPORT } });
      }).as('slowReport');
      cy.get('[data-cy="lp-next"]').click();
      cy.get('[data-cy="lp-updating"]').should('exist');
      cy.get('[data-cy="lp-content"]').should('have.attr', 'aria-busy', 'true');
      cy.wait('@slowReport');
      cy.get('[data-cy="lp-updating"]').should('not.exist');
      cy.get('[data-cy="lp-content"]').should('have.attr', 'aria-busy', 'false');
    });

    it('si el back falla muestra su mensaje, y "Hoy" lo vuelve a cargar', () => {
      cy.intercept('GET', '**/api/reports/loans-profitability*', {
        statusCode: 400,
        body: { ok: false, message: 'date_from no puede ser posterior a date_to.' },
      }).as('fail');
      cy.get('[data-cy="lp-next"]').click();
      cy.wait('@fail');
      cy.get('app-error-state').should('contain', 'date_from no puede ser posterior a date_to.');
      cy.get('[data-cy="lp-kpi-total"]').should('not.exist');

      stubPage();
      cy.get('[data-cy="lp-today"]').click();
      cy.wait('@report');
      cy.get('[data-cy="lp-kpi-total"]').should('contain', '5.260.000');
      expectNoHorizontalScroll();
    });

    it('muestra la evolución del período', () => {
      const selector = name === 'mobile' ? 'lp-series-card' : 'lp-series-row';
      cy.get(`[data-cy="${selector}"]`).should('have.length', 2);
      cy.get(`[data-cy="${selector}"]`).last().scrollIntoView().should('be.visible').and('contain', '660.000');
      expectNoHorizontalScroll();
    });
  });
});
