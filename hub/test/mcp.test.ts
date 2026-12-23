import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { IndexedSong } from '../src/api/library.ts';
import { json, seeded } from './helpers.ts';

const SONGS: IndexedSong[] = [
  { id: 's1', title: 'Dreams', artist: 'Fleetwood Mac', album: 'Rumours', albumId: 'al1', track: 2, year: 1977 },
  { id: 's2', title: 'Second Hand News', artist: 'Fleetwood Mac', album: 'Rumours', albumId: 'al1', track: 1, year: 1977 },
  { id: 's3', title: 'Rough Song', artist: 'Loud Band', album: 'Noise', albumId: 'al2', explicitStatus: 'explicit' },
];

const servers: Server[] = [];
after(() => servers.forEach((s) => s.close()));

/** A Navidrome with SONGS, for the Hub's library index. */
async function navidrome() {
  const srv = createServer((req, res) => {
    const u = new URL(req.url!, 'http://x');
    const ok = (extra: object) => ({ 'subsonic-response': { status: 'ok', version: '1.16.1', ...extra } });
    let body: unknown = ok({});
    if (u.pathname === '/rest/getUser') body = ok({ user: { username: 'admin', adminRole: true } });
    if (u.pathname === '/rest/search3') body = ok({ searchResult3: { song: u.searchParams.get('songOffset') === '0' ? SONGS : [] } });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  servers.push(srv);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
}

let rpcId = 0;
/** One MCP request; returns the JSON-RPC answer. */
async function rpc(app: FastifyInstance, token: string | undefined, method: string, params?: object) {
  return (await json(app, 'POST', '/mcp', { token, body: { jsonrpc: '2.0', id: ++rpcId, method, ...(params && { params }) } })).body;
}
/** Call a tool; returns its result parsed, or the error text with isError. */
async function call(app: FastifyInstance, token: string, name: string, args: object = {}) {
  const r = (await rpc(app, token, 'tools/call', { name, arguments: args })).result;
  return r.isError ? { error: r.content[0].text } : JSON.parse(r.content[0].text);
}

test('MCP: an assistant token of its own, and the protocol handshake', async () => {
  const { app, tokens } = await seeded();
  assert.equal((await json(app, 'POST', '/api/me/assistant', { token: tokens.kid })).status, 403, 'not for kids');
  const made = (await json(app, 'POST', '/api/me/assistant', { token: tokens.member, body: { name: 'Claude' } })).body;
  assert.match(made.token, /^wlh_/);
  assert.equal(made.url, 'https://hub.test/mcp');
  // it isn't a player and can't pose as one
  assert.equal((await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: made.token })).status, 403);

  const anon = await json(app, 'POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} } });
  assert.equal(anon.status, 401);
  assert.equal((await json(app, 'GET', '/mcp', { token: made.token })).status, 405);

  const init = await rpc(app, made.token, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'wavelength-hub');
  assert.ok(init.result.capabilities.tools);
  assert.equal((await rpc(app, made.token, 'initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-11-25', 'unknown version: our newest');
  // a notification gets no answer
  const note = await app.inject({ method: 'POST', url: '/mcp', headers: { authorization: `Bearer ${made.token}` }, payload: { jsonrpc: '2.0', method: 'notifications/initialized' } });
  assert.equal(note.statusCode, 202);

  const tools = (await rpc(app, made.token, 'tools/list')).result.tools as { name: string; inputSchema: { type: string } }[];
  assert.ok(tools.some((t) => t.name === 'search_library'));
  assert.ok(tools.every((t) => t.inputSchema.type === 'object'));
  assert.equal((await rpc(app, made.token, 'nope/what')).error.code, -32601);
  assert.equal((await rpc(app, made.token, 'tools/call', { name: 'rm_rf' })).error.code, -32602);
});

test('MCP: search the library and play on a player; kids get no explicit songs', async () => {
  const url = await navidrome();
  const { app, tokens } = await seeded();
  await json(app, 'PUT', '/api/admin/library/navidrome', { token: tokens.admin, body: { url, username: 'admin', password: 'pw' } });
  const claude = (await json(app, 'POST', '/api/me/assistant', { token: tokens.member, body: { name: 'Claude' } })).body.token as string;

  const found = await call(app, claude, 'search_library', { query: 'fleetwod mac' });
  assert.deepEqual(new Set(found.songs.map((s: { id: string }) => s.id)), new Set(['s1', 's2']));
  assert.equal(found.albums[0].id, 'al1');
  assert.deepEqual((await call(app, claude, 'album_songs', { album_id: 'al1' })).map((s: { id: string }) => s.id), ['s2', 's1'], 'in track order');

  // no players open yet
  assert.deepEqual(await call(app, claude, 'list_players'), []);
  assert.match((await call(app, claude, 'play', { player: 'Phone', song_ids: ['s1'] })).error, /isn't online/);

  // mia's phone opens and waits for commands
  await json(app, 'PUT', '/api/me/remote/state', { token: tokens.member, body: { queue: [], index: -1, position: 0, duration: 0, playing: false, volume: 1 } });
  const players = await call(app, claude, 'list_players');
  assert.deepEqual(players.map((p: { name: string; state: string }) => [p.name, p.state]), [['Phone', 'idle']]);

  const played = await call(app, claude, 'play', { player: 'phone', album_id: 'al1', mode: 'next' });
  assert.deepEqual(played, { ok: true, player: 'Phone', songs: 2, mode: 'next' });
  await call(app, claude, 'control_player', { player: 'Phone', action: 'volume', value: 40 });
  const got = (await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: tokens.member })).body.commands;
  assert.equal(got[0].action, 'songs');
  assert.deepEqual(got[0].songs.map((s: { id: string }) => s.id), ['s2', 's1']);
  assert.equal(got[0].server, url);
  assert.equal(got[0].mode, 'next');
  assert.equal(got[0].from, 'Claude');
  assert.deepEqual([got[1].action, got[1].value], ['volume', 0.4]);
  assert.match((await call(app, claude, 'play', { player: 'Phone', song_ids: ['nope'] })).error, /None of those songs/);
  assert.match((await call(app, claude, 'control_player', { player: 'Phone', action: 'seek' })).error, /needs a value/);

  // someone else's assistant sees none of mia's players
  const other = (await json(app, 'POST', '/api/me/assistant', { token: tokens.admin })).body.token as string;
  assert.deepEqual(await call(app, other, 'list_players'), []);
  assert.match((await call(app, other, 'control_player', { player: 'Phone', action: 'pause' })).error, /isn't online/);

  // a kid's own device token works, without explicit songs
  const kidFound = await call(app, tokens.kid, 'search_library', { query: 'rough song' });
  assert.equal(kidFound.songs.some((s: { id: string }) => s.id === 's3'), false);
  assert.equal((await call(app, tokens.member, 'search_library', { query: 'rough song' })).songs[0].id, 's3');
});

test('MCP: playlists are listed, read and played as the person', async () => {
  const { app, tokens } = await seeded();
  const now = Date.now();
  const tracks = [{ id: 't1', kind: 'track', title: 'One', artist: 'A', sourceId: 'nd' }, { id: 't2', kind: 'track', title: 'Two', artist: 'B', sourceId: 'nd', explicit: 'explicit' }];
  await json(app, 'PUT', '/api/me/playlists', { token: tokens.member, body: { playlists: [{ id: 'p1', name: 'Road trip', tracks, createdAt: now, updatedAt: now }] } });
  const claude = (await json(app, 'POST', '/api/me/assistant', { token: tokens.member })).body.token as string;

  assert.deepEqual(await call(app, claude, 'list_playlists'), [{ id: 'p1', name: 'Road trip', songs: 2 }]);
  assert.deepEqual((await call(app, claude, 'playlist_songs', { playlist_id: 'p1' })).songs.map((s: { title: string }) => s.title), ['One', 'Two']);
  assert.match((await call(app, claude, 'playlist_songs', { playlist_id: 'p9' })).error, /No playlist/);
  // another person's assistant can't read it
  const other = (await json(app, 'POST', '/api/me/assistant', { token: tokens.admin })).body.token as string;
  assert.match((await call(app, other, 'playlist_songs', { playlist_id: 'p1' })).error, /No playlist/);

  await json(app, 'PUT', '/api/me/remote/state', { token: tokens.member, body: { queue: [], index: -1, position: 0, duration: 0, playing: false, volume: 1 } });
  assert.deepEqual(await call(app, claude, 'play_playlist', { player: 'Phone', playlist_id: 'p1' }), { ok: true, player: 'Phone', playlist: 'Road trip', songs: 2 });
  const got = (await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: tokens.member })).body.commands;
  assert.equal(got[0].action, 'load');
  assert.deepEqual(got[0].queue.map((t: { id: string }) => t.id), ['t1', 't2']);
});
