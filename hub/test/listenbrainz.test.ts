import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listenBrainz, listenBrainzLookups, pickMbArtist, similarNames, topSongs, withBackup } from '../src/listenbrainz.ts';
import type { MixLookups } from '../src/mixes.ts';

const NIN = 'b7ffd2af-418f-4be2-bdd1-22f8b48613da';

// shapes as the live APIs answer (checked 30 Nov 2026)
const MB_SEARCH = { artists: [{ id: 'other', name: 'Nine Inch Nails Tribute', score: 100 }, { id: NIN, name: 'Nine Inch Nails', score: 100 }] };
const SIMILAR = [
  { artist_mbid: 'nirvana-id', name: 'Nirvana', score: 6787, reference_mbid: NIN },
  { artist_mbid: 'r', name: 'Radiohead', score: 6913, reference_mbid: NIN },
];
const TOP = [
  { artist_name: 'Nine Inch Nails', recording_name: 'Closer', release_name: 'The Downward Spiral', length: 373133, caa_id: 2546761764, caa_release_mbid: 'rel1', total_listen_count: 9 },
  { artist_name: 'Nine Inch Nails', recording_name: 'Closer (Precursor)', release_name: 'Further Down the Spiral', length: 1000, total_listen_count: 5 },
  { artist_name: 'Nine Inch Nails', recording_name: 'Hurt', release_name: 'The Downward Spiral', length: 373000, total_listen_count: 4 },
];

function fakeGet(calls: string[], fail = new Set<string>()) {
  return async (url: string) => {
    calls.push(url);
    const host = new URL(url).hostname;
    if (fail.has(host)) throw new Error(`${host} answered 503`);
    if (host === 'musicbrainz.org') return url.includes('Nobody') ? { artists: [] } : MB_SEARCH;
    if (host === 'labs.api.listenbrainz.org') return SIMILAR;
    if (url.includes('/popularity/top-recordings-for-artist/')) return TOP;
    throw new Error(`unexpected ${url}`);
  };
}

test('picks the MusicBrainz artist with exactly that name', () => {
  assert.equal(pickMbArtist('nine inch nails', MB_SEARCH.artists), NIN);
  assert.equal(pickMbArtist('The Beatles', [{ id: 'b', name: 'Beatles', score: 95 }]), 'b');
  assert.equal(pickMbArtist('Nobody', MB_SEARCH.artists), null);
  assert.equal(pickMbArtist('Nine Inch Nails', [{ id: 'x', name: 'Nine Inch Nails', score: 40 }]), null);
});

test('similar artists come most similar first', () => {
  assert.deepEqual(similarNames(SIMILAR, 5), ['Radiohead', 'Nirvana']);
  assert.deepEqual(similarNames({ error: 'x' }, 5), []);
});

test('top songs: one per title, seconds, Cover Art Archive covers', () => {
  const songs = topSongs(TOP, 'NIN', 10);
  assert.deepEqual(songs.map((s) => s.title), ['Closer', 'Hurt']);
  assert.equal(songs[0].duration, 373);
  assert.equal(songs[0].album, 'The Downward Spiral');
  assert.equal(songs[0].coverUrl, 'https://coverartarchive.org/release/rel1/2546761764-250.jpg');
  assert.equal(songs[1].coverUrl, undefined);
  assert.equal(songs[0].deezer, undefined);
});

test('looks the artist up once, then asks ListenBrainz', async () => {
  const calls: string[] = [];
  const lb = listenBrainz({ get: fakeGet(calls), mbGapMs: 0 });
  assert.deepEqual(await lb.similar('Nine Inch Nails feat. Someone'), ['Radiohead', 'Nirvana']);
  assert.equal((await lb.top('Nine Inch Nails'))[0].title, 'Closer');
  assert.equal(calls.filter((u) => u.includes('musicbrainz.org')).length, 1);
  assert.ok(calls.some((u) => u.includes(`artist_mbids=${NIN}`)));
  assert.ok(calls.some((u) => u.endsWith(`/top-recordings-for-artist/${NIN}`)));
  // cached for the day
  await lb.similar('Nine Inch Nails');
  assert.equal(calls.length, 3);
  assert.deepEqual(await lb.similar('Nobody'), []);
  // a similar artist's songs need no MusicBrainz search: the id came with the list
  await lb.top('Nirvana');
  assert.ok(calls.at(-1)!.endsWith('/top-recordings-for-artist/nirvana-id'));
  assert.equal(calls.filter((u) => u.includes('musicbrainz.org')).length, 2);
});

test('a failed lookup is not kept', async () => {
  const calls: string[] = [];
  const fail = new Set(['labs.api.listenbrainz.org']);
  const lb = listenBrainz({ get: fakeGet(calls, fail), mbGapMs: 0 });
  await assert.rejects(lb.similar('Nine Inch Nails'));
  fail.clear();
  assert.deepEqual(await lb.similar('Nine Inch Nails'), ['Radiohead', 'Nirvana']);
});

test('MusicBrainz "busy" is tried once more', async () => {
  let n = 0;
  const lb = listenBrainz({
    mbGapMs: 0,
    get: async (url) => {
      if (url.includes('musicbrainz.org') && n++ === 0) throw new Error('musicbrainz.org answered 503');
      return url.includes('musicbrainz.org') ? MB_SEARCH : SIMILAR;
    },
  });
  assert.equal(await lb.artistId('Nine Inch Nails'), NIN);
});

test('kids get no ListenBrainz songs (no explicit flag)', async () => {
  const look = listenBrainzLookups(listenBrainz({ get: fakeGet([]), mbGapMs: 0 }));
  assert.deepEqual(await look.top('Nine Inch Nails', true), []);
  assert.equal((await look.top('Nine Inch Nails', false)).length, 2);
});

test('withBackup: Deezer first, ListenBrainz when Deezer fails or knows nothing', async () => {
  const asked: string[] = [];
  const deezer: MixLookups = {
    related: async (a) => {
      if (a === 'Down') throw new Error('Deezer: Quota limit exceeded');
      return a === 'Known' ? ['From Deezer'] : [];
    },
    top: async (a) => (a === 'Known' ? [{ title: 'Deezer song', artist: a }] : []),
  };
  const lb: MixLookups = {
    related: async (a) => (asked.push(a), ['From ListenBrainz']),
    top: async (a) => [{ title: 'LB song', artist: a }],
  };
  const look = withBackup(deezer, lb);
  assert.deepEqual(await look.related('Known'), ['From Deezer']);
  assert.deepEqual(asked, []);
  assert.deepEqual(await look.related('Down'), ['From ListenBrainz']);
  assert.deepEqual(await look.related('Unknown'), ['From ListenBrainz']);
  assert.equal((await look.top('Known', false))[0].title, 'Deezer song');
  assert.equal((await look.top('Unknown', false))[0].title, 'LB song');
  const broken: MixLookups = { related: async () => { throw new Error('down'); }, top: async () => { throw new Error('down'); } };
  assert.deepEqual(await withBackup(broken, broken).related('x'), []);
});
