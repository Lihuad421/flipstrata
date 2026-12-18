import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const allowed = new Set([
  'index.html',
  'style.css',
  'mark.svg',
  'studio.js',
  'pages.js',
  'plots.js',
  'exact.js',
  'protocol.js',
  'analysis.js',
  'intake.js',
  'fixtures.js',
  'record.js',
  'planning.js',
  'planner.js',
]);
const media = { html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', css: 'text/css' };
const port = Number(process.env.PORT || 7486);
createServer((req, res) => {
  const key = req.url.split('?')[0].slice(1) || 'index.html';
  if (!allowed.has(key) || req.method !== 'GET') return res.writeHead(404).end();
  res.writeHead(200, {
    'Content-Type': media[key.split('.').at(-1)] + '; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
      "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  });
  res.end(readFileSync(new URL(key, import.meta.url)));
}).listen(port, '127.0.0.1', () => console.log('FlipStrata · http://127.0.0.1:' + port + '/'));
