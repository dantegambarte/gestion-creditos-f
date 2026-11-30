import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveE2eScope, resolveScope } from './ci-scope.mjs';

test('docs-only change runs no tests', () => {
  const scope = resolveScope(['README.md', 'docs/guide.md']);
  assert.equal(scope.mode, 'none');
  assert.deepEqual(scope.includes, []);
});

test('feature change runs only that feature specs', () => {
  const scope = resolveScope([
    'src/app/features/admin/clients/clients.component.ts',
    'src/app/features/collector/route/route.component.html',
  ]);
  assert.equal(scope.mode, 'affected');
  assert.deepEqual(scope.includes, [
    'src/app/features/admin',
    'src/app/features/collector',
  ]);
});

test('shared code forces the full suite', () => {
  for (const file of [
    'src/app/core/auth/auth.service.ts',
    'src/app/shared/directives/x.ts',
    'src/environments/environment.development.ts',
    'angular.json',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.nvmrc',
    'tsconfig.app.json',
    'karma.conf.js',
  ]) {
    assert.equal(resolveScope([file]).mode, 'full', file);
  }
});

test('shared code wins over a feature change', () => {
  const scope = resolveScope(['src/app/features/admin/a.ts', 'src/app/shared/b.ts']);
  assert.equal(scope.mode, 'full');
});

test('unknown source paths fall back to the full suite', () => {
  assert.equal(resolveScope(['src/app/app.routes.ts']).mode, 'full');
});

test('unknown root files fall back to the full suite', () => {
  for (const file of ['server.ts', 'tailwind.config.js', 'ngsw-config.json', 'tsconfig.spec.json']) {
    assert.equal(resolveScope([file]).mode, 'full', file);
  }
});

test('e2e-only and tooling-local changes run no unit tests', () => {
  assert.equal(resolveScope(['cypress/e2e/01-auth.cy.ts', '.husky/pre-commit']).mode, 'none');
});

test('features without specs on disk are dropped from the includes', () => {
  const hasSpecs = (dir) => dir === 'src/app/features/admin';
  const scope = resolveScope(
    ['src/app/features/admin/a.ts', 'src/app/features/removed/b.ts'],
    { hasSpecs },
  );
  assert.equal(scope.mode, 'affected');
  assert.deepEqual(scope.includes, ['src/app/features/admin']);
});

test('no remaining specs means no unit tests', () => {
  const scope = resolveScope(['src/app/features/removed/b.ts'], { hasSpecs: () => false });
  assert.equal(scope.mode, 'none');
});

test('lint targets only changed ts and html files under src', () => {
  const scope = resolveScope([
    'src/app/features/admin/a.ts',
    'src/app/features/admin/a.html',
    'src/app/features/admin/a.scss',
    'README.md',
  ]);
  assert.deepEqual(scope.lintFiles, ['src/app/features/admin/a.ts', 'src/app/features/admin/a.html']);
});

test('forced full run ignores the file list', () => {
  assert.equal(resolveScope(['README.md'], { forceFull: true }).mode, 'full');
});

const SOURCES = {
  '01-auth.cy.ts': "cy.visit('/login')",
  '12-portal-clientes.cy.ts': "cy.visit('/portal/login')",
  '13-admin-dashboard.cy.ts': "cy.visit('/admin/dashboard')",
  '26-collector-planilla-detalle.cy.ts': "cy.visit('/collector/route')",
};

test('e2e: feature change runs only the specs that visit its routes', () => {
  const scope = resolveE2eScope(['src/app/features/portal/login/login.component.ts'], { specSources: SOURCES });
  assert.deepEqual(scope, { mode: 'affected', specs: ['cypress/e2e/12-portal-clientes.cy.ts'] });
});

test('e2e: a changed spec runs itself', () => {
  const scope = resolveE2eScope(
    ['cypress/e2e/13-admin-dashboard.cy.ts', 'src/app/features/collector/route/route.component.html'],
    { specSources: SOURCES },
  );
  assert.deepEqual(scope.specs, [
    'cypress/e2e/13-admin-dashboard.cy.ts',
    'cypress/e2e/26-collector-planilla-detalle.cy.ts',
  ]);
});

test('e2e: shared code and Cypress infrastructure force the full suite', () => {
  for (const file of [
    'src/app/shared/directives/x.ts',
    'src/app/core/auth/auth.service.ts',
    'src/styles.scss',
    'server.ts',
    'angular.json',
    'package.json',
    'pnpm-lock.yaml',
    'cypress/support/commands.ts',
    'cypress/scripts/db-reset-guard.js',
    'cypress.config.ts',
    '.github/workflows/e2e.yml',
    'src/app/app.routes.ts',
  ]) {
    assert.equal(resolveE2eScope([file], { specSources: SOURCES }).mode, 'full', file);
  }
});

test('e2e: docs-only or deleted-spec changes run nothing', () => {
  assert.equal(resolveE2eScope(['README.md', 'docs/a.md']).mode, 'none');
  assert.equal(resolveE2eScope(['cypress/e2e/00-removed.cy.ts'], { specSources: SOURCES }).mode, 'none');
});

test('e2e: a feature no spec visits falls back to the full suite', () => {
  assert.equal(resolveE2eScope(['src/app/features/profile/p.ts'], { specSources: SOURCES }).mode, 'full');
});

test('e2e: forced full run ignores the file list', () => {
  assert.equal(resolveE2eScope(['README.md'], { forceFull: true }).mode, 'full');
});

test('e2e: a selected spec brings the rest of its family', () => {
  const sources = {
    '59-admin-mobile-ux.cy.ts': "cy.visit('/admin/operations')",
    '59b-refinanciacion-real.cy.ts': "cy.visit('/seller/operations')",
    '60-otro.cy.ts': "cy.visit('/seller/x')",
  };
  const scope = resolveE2eScope(['cypress/e2e/59-admin-mobile-ux.cy.ts'], { specSources: sources });
  assert.deepEqual(scope.specs, [
    'cypress/e2e/59-admin-mobile-ux.cy.ts',
    'cypress/e2e/59b-refinanciacion-real.cy.ts',
  ]);
});
