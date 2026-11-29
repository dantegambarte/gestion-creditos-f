import { APP_BASE_HREF } from '@angular/common';
import { CommonEngine } from '@angular/ssr/node';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import bootstrap from './src/main.server';

// The Express app is exported so that it can be used by serverless Functions.
export function app(): express.Express {
  const server = express();
  const serverDistFolder = dirname(fileURLToPath(import.meta.url));
  const browserDistFolder = resolve(serverDistFolder, '../browser');
  const indexHtml = join(serverDistFolder, 'index.server.html');

  const commonEngine = new CommonEngine();

  server.set('view engine', 'html');
  server.set('views', browserDistFolder);

  // Rutas protegidas (admin/seller/collector): dependen de APIs del navegador
  // (localStorage, window, document) para auth y UI. Servimos el shell CSR
  // puro (index.csr.html) y dejamos que Angular renderice todo client-side.
  // OJO: NO usar index.html — con `prerender: true` ese archivo trae HTML
  // pre-renderizado (ej. la pantalla de login), lo que provoca el "pestañeo"
  // de login antes de que el router resuelva la ruta real en el cliente.
  // Va ANTES de express.static: si no, static encuentra la carpeta prerenderizada
  // (ej. browser/admin/dashboard/), responde 301 a "/admin/dashboard/" y sirve
  // su index.html, que con la sesión en memoria es una redirección a /login.
  server.get(
    [
      '/admin',
      '/admin/*',
      '/seller',
      '/seller/*',
      '/collector',
      '/collector/*',
      '/portal',
      '/portal/*',
    ],
    (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(browserDistFolder, 'index.csr.html'));
    },
  );

  // Example Express Rest API endpoints
  // server.get('/api/**', (req, res) => { });
  // Serve static files from /browser
  server.get(
    '**',
    express.static(browserDistFolder, {
      maxAge: '1y',
      index: 'index.html',
      // Sin 301 a la ruta con "/" final para las carpetas prerenderizadas.
      redirect: false,
      // HTML y archivos del service worker nunca se cachean: si no, un deploy
      // nuevo no llega a los usuarios hasta que vence el año de caché.
      setHeaders: (res, filePath) => {
        if (/\.html$|ngsw\.json$|ngsw-worker\.js$/.test(filePath)) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  // All regular routes use the Angular engine
  server.get('**', (req, res, next) => {
    const { protocol, originalUrl, baseUrl, headers } = req;

    commonEngine
      .render({
        bootstrap,
        documentFilePath: indexHtml,
        url: `${protocol}://${headers.host}${originalUrl}`,
        publicPath: browserDistFolder,
        providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
      })
      .then((html) => res.send(html))
      .catch((err) => next(err));
  });

  return server;
}

function run(): void {
  const port = process.env['PORT'] || 4000;

  // Start up the Node server
  const server = app();
  server.listen(port, () => {
    // eslint-disable-next-line no-console -- startup log of the SSR server
    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

run();
