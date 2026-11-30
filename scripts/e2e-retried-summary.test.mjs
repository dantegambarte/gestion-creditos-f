import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatSummary, readRetried } from './e2e-retried-summary.mjs';

test('no retried tests prints the empty message', () => {
  assert.equal(formatSummary([]), '### Retried tests\n\nNo test needed a retry.\n');
});

test('retried tests become table rows with pipes escaped', () => {
  const out = formatSummary([{ spec: 'a.cy.ts', title: 'x | y', attempts: 2 }]);
  assert.match(out, /1 test\(s\) passed only on retry/);
  assert.match(out, /\| `a\.cy\.ts` \| x \\| y \| 2 \|/);
});

test('readRetried returns [] for a missing folder', () => {
  assert.deepEqual(readRetried(join(tmpdir(), 'no-such-retries-dir-159')), []);
});

test('readRetried merges every JSON file in name order and ignores others', () => {
  const dir = mkdtempSync(join(tmpdir(), 'retries-'));
  try {
    writeFileSync(join(dir, 'b.json'), JSON.stringify([{ spec: 'b', title: 't2', attempts: 2 }]));
    writeFileSync(join(dir, 'a.json'), JSON.stringify([{ spec: 'a', title: 't1', attempts: 2 }]));
    writeFileSync(join(dir, 'notes.txt'), 'ignored');
    assert.deepEqual(readRetried(dir).map((t) => t.spec), ['a', 'b']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
