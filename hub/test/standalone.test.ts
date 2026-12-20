import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { PICTURE_WAIT, resetArtistPictures } from '../src/artistPictures.ts';
import { ART_APIS } from '../src/artwork.ts';
import { type Catalog, catalogWrote, parseProbe } from '../src/catalog.ts';
import type { FileLyrics } from '../src/fileLyrics.ts';
import { json, seeded } from './helpers.ts';

const servers: Server[] = [];
after(() => servers.forEach((s) => s.close()));
const md5 = (s: string) => createHash('md5').update(s).digest('hex');

/** A fake Navidrome with Mia's hearts, plays and one playlist (with nd9, a song whose file is gone); records every call that reaches it. */
async function fakeNavidrome() {
  const calls: string[] = [];
  const srv = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    calls.push(url.pathname);
    res.writeHead(200, { 'content-type': 'application/json' });
    if (url.pathname === '/auth/login') return res.end(JSON.stringify({ token: 'nd-token' }));
    if (url.pathname === '/api/song') return res.end(JSON.stringify(url.searchParams.get('_sort') === 'play_count' ? [{ id: 'nd1', playCount: 4, playDate: '2026-03-01T00:00:00Z' }] : []));
    if (url.pathname === '/api/playlist') return res.end(JSON.stringify([{ id: 'pl1', name: 'Mine', ownerName: 'mia', rules: null }]));
    if (url.pathname === '/api/playlist/pl1/tracks') return res.end(JSON.stringify([{ mediaFileId: 'nd2' }, { mediaFileId: 'nd9' }, { mediaFileId: 'nd1' }]));
    const q = Object.fromEntries(url.searchParams);
    if (q.u !== 'mia' || md5('mia-real-pw' + q.s) !== q.t) return res.end(JSON.stringify({ 'subsonic-response': { status: 'failed', error: { code: 40 } } }));
    if (url.pathname === '/rest/getStarred2') return res.end(JSON.stringify({ 'subsonic-response': { status: 'ok', starred2: { song: [{ id: 'nd2', starred: '2026-01-01T00:00:00Z' }] } } }));
    res.end(JSON.stringify({ 'subsonic-response': { status: 'ok', from: 'navidrome' } }));
  });
  servers.push(srv);
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, calls };
}

/** the tags each file has (tests change some, like the tag editor would) */
const TAGS: Record<string, Record<string, string>> = {
  'Drake/Scorpion/01.mp3': { title: 'Nonstop', artist: 'Drake', album_artist: 'Drake', album: 'Scorpion', track: '1', date: '2018', genre: 'Rap' },
  'Drake/Scorpion/02.mp3': { title: 'Elevate', artist: 'Drake', album_artist: 'Drake', album: 'Scorpion', track: '2', date: '2018', genre: 'Rap' },
  'The Beatles/Abbey Road/01.mp3': { title: 'Come Together', artist: 'The Beatles', album_artist: 'The Beatles', album: 'Abbey Road', track: '1', date: '1969', genre: 'Rock' },
  'The Beatles/Help/01.mp3': { title: 'Help!', artist: 'The Beatles', album_artist: 'The Beatles', album: 'Help!', track: '1', date: '1965', genre: 'Rock' },
};
const ORIGINAL = structuredClone(TAGS);
const ND: Record<string, { id: string; albumId: string; artistId: string; albumArtistId: string }> = {
  'Drake/Scorpion/01.mp3': { id: 'nd1', albumId: 'al1', artistId: 'ar1', albumArtistId: 'ar1' },
  'Drake/Scorpion/02.mp3': { id: 'nd2', albumId: 'al1', artistId: 'ar1', albumArtistId: 'ar1' },
  'The Beatles/Abbey Road/01.mp3': { id: 'nd3', albumId: 'al2', artistId: 'ar2', albumArtistId: 'ar2' },
  'The Beatles/Help/01.mp3': { id: 'nd4', albumId: 'al3', artistId: 'ar2', albumArtistId: 'ar2' },
};

async function setup() {
  for (const k of Object.keys(TAGS)) delete TAGS[k];
  Object.assign(TAGS, structuredClone(ORIGINAL));
  const musicDir = mkdtempSync(join(tmpdir(), 'wl-alone-'));
  const put = (p: string) => {
    mkdirSync(join(musicDir, p, '..'), { recursive: true });
    writeFileSync(join(musicDir, p), `audio of ${p}`);
  };
  Object.keys(TAGS).forEach(put);
  const nd = await fakeNavidrome();
  const hub = await seeded({}, { musicDir, dataDir: mkdtempSync(join(tmpdir(), 'wl-alone-data-')) });
  const { app, tokens, ids } = hub;
  const catalog = (app as unknown as { hubCatalog: Catalog }).hubCatalog;
  catalog.probeFn = async (f) => parseProbe({ format: { duration: '100', tags: TAGS[f.slice(musicDir.length + 1)] }, streams: [{ codec_type: 'audio', codec_name: 'mp3' }] });
  catalog.listNavidrome = async () => Object.entries(ND).map(([p, s]) => ({ ...s, title: '', artist: '', path: `/music/${p}` }));
  catalog.listRealPaths = async () => new Map(Object.entries(ND).map(([p, s]) => [s.id, { path: `/music/${p}`, albumArtistId: s.albumArtistId }]));
  await catalog.scan();

  const s = await json(app, 'POST', '/api/admin/services', { token: tokens.admin, body: { kind: 'navidrome', url: nd.url, config: {} } });
  await json(app, 'PUT', `/api/admin/services/${s.body.service.id}/users/${ids.member}`, { token: tokens.admin, body: { secrets: { username: 'mia', password: 'mia-real-pw' } } });
  const login = async (token: string) => (await json(app, 'GET', '/api/me/services', { token })).body.services.find((x: { kind: string }) => x.kind === 'navidrome');
  const as = (svc: { secrets: { username: string; password: string } }) => async (method: string, params: Record<string, string> = {}) => {
    const r = await app.inject({ method: 'GET', url: `/nd/${s.body.service.id}/rest/${method}?${new URLSearchParams({ u: svc.secrets.username, t: md5(svc.secrets.password + 'salt'), s: 'salt', v: '1.16.1', c: 'test', f: 'json', ...params })}` });
    return { by: r.headers['x-wavelength-answered-by'], status: r.statusCode, cache: r.headers['cache-control'], body: r.headers['content-type']?.toString().startsWith('application/json') ? r.json()['subsonic-response'] : r.rawPayload };
  };
  return { ...hub, musicDir, put, nd, catalog, login, as, serviceId: s.body.service.id as number };
}

test('turning Navidrome off copies everyone first, then devices only ever talk to the Hub', async () => {
  const { app, tokens, nd, login, as, catalog } = await setup();
  // before: Mia's device goes straight to Navidrome; Kit (a kid) has no Navidrome login, so no music server at all
  assert.equal((await login(tokens.member)).relay, undefined);
  assert.equal(await login(tokens.kid), undefined);

  const off = await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true } });
  assert.equal(off.status, 200);
  assert.equal(off.body.standalone, true);
  assert.deepEqual(off.body.copied, ['mia']);
  assert.deepEqual(off.body.notCopied, []);
  assert.equal(catalog.standalone(), true);
  nd.calls.length = 0;

  // everyone gets the Hub's relay now, Navidrome login or not
  const mia = await login(tokens.member);
  const kit = await login(tokens.kid);
  assert.equal(mia.relay, true);
  assert.equal(kit.relay, true);
  // marked as the Hub's own library, so the app stops calling it Navidrome
  assert.equal(mia.hubServed, true);
  const rest = as(mia);

  assert.equal((await rest('ping')).by, 'hub');
  const album = await rest('getAlbum', { id: 'al1' });
  assert.equal(album.by, 'hub');
  assert.equal(album.body.album.song[0].playCount, 4, 'plays copied');
  assert.equal(album.body.album.song[1].starred, '2026-01-01T00:00:00.000Z', 'hearts copied');
  const lists = await rest('getPlaylists');
  assert.deepEqual(lists.body.playlists.playlist.map((p: { name: string }) => p.name), ['Mine']);
  assert.equal((await rest('star', { id: 'nd3' })).by, 'hub');
  await rest('scrobble', { id: 'nd3', submission: 'true' });
  const made = await rest('createPlaylist', { name: 'New', songId: 'nd4' });
  assert.match(made.body.playlist.id, /^[0-9a-f-]{36}$/, 'the Hub makes the id');
  const song = await rest('stream', { id: 'nd3' });
  assert.equal(song.status, 200);
  assert.equal(String(song.body), 'audio of The Beatles/Abbey Road/01.mp3');
  assert.equal((await rest('getIndexes')).body.indexes.index.length, 2);
  assert.equal((await rest('search2', { query: 'help' })).body.searchResult2.song[0].id, 'nd4');
  assert.deepEqual((await rest('getTopSongs', { artist: 'the beatles' })).body.topSongs.song.map((x: { id: string }) => x.id), ['nd3', 'nd4'], 'the one she played first');
  const nope = await rest('getPodcasts');
  assert.equal(nope.body.status, 'failed');
  assert.equal(nope.body.error.code, 70);
  assert.equal((await as(kit)('getAlbum', { id: 'al2' })).by, 'hub', 'kids too');

  // play history, Navidrome's own API shape
  const t = await app.inject({ method: 'POST', url: `/nd/${(await login(tokens.member)).id}/auth/login`, payload: { username: mia.secrets.username, password: mia.secrets.password } });
  const history = await app.inject({ method: 'GET', url: `/nd/${mia.id}/api/song?_start=0&_end=10&_sort=play_date&_order=DESC`, headers: { 'x-nd-authorization': `Bearer ${t.json().token}` } });
  assert.deepEqual(history.json().map((x: { id: string }) => x.id), ['nd3', 'nd1']);

  assert.deepEqual(nd.calls, [], 'nothing reached Navidrome');

  // back on: Navidrome answers what the Hub doesn't again
  const on = await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: false } });
  assert.equal(on.body.standalone, false);
  assert.equal((await login(tokens.member)).hubServed, undefined);
});

test('without Navidrome, a playlist with a song the Hub can’t find still opens, and removing goes by what was shown', async () => {
  const { app, tokens, login, as } = await setup();
  await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true } });
  const rest = as(await login(tokens.member));
  const one = await rest('getPlaylist', { id: 'pl1' });
  assert.equal(one.by, 'hub');
  assert.deepEqual(one.body.playlist.entry.map((x: { id: string }) => x.id), ['nd2', 'nd1'], 'nd9 left out, not the whole playlist');
  assert.equal(one.body.playlist.songCount, 2);
  // the device removes its second song (nd1): position 2 on the Hub, where nd9 still sits at 1
  assert.equal((await rest('updatePlaylist', { playlistId: 'pl1', songIndexToRemove: '1' })).body.status, 'ok');
  const kept = (app as any).hubCatalog.db.prepare('SELECT song_id FROM server_playlist_songs WHERE playlist_id = ? ORDER BY pos').all('pl1').map((r: { song_id: string }) => r.song_id);
  assert.deepEqual(kept, ['nd2', 'nd9']);
});

test('without Navidrome, new songs get the Hub’s ids, join their album, and albums follow their tags', async () => {
  const { app, tokens, put, catalog } = await setup();
  await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true, force: true } });
  // a new song on Scorpion, and a new album
  TAGS['Drake/Scorpion/03.mp3'] = { title: 'Gods Plan', artist: 'Drake', album_artist: 'Drake', album: 'Scorpion', track: '3', date: '2018', genre: 'Rap' };
  TAGS['Adele/25/01.mp3'] = { title: 'Hello', artist: 'Adele', album_artist: 'Adele', album: '25', track: '1', date: '2015', genre: 'Pop' };
  put('Drake/Scorpion/03.mp3');
  put('Adele/25/01.mp3');
  await catalog.scan();
  const row = (p: string) => (app as any).hubCatalog.db.prepare('SELECT nd_id, nd_album_id, nd_artist_id FROM catalog_songs WHERE path = ?').get(p);
  const gods = row('Drake/Scorpion/03.mp3');
  assert.match(gods.nd_id, /^h[0-9a-f]{20}$/);
  assert.equal(gods.nd_album_id, 'al1', 'joins Scorpion');
  assert.equal(gods.nd_artist_id, 'ar1', 'and Drake');
  const hello = row('Adele/25/01.mp3');
  assert.match(hello.nd_album_id, /^h[0-9a-f]{20}$/);
  assert.equal(row('Drake/Scorpion/01.mp3').nd_id, 'nd1', 'Navidrome’s ids stay');

  // merging Help! into Abbey Road (title, album artist and year, as the app's Merge does) makes one album
  catalogWrote((app as any).hubCatalog.db, 'The Beatles/Help/01.mp3', { album: 'Abbey Road', albumArtist: 'The Beatles', year: '1969' } as never);
  TAGS['The Beatles/Help/01.mp3'] = { ...TAGS['The Beatles/Help/01.mp3'], album: 'Abbey Road', date: '1969' };
  await catalog.scan();
  assert.equal(row('The Beatles/Help/01.mp3').nd_album_id, 'al2');
  // and renaming an album keeps its id
  for (const p of ['Drake/Scorpion/01.mp3', 'Drake/Scorpion/02.mp3', 'Drake/Scorpion/03.mp3']) {
    TAGS[p] = { ...TAGS[p], album: 'Scorpion (Deluxe)' };
    catalogWrote((app as any).hubCatalog.db, p, { album: 'Scorpion (Deluxe)' } as never);
  }
  await catalog.scan();
  assert.equal(row('Drake/Scorpion/02.mp3').nd_album_id, 'al1');
});

test('without Navidrome, an artist who is only on other people’s songs still opens, with no albums of their own', async () => {
  const { app, tokens, put, catalog, login, as } = await setup();
  await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true, force: true } });
  // Clever sings on a Drake album and has none of his own: the song artist gets an id, but no album artist does
  TAGS['Drake/Scorpion/03.mp3'] = { title: 'Life’s A Mess', artist: 'Clever', album_artist: 'Drake', album: 'Scorpion', track: '3', date: '2018', genre: 'Rap' };
  put('Drake/Scorpion/03.mp3');
  await catalog.scan();
  const id = (app as any).hubCatalog.db.prepare('SELECT nd_artist_id FROM catalog_songs WHERE path = ?').get('Drake/Scorpion/03.mp3').nd_artist_id;
  assert.match(id, /^h[0-9a-f]{20}$/);
  const rest = as(await login(tokens.member));

  // the artist page and Edit artist ask for them by that id (it was "The Hub doesn't know that (getArtist)")
  const artist = await rest('getArtist', { id });
  assert.equal(artist.by, 'hub');
  assert.equal(artist.body.status, 'ok');
  assert.equal(artist.body.artist.name, 'Clever');
  assert.equal(artist.body.artist.albumCount, 0);
  assert.deepEqual(artist.body.artist.album, []);
  assert.equal((await rest('getArtistInfo2', { id })).body.status, 'ok');
  assert.equal((await rest('getMusicDirectory', { id })).body.directory.name, 'Clever');
  // they still aren't listed as an artist of their own, as with Navidrome
  assert.deepEqual((await rest('getArtists')).body.artists.index.flatMap((i: { artist: { name: string }[] }) => i.artist.map((a) => a.name)), ['The Beatles', 'Drake']);
  // an id nobody has still says so
  assert.equal((await rest('getArtist', { id: 'nobody' })).body.error.code, 70);
});

test('Navidrome stays on while someone’s copy fails, unless the admin says otherwise', async () => {
  const { app, tokens, ids, serviceId } = await setup();
  await json(app, 'PUT', `/api/admin/services/${serviceId}/users/${ids.kid}`, { token: tokens.admin, body: { secrets: { username: 'kit', password: 'wrong' } } });
  const r = await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true } });
  assert.equal(r.body.standalone, false);
  assert.deepEqual(r.body.copied, ['mia']);
  assert.equal(r.body.notCopied[0].user, 'kit');
  const forced = await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true, force: true } });
  assert.equal(forced.body.standalone, true);
  assert.equal((await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.member, body: { off: false } })).status, 403);
});

test('other apps (SUB/WAVE and the like) get a Hub login of their own, which stops when removed', async () => {
  const { app, tokens, as } = await setup();
  assert.equal((await json(app, 'GET', '/api/me/app-logins', { token: tokens.member })).body.available, false, 'not while devices go straight to Navidrome');
  assert.equal((await json(app, 'POST', '/api/me/app-logins', { token: tokens.member, body: { name: 'SUB/WAVE' } })).status, 409);
  await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true } });

  const made = await json(app, 'POST', '/api/me/app-logins', { token: tokens.member, body: { name: 'SUB/WAVE' } });
  assert.equal(made.status, 200);
  const login = made.body.login;
  assert.match(login.path, /^\/nd\/\d+$/);
  const listed = await json(app, 'GET', '/api/me/app-logins', { token: tokens.member });
  assert.deepEqual(listed.body.logins, [login], 'shown again, same password');
  assert.equal((await json(app, 'GET', '/api/me/app-logins', { token: tokens.admin })).body.logins.length, 0, 'only your own');

  const subwave = as({ secrets: { username: login.username, password: login.password } });
  assert.equal((await subwave('ping')).body.status, 'ok');
  assert.equal((await subwave('getAlbum', { id: 'al1' })).body.album.song.length, 2);
  const plain = await app.inject({ method: 'GET', url: `/rest/ping.view?${new URLSearchParams({ u: login.username, t: md5(login.password + 'salt'), s: 'salt', v: '1.16.1', c: 'test', f: 'json' })}` });
  assert.equal(plain.json()['subsonic-response'].status, 'ok', 'the Hub’s plain address works too');

  assert.equal((await json(app, 'DELETE', `/api/me/devices/${login.id}`, { token: tokens.member })).status, 200);
  assert.equal((await subwave('ping')).body.error.code, 40, 'removed: signed out');
});

test('without Navidrome, lyrics come from a .lrc next to the song and from the file’s tags', async () => {
  const { app, tokens, login, as, musicDir } = await setup();
  await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true } });
  const lyrics = (app as unknown as { hubFileLyrics: FileLyrics }).hubFileLyrics;
  // nd1's file has an LRC (with an offset and word times) next to it, in another case; nd3's has plain words in its tags
  writeFileSync(join(musicDir, 'Drake/Scorpion/01.LRC'), '[ar:Drake]\n[offset:+250]\n[00:01.50]<00:01.50>Non<00:02.00>stop <00:02.40>now\n[00:05.00][00:09.00]Again\n');
  lyrics.probeFn = async (f) => (f.endsWith('The Beatles/Abbey Road/01.mp3') ? [['eng', 'Here come old flat top\nHe come grooving up slowly']] : []);
  const mia = as(await login(tokens.member));

  const synced = await mia('getLyricsBySongId', { id: 'nd1' });
  assert.equal(synced.by, 'hub');
  const [first] = synced.body.lyricsList.structuredLyrics;
  assert.equal(first.synced, true);
  assert.equal(first.offset, 250);
  assert.equal(first.displayTitle, 'Nonstop');
  assert.deepEqual(first.line.map((l: { start: number; value: string }) => [l.start, l.value]), [[1500, 'Nonstop now'], [5000, 'Again'], [9000, 'Again']]);
  assert.deepEqual(first.line[0].words, [{ start: 1500, value: 'Non' }, { start: 2000, value: 'stop ' }, { start: 2400, value: 'now' }]);

  const plain = (await mia('getLyricsBySongId', { id: 'nd3' })).body.lyricsList.structuredLyrics;
  assert.equal(plain.length, 1);
  assert.equal(plain[0].synced, false);
  assert.equal(plain[0].lang, 'eng');
  assert.equal(plain[0].line[1].value, 'He come grooving up slowly');

  assert.deepEqual((await mia('getLyricsBySongId', { id: 'nd2' })).body.lyricsList.structuredLyrics, []);
  const old = (await mia('getLyrics', { artist: 'the beatles', title: 'come together' })).body.lyrics;
  assert.equal(old.title, 'Come Together');
  assert.match(old.value, /^Here come old flat top\n/);
  assert.deepEqual((await mia('getLyrics', { artist: 'Nobody', title: 'Nothing' })).body.lyrics, {});
});

test('without Navidrome, the play queue and bookmarks are kept per person for other apps', async () => {
  const { app, tokens, login, as, serviceId } = await setup();
  await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true } });
  const mia = as(await login(tokens.member));
  const boss = as(await login(tokens.admin));

  assert.deepEqual(Object.keys((await mia('getPlayQueue')).body).filter((k) => k === 'playQueue'), []);
  // nd9 has no file: kept, but not shown, and the playing song is still the right one
  const svc = await login(tokens.member);
  const ids = ['nd1', 'nd9', 'nd3', 'nd2'].map((id): [string, string] => ['id', id]);
  const r = await app.inject({ method: 'GET', url: `/nd/${serviceId}/rest/savePlayQueue?${new URLSearchParams([['u', svc.secrets.username], ['t', md5(svc.secrets.password + 'x')], ['s', 'x'], ['c', 'Symfonium'], ['f', 'json'], ...ids, ['current', 'nd3'], ['position', '61500']] as [string, string][])}` });
  assert.equal(r.json()['subsonic-response'].status, 'ok');
  const q = (await mia('getPlayQueue')).body.playQueue;
  assert.deepEqual(q.entry.map((x: { id: string }) => x.id), ['nd1', 'nd3', 'nd2']);
  assert.equal(q.current, 'nd3');
  assert.equal(q.position, 61500);
  assert.equal(q.changedBy, 'Symfonium');
  const byIndex = (await mia('getPlayQueueByIndex')).body.playQueueByIndex;
  assert.equal(byIndex.currentIndex, 1);
  // someone else's queue is their own
  assert.equal((await boss('getPlayQueue')).body.playQueue, undefined);

  await mia('savePlayQueueByIndex', { id: 'nd4', currentIndex: '0', position: '1000' });
  assert.equal((await mia('getPlayQueue')).body.playQueue.current, 'nd4');
  assert.equal((await mia('savePlayQueue', { id: 'nd4', current: 'nd1' })).body.status, 'failed');
  await mia('savePlayQueue');
  assert.equal((await mia('getPlayQueue')).body.playQueue, undefined);

  await mia('createBookmark', { id: 'nd2', position: '30000', comment: 'chorus' });
  await mia('createBookmark', { id: 'nd2', position: '45000' });
  const marks = (await mia('getBookmarks')).body.bookmarks.bookmark;
  assert.equal(marks.length, 1);
  assert.equal(marks[0].position, 45000);
  assert.equal(marks[0].entry.id, 'nd2');
  assert.deepEqual((await boss('getBookmarks')).body.bookmarks.bookmark, []);
  await mia('deleteBookmark', { id: 'nd2' });
  assert.deepEqual((await mia('getBookmarks')).body.bookmarks.bookmark, []);
});

/** A fake Deezer: artist search, one artist by id, and their pictures; `slow` holds every answer back. */
async function fakeDeezer() {
  const calls: string[] = [];
  const state = { slow: 0, down: false };
  const jpeg = (tag: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(tag)]);
  const srv = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://x');
    calls.push(`${url.pathname}${url.searchParams.get('q') ? ` ${url.searchParams.get('q')}` : ''}`);
    if (state.slow) await new Promise((ok) => setTimeout(ok, state.slow));
    if (url.pathname.startsWith('/img/')) {
      res.writeHead(200, { 'content-type': 'image/jpeg' });
      return res.end(jpeg(url.pathname));
    }
    if (state.down) {
      res.writeHead(500);
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    const pic = (name: string) => `${base}/img/${name}.jpg`;
    if (url.pathname === '/artist/42') return res.end(JSON.stringify({ id: 42, name: 'The Beatles (tribute)', picture_xl: pic('tribute') }));
    const q = url.searchParams.get('q');
    if (q === 'The Beatles') {
      return res.end(JSON.stringify({ data: [
        { id: 1, name: 'The Beatles', nb_fan: 50, picture_xl: pic('small-upload') },
        { id: 2, name: 'Beatles Revival', nb_fan: 900000, picture_xl: pic('revival') },
        { id: 3, name: 'The Beatles', nb_fan: 7000000, picture_xl: pic('beatles') },
      ] }));
    }
    // Clever: only Deezer's grey placeholder
    if (q === 'Clever') return res.end(JSON.stringify({ data: [{ id: 9, name: 'Clever', nb_fan: 10, picture_xl: 'https://e-cdns-images.dzcdn.net/images/artist//1000x1000-000000-80-0-0.jpg' }] }));
    res.end(JSON.stringify({ data: [] }));
  });
  servers.push(srv);
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  return { base, calls, state, jpeg };
}

test('without Navidrome, artists get their own picture: from their folder, else Deezer’s (kept), else their newest album', async () => {
  const { app, tokens, musicDir, put, catalog, login, as } = await setup();
  const dz = await fakeDeezer();
  const was = { ...ART_APIS };
  ART_APIS.deezer = dz.base;
  resetArtistPictures();
  try {
    await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true, force: true } });
    writeFileSync(join(musicDir, 'Drake/folder.jpg'), dz.jpeg('drake-folder'));
    writeFileSync(join(musicDir, 'Drake/Scorpion/cover.jpg'), dz.jpeg('scorpion'));
    writeFileSync(join(musicDir, 'The Beatles/Abbey Road/cover.jpg'), dz.jpeg('abbey road'));
    TAGS['Drake/Scorpion/03.mp3'] = { title: 'Life’s A Mess', artist: 'Clever', album_artist: 'Drake', album: 'Scorpion', track: '3', date: '2018', genre: 'Rap' };
    put('Drake/Scorpion/03.mp3');
    await catalog.scan();
    const clever = (app as any).hubCatalog.db.prepare('SELECT nd_artist_id FROM catalog_songs WHERE path = ?').get('Drake/Scorpion/03.mp3').nd_artist_id;
    const rest = as(await login(tokens.member));
    const pic = async (id: string) => {
      const r = await rest('getCoverArt', { id });
      return { by: r.by, cache: r.cache, what: (r.body as Buffer).subarray(4).toString() };
    };

    // Drake has a picture in his own folder (as deemix saves it): no Deezer at all
    assert.deepEqual(await pic('ar-ar1'), { by: 'hub', cache: 'public, max-age=86400', what: 'drake-folder' });
    assert.deepEqual(dz.calls, []);

    // The Beatles: Deezer's artist with exactly that name and the most fans, downloaded once and kept
    assert.deepEqual(await pic('ar-ar2_1a2b'), { by: 'hub', cache: 'public, max-age=86400', what: '/img/beatles.jpg' });
    assert.deepEqual(dz.calls, ['/search/artist The Beatles', '/img/beatles.jpg']);
    resetArtistPictures();
    assert.equal((await pic('ar-ar2')).what, '/img/beatles.jpg');
    assert.equal(dz.calls.length, 2, 'kept on the Hub, not asked again');

    // Clever only has Deezer's grey placeholder: the newest album he's on stands in, and that's settled
    assert.deepEqual(await pic(`ar-${clever}`), { by: 'hub', cache: 'public, max-age=86400', what: 'scorpion' });

    // the admin matched The Beatles to another Deezer artist (Edit artist → Match): that one's picture
    assert.equal((await json(app, 'PUT', '/api/admin/artist-meta', { token: tokens.admin, body: { name: 'The Beatles', deezer: 42 } })).status, 200);
    assert.equal((await pic('ar-ar2')).what, '/img/tribute.jpg');
    // or "not on Deezer": their newest album's cover
    assert.equal((await json(app, 'PUT', '/api/admin/artist-meta', { token: tokens.admin, body: { name: 'The Beatles', deezer: 'none' } })).status, 200);
    assert.deepEqual(await pic('ar-ar2'), { by: 'hub', cache: 'public, max-age=86400', what: 'abbey road' });
  } finally {
    Object.assign(ART_APIS, was);
  }
});

test('without Navidrome, an artist picture Deezer is slow or down for shows the album cover for now, not kept by the device', async () => {
  const { app, tokens, musicDir, login, as } = await setup();
  const dz = await fakeDeezer();
  const was = { ...ART_APIS };
  const wait = PICTURE_WAIT.ms;
  ART_APIS.deezer = dz.base;
  resetArtistPictures();
  try {
    await json(app, 'PUT', '/api/admin/catalog/navidrome', { token: tokens.admin, body: { off: true, force: true } });
    writeFileSync(join(musicDir, 'The Beatles/Abbey Road/cover.jpg'), dz.jpeg('abbey road'));
    const rest = as(await login(tokens.member));
    const pic = async () => {
      const r = await rest('getCoverArt', { id: 'ar-ar2' });
      return { cache: r.cache, what: (r.body as Buffer).subarray(4).toString() };
    };

    dz.state.down = true;
    assert.deepEqual(await pic(), { cache: 'no-store', what: 'abbey road' });

    resetArtistPictures();
    dz.state.down = false;
    dz.state.slow = 300;
    PICTURE_WAIT.ms = 50;
    assert.deepEqual(await pic(), { cache: 'no-store', what: 'abbey road' });
    // the lookup carried on: the next look has the real picture
    await new Promise((ok) => setTimeout(ok, 800));
    assert.deepEqual(await pic(), { cache: 'public, max-age=86400', what: '/img/beatles.jpg' });
  } finally {
    Object.assign(ART_APIS, was);
    PICTURE_WAIT.ms = wait;
  }
});
