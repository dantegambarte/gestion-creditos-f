// #133 — Recargar una ruta protegida deja al usuario en la misma pantalla.
// En el build de producción, server.ts servía la carpeta prerenderizada
// (301 a "/ruta/" + redirección a /login) en lugar del shell CSR.

const cases: Array<{ name: string; width: number; height: number }> = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: 'mobile', width: 375, height: 667 },
];

describe('Recarga de rutas protegidas (real)', () => {
  cases.forEach(({ name, width, height }) => {
    it(`ADMIN recarga /admin/clients y sigue en la misma ruta (${name})`, () => {
      cy.viewport(width, height);
      cy.loginReal('ADMIN', '/admin/clients');
      cy.location('pathname').should('eq', '/admin/clients');

      cy.reload();

      cy.location('pathname', { timeout: 15000 }).should('eq', '/admin/clients');
      cy.contains(/Iniciar sesión/i).should('not.exist');
    });
  });

  it('el servidor responde la ruta protegida sin redirigir', () => {
    cy.request({ url: '/admin/dashboard', followRedirect: false }).then((res) => {
      expect(res.status, 'sin 301 a la carpeta prerenderizada').to.eq(200);
      expect(res.body, 'no es la página de redirección del prerender').not.to.contain('Redirecting');
    });
  });
});
