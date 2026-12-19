import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { type Catalog, parseProbe } from '../src/catalog.ts';
import { ensureHubLibrary } from '../src/services.ts';
import { json, seeded } from './helpers.ts';

const md5 = (s: string) => createHash('md5').update(s).digest('hex');

const TAGS: Record<string, Record<string, string>> = {
  'Drake/Scorpion/01.mp3': { title: 'Nonstop', artist: 'Drake', album_artist: 'Drake', album: 'Scorpion', track: '1', date: '2018', genre: 'Rap' },
  'The Beatles/Help/01.mp3': { title: 'Help!', artist: 'The Beatles', album_artist: 'The Beatles', album: 'Help!', track: '1', date: '1965', genre: 'Rock' },
};

/** A new Hub with a music folder and no Navidrome anywhere. */
async function freshHub() {
  const musicDir = mkdtempSync(join(tmpdir(), 'wl-hublib-'));
  for (const p of Object.keys(TAGS)) {
    mkdirSync(join(musicDir, p, '..'), { recursive: true });
    writeFileSync(join(musicDir, p), `audio of ${p}`);
  }
  const hub = await seeded({}, { musicDir, dataDir: mkdtempSync(join(tmpdir(), 'wl-hublib-data-')) });
  const catalog = (hub.app as unknown as { hubCatalog: Catalog }).hubCatalog;
  catalog.probeFn = async (f) => parseProbe({ format: { duration: '100', tags: TAGS[f.slice(musicDir.length + 1)] }, streams: [{ codec_type: 'audio', codec_name: 'mp3' }] });
  return { ...hub, catalog, musicDir };
}

test('a new Hub with a music folder is the music server by itself, with no Navidrome', async () => {
  const { app, db, config, tokens, catalog } = await freshHub();
  const id = ensureHubLibrary(db, config.secretKey, config);
  assert.ok(id !== undefined, 'the library row is made');
  assert.equal(ensureHubLibrary(db, config.secretKey, config), undefined, 'and only once');
  await catalog.scan();

  const st = await json(app, 'GET', '/api/admin/catalog', { token: tokens.admin });
  assert.equal(st.body.standalone, true);
  assert.equal(st.body.hubOnly, true);
  assert.equal(st.body.serving, true, 'songs got the Hub’s own ids, so it answers straight away');

  // there's no Navidrome to turn back on
  const back = await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: false } });
  assert.equal(back.status, 409);

  // everyone's devices get the Hub as their library, with no Navidrome account to make
  const svc = (await json(app, 'GET', '/api/me/services', { token: tokens.member })).body.services.find((x: { kind: string }) => x.kind === 'navidrome');
  assert.equal(svc.name, 'Hub');
  assert.equal(svc.hubServed, true);
  assert.equal(svc.relay, true);

  const q = new URLSearchParams({ u: svc.secrets.username, t: md5(svc.secrets.password + 'salt'), s: 'salt', v: '1.16.1', c: 'test', f: 'json', type: 'alphabeticalByName' });
  const r = await app.inject({ method: 'GET', url: `/rest/getAlbumList2?${q}` });
  const albums = r.json()['subsonic-response'].albumList2.album as { name: string }[];
  assert.deepEqual(albums.map((a) => a.name).sort(), ['Help!', 'Scorpion']);

  const server = await json(app, 'GET', '/api/admin/server', { token: tokens.admin });
  assert.equal(server.body.musicServer, 'hub');
});

test('a Hub that already has a Navidrome, or chose to keep it on, is left alone', async () => {
  const { app, db, config, tokens } = await freshHub();
  await json(app, 'POST', '/api/admin/services', { token: tokens.admin, body: { kind: 'navidrome', url: 'http://navidrome:4533', config: {} } });
  assert.equal(ensureHubLibrary(db, config.secretKey, config), undefined);
  const st = await json(app, 'GET', '/api/admin/catalog', { token: tokens.admin });
  assert.equal(st.body.standalone, false);

  const other = await freshHub();
  other.db.prepare("INSERT INTO hub_settings (key, value) VALUES ('catalog.standalone', 'false')").run();
  assert.equal(ensureHubLibrary(other.db, other.config.secretKey, other.config), undefined);
});

test('a Hub with no music folder makes no library', async () => {
  const hub = await seeded();
  assert.equal(ensureHubLibrary(hub.db, hub.config.secretKey, hub.config), undefined);
});
