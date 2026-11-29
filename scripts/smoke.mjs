#!/usr/bin/env node
// Post-deploy smoke test (issue #149).
// The base URL comes ONLY from SMOKE_BASE_URL (optional SMOKE_API_URL); never hardcode a host.
// Output prints paths only, never full URLs.
import { pathToFileURL } from 'node:url';

const TIMEOUT_MS = 10_000;

/**
 * Extrae del HTML las URLs de los bundles JS principales y las hojas de estilo.
 * @param {string} html - HTML de /login
 * @returns {{ scripts: string[], styles: string[] }} rutas tal como aparecen en el HTML
 */
export function extractAssets(html) {
  const scripts = [];
  const styles = [];
  for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
    const tag = m[0];
    const src = attr(tag, 'src');
    if (!src) continue;
    if (/type\s*=\s*["']?module/i.test(tag) || /(^|\/)main[-.][^/]*\.js(\?|$)/.test(src)) {
      scripts.push(src);
    }
  }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = attr(tag, 'rel') ?? '';
    const href = attr(tag, 'href');
    if (href && /\bstylesheet\b/i.test(rel)) styles.push(href);
  }
  return { scripts: [...new Set(scripts)], styles: [...new Set(styles)] };
}

/**
 * Lee el valor de un atributo de un tag HTML.
 * @returns {string|null} valor del atributo o null si no existe
 */
function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
}

/**
 * Evalúa la respuesta de una página del shell Angular (200, sin redirect, con <app-root).
 * @param {{ status: number, body: string }} res - respuesta obtenida
 * @returns {string[]} motivos de fallo (vacío si pasa)
 */
export function evaluatePage(res) {
  const reasons = [];
  if (res.status !== 200) reasons.push(`expected 200, got ${res.status}`);
  if (/Redirecting/i.test(res.body)) reasons.push('body contains "Redirecting"');
  if (!res.body.includes('<app-root')) reasons.push('body has no <app-root');
  return reasons;
}

/**
 * Evalúa la respuesta del health del backend; si es JSON con `ok`, exige ok === true.
 * @param {{ status: number, body: string }} res - respuesta obtenida
 * @returns {string[]} motivos de fallo
 */
export function evaluateHealth(res) {
  const reasons = [];
  if (res.status !== 200) reasons.push(`expected 200, got ${res.status}`);
  try {
    const json = JSON.parse(res.body);
    if (json && typeof json === 'object' && 'ok' in json && json.ok !== true) reasons.push('health reports ok=false');
  } catch {
    // Non-JSON body: status alone decides.
  }
  return reasons;
}

/**
 * Evalúa un asset estático: 200 y content-type del tipo esperado.
 * @param {{ status: number, contentType: string }} res - respuesta obtenida
 * @param {'js'|'css'} kind - tipo de asset
 * @returns {string[]} motivos de fallo
 */
export function evaluateAsset(res, kind) {
  const reasons = [];
  if (res.status !== 200) reasons.push(`expected 200, got ${res.status}`);
  const re = kind === 'js' ? /javascript|ecmascript/i : /text\/css/i;
  if (!re.test(res.contentType ?? '')) reasons.push(`unexpected content-type "${res.contentType ?? ''}"`);
  return reasons;
}

/**
 * Resuelve las URLs base del smoke desde variables de entorno.
 * @param {Record<string,string|undefined>} env - entorno (process.env)
 * @returns {{ base: string, api: string }} URLs sin barra final
 */
export function resolveConfig(env) {
  const base = (env.SMOKE_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('SMOKE_BASE_URL is not set');
  new URL(base); // throws on invalid URL
  const api = ((env.SMOKE_API_URL ?? '').trim() || `${base}/api`).replace(/\/+$/, '');
  return { base, api };
}

/**
 * Devuelve sólo el path (+query) de una URL para imprimir sin exponer el host.
 * @returns {string} path de la URL
 */
export function displayPath(url) {
  const u = new URL(url);
  return u.pathname + u.search;
}

/**
 * Formatea una línea de resultado de un check.
 * @param {{ name: string, path: string, status: number|string, ms: number, reasons: string[] }} r - resultado
 * @returns {string} línea para la consola
 */
export function formatResult(r) {
  const mark = r.reasons.length ? '✖' : '✔';
  const tail = r.reasons.length ? ` — ${r.reasons.join('; ')}` : '';
  return `${mark} ${r.name} ${r.path} ${r.status} ${r.ms}ms${tail}`;
}

/**
 * GET con timeout y sin seguir redirects.
 * @returns {Promise<{ status: number, body: string, contentType: string }>} respuesta
 */
async function get(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { redirect: 'manual', signal: ctrl.signal });
    const body = await res.text();
    return { status: res.status, body, contentType: res.headers.get('content-type') ?? '' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ejecuta un check y mide su duración; los errores de red se convierten en fallo.
 * @returns {Promise<object>} resultado del check
 */
async function check(name, url, evaluate) {
  const started = Date.now();
  let status = 'ERR';
  let reasons;
  let res;
  try {
    res = await get(url);
    status = res.status;
    reasons = evaluate(res);
  } catch (err) {
    reasons = [err.name === 'AbortError' ? `timeout after ${TIMEOUT_MS}ms` : `request failed: ${err.message}`];
  }
  return { name, path: displayPath(url), status, ms: Date.now() - started, reasons, res };
}

/**
 * Corre todos los checks del smoke y devuelve el código de salida.
 * @returns {Promise<number>} 0 si todo pasa, 1 si algo falla
 */
export async function main(env = process.env, log = console.log) {
  let cfg;
  try {
    cfg = resolveConfig(env);
  } catch (err) {
    log(`✖ config — ${err.message}`);
    return 1;
  }
  const results = [];
  const login = await check('login', `${cfg.base}/login`, evaluatePage);
  results.push(login);
  results.push(await check('protected-route', `${cfg.base}/admin/dashboard`, evaluatePage));
  results.push(await check('api-health', `${cfg.api}/health`, evaluateHealth));

  if (login.res && login.res.status === 200) {
    const loginUrl = `${cfg.base}/login`;
    const { scripts, styles } = extractAssets(login.res.body);
    if (!scripts.length) results.push({ name: 'assets-js', path: '-', status: '-', ms: 0, reasons: ['no JS bundle found in /login'] });
    if (!styles.length) results.push({ name: 'assets-css', path: '-', status: '-', ms: 0, reasons: ['no stylesheet found in /login'] });
    for (const s of scripts) results.push(await check('asset-js', new URL(s, loginUrl).href, (r) => evaluateAsset(r, 'js')));
    for (const s of styles) results.push(await check('asset-css', new URL(s, loginUrl).href, (r) => evaluateAsset(r, 'css')));
  } else {
    results.push({ name: 'assets', path: '-', status: '-', ms: 0, reasons: ['skipped: /login did not return 200'] });
  }

  for (const r of results) log(formatResult(r));
  const failed = results.filter((r) => r.reasons.length);
  log(failed.length ? `\nSmoke FAILED: ${failed.length}/${results.length} checks failed` : `\nSmoke OK: ${results.length} checks passed`);
  return failed.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => process.exit(code));
}
