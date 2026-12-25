'use strict';

/**
 * The Hunt - server.
 *
 * Static client from ./public, rooms in memory, positions integrated on a
 * 20 Hz loop. Socket.IO carries game state and the WebRTC signalling.
 */

const http = require('http');
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');
const { Server } = require('socket.io');

const game = require('./src/game');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.dae': 'model/vnd.collada+xml'
};

// Collada and other text assets are big; phones need them gzipped.
const COMPRESS_EXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.dae']);
const gzipCache = new Map();

function gzipFor(filePath, data) {
  if (gzipCache.has(filePath)) return gzipCache.get(filePath);
  const job = new Promise((resolve) => {
    zlib.gzip(data, { level: 6 }, (err, buf) => resolve(err ? null : buf));
  });
  gzipCache.set(filePath, job);
  return job;
}

const NO_CACHE_FILES = new Set(['sw.js', 'manifest.webmanifest']);
const NO_CACHE_EXT = new Set(['.html', '.js', '.css']);

function sendFile(req, res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control':
        NO_CACHE_FILES.has(path.basename(filePath)) || NO_CACHE_EXT.has(ext)
          ? 'no-cache'
          : 'public, max-age=300'
    };
    const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (acceptsGzip && COMPRESS_EXT.has(ext) && data.length > 1024) {
      gzipFor(filePath, data).then((gz) => {
        if (gz) {
          headers['Content-Encoding'] = 'gzip';
          headers['Vary'] = 'Accept-Encoding';
          headers['Content-Length'] = gz.length;
          res.writeHead(200, headers);
          res.end(gz);
          return;
        }
        res.writeHead(200, headers);
        res.end(data);
      });
      return;
    }
    res.writeHead(200, headers);
    res.end(data);
  });
}

function createApp(options) {
  const store = game.createStore(options);

  const httpServer = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];

    if (url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      return;
    }

    const relative = url === '/' ? 'index.html' : decodeURIComponent(url.replace(/^\/+/, ''));
    const filePath = path.resolve(PUBLIC_DIR, relative);
    if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== path.join(PUBLIC_DIR, 'index.html')) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    sendFile(req, res, filePath);
  });

  const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    pingInterval: 20000,
    pingTimeout: 25000
  });

  io.on('connection', (socket) => game.attach(store, io, socket));

  const loop = setInterval(() => game.tick(store, io), game.TICK_MS);
  loop.unref();
  const sweeper = setInterval(() => game.sweep(store), 60 * 1000);
  sweeper.unref();

  return { httpServer, io, store };
}

if (require.main === module) {
  const app = createApp(
    process.env.HUSH_ROUND_SECONDS ? { roundSeconds: Number(process.env.HUSH_ROUND_SECONDS) } : undefined
  );
  app.httpServer.listen(PORT, () => {
    console.log(`HUSH is running on http://localhost:${PORT}`);
  });
}

module.exports = { createApp };
