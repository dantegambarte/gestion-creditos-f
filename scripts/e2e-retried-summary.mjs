#!/usr/bin/env node
// Prints a Markdown list of Cypress tests that passed only on retry.
// Reads the JSON files written by the after:spec hook in cypress.config.ts.
// Usage: node scripts/e2e-retried-summary.mjs [dir] >> "$GITHUB_STEP_SUMMARY"
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Arma el Markdown del resumen a partir de los tests reintentados.
 * @param {{ spec: string, title: string, attempts: number }[]} flaky
 * @returns {string}
 */
export function formatSummary(flaky) {
  if (flaky.length === 0) return '### Retried tests\n\nNo test needed a retry.\n';
  const rows = flaky.map((t) => `| \`${t.spec}\` | ${t.title.replace(/\|/g, '\\|')} | ${t.attempts} |`);
  return [
    '### Retried tests',
    '',
    `${flaky.length} test(s) passed only on retry. Open an issue if one keeps showing up.`,
    '',
    '| Spec | Test | Attempts |',
    '| --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

/**
 * Lee todos los JSON de reintentos de una carpeta (vacía o inexistente = sin reintentos).
 * @param {string} dir
 * @returns {{ spec: string, title: string, attempts: number }[]}
 */
export function readRetried(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? 'cypress/reports/retries';
  const flaky = readRetried(dir);
  process.stdout.write(formatSummary(flaky));
  for (const t of flaky) process.stderr.write(`::warning title=Passed on retry::${t.spec} - ${t.title}\n`);
}
