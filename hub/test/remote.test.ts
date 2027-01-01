import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { saveScanSettings } from '../src/library.ts';
import { json, seeded } from './helpers.ts';

const song = (id: string) => ({ id, sourceId: 'nd', kind: 'track', title: `Song ${id}`, artist: 'Band', duration: 200 });

test('a person’s devices see each other and pass playback between them', async () => {
  const { app, tokens } = await seeded();
  const tv = (await json(app, 'POST', '/auth/login', { body: { username: 'mia', password: 'mia-password-123', deviceName: 'Living room TV' } })).body.token as string;
  const phone = tokens.member;

  // the TV starts waiting; the phone reports what it plays
  const waiting = json(app, 'GET', '/api/me/remote/wait?timeout=2000', { token: tv });
  await json(app, 'PUT', '/api/me/remote/state', { token: phone, body: { queue: [song('a'), song('b')], index: 1, position: 30, duration: 200, playing: true, volume: 0.5 } });
  const list = (await json(app, 'GET', '/api/me/remote/devices', { token: phone })).body.devices;
  assert.deepEqual(list.map((d: { name: string; current: boolean }) => [d.name, d.current]), [['Phone', true], ['Living room TV', false]]);
  const tvId = list[1].id;
  assert.equal(list[0].state.index, 1);
  assert.ok(list[0].state.position >= 30);

  // "Continue on Living room TV"
  const sent = await json(app, 'POST', '/api/me/remote/command', { token: phone, body: { deviceId: tvId, action: 'load', queue: [song('a'), song('b')], index: 1, position: 31 } });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const got = (await waiting).body.commands;
  assert.equal(got.length, 1);
  assert.equal(got[0].action, 'load');
  assert.equal(got[0].from, 'Phone');
  assert.equal(got[0].index, 1);
  assert.equal(got[0].position, 31);
  assert.equal(got[0].play, true);

  // commands sent while the TV isn't waiting are kept for its next wait
  await json(app, 'POST', '/api/me/remote/command', { token: phone, body: { deviceId: tvId, action: 'volume', value: 3 } });
  await json(app, 'POST', '/api/me/remote/command', { token: phone, body: { deviceId: tvId, action: 'pause' } });
  const next = (await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: tv })).body.commands;
  assert.deepEqual(next.map((c: { action: string; value?: number }) => [c.action, c.value]), [['volume', 1], ['pause', undefined]]);
  assert.deepEqual((await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: tv })).body.commands, []);

  // bad commands
  assert.equal((await json(app, 'POST', '/api/me/remote/command', { token: phone, body: { deviceId: tvId, action: 'format-disk' } })).status, 400);
  assert.equal((await json(app, 'POST', '/api/me/remote/command', { token: phone, body: { deviceId: tvId, action: 'load', queue: [] } })).status, 400);
  const phoneId = list[0].id;
  assert.equal((await json(app, 'POST', '/api/me/remote/command', { token: tv, body: { deviceId: phoneId, action: 'next' } })).status, 200);

  // the TV turns remote control off: gone at once
  await json(app, 'DELETE', '/api/me/remote', { token: tv });
  const after = (await json(app, 'GET', '/api/me/remote/devices', { token: phone })).body.devices;
  assert.deepEqual(after.map((d: { name: string }) => d.name), ['Phone']);
  assert.equal((await json(app, 'POST', '/api/me/remote/command', { token: phone, body: { deviceId: tvId, action: 'next' } })).status, 404);
});

test('nobody can see or control someone else’s devices', async () => {
  const { app, tokens } = await seeded();
  await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: tokens.member });
  const mine = (await json(app, 'GET', '/api/me/remote/devices', { token: tokens.member })).body.devices;
  assert.equal(mine.length, 1);
  assert.deepEqual((await json(app, 'GET', '/api/me/remote/devices', { token: tokens.kid })).body.devices.map((d: { current: boolean }) => d.current), [true]);
  for (const who of ['kid', 'admin'] as const) {
    const r = await json(app, 'POST', '/api/me/remote/command', { token: tokens[who], body: { deviceId: mine[0].id, action: 'pause' } });
    assert.equal(r.status, 404, who);
  }
  assert.equal((await json(app, 'GET', '/api/me/remote/devices')).status, 401);
});

test('closing the Hub lets waiting devices go', async () => {
  const { app, tokens } = await seeded();
  const waiting = json(app, 'GET', '/api/me/remote/wait', { token: tokens.member });
  await new Promise((done) => setTimeout(done, 20));
  const started = Date.now();
  await app.close();
  await waiting.catch(() => undefined);
  assert.ok(Date.now() - started < 5000);
});

test('Home Assistant: its own token lists the players by name and sends them commands', async () => {
  const { app, tokens } = await seeded();
  assert.equal((await json(app, 'POST', '/api/me/homeassistant', { token: tokens.kid })).status, 403);
  const ha = (await json(app, 'POST', '/api/me/homeassistant', { token: tokens.member })).body;
  assert.match(ha.token, /^wlh_/);
  // it never shows up as a player, and can't use the devices' own routes
  assert.equal((await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: ha.token })).status, 403);

  const waiting = json(app, 'GET', '/api/me/remote/wait?timeout=2000', { token: tokens.member });
  await json(app, 'PUT', '/api/me/remote/state', {
    token: tokens.member,
    body: { queue: [{ ...song('a'), album: 'LP', streamUrl: 'https://nd/rest/stream?u=mia&t=secret' }, song('b')], index: 0, position: 10, duration: 200, playing: true, volume: 0.4 },
  });
  const r = (await json(app, 'GET', '/api/ha/players', { token: ha.token })).body;
  assert.equal(r.playing, 1);
  assert.equal(r.players.length, 1);
  const p = r.players[0];
  assert.deepEqual([p.name, p.state, p.title, p.artist, p.album, p.volume, p.queued], ['Phone', 'playing', 'Song a', 'Band', 'LP', 0.4, 1]);
  assert.equal(JSON.stringify(r).includes('secret'), false);
  assert.equal((await json(app, 'GET', '/api/ha/player?name=phone', { token: ha.token })).body.title, 'Song a');
  assert.deepEqual((await json(app, 'GET', '/api/ha/player?name=Kitchen', { token: ha.token })).body, { state: 'off', name: 'Kitchen' });
  // someone else's Home Assistant sees none of mia's players
  const other = (await json(app, 'POST', '/api/me/homeassistant', { token: tokens.admin })).body;
  assert.deepEqual((await json(app, 'GET', '/api/ha/players', { token: other.token })).body.players, []);
  assert.equal((await json(app, 'POST', `/api/ha/players/${p.id}`, { token: other.token, body: { action: 'pause' } })).status, 404);

  assert.equal((await json(app, 'POST', `/api/ha/players/${p.id}`, { token: ha.token, body: { action: 'load' } })).status, 400);
  assert.equal((await json(app, 'POST', `/api/ha/players/${p.id}`, { token: ha.token, body: { action: 'volume', value: 30 } })).status, 200);
  const got = (await waiting).body.commands;
  assert.deepEqual(got.map((c: { action: string; value: number; from: string }) => [c.action, c.value, c.from]), [['volume', 0.3, 'Home Assistant']]);
  // revoked from the devices list like any device
  const devs = (await json(app, 'GET', '/api/me/devices', { token: tokens.member })).body.devices;
  const haDev = devs.find((d: { platform: string }) => d.platform === 'homeassistant');
  await json(app, 'DELETE', `/api/me/devices/${haDev.id}`, { token: tokens.member });
  assert.equal((await json(app, 'GET', '/api/ha/players', { token: ha.token })).status, 401);
});

test('Home Assistant: a radio station shows the song it is playing, and covers only as web links', async () => {
  const { app, tokens } = await seeded();
  const ha = (await json(app, 'POST', '/api/me/homeassistant', { token: tokens.member })).body;
  const station = { id: 'radio:1', sourceId: 'radio', kind: 'radio', title: 'SGI Wave', artist: 'Live radio', coverUrl: 'https://wave.example/logo.png' };
  await json(app, 'PUT', '/api/me/remote/state', {
    token: tokens.member,
    body: { queue: [station], index: 0, position: 5, duration: 0, playing: true, volume: 1, live: '  Daft Punk — One More Time ', liveCover: 'https://wave.example/cover/9' },
  });
  let p = (await json(app, 'GET', '/api/ha/players', { token: ha.token })).body.players[0];
  assert.deepEqual([p.title, p.kind, p.live, p.cover], ['SGI Wave', 'radio', 'Daft Punk — One More Time', 'https://wave.example/cover/9']);
  // no song from the station: the station's own logo; a non-web cover is dropped
  await json(app, 'PUT', '/api/me/remote/state', { token: tokens.member, body: { queue: [station], index: 0, position: 5, duration: 0, playing: true, volume: 1, liveCover: 'javascript:alert(1)' } });
  p = (await json(app, 'GET', '/api/ha/players', { token: ha.token })).body.players[0];
  assert.deepEqual([p.live, p.cover], [undefined, 'https://wave.example/logo.png']);
});

test('Home Assistant: hands playback off from one player to another', async () => {
  const { app, tokens } = await seeded();
  const ha = (await json(app, 'POST', '/api/me/homeassistant', { token: tokens.member })).body;
  // two of mia's devices: the phone is playing, the desktop is idle
  const desk = (await json(app, 'POST', '/auth/login', { body: { username: 'mia', password: 'mia-password-123', deviceName: 'Desktop' } })).body.token;
  await json(app, 'PUT', '/api/me/remote/state', {
    token: tokens.member,
    body: { queue: [song('a'), song('b')], index: 1, position: 42, duration: 200, playing: false, volume: 1 },
  });
  await json(app, 'PUT', '/api/me/remote/state', { token: desk, body: { queue: [], index: -1, position: 0, duration: 0, playing: false, volume: 1 } });
  const players = (await json(app, 'GET', '/api/ha/players', { token: ha.token })).body.players;
  const phone = players.find((p: { name: string }) => p.name === 'Phone');
  const deskP = players.find((p: { name: string }) => p.name === 'Desktop');
  // devices can't use the Home Assistant route, and an idle player has nothing to hand off
  assert.equal((await json(app, 'POST', `/api/ha/players/${phone.id}/handoff`, { token: tokens.member, body: { to: deskP.id } })).status, 403);
  assert.equal((await json(app, 'POST', `/api/ha/players/${deskP.id}/handoff`, { token: ha.token, body: { to: phone.id } })).status, 409);
  assert.equal((await json(app, 'POST', `/api/ha/players/${phone.id}/handoff`, { token: ha.token, body: { to: 'Kitchen' } })).status, 404);
  assert.equal((await json(app, 'POST', `/api/ha/players/${phone.id}/handoff`, { token: ha.token, body: { to: phone.id } })).status, 400);
  const r = await json(app, 'POST', `/api/ha/players/${phone.id}/handoff`, { token: ha.token, body: { to: 'desktop' } });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.from, r.body.to], ['Phone', 'Desktop']);
  const deskCmds = (await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: desk })).body.commands;
  assert.deepEqual(deskCmds.map((c: { action: string; index: number; position: number; play: boolean }) => [c.action, c.index, c.position, c.play]), [['load', 1, 42, true]]);
  assert.equal(deskCmds[0].queue.length, 2);
  const phoneCmds = (await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token: tokens.member })).body.commands;
  assert.deepEqual(phoneCmds.map((c: { action: string }) => c.action), ['pause']);
});

test('Car Thing: pairs with a code, controls players, gets library covers, and is never a player', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const asked: URLSearchParams[] = [];
  const navidrome = createServer((req, res) => {
    const q = new URL(req.url!, 'http://nd').searchParams;
    asked.push(q);
    if (q.get('id') === 'a') return void res.writeHead(200, { 'content-type': 'image/png' }).end(png);
    res.writeHead(200, { 'content-type': 'application/json' }).end('{"subsonic-response":{"status":"failed"}}');
  });
  await new Promise<void>((done) => navidrome.listen(0, '127.0.0.1', done));
  try {
    const { app, db, config, tokens } = await seeded();
    saveScanSettings(db, config.secretKey, { url: `http://127.0.0.1:${(navidrome.address() as AddressInfo).port}`, username: 'nd-admin', password: 'nd-secret' });
    const code = (await json(app, 'POST', '/auth/device', { body: { deviceName: 'Car Thing', platform: 'deskthing' } })).body;
    const page = await app.inject({ method: 'POST', url: '/link', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: new URLSearchParams({ code: code.userCode, username: 'mia', password: 'mia-password-123', action: 'approve' }).toString() });
    assert.equal(page.statusCode, 200);
    const token = (await json(app, 'POST', '/auth/device/token', { body: { deviceCode: code.deviceCode } })).body.token as string;
    assert.match(token, /^wlh_/);
    assert.equal((await json(app, 'GET', '/api/me/remote/wait?timeout=10', { token })).status, 403);

    const play = (t: object) => json(app, 'PUT', '/api/me/remote/state', { token: tokens.member, body: { queue: [t], index: 0, position: 1, duration: 200, playing: true, volume: 1 } });
    await play(song('a'));
    const [p] = (await json(app, 'GET', '/api/ha/players', { token })).body.players;
    assert.deepEqual([p.name, p.title, p.cover], ['Phone', 'Song a', undefined]);
    const cover = (as: string) => app.inject({ url: `/api/ha/players/${p.id}/cover`, headers: { authorization: `Bearer ${as}` } });
    const art = await cover(token);
    assert.equal(art.statusCode, 200);
    assert.equal(art.headers['content-type'], 'image/png');
    assert.deepEqual(art.rawPayload, png);
    assert.equal(asked[0].get('u'), 'nd-admin');
    assert.equal(asked[0].get('p'), null, 'the password itself is never sent');

    assert.equal((await cover(tokens.admin)).statusCode, 404, "not someone else's player");
    assert.equal((await app.inject({ url: `/api/ha/players/${p.id}/cover` })).statusCode, 401);
    await play(song('missing'));
    assert.equal((await cover(token)).statusCode, 404);
    asked.length = 0;
    await play({ ...song('a'), kind: 'radio' });
    assert.equal((await cover(token)).statusCode, 404);
    assert.equal(asked.length, 0, 'only library songs are looked up');
  } finally {
    navidrome.close();
  }
});
