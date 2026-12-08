import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redactUrl } from '../src/http.ts';
import { json, seeded } from './helpers.ts';

test('request logs never carry a login from the query string', () => {
  assert.equal(redactUrl('/nd/1/rest/stream.view?u=mia~4&p=enc:6869&v=1.16.1&id=abc'), '/nd/1/rest/stream.view?u=mia~4&p=[redacted]&v=1.16.1&id=abc');
  assert.equal(redactUrl('/nd/1/rest/ping?u=mia~4&t=0123abcd&s=salt&c=x'), '/nd/1/rest/ping?u=mia~4&t=[redacted]&s=[redacted]&c=x');
  assert.equal(redactUrl('/api/abs/2/api/items/x/cover?k=4.secretkey'), '/api/abs/2/api/items/x/cover?k=[redacted]');
  assert.equal(redactUrl('/auth/oidc/callback?code=c0de&state=st4te'), '/auth/oidc/callback?code=[redacted]&state=[redacted]');
  assert.equal(redactUrl('/auth/sso/connect?link=wll_abc'), '/auth/sso/connect?link=[redacted]');
  assert.equal(redactUrl('/rest/x?apiKey=k&APIKEY=k2'), '/rest/x?apiKey=[redacted]&APIKEY=[redacted]');
  assert.equal(redactUrl('/api/me'), '/api/me', 'no query: unchanged');
  assert.equal(redactUrl('/api/search?q=pink+floyd&p'), '/api/search?q=pink+floyd&p', 'a bare name has nothing to hide');
});

test('a kid can’t guess a grown-up’s switching PIN by signing in again for fresh device tokens', async () => {
  const { app, tokens, ids } = await seeded();
  await json(app, 'PUT', '/api/me/switch-pin', { token: tokens.admin, body: { pin: '4321' } });
  const fam = (await json(app, 'POST', '/api/admin/families', { token: tokens.admin, body: { name: 'Home' } })).body.family;
  for (const id of [ids.admin, ids.member, ids.kid]) await json(app, 'PUT', `/api/admin/users/${id}/family`, { token: tokens.admin, body: { familyId: fam.id } });

  // each attempt from a brand-new device used to start a fresh count (the limiter was keyed by device)
  const fresh = async () => (await json(app, 'POST', '/auth/login', { body: { username: 'kit', password: 'kit-password-123', deviceName: `Tablet` } })).body.token as string;
  let last = 0;
  for (let i = 0; i < 11; i++) last = (await json(app, 'POST', '/api/me/switch', { token: await fresh(), body: { userId: ids.admin, pin: String(1000 + i) } })).status;
  assert.equal(last, 429, 'counted per PIN owner, not per device');
  assert.equal((await json(app, 'POST', '/api/me/switch', { token: await fresh(), body: { userId: ids.admin, pin: '4321' } })).status, 429, 'even the right PIN waits');
});

test('the grown-up PIN: ten tries an hour, whoever is asking', async () => {
  const { app, tokens } = await seeded();
  await json(app, 'PUT', '/api/admin/kid-pin', { token: tokens.admin, body: { pin: '2468' } });
  for (let i = 0; i < 10; i++) assert.equal((await json(app, 'POST', '/api/kid/unlock', { token: tokens.kid, body: { pin: String(1000 + i) } })).status, 403);
  assert.equal((await json(app, 'POST', '/api/kid/unlock', { token: tokens.kid, body: { pin: '2468' } })).status, 429);
});

test('answers from the API can’t run as a page on the Hub’s address', async () => {
  const { app, tokens } = await seeded();
  const me = await app.inject({ method: 'GET', url: '/api/me', headers: { authorization: `Bearer ${tokens.admin}` } });
  assert.match(String(me.headers['content-security-policy']), /sandbox/);
  const relay = await app.inject({ method: 'GET', url: '/nd/1/rest/ping?u=x&p=y' });
  assert.match(String(relay.headers['content-security-policy']), /sandbox/);
  // pages the Hub draws itself keep their own policy
  const link = await app.inject({ method: 'GET', url: '/link' });
  assert.doesNotMatch(String(link.headers['content-security-policy']), /sandbox/);
});

test('on a family device, a grown-up without a switching PIN can’t be picked while the family has kids', async () => {
  const { app, tokens, ids } = await seeded();
  const fam = (await json(app, 'POST', '/api/admin/families', { token: tokens.admin, body: { name: 'Home' } })).body.family;
  await json(app, 'PUT', `/api/admin/users/${ids.member}/family`, { token: tokens.admin, body: { familyId: fam.id } });
  await json(app, 'POST', '/api/admin/family-logins', { token: tokens.admin, body: { familyId: fam.id, username: 'home', password: 'home-password-1' } });
  const signIn = async () => (await json(app, 'POST', '/auth/login', { body: { username: 'home', password: 'home-password-1', deviceName: 'Tablet' } })).body.pick;

  // no kids in the family: picked straight away, as before
  let pick = await signIn();
  assert.equal(pick.profiles.find((p: { id: number }) => p.id === ids.member).needsPinSetup, undefined);
  assert.equal((await json(app, 'POST', '/auth/pick', { body: { familyToken: pick.familyToken, userId: ids.member, deviceName: 'Tablet' } })).status, 200);

  // a kid joins: the grown-up needs a PIN first
  await json(app, 'PUT', `/api/admin/users/${ids.kid}/family`, { token: tokens.admin, body: { familyId: fam.id } });
  pick = await signIn();
  assert.equal(pick.profiles.find((p: { id: number }) => p.id === ids.member).needsPinSetup, true);
  assert.equal(pick.profiles.find((p: { id: number }) => p.id === ids.kid).needsPinSetup, undefined, 'kids are never held back');
  const refused = await json(app, 'POST', '/auth/pick', { body: { familyToken: pick.familyToken, userId: ids.member, deviceName: 'Tablet' } });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.needsPinSetup, true);

  await json(app, 'PUT', '/api/me/switch-pin', { token: tokens.member, body: { pin: '5555' } });
  pick = await signIn();
  assert.equal((await json(app, 'POST', '/auth/pick', { body: { familyToken: pick.familyToken, userId: ids.member, pin: '5555', deviceName: 'Tablet' } })).status, 200);
});

test('family tokens end 90 days after they’re handed out; old undated ones until April 2027', async () => {
  const { db, config, tokens, app } = await seeded();
  const { familyToken, checkFamilyToken, OLD_FAMILY_TOKENS_UNTIL } = await import('../src/familyLogins.ts');
  const { hmac } = await import('../src/crypto.ts');
  const fam = (await json(app, 'POST', '/api/admin/families', { token: tokens.admin, body: { name: 'Home' } })).body.family;
  const login = (await json(app, 'POST', '/api/admin/family-logins', { token: tokens.admin, body: { familyId: fam.id, username: 'home', password: 'home-password-1' } })).body.login;
  const DAY = 24 * 60 * 60_000;
  const now = Date.UTC(2027, 0, 10);
  const t = familyToken(db, config.secretKey, login.id, now);
  assert.match(t, /^wlf_\d+\.\d+\.\d+\.[\w-]+$/);
  assert.ok(checkFamilyToken(db, config.secretKey, t, now + 89 * DAY));
  assert.equal(checkFamilyToken(db, config.secretKey, t, now + 91 * DAY), undefined, 'expired');
  assert.equal(checkFamilyToken(db, config.secretKey, t.replace(/\.(\d+)\./, (_m, d) => `.${Number(d) + 30}.`), now + 91 * DAY), undefined, 'the date is signed');

  const old = `wlf_${login.id}.0.${hmac(config.secretKey, `family-login:${login.id}:0`)}`;
  assert.ok(checkFamilyToken(db, config.secretKey, old, OLD_FAMILY_TOKENS_UNTIL - DAY));
  assert.equal(checkFamilyToken(db, config.secretKey, old, OLD_FAMILY_TOKENS_UNTIL), undefined);
  // using an old one hands out a dated one
  const again = await json(app, 'POST', '/auth/family', { body: { familyToken: old } });
  if (Date.now() < OLD_FAMILY_TOKENS_UNTIL) assert.match(again.body.pick.familyToken, /^wlf_\d+\.\d+\.\d+\./);
});

test('home-network addresses: only admins (or the Hub’s saved stations) reach them', async () => {
  const { isLocalAddress, publicAddress, refuseLocalLink } = await import('../src/netGuard.ts');
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1', 'nonsense']) assert.ok(isLocalAddress(ip), ip);
  for (const ip of ['1.1.1.1', '8.8.8.8', '2606:4700::1111', '::ffff:8.8.8.8', '172.32.0.1']) assert.ok(!isLocalAddress(ip), ip);
  assert.equal(await publicAddress('radio.example', async () => ['93.184.216.34']), '93.184.216.34');
  await assert.rejects(publicAddress('sneaky.example', async () => ['93.184.216.34', '192.168.1.10']), /admin/, 'any local answer counts');
  await assert.rejects(publicAddress('[::1]'), /admin/);
  await assert.rejects(refuseLocalLink('http://router.lan/', async () => ['192.168.1.1']), /admin/);
  await refuseLocalLink('lofi hip hop', async () => ['192.168.1.1']); // a search, not a link

  const { app, tokens } = await seeded();
  const ask = (token: string, url: string) => json(app, 'GET', `/api/radio/now-playing?url=${encodeURIComponent(url)}`, { token });
  const kid = await ask(tokens.kid, 'http://127.0.0.1:2375/version');
  assert.equal(kid.status, 403, JSON.stringify(kid.body));
  assert.equal((await ask(tokens.member, 'http://192.168.1.1/')).status, 403);
  assert.notEqual((await ask(tokens.admin, 'http://127.0.0.1:9/')).status, 403, 'admins may (their own LAN stations)');
  const yt = await json(app, 'POST', '/api/downloads/ytdlp/jobs', { token: tokens.admin, body: { url: 'http://127.0.0.1/x' } });
  assert.notEqual(yt.status, 403);
});
