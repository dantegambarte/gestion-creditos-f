/**
 * #234 — Detalle de operación (admin y vendedor, desktop y mobile): el nombre del
 * cliente se ve muy destacado en el encabezado y sin cortarse. Desde 1024 px
 * aparece solo ahí; debajo, donde las columnas se apilan y el encabezado queda
 * fuera de vista, la franja de contexto del cronograma lo repite. La franja
 * muestra lo pagado junto a lo que falta, sin montarse sobre las pestañas
 * Cronograma / Cobros. La página no tiene scroll horizontal y las acciones de la
 * tabla siguen al alcance dentro de su propio scroll.
 */

const CREDIT_ID = 'cred-234';
const CUSTOMER = 'María Fernanda de los Ángeles Etchegaray Villanueva Rodríguez';

const rawInstallment = (n: number, due: string, paid: number, status: string) => ({
  id: `inst-234-${n}`,
  installment_number: n,
  due_date: due,
  original_due_date: null,
  amount_due: 60000,
  amount_paid: paid,
  penalty_amount: 0,
  status,
  paid_at: null,
  generation_type: null,
  paid_method: null,
  paid_by_name: null,
  next_visit_date: null,
  next_visit_scheduled_by_name: null,
  pending_precarga_amount: 0,
});

/** Venta con anticipo de $ 20.000 y cuotas pagada, parcial y pendiente. */
const CREDIT = {
  id: CREDIT_ID,
  type: 'SALE',
  payment_condition: 'FINANCED',
  total_amount: 200000,
  installments_count: 3,
  payment_frequency: 'MONTHLY',
  interest_rate: 0,
  status: 'ACTIVE',
  created_at: '2026-10-01T00:00:00Z',
  approved_at: '2026-10-01T00:00:00Z',
  customer_id: 'cust-234',
  customer_name: CUSTOMER,
  customer_dni: '40234234',
  created_by_id: 'usr-002',
  created_by_name: 'Vendedor Demo',
  rejection_reason: null,
  notes: null,
  approved_by: 'Admin',
  customer_phone: null,
  units: [],
  installments: [
    rawInstallment(1, '2026-11-01', 60000, 'PAID'),
    rawInstallment(2, '2026-12-01', 30000, 'PARTIAL'),
    rawInstallment(3, '2027-01-01', 0, 'PENDING'),
  ],
  down_payment: 20000,
  financed_amount: 180000,
  down_payment_method: 'CASH',
  down_payment_transfer_reference: null,
  settled_at: null,
  settlement_amount: null,
  settlement_type: null,
};

const DIRECT_PAYMENT = { cy: 'installment-direct-payment', dialog: 'Registrar cobro' };
const SCHEDULE_VISIT = { cy: 'installment-schedule-visit', dialog: 'Programar visita' };

const ROLES = [
  {
    role: 'ADMIN',
    path: `/admin/operations/${CREDIT_ID}`,
    actions: [DIRECT_PAYMENT, SCHEDULE_VISIT],
  },
  { role: 'SELLER', path: `/seller/operations/${CREDIT_ID}`, actions: [SCHEDULE_VISIT] },
] as const;

const VIEWPORTS = [
  { name: 'Desktop', width: 1280, height: 900 },
  { name: 'Laptop', width: 1024, height: 768 },
  { name: 'Mobile', width: 375, height: 667 },
] as const;

/** Texto de un elemento con los espacios normalizados (el ARS usa espacio duro). */
const normalized = (el: JQuery<HTMLElement>): string => el.text().replace(/\s+/g, ' ').trim();

/** Verifica que la caja de `el` quede dentro de la caja de `container`, en horizontal. */
const expectInside = (el: Element, container: Element, label: string): void => {
  const inner = el.getBoundingClientRect();
  const outer = container.getBoundingClientRect();
  expect(inner.width, `${label}: ancho`).to.be.greaterThan(0);
  expect(inner.left, `${label}: borde izquierdo`).to.be.at.least(outer.left - 0.5);
  expect(inner.right, `${label}: borde derecho`).to.be.at.most(outer.right + 0.5);
  expect(inner.top, `${label}: borde superior`).to.be.at.least(outer.top - 0.5);
  expect(inner.bottom, `${label}: borde inferior`).to.be.at.most(outer.bottom + 0.5);
};

/** Abre el detalle del crédito simulado con el rol indicado. */
const openDetail = (role: (typeof ROLES)[number]['role'], path: string): void => {
  // Con el token simulado el back real respondería 401 en estas.
  cy.intercept('GET', '**/api/notifications/unread-count', {
    body: { ok: true, data: { count: 0 } },
  });
  cy.intercept('GET', '**/api/cash-sessions/active', { body: { ok: true, data: null } });
  cy.intercept('GET', new RegExp(`/api/credits/${CREDIT_ID}$`), {
    body: { ok: true, data: CREDIT },
  }).as('getCredit');
  cy.loginAs(role, path);
  cy.wait('@getCredit');
};

ROLES.forEach(({ role, path, actions }) => {
  describe(`#234 Cliente en la franja — ${role} Tablet`, () => {
    it('muestra el nombre en la franja con las columnas apiladas', () => {
      cy.viewport(768, 1024);
      openDetail(role, path);
      cy.get('[data-cy="credit-schedule-customer"]')
        .scrollIntoView()
        .should('be.visible')
        .and('have.text', CUSTOMER);
    });
  });

  VIEWPORTS.forEach((vp) => {
    describe(`#234 Cliente y pagado en el detalle — ${role} ${vp.name}`, () => {
      const isMobile = vp.width < 768;
      const nameSize = vp.width >= 1024 ? '36px' : '30px';

      beforeEach(() => {
        cy.viewport(vp.width, vp.height);
        openDetail(role, path);
      });

      it(`muestra el nombre completo en el encabezado, en ${nameSize} y sin cortarse`, () => {
        cy.get('[data-cy="credit-detail-customer"]')
          .scrollIntoView()
          .should('be.visible')
          .and('have.css', 'font-size', nameSize)
          .and('have.css', 'font-weight', '800')
          .then(($name) => {
            const el = $name[0];
            expect(normalized($name)).to.eq(CUSTOMER);
            expect(el.scrollWidth, 'texto recortado').to.be.at.most(el.clientWidth);
            const box = el.getBoundingClientRect();
            expect(box.left, 'dentro del viewport (izquierda)').to.be.at.least(0);
            expect(box.right, 'dentro del viewport (derecha)').to.be.at.most(vp.width);
            if (isMobile) {
              const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
              expect(box.height, 'el nombre envuelve').to.be.greaterThan(lineHeight * 1.5);
            }
          });
      });

      if (vp.width >= 1024) {
        it('el nombre completo se ve una sola vez, solo en el encabezado', () => {
          cy.get('[data-cy="credit-schedule-customer"]').should('not.be.visible');
          cy.get('main.ff-shell__main').should(($main) => {
            const visible = $main[0].innerText.replace(/\s+/g, ' ');
            expect(visible.split(CUSTOMER).length - 1, 'apariciones del nombre').to.eq(1);
          });
        });
      } else {
        it('la franja repite el nombre en 18 px, completo y menor que el del encabezado', () => {
          cy.get('[data-cy="credit-schedule-customer"]')
            .scrollIntoView()
            .should('be.visible')
            .and('have.text', CUSTOMER)
            .and('have.css', 'font-size', '18px')
            .then(($strip) => {
              const el = $strip[0];
              expect(el.scrollWidth, 'texto recortado').to.be.at.most(el.clientWidth);
              expectInside(el, $strip.closest('.ff-panel')[0], 'nombre en la franja');
              cy.get('[data-cy="credit-detail-customer"]').should(($header) => {
                expect(parseFloat(getComputedStyle($header[0]).fontSize)).to.be.greaterThan(18);
              });
            });
        });
      }

      it('la franja muestra falta pagar y pagado dentro del panel', () => {
        cy.get('[data-cy="credit-schedule-context"]').scrollIntoView();
        cy.get('[data-cy="credit-schedule-owed"]')
          .should('be.visible')
          .and(($el) => expect(normalized($el)).to.eq('Falta pagar $ 90.000'));
        cy.get('[data-cy="credit-schedule-paid"]')
          .should('be.visible')
          .and(($el) => expect(normalized($el)).to.eq('Pagado $ 110.000'));
        ['owed', 'paid'].forEach((key) => {
          cy.get(`[data-cy="credit-schedule-${key}"]`).then(($el) => {
            expectInside($el[0], $el.closest('.ff-panel')[0], key);
          });
        });
      });

      it('la franja no se monta sobre las pestañas', () => {
        cy.get('[data-cy="credit-schedule-context"]').scrollIntoView();
        ['Cronograma', 'Cobros'].forEach((label) => {
          cy.contains('button', label).then(($tab) => {
            cy.get('[data-cy="credit-schedule-context"]').then(($context) => {
              const t = $tab[0].getBoundingClientRect();
              const c = $context[0].getBoundingClientRect();
              const overlaps =
                c.left < t.right && c.right > t.left && c.top < t.bottom && c.bottom > t.top;
              expect(c.height, 'alto de la franja').to.be.greaterThan(0);
              expect(overlaps, `la franja se superpone con ${label}`).to.be.false;
            });
          });
        });
      });

      it('no genera scroll horizontal en la página', () => {
        cy.get('[data-cy="credit-schedule-paid"]').scrollIntoView().should('be.visible');
        cy.document().should((doc) => {
          const root = doc.documentElement;
          expect(root.scrollWidth, 'documento').to.be.at.most(root.clientWidth);
        });
        cy.get('main.ff-shell__main').should(($main) => {
          expect($main[0].scrollWidth, 'contenedor principal').to.be.at.most($main[0].clientWidth);
        });
      });

      if (isMobile) {
        it('muestra las cuotas como tarjetas', () => {
          cy.get('[data-cy="credit-schedule-mobile-list"]').scrollIntoView().should('be.visible');
          cy.get('[data-cy="credit-schedule-table"]').should('not.be.visible');
        });

        it('en el detalle de la cuota parcial, "Programar visita" se alcanza y abre el diálogo', () => {
          const button = '[data-cy="installment-detail-schedule-visit"]';
          cy.get('[data-cy="credit-schedule-mobile-card"]').eq(1).scrollIntoView().click();

          // Primer ancestro que recorta: el usuario tiene que poder desplazarlo.
          // scrollIntoView solo no alcanza: también mueve cajas con overflow hidden.
          cy.get(button).then(($button) => {
            let wrapper = $button[0].parentElement!;
            while (getComputedStyle(wrapper).overflowY === 'visible') {
              wrapper = wrapper.parentElement!;
            }
            expect(getComputedStyle(wrapper).overflowY, 'overflow del contenedor').to.eq('auto');
            cy.wrap(wrapper).scrollIntoView();
            cy.wrap(wrapper).scrollTo('bottom');
            cy.get(button)
              .should('be.visible')
              .and(($visible) => {
                expectInside($visible[0], wrapper, 'botón en el contenedor');
                expectInside($visible[0], $visible.closest('.ff-panel')[0], 'botón en el panel');
              });
          });

          cy.document().should((doc) => {
            const root = doc.documentElement;
            expect(root.scrollWidth, 'documento').to.be.at.most(root.clientWidth);
          });
          cy.get('main.ff-shell__main').should(($main) => {
            expect($main[0].scrollWidth, 'contenedor principal').to.be.at.most(
              $main[0].clientWidth,
            );
          });

          cy.get(`${button} button`).click();
          cy.contains('.p-dialog', 'Programar visita').should('be.visible');
        });
      } else {
        actions.forEach((action) => {
          it(`la acción "${action.dialog}" de la última cuota queda al alcance`, () => {
            const wrapper = '[data-cy="credit-schedule-table"] .p-datatable-wrapper';
            cy.get(wrapper).then(($wrapper) => {
              if ($wrapper[0].scrollWidth > $wrapper[0].clientWidth) {
                cy.wrap($wrapper).scrollTo('right', { ensureScrollable: false });
              }
            });
            cy.get(`${wrapper} tbody tr`)
              .last()
              .should('contain.text', 'Pendiente')
              .within(() => {
                actions.forEach((other) => {
                  cy.get(`[data-cy="${other.cy}"] button`).should(($button) => {
                    const box = $button[0].getBoundingClientRect();
                    const outer = $button.closest('.p-datatable-wrapper')[0];
                    const limit = outer.getBoundingClientRect();
                    expect(box.width, 'ancho del botón').to.be.greaterThan(0);
                    expect(box.left, 'borde izquierdo').to.be.at.least(limit.left - 0.5);
                    expect(box.right, 'borde derecho').to.be.at.most(limit.right + 0.5);
                    expect(box.top, 'borde superior').to.be.at.least(limit.top - 0.5);
                    expect(box.bottom, 'borde inferior').to.be.at.most(limit.bottom + 0.5);
                  });
                });
                cy.get(`[data-cy="${action.cy}"] button`).click();
              });
            cy.contains('.p-dialog', action.dialog).should('be.visible');
          });
        });
      }
    });
  });
});
