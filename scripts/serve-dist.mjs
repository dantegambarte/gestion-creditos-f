/**
 * Static server for the production browser bundle, used by the E2E workflow.
 * Mirrors the VPS Nginx rule: existing file, then the prerendered
 * <route>/index.html, then index.csr.html as the SPA fallback.
 * Usage: node scripts/serve-dist.mjs [dir] [port]
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'dist/gestion-creditos-f/browser');
const port = Number(process.argv[3] ?? 4200);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Resuelve la ruta pedida al archivo a servir, con el mismo orden que Nginx.
 * @param {string} urlPath - path de la URL, sin query
 * @returns {string} archivo dentro de root
 */
function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  const candidate = normalize(join(root, decoded));
  // Nunca salir de root (../).
  if (candidate !== root && !candidate.startsWith(root + sep)) return join(root, 'index.csr.html');
  if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  const prerendered = join(candidate, 'index.html');
  if (existsSync(prerendered)) return prerendered;
  return join(root, 'index.csr.html');
}

if (!existsSync(join(root, 'index.csr.html'))) {
  console.error(`index.csr.html not found in ${root}; run the production build first.`);
  process.exit(1);
}

createServer((req, res) => {
  const file = resolveFile((req.url ?? '/').split('?')[0]);
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Serving ${root} on http://localhost:${port}`));
