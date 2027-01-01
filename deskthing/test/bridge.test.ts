import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, test } from 'node:test';
import { Bridge, type Saved } from '../server/bridge.ts';
import { hubAddress } from '../server/hub.ts';
import type { Cover, Player, Screen } from '../shared/types.ts';

const player = (o: Partial<Player> = {}): Player => ({ id: 1, name: 'Desktop', state: 'playing', title: 'Song', artist: 'Band', album: 'LP', kind: 'track', position: 10, duration: 200, volume: 0.5, queued: 2, ...o });

const closing: (() => void)[] = [];
afterEach(() => {
  for (const close of closing.splice(0)) close();
});

/** A Hub that answers what the test says, and a Bridge whose output is kept. */
async function setup() {
  const hub = { players: [player()], approve: false, family: false, valid: 'wlh_good', commands: [] as [string, unknown][], tokens: [] as (string | undefined)[], covers: 0, down: false };
  const body = async (req: IncomingMessage) => {
    let s = '';
    for await (const c of req) s += c;
    return s ? JSON.parse(s) : undefined;
  };
  const server = createServer(async (req, res) => {
    const answer = (status: number, b: unknown) => void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(b));
    const sent = await body(req);
    if (hub.down) return void res.writeHead(502, { 'content-type': 'text/html' }).end('<h1>Bad gateway</h1>');
    if (req.url === '/auth/device') return answer(200, { deviceCode: 'dc', userCode: 'ABCD-EFGH', verificationUrl: 'https://hub.test/link', verificationUrlComplete: 'https://hub.test/link?code=ABCD-EFGH', expiresIn: 600, interval: 0.02 });
    if (req.url === '/auth/device/token') return hub.family ? answer(200, { familyToken: 'x', profiles: [] }) : hub.approve ? answer(200, { token: hub.valid }) : answer(202, { status: 'pending' });
    const token = req.headers.authorization?.slice(7);
    hub.tokens.push(token);
    if (token !== hub.valid) return answer(401, { error: 'Sign in' });
    if (req.url === '/api/ha/players') return answer(200, { players: hub.players });
    if (req.url?.endsWith('/cover')) {
      hub.covers++;
      return void res.writeHead(200, { 'content-type': 'image/png' }).end('png');
    }
    hub.commands.push([req.url!, sent]);
    answer(200, { ok: true });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const out = { screens: [] as Screen[], covers: [] as Cover[], saved: {} as Saved };
  const bridge = new Bridge({ screen: (s) => out.screens.push(s), cover: (c) => out.covers.push(c), save: (s) => (out.saved = s), log: () => undefined });
  closing.push(() => {
    bridge.stop();
    server.close();
    server.closeAllConnections();
  });
  const until = async <T>(get: () => T | undefined | false | null): Promise<T> => {
    for (let i = 0; i < 400; i++) {
      const got = get();
      if (got) return got;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`Never happened. Last screen: ${JSON.stringify(out.screens.at(-1))}`);
  };
  const shows = <S extends Screen['screen']>(screen: S) => until(() => {
    const s = out.screens.at(-1);
    return s?.screen === screen && (s as Extract<Screen, { screen: S }>);
  });
  return { hub, url, out, bridge, until, shows };
}

test('addresses as people type them', () => {
  assert.equal(hubAddress(' 192.168.1.10:7780/ '), 'http://192.168.1.10:7780');
  assert.equal(hubAddress('tower:7780'), 'http://tower:7780');
  assert.equal(hubAddress('tower.local:7780'), 'http://tower.local:7780');
  assert.equal(hubAddress('hub.example.com'), 'https://hub.example.com');
  assert.equal(hubAddress('http://hub.example.com/'), 'http://hub.example.com');
  assert.equal(hubAddress('https://example.com/hub/'), 'https://example.com/hub');
  assert.equal(hubAddress(''), '');
  assert.equal(hubAddress('not an address'), '');
});

test('no address yet, then a code, then the music', async () => {
  const { hub, url, out, bridge, shows, until } = await setup();
  bridge.start('', {});
  await shows('setup');
  bridge.setHub(url);
  const pair = await shows('pair');
  assert.equal(pair.code, 'ABCD-EFGH');
  hub.approve = true;
  const s = await shows('player');
  assert.equal(s.player?.title, 'Song');
  assert.deepEqual(out.saved, { hub: url, token: 'wlh_good' });
  const c = await until(() => out.covers.at(-1));
  assert.deepEqual(c, { key: s.coverKey, image: `data:image/png;base64,${Buffer.from('png').toString('base64')}` });
});

test('a saved sign-in is used at once, and a cover is fetched once per song', async () => {
  const { hub, url, out, bridge, shows, until } = await setup();
  bridge.start(url, { hub: url, token: 'wlh_good' });
  await shows('player');
  await until(() => out.covers.length);
  bridge.pick(null);
  const n = out.screens.length;
  await until(() => out.screens.length > n);
  assert.equal(hub.covers, 1);
  assert.ok(!out.screens.some((s) => s.screen === 'pair'));
});

test('a token never goes to another Hub', async () => {
  const { hub, url, bridge, shows } = await setup();
  bridge.start(url, { hub: 'https://old.example.com', token: 'wlh_old' });
  await shows('pair');
  assert.deepEqual(hub.tokens, []);
});

test('signed out on the Hub: asks for a new code', async () => {
  const { url, out, bridge, shows } = await setup();
  bridge.start(url, { hub: url, token: 'wlh_revoked' });
  await shows('pair');
  assert.equal(out.saved.token, undefined);
});

test('a family sign-in says what to do instead', async () => {
  const { hub, url, out, bridge, until } = await setup();
  hub.family = true;
  bridge.start(url, {});
  await until(() => out.screens.find((s) => s.screen === 'pair' && s.note?.includes('family')));
});

test('commands go to the player on screen', async () => {
  const { hub, url, bridge, shows } = await setup();
  await bridge.command('next');
  bridge.start(url, { hub: url, token: 'wlh_good' });
  await shows('player');
  await bridge.command('volume', 0.4);
  await bridge.command('pause');
  assert.deepEqual(hub.commands, [['/api/ha/players/1', { action: 'volume', value: 0.4 }], ['/api/ha/players/1', { action: 'pause' }]]);
});

test('follows what is playing, stays through a pause, and keeps to a picked player', async () => {
  const { hub, url, out, bridge, until } = await setup();
  const on = (name: string) => until(() => {
    const s = out.screens.at(-1);
    return s?.screen === 'player' && s.player?.name === name;
  });
  const phone = (state: Player['state']) => player({ id: 2, name: 'Phone', state });
  hub.players = [player({ state: 'paused' }), phone('playing')];
  bridge.start(url, { hub: url, token: 'wlh_good' });
  await on('Phone');
  hub.players = [player({ state: 'paused' }), phone('paused')];
  const n = out.screens.length;
  bridge.pick(null);
  await until(() => out.screens.length > n);
  await on('Phone');
  bridge.pick('Desktop');
  await on('Desktop');
  assert.equal(out.saved.picked, 'Desktop');
});

test('a Hub that stops answering: one miss is let go, then it says so', async () => {
  const { hub, url, out, bridge, shows, until } = await setup();
  bridge.start(url, { hub: url, token: 'wlh_good' });
  await shows('player');
  hub.down = true;
  const e = await until(() => out.screens.find((s) => s.screen === 'error'));
  assert.match((e as { message: string }).message, /isn't answering \(502\)/);
  assert.equal(out.saved.token, undefined, 'nothing was saved, so the sign-in is kept');
});
