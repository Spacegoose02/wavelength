import { describe, expect, it } from 'vitest';
import { aliasCandidates, joinAliases, type AliasLink } from '../lib/artistAliases';
import { pickAliasOwner } from '../lib/artistInfo';
import { queryArtists } from '../lib/browse';
import { artistOfAlbum } from '../lib/trackLinks';
import type { Album, Artist } from '../sources/types';

const JEEZY = '8b1aa9c9-0000-4000-8000-000000000001';
const artist = (name: string, extra: Partial<Artist> = {}): Artist => ({ id: name, sourceId: 'nd', name, ...extra });
const by = (links: Record<string, AliasLink | null>) => (a: Artist) => links[a.name];

describe('joinAliases', () => {
  it('shows names that are one MusicBrainz artist as one, under MusicBrainz\'s name', () => {
    const list = [artist('Jay Rock', { albumCount: 3 }), artist('Jeezy', { albumCount: 4 }), artist('Young Jeezy', { albumCount: 5, coverUrl: 'c' })];
    const out = joinAliases(list, by({ Jeezy: { mbid: JEEZY, name: 'Jeezy' }, 'Young Jeezy': { mbid: JEEZY, name: 'Jeezy' } }));
    expect(out.map((a) => a.name)).toEqual(['Jay Rock', 'Jeezy']);
    expect(out[1].aliases).toEqual(['Young Jeezy']);
    expect(out[1].refs?.map((r) => r.id)).toEqual(['Jeezy', 'Young Jeezy']);
    expect(out[1].albumCount).toBe(9);
    expect(out[1].coverUrl).toBe('c');
  });

  it('without MusicBrainz\'s name, goes by the name with the most albums', () => {
    const out = joinAliases([artist('Jeezy', { albumCount: 2 }), artist('Young Jeezy', { albumCount: 5 })], by({ Jeezy: { mbid: JEEZY }, 'Young Jeezy': { mbid: JEEZY } }));
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('Young Jeezy');
    expect(out[0].aliases).toEqual(['Jeezy']);
  });

  it('leaves a name set apart (or matched to none) on its own, and the list as it was when nothing joins', () => {
    const list = [artist('Jeezy'), artist('Young Jeezy')];
    expect(joinAliases(list, by({ Jeezy: { mbid: JEEZY }, 'Young Jeezy': null }))).toBe(list);
  });
});

describe('aliasCandidates', () => {
  it('pairs a name with a longer one that holds it as whole words, but not joint credits', () => {
    const list = [artist('Jeezy'), artist('Young Jeezy'), artist('Drake'), artist('Drake & Future'), artist('Diddy'), artist('P. Diddy'), artist('Jeezyville')];
    expect(aliasCandidates(list, () => false).map(([a, b]) => `${a.name} / ${b.name}`)).toEqual(['Jeezy / Young Jeezy', 'Diddy / P. Diddy']);
  });

  it('skips pairs that are both known already', () => {
    expect(aliasCandidates([artist('Jeezy'), artist('Young Jeezy')], () => true)).toEqual([]);
  });
});

describe('pickAliasOwner', () => {
  const jeezy = { id: JEEZY, name: 'Jeezy', score: 100, aliases: [{ name: 'Young Jeezy' }] };
  it('finds the artist who went by a name', () => {
    expect(pickAliasOwner([jeezy], 'Young Jeezy')).toEqual({ id: JEEZY, name: 'Jeezy' });
  });
  it('prefers an artist with exactly that name', () => {
    expect(pickAliasOwner([jeezy, { id: 'x', name: 'Young Jeezy', score: 85 }], 'Young Jeezy')).toEqual({ id: 'x', name: 'Young Jeezy' });
  });
  it('gives up when two artists share the alias', () => {
    expect(pickAliasOwner([jeezy, { id: 'y', name: 'Other', score: 95, aliases: [{ name: 'Young Jeezy' }] }], 'Young Jeezy')).toBeNull();
  });
});

describe('a joined artist elsewhere', () => {
  const joined = joinAliases([artist('Jeezy', { albumCount: 1 }), artist('Young Jeezy', { albumCount: 1 })], by({ Jeezy: { mbid: JEEZY, name: 'Jeezy' }, 'Young Jeezy': { mbid: JEEZY, name: 'Jeezy' } }));
  const album = (title: string, a: string): Album => ({ id: title, sourceId: 'nd', title, artist: a });

  it('is the artist of albums under either name', () => {
    expect(artistOfAlbum(album('Thug Motivation 101', 'Young Jeezy'), joined)?.name).toBe('Jeezy');
  });

  it('counts the albums under either name when sorting by albums', () => {
    const albums = [album('TM101', 'Young Jeezy'), album('TM102', 'Young Jeezy'), album('Pressure', 'Jeezy'), album('Other', 'Someone')];
    const out = queryArtists([...joined, artist('Someone', { albumCount: 2 })], albums, {}, 'albums');
    expect(out.map((a) => a.name)).toEqual(['Jeezy', 'Someone']);
  });
});
