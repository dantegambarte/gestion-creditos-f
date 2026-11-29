import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignShards, familyOf, toMatrix } from './e2e-shards.mjs';

test('family is the numeric prefix', () => {
  assert.equal(familyOf('59-admin-mobile-ux.cy.ts'), '59');
  assert.equal(familyOf('cypress/e2e/59b-refinanciacion-real.cy.ts'), '59');
  assert.equal(familyOf('99-caja-bordes-real.cy.ts'), '99');
});

test('same-prefix families stay in one shard, in alphabetical order', () => {
  const specs = ['99-b.cy.ts', '99-a.cy.ts', '59b-x.cy.ts', '59-y.cy.ts', '01-a.cy.ts', '02-a.cy.ts'];
  const shards = assignShards(specs, 4, {});
  const holder = (s) => shards.findIndex((sh) => sh.specs.includes(s));
  assert.equal(holder('99-a.cy.ts'), holder('99-b.cy.ts'));
  assert.equal(holder('59-y.cy.ts'), holder('59b-x.cy.ts'));
  for (const sh of shards) assert.deepEqual(sh.specs, [...sh.specs].sort());
});

test('every spec lands in exactly one shard', () => {
  const specs = Array.from({ length: 30 }, (_, i) => `${String(i).padStart(2, '0')}-s.cy.ts`);
  const all = assignShards(specs, 4, {}).flatMap((s) => s.specs);
  assert.deepEqual(all.sort(), specs.sort());
});

test('longest-first greedy balances by duration, not count', () => {
  const durations = { '01-a.cy.ts': 100, '02-a.cy.ts': 10, '03-a.cy.ts': 10, '04-a.cy.ts': 10 };
  const shards = assignShards(Object.keys(durations), 2, durations);
  assert.deepEqual(shards[0].specs, ['01-a.cy.ts']);
  assert.deepEqual(shards[1].specs, ['02-a.cy.ts', '03-a.cy.ts', '04-a.cy.ts']);
});

test('assignment is deterministic', () => {
  const specs = ['01-a.cy.ts', '02-a.cy.ts', '03-a.cy.ts'];
  assert.deepEqual(assignShards(specs, 2, {}), assignShards([...specs].reverse(), 2, {}));
});

test('matrix skips empty shards and prefixes the spec folder', () => {
  const out = toMatrix(assignShards(['01-a.cy.ts'], 4, {}));
  assert.deepEqual(out, { matrix: [1], shards: { 1: 'cypress/e2e/01-a.cy.ts' } });
});
