/**
 * Helpers de caja operativa para specs que corren contra el backend real.
 */

/**
 * Resetea la jornada de hoy con el endpoint de test y abre una caja operativa
 * con el monto de apertura indicado.
 * @param token - token ADMIN
 * @param openingAmount - monto de apertura de la caja
 * @returns id de la caja abierta
 */
export function resetAndOpenSession(
  token: string,
  openingAmount: number,
): Cypress.Chainable<string> {
  return cy
    .apiRequest('DELETE', '/test/business-days/today', null, token)
    .then((resetRes) => {
      expect(resetRes.status, 'reset jornada').to.eq(200);
      return cy.apiRequest('POST', '/cash-sessions', { opening_amount: openingAmount }, token);
    })
    .then((openRes) => {
      expect(openRes.status, 'abrir caja').to.eq(201);
      return (openRes.body as { data: { id: string } }).data.id;
    });
}
