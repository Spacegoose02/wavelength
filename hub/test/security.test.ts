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
