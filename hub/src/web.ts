import { existsSync, readFileSync, statSync } from 'node:fs';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { extname, join, normalize, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * The app's Content-Security-Policy, as in src-tauri/tauri.conf.json minus Tauri's own schemes. Scripts only
 * from the Hub itself, so a song title or station name with HTML in it can never run code; pictures, audio
 * and requests may go anywhere, since every music server is someone's own address.
 */
export const APP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' * data: blob:",
  "media-src 'self' * data: blob:",
  "connect-src 'self' * data: blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'frame-src https://www.youtube-nocookie.com',
  "frame-ancestors 'none'",
].join('; ');

/** Paths the Hub itself answers; everything else under / is the app. */
const HUB_PATHS = /^\/(api|auth|setup|link|invite|nd)(\/|$|\?)/;

/**
 * The app's web build at /, so people can use Wavelength in a browser (docs/HUB.md "In a browser").
 * Files come from `webDir`; any other path gets index.html, since the app routes on its own.
 */
export function webRoutes(app: FastifyInstance, webDir: string) {
  const root = webDir && existsSync(join(webDir, 'index.html')) ? normalize(webDir) : '';
  if (!root) {
    app.get('/', async (_req, reply) => reply.redirect('/link'));
    return;
  }
  const index = readFileSync(join(root, 'index.html'));

  /**
   * The app's built files never change (their names carry a content hash), so each is read and zipped once, at
   * full strength, and kept in memory: smaller downloads, and no zipping again on every page load.
   */
  const packed = new Map<string, { raw: Buffer; br?: Buffer; gz?: Buffer }>();
  const pack = (file: string) => {
    let p = packed.get(file);
    if (!p) {
      const raw = readFileSync(file);
      p = { raw };
      if (raw.length >= 1024 && /^(text\/|application\/(json|manifest|wasm))|svg/.test(TYPES[extname(file).toLowerCase()] ?? '')) {
        p.br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
        p.gz = gzipSync(raw, { level: 9 });
      }
      packed.set(file, p);
    }
    return p;
  };

  const send = (reply: import('fastify').FastifyReply, file: string | null, accept = '') => {
    reply
      .header('x-content-type-options', 'nosniff')
      .header('referrer-policy', 'no-referrer')
      .header('x-frame-options', 'DENY')
      .header('content-security-policy', APP_CSP);
    if (!file) return reply.header('content-type', TYPES['.html']).header('cache-control', 'no-cache').send(index);
    // Vite names built files by content hash, so they never change
    const hashed = file.includes(`${sep}assets${sep}`);
    reply
      .header('content-type', TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream')
      .header('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (!hashed) return reply.send(readFileSync(file));
    const p = pack(file);
    if (!p.br) return reply.send(p.raw);
    reply.header('vary', 'accept-encoding');
    if (/\bbr\b/.test(accept)) return reply.header('content-encoding', 'br').send(p.br);
    if (/\bgzip\b/.test(accept)) return reply.header('content-encoding', 'gzip').send(p.gz);
    return reply.send(p.raw);
  };

  app.get('/*', async (req, reply) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    if (HUB_PATHS.test(path)) return reply.code(404).send({ error: 'Not found' });
    const file = normalize(join(root, path));
    if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()) return send(reply, file, String(req.headers['accept-encoding'] ?? ''));
    // a missing file with an extension is a real 404, not an app page
    if (extname(path)) return reply.code(404).send({ error: 'Not found' });
    return send(reply, null);
  });
}
