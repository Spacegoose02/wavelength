import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { songNotForKids } from '../src/kidSafe.ts';
import { json, seeded } from './helpers.ts';

test('admins store explicit ratings from Deezer; every device reads them', async () => {
  const { app, tokens } = await seeded();
  const send = (albums: unknown, token = tokens.admin) => json(app, 'POST', '/api/admin/ratings', { token, body: { albums } });

  const r = await send([
    { artist: 'Eminem', album: 'The Eminem Show', rating: 'explicit', cleanLink: 'https://www.deezer.com/album/119606', explicitTracks: ['Without Me', 'Cleanin Out My Closet'] },
    { artist: 'ABBA', album: 'Gold', rating: 'clean' },
    { artist: 'Nobody', album: 'Rare', rating: 'unknown', cleanLink: 'http://evil.example' },
  ]);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const all = (await json(app, 'GET', '/api/ratings', { token: tokens.kid })).body.ratings;
  assert.equal(all.length, 5);
  assert.equal(all.find((x: { album: string; kind: string }) => x.album === 'The Eminem Show' && x.kind === 'album').cleanLink, 'https://www.deezer.com/album/119606');
  assert.equal(all.find((x: { album: string }) => x.album === 'Rare').cleanLink, null, 'only Deezer links');

  // checking an album again replaces its songs
  await send([{ artist: 'eminem', album: 'the eminem show', rating: 'explicit', explicitTracks: ['Without Me'] }]);
  const again = (await json(app, 'GET', '/api/ratings', { token: tokens.member })).body.ratings;
  assert.equal(again.filter((x: { kind: string }) => x.kind === 'track').length, 1);
  assert.equal(again.length, 4);

  assert.equal((await send([{ artist: 'X', album: 'Y', rating: 'clean' }], tokens.member)).status, 403);
  assert.equal((await send([{ artist: 'X', album: 'Y', rating: 'dirty' }])).status, 400);
  assert.equal((await send(Array(201).fill({ artist: 'X', album: 'Y', rating: 'clean' }))).status, 400);
  assert.equal((await json(app, 'GET', '/api/ratings')).status, 401);

  assert.equal((await json(app, 'DELETE', '/api/admin/ratings', { token: tokens.kid })).status, 403);
  assert.equal((await json(app, 'DELETE', '/api/admin/ratings', { token: tokens.admin })).status, 200);
  assert.equal((await json(app, 'GET', '/api/ratings', { token: tokens.admin })).body.ratings.length, 0);
});

test('admins set explicit or clean by hand; it wins over tags and the library check, and survives a re-check', async () => {
  const { app, db, tokens } = await seeded();
  const put = (body: unknown, token = tokens.admin) => json(app, 'PUT', '/api/admin/rating-overrides', { token, body });
  const mixtape = { artist: 'Yo Gotti', album: 'January 10th : The Mixtape!', title: 'I Got Dat Sack' };

  // a file tagged clean (or an album Deezer doesn't know) is fine for kids until an admin says otherwise
  assert.equal(songNotForKids(db, { ...mixtape, explicitStatus: 'clean' }), false);
  assert.equal((await put({ kind: 'album', artist: mixtape.artist, album: mixtape.album, rating: 'explicit' })).status, 200);
  assert.equal(songNotForKids(db, { ...mixtape, explicitStatus: 'clean' }), true, "the album's override beats the file's clean tag");
  assert.equal(songNotForKids(db, { ...mixtape, artist: 'Yo Gotti feat. Zed Zilla', title: 'Fire Dat Bitch (Feat. Zed Zilla)' }), true, 'every song on it');
  // the "(Clean)" copy is another version, with its own say
  assert.equal(songNotForKids(db, { ...mixtape, album: `${mixtape.album} (Clean)` }), false);

  // a song's own override beats its album's and its tag; an album marked clean doesn't clear a song tagged explicit
  await put({ kind: 'track', ...mixtape, title: 'Legacy', rating: 'clean' });
  assert.equal(songNotForKids(db, { ...mixtape, title: 'Legacy' }), false);
  await put({ kind: 'album', artist: 'ABBA', album: 'Gold', rating: 'clean' });
  assert.equal(songNotForKids(db, { artist: 'ABBA', album: 'Gold', title: 'Waterloo', explicitStatus: 'explicit' }), true, "an album marked clean doesn't clear a song tagged explicit");
  await put({ kind: 'track', artist: 'ABBA', album: 'Gold', title: 'Waterloo', rating: 'clean' });
  assert.equal(songNotForKids(db, { artist: 'ABBA', album: 'Gold', title: 'Waterloo', explicitStatus: 'explicit' }), false);

  // everyone reads them; the library check's "check everything again" keeps them
  const read = async () => (await json(app, 'GET', '/api/ratings', { token: tokens.kid })).body;
  assert.equal((await read()).overrides.length, 4);
  const one = (await read()).overrides.find((o: { kind: string; album: string }) => o.kind === 'album' && o.album === mixtape.album);
  assert.equal(one.rating, 'explicit');
  assert.ok(one.setBy, 'says who set it');
  await json(app, 'DELETE', '/api/admin/ratings', { token: tokens.admin });
  assert.equal((await read()).overrides.length, 4);

  // setting it again replaces it; '' takes it off
  await put({ kind: 'album', artist: 'yo gotti', album: 'january 10th : the mixtape!', rating: 'clean' });
  assert.equal((await read()).overrides.filter((o: { kind: string }) => o.kind === 'album').length, 2);
  await put({ kind: 'album', artist: mixtape.artist, album: mixtape.album, rating: '' });
  assert.equal((await read()).overrides.length, 3);

  assert.equal((await put({ kind: 'album', artist: 'X', album: 'Y', rating: 'explicit' }, tokens.member)).status, 403);
  assert.equal((await put({ kind: 'album', artist: 'X', album: 'Y', rating: 'dirty' })).status, 400);
  assert.equal((await put({ kind: 'track', artist: 'X', album: 'Y', rating: 'clean' })).status, 400, 'a song needs a title');
  assert.equal((await put({ kind: 'artist', artist: 'X', album: 'Y', rating: 'clean' })).status, 400);
  const log = db.prepare("SELECT action FROM audit WHERE action LIKE 'rating.%'").all() as { action: string }[];
  assert.ok(log.some((l) => l.action === 'rating.explicit') && log.some((l) => l.action === 'rating.automatic'));
});

test('upgrading forgets albums the library check called clean only because Deezer did not say explicit', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'wl-ratings-')), 'hub.db');
  const db = openDb(file);
  const { user_version: now } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  db.exec(`DROP TABLE play_queues; DROP TABLE bookmarks; DROP TABLE rating_overrides; PRAGMA user_version = ${now - 2}`);
  const add = db.prepare("INSERT INTO ratings (kind, artist, album, title, rating, checked_at) VALUES (?, ?, ?, ?, ?, 0)");
  add.run('album', 'Yo Gotti', 'January 10th : The Mixtape!', '', 'clean');
  add.run('album', 'Eminem', 'The Eminem Show', '', 'explicit');
  add.run('track', 'Eminem', 'The Eminem Show', 'Without Me', 'explicit');
  add.run('album', 'Nobody', 'Rare', '', 'unknown');
  db.close();
  const up = openDb(file);
  const left = (up.prepare('SELECT album, rating FROM ratings ORDER BY id').all() as { album: string; rating: string }[]).map((r) => `${r.album}:${r.rating}`);
  assert.deepEqual(left, ['The Eminem Show:explicit', 'The Eminem Show:explicit', 'Rare:unknown'], 'checked again by "Check new albums"');
  up.close();
});
