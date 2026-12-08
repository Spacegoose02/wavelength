import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import Fastify from 'fastify';
import { webRoutes } from '../src/web.ts';
import { compressReplies } from '../src/compress.ts';

test('the web app: built files go out zipped once, from memory, and pages fall back to index.html', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wl-web-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
  const js = 'console.log("wavelength");\n'.repeat(200);
  writeFileSync(join(dir, 'assets', 'App-abc123.js'), js);
  writeFileSync(join(dir, 'boot.js'), '// boot');
  const app = Fastify();
  compressReplies(app);
  webRoutes(app, dir);

  const br = await app.inject({ url: '/assets/App-abc123.js', headers: { 'accept-encoding': 'gzip, br' } });
  assert.equal(br.headers['content-encoding'], 'br');
  assert.match(String(br.headers['cache-control']), /immutable/);
  assert.equal(brotliDecompressSync(br.rawPayload).toString(), js);

  const gz = await app.inject({ url: '/assets/App-abc123.js', headers: { 'accept-encoding': 'gzip' } });
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.equal(gunzipSync(gz.rawPayload).toString(), js);

  const plain = await app.inject({ url: '/assets/App-abc123.js' });
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(plain.body, js);

  const boot = await app.inject({ url: '/boot.js' });
  assert.equal(boot.headers['cache-control'], 'no-cache');
  assert.equal(boot.body, '// boot');

  const page = await app.inject({ url: '/albums' });
  assert.match(page.body, /id="root"/);
});
