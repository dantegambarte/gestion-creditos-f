import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractAssets, evaluatePage, evaluateHealth, evaluateAsset, resolveConfig, displayPath, formatResult, main,
} from './smoke.mjs';

const LOGIN_HTML = `<!doctype html><html><head>
<link rel="stylesheet" href="styles-ABC123.css" media="print" onload="this.media='all'">
<link rel="modulepreload" href="chunk-XYZ.js">
<link rel="icon" href="favicon.ico">
</head><body><app-root></app-root>
<script src="polyfills-111.js" type="module"></script>
<script src="main-222.js" type="module"></script>
<script>inline()</script>
</body></html>`;

test('extractAssets finds module scripts and stylesheets only', () => {
  assert.deepEqual(extractAssets(LOGIN_HTML), {
    scripts: ['polyfills-111.js', 'main-222.js'],
    styles: ['styles-ABC123.css'],
  });
});

test('extractAssets detects main-*.js without type=module and dedupes', () => {
  const html = "<script src='/main-9.js'></script><script src='/main-9.js'></script><script src='/vendor.js'></script>";
  assert.deepEqual(extractAssets(html), { scripts: ['/main-9.js'], styles: [] });
});

test('evaluatePage passes the CSR shell and rejects redirects', () => {
  assert.deepEqual(evaluatePage({ status: 200, body: '<app-root></app-root>' }), []);
  const r = evaluatePage({ status: 301, body: 'Redirecting to /admin/dashboard/' });
  assert.equal(r.length, 3);
  assert.match(r[0], /got 301/);
});

test('evaluateHealth honours ok flag when JSON', () => {
  assert.deepEqual(evaluateHealth({ status: 200, body: '{"ok":true}' }), []);
  assert.deepEqual(evaluateHealth({ status: 200, body: 'pong' }), []);
  assert.deepEqual(evaluateHealth({ status: 200, body: '{"ok":false}' }), ['health reports ok=false']);
  assert.match(evaluateHealth({ status: 503, body: '{"ok":false}' })[0], /got 503/);
});

test('evaluateAsset checks status and content-type', () => {
  assert.deepEqual(evaluateAsset({ status: 200, contentType: 'text/javascript; charset=utf-8' }, 'js'), []);
  assert.deepEqual(evaluateAsset({ status: 200, contentType: 'text/css' }, 'css'), []);
  assert.equal(evaluateAsset({ status: 200, contentType: 'text/html' }, 'js').length, 1);
  assert.equal(evaluateAsset({ status: 404, contentType: 'text/css' }, 'css').length, 1);
});

test('resolveConfig requires SMOKE_BASE_URL and derives the API URL', () => {
  assert.throws(() => resolveConfig({}), /SMOKE_BASE_URL/);
  assert.deepEqual(resolveConfig({ SMOKE_BASE_URL: 'https://example.test/' }), { base: 'https://example.test', api: 'https://example.test/api' });
  assert.equal(resolveConfig({ SMOKE_BASE_URL: 'https://example.test', SMOKE_API_URL: 'https://api.example.test/' }).api, 'https://api.example.test');
});

test('displayPath and formatResult never print the host', () => {
  assert.equal(displayPath('https://example.test/admin/dashboard?x=1'), '/admin/dashboard?x=1');
  const line = formatResult({ name: 'login', path: '/login', status: 200, ms: 12, reasons: [] });
  assert.equal(line, '✔ login /login 200 12ms');
  assert.match(formatResult({ name: 'x', path: '/x', status: 500, ms: 1, reasons: ['a', 'b'] }), /^✖ .* — a; b$/);
});

test('main exits 1 without SMOKE_BASE_URL', async () => {
  const lines = [];
  assert.equal(await main({}, (l) => lines.push(l)), 1);
  assert.match(lines[0], /SMOKE_BASE_URL is not set/);
});
