import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acrSignature, fromAcrcloud, fromAudd } from '../src/recognize.ts';
import { json, seeded } from './helpers.ts';

const AUDD_HIT = {
  status: 'success',
  result: {
    artist: 'Daft Punk',
    title: 'One More Time',
    album: 'Discovery',
    release_date: '2000-11-13',
    label: 'Virgin',
    timecode: '01:23',
    song_link: 'https://lis.tn/OneMoreTime',
    deezer: { id: 3135553, link: 'https://www.deezer.com/track/3135553', explicit_lyrics: false, album: { cover_xl: 'https://cdn/xl.jpg' } },
    spotify: { id: 'sp1', explicit: false, external_ids: { isrc: 'GBDUW0000059' }, album: { images: [{ url: 'https://sp/300', width: 300 }, { url: 'https://sp/640', width: 640 }] } },
  },
};

test('song id: AudD and ACRCloud answers', () => {
  assert.deepEqual(fromAudd(AUDD_HIT), {
    title: 'One More Time', artist: 'Daft Punk', album: 'Discovery', released: '2000-11-13', label: 'Virgin', isrc: 'GBDUW0000059',
    cover: 'https://cdn/xl.jpg', deezerLink: 'https://www.deezer.com/track/3135553', spotifyId: 'sp1', songLink: 'https://lis.tn/OneMoreTime', explicit: false, offset: 83,
  });
  assert.equal(fromAudd({ status: 'success', result: null }), null);
  assert.equal(fromAudd({ status: 'error', error: { error_code: 300, error_message: 'too short' } }), null);
  assert.throws(() => fromAudd({ status: 'error', error: { error_code: 900, error_message: 'bad token' } }), /refused/);
  // Apple's art is a template, and Spotify's biggest picture wins when Deezer has none
  assert.equal(fromAudd({ status: 'success', result: { artist: 'A', title: 'B', apple_music: { artwork: { url: 'https://a/{w}x{h}bb.jpg' } } } })?.cover, 'https://a/600x600bb.jpg');
  assert.equal(fromAudd({ status: 'success', result: { artist: 'A', title: 'B', spotify: AUDD_HIT.result.spotify } })?.cover, 'https://sp/640');

  const acr = fromAcrcloud({
    status: { code: 0, msg: 'Success' },
    metadata: {
      music: [
        { title: 'Wrong', artists: [{ name: 'X' }], score: 70 },
        { title: 'Get Lucky', artists: [{ name: 'Daft Punk' }, { name: 'Pharrell Williams' }], album: { name: 'Random Access Memories' }, score: 100, play_offset_ms: 61_400, external_ids: { isrc: 'USQX91300108' }, external_metadata: { deezer: { track: { id: 67238735 } } } },
      ],
    },
  });
  assert.deepEqual(acr, { title: 'Get Lucky', artist: 'Daft Punk, Pharrell Williams', album: 'Random Access Memories', isrc: 'USQX91300108', deezerLink: 'https://www.deezer.com/track/67238735', offset: 61 });
  assert.equal(fromAcrcloud({ status: { code: 1001, msg: 'No result' } }), null);
  assert.throws(() => fromAcrcloud({ status: { code: 3001, msg: 'Missing/Invalid Access Key' } }), /refused/);
  assert.throws(() => fromAcrcloud({ status: { code: 3003, msg: 'Limit exceeded' } }), /run out/);
  // HMAC-SHA1 of POST, /v1/identify, key, audio, 1 and the time, one per line, in base64
  assert.equal(acrSignature('secret', 'key', '1700000000'), 'tWbqxXkbyadGeaHIJS/OzfF+KdU=');
});

test('song id: off until switched on and given a key; the key stays on the Hub; limit; kids', async () => {
  const calls: { url: string; fields: Record<string, string> }[] = [];
  let answer: unknown = AUDD_HIT;
  const songIdFetch = async (url: string, init?: RequestInit) => {
    const fields: Record<string, string> = {};
    for (const [k, v] of (init!.body as FormData).entries()) fields[k] = typeof v === 'string' ? v : `<${v.type}:${v.size}>`;
    calls.push({ url, fields });
    return new Response(JSON.stringify(answer), { headers: { 'content-type': 'application/json' } });
  };
  const songIdConvert = async (audio: Buffer) => ({ audio: Buffer.concat([audio, audio]), type: 'audio/mpeg' });
  const { app, tokens } = await seeded({}, {}, { songIdFetch, songIdConvert });
  const send = (token: string, body = Buffer.from([1, 2, 3, 4])) =>
    app.inject({ method: 'POST', url: '/api/song-id', headers: { authorization: `Bearer ${token}`, 'content-type': 'audio/webm;codecs=opus' }, payload: body });

  assert.equal((await send(tokens.member)).statusCode, 403, 'off by default');
  const features = (await json(app, 'GET', '/api/admin/features', { token: tokens.admin })).body.features;
  await json(app, 'PUT', '/api/admin/features', { token: tokens.admin, body: { features: { ...features, songId: { on: true, kids: true } } } });
  assert.equal((await json(app, 'GET', '/api/song-id', { token: tokens.member })).body.available, false, 'no key yet');
  assert.equal((await send(tokens.member)).statusCode, 409);

  assert.equal((await json(app, 'PUT', '/api/admin/song-id', { token: tokens.member, body: { key: 'x' } })).status, 403);
  const saved = await json(app, 'PUT', '/api/admin/song-id', { token: tokens.admin, body: { provider: 'audd', key: 'audd-secret-4321', monthlyLimit: 2 } });
  assert.equal(saved.body.keySet, true);
  assert.equal(saved.body.hint, '…4321');
  assert.equal(saved.body.used, 0);
  assert.ok(!JSON.stringify(saved.body).includes('audd-secret'));
  assert.equal((await json(app, 'GET', '/api/song-id', { token: tokens.member })).body.available, true);

  const r = await send(tokens.member);
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().match.title, 'One More Time');
  assert.ok(!r.body.includes('audd-secret'));
  assert.equal(calls[0].url, 'https://api.audd.io/');
  assert.equal(calls[0].fields.api_token, 'audd-secret-4321');
  assert.equal(calls[0].fields.file, '<audio/mpeg:8>', 'the converted clip is sent');
  assert.match(calls[0].fields.return, /deezer/);

  // kids: a song flagged not for kids comes back as no match
  await json(app, 'POST', '/api/admin/flags', { token: tokens.admin, body: { kind: 'artist', artist: 'Daft Punk', title: '', verdict: 'block' } });
  const kid = await send(tokens.kid);
  assert.deepEqual(kid.json(), { match: null, hidden: true });

  // the household limit (2 this month: both used)
  assert.equal((await json(app, 'GET', '/api/admin/song-id', { token: tokens.admin })).body.used, 2);
  assert.equal((await send(tokens.member)).statusCode, 429);
  await json(app, 'PUT', '/api/admin/song-id', { token: tokens.admin, body: { monthlyLimit: null } });

  // ACRCloud: needs a key, a secret and a host
  await json(app, 'PUT', '/api/admin/song-id', { token: tokens.admin, body: { provider: 'acrcloud', key: 'acr-key', host: 'https://identify-eu-west-1.acrcloud.com/' } });
  assert.equal((await json(app, 'GET', '/api/song-id', { token: tokens.member })).body.available, false, 'no secret yet');
  await json(app, 'PUT', '/api/admin/song-id', { token: tokens.admin, body: { secret: 'acr-secret' } });
  answer = { status: { code: 1001, msg: 'No result' } };
  const none = await send(tokens.member);
  assert.deepEqual(none.json(), { match: null });
  const last = calls.at(-1)!;
  assert.equal(last.url, 'https://identify-eu-west-1.acrcloud.com/v1/identify');
  assert.equal(last.fields.access_key, 'acr-key');
  assert.equal(last.fields.signature, acrSignature('acr-secret', 'acr-key', last.fields.timestamp));
  assert.equal((await json(app, 'PUT', '/api/admin/song-id', { token: tokens.admin, body: { host: 'evil.example.com' } })).status, 400);
  assert.equal((await json(app, 'PUT', '/api/admin/song-id', { token: tokens.admin, body: { provider: 'shazam' } })).status, 400);
});
