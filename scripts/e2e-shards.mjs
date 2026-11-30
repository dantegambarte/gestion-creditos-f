#!/usr/bin/env node
// Splits Cypress specs into CI shards balanced by estimated duration.
// Usage: node scripts/e2e-shards.mjs --total 4 [--specs a.cy.ts,b.cy.ts] [--report]
// Prints JSON: { matrix: number[], shards: { "<n>": "cypress/e2e/a.cy.ts,..." } }
// Without --specs every spec in cypress/e2e is assigned.
// --report also prints each shard's spec count and estimated minutes to stderr.
//
// e2e-spec-durations.json holds seconds per spec, taken from the "Run Cypress" step of
// the first sharded full run (PR #158). Specs missing from it count as DEFAULT_DURATION.
// To refresh it, copy each spec's duration from the Cypress run table of a recent full
// nightly run, rounded to whole seconds.
import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SPEC_DIR = 'cypress/e2e';
// Cypress spends a few seconds per spec loading the bundle and the browser tab.
const PER_SPEC_OVERHEAD = 3;
const DEFAULT_DURATION = 5;

/**
 * Devuelve la familia de un spec: su prefijo numérico (59 y 59b comparten "59").
 * Los specs de una misma familia pueden depender del estado que deja el anterior.
 * @param {string} spec - nombre o ruta del spec
 * @returns {string}
 */
export function familyOf(spec) {
  const name = basename(spec);
  const match = /^(\d+)/.exec(name);
  return match ? match[1] : name;
}

/**
 * Reparte specs en shards: agrupa por familia y asigna la familia más larga primero
 * al shard con menos carga (greedy). Es determinista: empates se resuelven por nombre/índice.
 * @param {string[]} specs - nombres de spec (sin carpeta)
 * @param {number} total - cantidad de shards
 * @param {Record<string, number>} durations - segundos estimados por spec
 * @returns {{ specs: string[], seconds: number }[]} shards con specs en orden alfabético
 */
export function assignShards(specs, total, durations) {
  const families = new Map();
  for (const spec of [...new Set(specs)].sort()) {
    const key = familyOf(spec);
    const seconds = (durations[spec] ?? DEFAULT_DURATION) + PER_SPEC_OVERHEAD;
    const family = families.get(key) ?? { key, specs: [], seconds: 0 };
    family.specs.push(spec);
    family.seconds += seconds;
    families.set(key, family);
  }

  const ordered = [...families.values()].sort(
    (a, b) => b.seconds - a.seconds || a.key.localeCompare(b.key),
  );
  const shards = Array.from({ length: total }, () => ({ specs: [], seconds: 0 }));
  for (const family of ordered) {
    let target = shards[0];
    for (const shard of shards) if (shard.seconds < target.seconds) target = shard;
    target.specs.push(...family.specs);
    target.seconds += family.seconds;
  }
  for (const shard of shards) shard.specs.sort();
  return shards;
}

/**
 * Arma la salida para la matrix de GitHub Actions: solo incluye shards con specs.
 * @param {{ specs: string[] }[]} shards
 * @returns {{ matrix: number[], shards: Record<string, string> }}
 */
export function toMatrix(shards) {
  const out = { matrix: [], shards: {} };
  shards.forEach((shard, i) => {
    if (shard.specs.length === 0) return;
    out.matrix.push(i + 1);
    out.shards[String(i + 1)] = shard.specs.map((s) => `${SPEC_DIR}/${s}`).join(',');
  });
  return out;
}

/**
 * Lee el valor de una opción `--nombre valor` de la línea de comandos.
 * @param {string} name - nombre de la opción sin guiones
 * @returns {string | undefined}
 */
function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const total = Number(arg('total') ?? 4);
  const durations = JSON.parse(
    readFileSync(new URL('./e2e-spec-durations.json', import.meta.url), 'utf8'),
  );
  const only = arg('specs');
  const specs = only !== undefined
    ? only.split(',').map((s) => basename(s.trim())).filter(Boolean)
    : readdirSync(SPEC_DIR).filter((f) => f.endsWith('.cy.ts'));
  const shards = assignShards(specs, total, durations);
  if (process.argv.includes('--report')) {
    shards.forEach((s, i) =>
      process.stderr.write(`shard ${i + 1}: ${s.specs.length} specs, ~${(s.seconds / 60).toFixed(1)} min\n`),
    );
  }
  process.stdout.write(JSON.stringify(toMatrix(shards)));
}
