import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createStore } from './api/store.mjs';
import { createApi, sendJson } from './api/routes.mjs';

const appRoot = new URL('./', import.meta.url);
const files = new Map([
  ['index.html', 'text/html; charset=utf-8'], ['styles.css', 'text/css; charset=utf-8'],
  ['sw.js', 'text/javascript; charset=utf-8'], ['manifest.webmanifest', 'application/manifest+json'],
  ...['app', 'domain', 'storage', 'sensors', 'accounts', 'feedback', 'feedback-voice', 'journal-data', 'journal-sync'].map(name => [`src/${name}.js`, 'text/javascript; charset=utf-8']),
  ['icons/icon.svg', 'image/svg+xml'],
  ...['apple-touch-icon', 'icon-192', 'icon-512', 'maskable-512'].map(name => [`icons/${name}.png`, 'image/png'])
]);

export function appConfig(env = process.env) {
  const port = Number(env.PORT ?? 4173);
  const host = env.HOST ?? '127.0.0.1';
  const url = new URL(env.SILLE_ORIGIN || `http://${host}:${port}`);
  if (!['http:', 'https:'].includes(url.protocol) || url.href !== `${url.origin}/` || (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('SILLE_ORIGIN doit être une origine HTTPS ou locale.');
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) throw new Error('Le serveur BébéSuivi écoute uniquement en boucle locale.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Port invalide.');
  return { port, host, origin: url.origin, dbPath: env.SILLE_DB || fileURLToPath(new URL('./data/sille.sqlite', appRoot)), apiKey: env.SILLE_OPENAI_API_KEY || '', transcriptionModel: env.SILLE_TRANSCRIPTION_MODEL, textModel: env.SILLE_TEXT_MODEL };
}

export function createApp({ store, ...settings }) {
  const route = createApi({ store, ...settings });
  return createServer({ requestTimeout: 120_000, headersTimeout: 15_000 }, async (request, response) => {
    response.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const url = new URL(request.url, settings.origin);
      if (url.pathname.startsWith('/api/')) { await route(request, response, url); return; }
      const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      const type = files.get(name);
      if (!type || !['GET', 'HEAD'].includes(request.method)) { response.writeHead(404).end('Page introuvable.'); return; }
      const body = await readFile(new URL(name, appRoot));
      response.writeHead(200, {
        'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff',
        'Permissions-Policy': 'camera=(), geolocation=(self), microphone=(self)',
        'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch (exception) {
      if (!exception.statusCode && !response.destroyed) console.error('BébéSuivi : erreur interne', exception.code ?? exception.name);
      if (response.headersSent) { response.destroy(); return; }
      sendJson(response, exception.statusCode || 500, { error: exception.statusCode ? exception.message : 'Erreur interne. Réessayez dans un instant.' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const config = appConfig();
  const store = createStore(config.dbPath);
  const server = createApp({ store, ...config });
  server.listen(config.port, config.host, () => console.log(`BébéSuivi : ${config.origin}`));
  server.on('error', exception => { console.error(exception.message); process.exitCode = 1; });
}
