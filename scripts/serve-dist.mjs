#!/usr/bin/env node
/**
 * Small static file server for local previews and the browser smoke tests.
 *
 * It follows the GitHub Pages rules the site relies on:
 *   - `/dir/` serves `/dir/index.html`
 *   - `/dir` (an existing folder) redirects to `/dir/`
 *   - `/page` also tries `/page.html` and `/page/index.html`
 *   - a path that does not exist returns the site's `404.html` with status 404
 *
 * Usage: node scripts/serve-dist.mjs [--dir dist] [--port 4173] [--host 127.0.0.1]
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

function parseArgs(argv) {
  const options = { dir: 'dist', port: 4173, host: '127.0.0.1' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dir' && i + 1 < argv.length) options.dir = argv[++i];
    else if (arg === '--port' && i + 1 < argv.length) options.port = Number(argv[++i]);
    else if (arg === '--host' && i + 1 < argv.length) options.host = argv[++i];
    else {
      console.error(`serve-dist: unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  if (!Number.isInteger(options.port) || options.port <= 0 || options.port > 65535) {
    console.error('serve-dist: --port must be a valid port number.');
    process.exit(2);
  }
  return options;
}

const options = parseArgs(process.argv.slice(2));
const ROOT = path.resolve(options.dir);
const INDEX = path.join(ROOT, 'index.html');
const NOT_FOUND = path.join(ROOT, '404.html');

if (!fs.existsSync(INDEX)) {
  console.error(`serve-dist: no index.html in ${ROOT}. Build the site first.`);
  process.exit(1);
}

const MIME_TYPES = new Map(
  Object.entries({
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.wasm': 'application/wasm',
    '.zip': 'application/zip',
  })
);

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isDirectory(dirPath) {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function sendFile(req, res, filePath, status = 200) {
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME_TYPES.get(ext) || 'application/octet-stream';
  let size;
  try {
    size = fs.statSync(filePath).size;
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': size,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Read error');
  });
  stream.pipe(res);
}

function sendNotFound(req, res) {
  if (isFile(NOT_FOUND)) {
    sendFile(req, res, NOT_FOUND, 404);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Method not allowed');
    return;
  }

  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  if (pathname.includes('\0')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  const target = path.resolve(ROOT, `.${pathname}`);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    sendNotFound(req, res);
    return;
  }

  const trailingSlash = pathname.endsWith('/');
  const redirectTo = (location) => {
    res.writeHead(301, { Location: location + url.search, 'Cache-Control': 'no-store' });
    res.end();
  };

  if (isDirectory(target)) {
    if (!trailingSlash) {
      redirectTo(pathname + '/');
      return;
    }
    const indexFile = path.join(target, 'index.html');
    if (isFile(indexFile)) {
      sendFile(req, res, indexFile);
      return;
    }
    sendNotFound(req, res);
    return;
  }

  if (isFile(target)) {
    sendFile(req, res, target);
    return;
  }

  if (!trailingSlash && path.extname(pathname) === '') {
    if (isFile(target + '.html')) {
      sendFile(req, res, target + '.html');
      return;
    }
    const dirIndex = path.join(target, 'index.html');
    if (isFile(dirIndex)) {
      redirectTo(pathname + '/');
      return;
    }
  }

  sendNotFound(req, res);
});

server.listen(options.port, options.host, () => {
  console.log(`Serving ${ROOT} at http://${options.host}:${options.port}/`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
