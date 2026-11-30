#!/usr/bin/env node
// Decides which unit tests CI runs for a set of changed files.
// Usage: git diff --name-only <base>...HEAD | node scripts/ci-scope.mjs [--full]
// Prints JSON: { mode: 'none' | 'affected' | 'full', includes: string[], lintFiles: string[] }
// With --e2e it decides the Cypress specs instead: { mode, specs: string[] }
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { familyOf } from './e2e-shards.mjs';

const SHARED_PATTERNS = [
  /^src\/app\/core\//,
  /^src\/app\/shared\//,
  /^src\/environments\//,
  /^angular\.json$/,
  /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.nvmrc)$/,
  /^tsconfig[^/]*\.json$/,
  /^karma\.conf\.js$/,
  /^eslint\.config\.js$/,
  /^scripts\//,
  /^\.github\//,
];

// Paths that never affect unit tests: docs, E2E specs (not run per PR) and local tooling.
const NO_UNIT_IMPACT_PATTERN = /(\.md$)|(^docs\/)|(^cypress\/)|(^\.husky\/)|(^\.atl\/)/;
const FEATURE_PATTERN = /^src\/app\/features\/([^/]+)\//;
const LINTABLE_PATTERN = /^src\/.*\.(ts|html)$/;

/**
 * Resolves the CI test scope from the changed file list.
 * @param {string[]} files - repository-relative changed paths
 * @param {{ forceFull?: boolean, hasSpecs?: (dir: string) => boolean }} [options] -
 *   forceFull runs everything (main, nightly, ci:full label); hasSpecs drops feature
 *   folders with no spec on disk (deleted or spec-less), since `ng test --include` fails on them
 * @returns {{ mode: string, includes: string[], lintFiles: string[] }}
 */
export function resolveScope(files, { forceFull = false, hasSpecs = () => true } = {}) {
  const changed = files.map((f) => f.trim()).filter(Boolean);
  const lintFiles = changed.filter((f) => LINTABLE_PATTERN.test(f));

  if (forceFull) return { mode: 'full', includes: [], lintFiles };

  const code = changed.filter((f) => !NO_UNIT_IMPACT_PATTERN.test(f));
  if (code.length === 0) return { mode: 'none', includes: [], lintFiles };

  const features = new Set();
  for (const file of code) {
    if (SHARED_PATTERNS.some((p) => p.test(file))) return { mode: 'full', includes: [], lintFiles };
    const match = FEATURE_PATTERN.exec(file);
    // Any other path runs everything: safer than silently skipping tests.
    if (!match) return { mode: 'full', includes: [], lintFiles };
    features.add(match[1]);
  }

  const includes = [...features]
    .sort()
    .map((f) => `src/app/features/${f}`)
    .filter((dir) => hasSpecs(dir));
  if (includes.length === 0) return { mode: 'none', includes: [], lintFiles };
  return { mode: 'affected', includes, lintFiles };
}

// E2E mode: Cypress infrastructure, global styles and the SSR server also affect every spec.
const E2E_SHARED_PATTERNS = [
  ...SHARED_PATTERNS,
  /^cypress\/(support|scripts|fixtures|plugins)\//,
  /^cypress\/tsconfig\.json$/,
  /^cypress\.config\.ts$/,
  /^server\.ts$/,
  /^src\/styles/,
];
const NO_E2E_IMPACT_PATTERN = /(\.md$)|(^docs\/)|(^\.husky\/)|(^\.atl\/)/;
const E2E_SPEC_PATTERN = /^cypress\/e2e\/([^/]+\.cy\.ts)$/;
// Route prefixes each feature folder serves; a spec that visits one of them is affected.
const FEATURE_ROUTES = {
  admin: ['/admin'],
  seller: ['/seller'],
  collector: ['/collector'],
  portal: ['/portal'],
  profile: ['/profile'],
  public: ['/login', '/forgot-password', '/change-password'],
};

/**
 * Resuelve qué specs de Cypress corre un PR según los archivos cambiados.
 * Reutiliza el mismo criterio de código compartido que los unit tests, más la infraestructura E2E.
 * @param {string[]} files - rutas cambiadas relativas al repo
 * @param {{ forceFull?: boolean, specSources?: Record<string, string> }} [options] -
 *   specSources mapea nombre de spec (sin carpeta) a su contenido, para buscar las rutas que visita
 * @returns {{ mode: 'none' | 'affected' | 'full', specs: string[] }} specs como rutas cypress/e2e/x.cy.ts
 */
export function resolveE2eScope(files, { forceFull = false, specSources = {} } = {}) {
  if (forceFull) return { mode: 'full', specs: [] };
  const code = files.map((f) => f.trim()).filter(Boolean).filter((f) => !NO_E2E_IMPACT_PATTERN.test(f));
  if (code.length === 0) return { mode: 'none', specs: [] };

  const specs = new Set();
  for (const file of code) {
    if (E2E_SHARED_PATTERNS.some((p) => p.test(file))) return { mode: 'full', specs: [] };
    const spec = E2E_SPEC_PATTERN.exec(file);
    if (spec) {
      // A deleted spec has nothing left to run.
      if (spec[1] in specSources) specs.add(spec[1]);
      continue;
    }
    const feature = FEATURE_PATTERN.exec(file);
    const routes = feature && FEATURE_ROUTES[feature[1]];
    // Unknown paths (or features without a route map) run everything.
    if (!routes) return { mode: 'full', specs: [] };
    const hits = Object.keys(specSources).filter((name) =>
      routes.some((r) => specSources[name].includes(r)),
    );
    // A feature no spec visits is still covered somewhere: safer to run everything.
    if (hits.length === 0) return { mode: 'full', specs: [] };
    hits.forEach((h) => specs.add(h));
  }

  if (specs.size === 0) return { mode: 'none', specs: [] };
  // Specs of one family (59, 59b) can depend on each other's data: run them together.
  const families = new Set([...specs].map(familyOf));
  for (const name of Object.keys(specSources)) if (families.has(familyOf(name))) specs.add(name);
  return { mode: 'affected', specs: [...specs].sort().map((s) => `cypress/e2e/${s}`) };
}

/**
 * Lee el contenido de todos los specs de cypress/e2e indexado por nombre.
 * @returns {Record<string, string>}
 */
function readSpecSources() {
  const dir = 'cypress/e2e';
  if (!existsSync(dir)) return {};
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith('.cy.ts'))
      .map((f) => [f, readFileSync(`${dir}/${f}`, 'utf8')]),
  );
}

/**
 * Indica si una carpeta contiene al menos un archivo *.spec.ts en disco.
 * @param {string} dir - carpeta relativa al repositorio
 * @returns {boolean}
 */
function dirHasSpecs(dir) {
  if (!existsSync(dir)) return false;
  return readdirSync(dir, { recursive: true }).some((f) => String(f).endsWith('.spec.ts'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = readFileSync(0, 'utf8');
  const forceFull = process.argv.includes('--full');
  const scope = process.argv.includes('--e2e')
    ? resolveE2eScope(input.split('\n'), { forceFull, specSources: readSpecSources() })
    : resolveScope(input.split('\n'), { forceFull, hasSpecs: dirHasSpecs });
  process.stdout.write(JSON.stringify(scope));
}
