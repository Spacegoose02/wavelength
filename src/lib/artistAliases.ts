import { create } from 'zustand';
import { norm } from '../sources/registry';
import type { Artist } from '../sources/types';
import { matchKey, useArtistMatches } from './artistMatches';

/**
 * One artist under two names (docs/USER-GUIDE.md, "One artist under two names"). Jeezy's early albums are tagged
 * "Young Jeezy" and the later ones "Jeezy", and Navidrome and Plex build artists from those names, so the library
 * had two Jeezys, each with half the albums. The catalog (store/catalog.ts) shows them as one artist: the names
 * become one entry whose `refs` hold every name's copy, so the artist page lists all the albums, and `aliases`
 * holds the other names. Nothing in the files changes; **Merge into…** (lib/merge.ts) does that, for good.
 *
 * Two names are one artist when they're the same MusicBrainz artist, found three ways, first that answers wins:
 *
 * 1. **By hand:** Edit artist → Match (lib/artistMatches.ts). Two names matched to the same MusicBrainz artist are
 *    one; a name matched to none is never joined to another.
 * 2. **From the tags:** the MusicBrainz artist id the server read from the files (Picard writes it), so a library
 *    tagged that way joins up the moment the catalog loads, with no lookups.
 * 3. **Looked up:** MusicBrainz's other names for an artist (lib/artistInfo.ts `aliasOwner`), kept on this device.
 *    After the catalog loads, names that hold another library name ("Young Jeezy" holds "Jeezy", "P. Diddy" holds
 *    "Diddy") are looked up in the background, one a second; an artist page also looks up every other name its
 *    artist has gone by, so names that share nothing ("Puff Daddy" and "Diddy") join up once either page is opened.
 *
 * A pair joined wrongly comes apart with **Not the same artist** on the page, kept on this device; a hand match
 * to the right MusicBrainz artist does the same for everyone on the Hub.
 */

/** Which MusicBrainz artist a library name was found to be; `name` is MusicBrainz's own name for them. */
export interface AliasLink {
  mbid: string;
  name?: string;
}

interface State {
  /** Names (registry `norm`) found to be a MusicBrainz artist by looking them up. */
  found: Record<string, AliasLink>;
  /** Names (registry `norm`) someone said aren't the same as the artist they were shown under. */
  apart: Record<string, true>;
}

const KEY = 'tonearm.artistAliases';
function read(): State {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<State>;
    return { found: raw.found ?? {}, apart: raw.apart ?? {} };
  } catch {
    return { found: {}, apart: {} };
  }
}
export const useArtistAliases = create<State>()(() => (typeof localStorage === 'undefined' ? { found: {}, apart: {} } : read()));
useArtistAliases.subscribe((s) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ found: s.found, apart: s.apart }));
  } catch {
    /* storage full: this session only */
  }
});

/** Lookups found these names to be these MusicBrainz artists. */
export function putFound(links: Record<string, AliasLink>) {
  const keys = Object.keys(links).filter((n) => n && useArtistAliases.getState().found[n]?.mbid !== links[n].mbid);
  if (!keys.length) return;
  useArtistAliases.setState((s) => ({ found: { ...s.found, ...Object.fromEntries(keys.map((k) => [k, links[k]])) } }));
}

/** "Not the same artist": show this name as its own artist again. */
export function setApart(name: string, apart = true) {
  const k = norm(name);
  useArtistAliases.setState((s) => {
    const next = { ...s.apart };
    if (apart) next[k] = true;
    else delete next[k];
    return { apart: next };
  });
}

/**
 * Which MusicBrainz artist a library artist is, for joining names: null when it must stay on its own (matched to
 * none by hand, or set apart), undefined when nobody knows.
 */
export type AliasOf = (a: Artist) => AliasLink | null | undefined;

/** The three ways in the order they count (see the top of this file), from the stores as they are now. */
export function aliasOfNow(): AliasOf {
  const { found, apart } = useArtistAliases.getState();
  const hand = useArtistMatches.getState().byName;
  return (a) => {
    if (apart[norm(a.name)]) return null;
    const m = hand[matchKey(a.name)]?.musicbrainz;
    if (m === 'none') return null;
    if (m) return { mbid: m };
    const tagged = (a.refs ?? [a]).find((r) => r.mbid)?.mbid;
    if (tagged) return { mbid: tagged };
    return found[norm(a.name)];
  };
}

/**
 * Pure: the catalog's artists with every set of names that are one MusicBrainz artist joined into one entry. It's
 * shown under MusicBrainz's name for them when that's one of the names, else the name with the most albums; its
 * `refs` are all the names' copies and `aliases` the other names. The list keeps its order otherwise.
 */
export function joinAliases(artists: Artist[], aliasOf: AliasOf): Artist[] {
  const groups = new Map<string, { at: number; members: Artist[]; name?: string }>();
  artists.forEach((a, at) => {
    const link = aliasOf(a);
    if (!link) return;
    const g = groups.get(link.mbid);
    if (g) {
      g.members.push(a);
      g.name ??= link.name;
    } else groups.set(link.mbid, { at, members: [a], name: link.name });
  });
  const joined = new Map<number, Artist>();
  const gone = new Set<Artist>();
  for (const g of groups.values()) {
    if (g.members.length < 2) continue;
    const named = g.name ? g.members.find((m) => norm(m.name) === norm(g.name)) : undefined;
    const main = named ?? [...g.members].sort((x, y) => (y.albumCount ?? 0) - (x.albumCount ?? 0))[0];
    const others = g.members.filter((m) => m !== main);
    joined.set(g.at, {
      ...main,
      coverUrl: main.coverUrl ?? others.find((o) => o.coverUrl)?.coverUrl,
      albumCount: g.members.some((m) => m.albumCount != null) ? g.members.reduce((n, m) => n + (m.albumCount ?? 0), 0) : undefined,
      refs: g.members.flatMap((m) => m.refs ?? [m]),
      aliases: others.map((o) => o.name),
    });
    for (const m of g.members) gone.add(m);
  }
  if (!joined.size) return artists;
  return artists.flatMap((a, at) => joined.get(at) ?? (gone.has(a) ? [] : [a]));
}

/** A credit naming several artists ("Drake & Future", "A feat. B", "A, B"): not another name for one of them. */
const credit = /\s(?:feat\.?|ft\.?|featuring|with|x|vs\.?)\s|[,;&+/]|\sand\s/i;

/**
 * Pure: the pairs of library names worth looking up, [shorter, longer]: the longer name holds the shorter one as
 * whole words ("Young Jeezy" holds "Jeezy", "P. Diddy" holds "Diddy"). Joint credits ("Drake & Future") aren't
 * other names for an artist, so they're left out, as are names already known.
 */
export function aliasCandidates(artists: Artist[], known: (a: Artist) => boolean): [Artist, Artist][] {
  const byKey = new Map<string, Artist>();
  for (const a of artists) {
    const k = norm(a.name);
    if (k.length >= 3 && !byKey.has(k)) byKey.set(k, a);
  }
  const out: [Artist, Artist][] = [];
  for (const long of artists) {
    if (credit.test(` ${long.name} `)) continue;
    const words = long.name.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > 5) continue;
    const seen = new Set<Artist>();
    for (let i = 0; i < words.length; i++) {
      for (let j = i + 1; j <= words.length; j++) {
        if (j - i === words.length) continue;
        const short = byKey.get(norm(words.slice(i, j).join(' ')));
        if (!short || short === long || seen.has(short) || (known(short) && known(long))) continue;
        seen.add(short);
        out.push([short, long]);
      }
    }
  }
  return out;
}

let sweeping = false;

/**
 * After the catalog loads: look up the names that might be one artist (see `aliasCandidates`), one at a time so an
 * artist page's own MusicBrainz lookups wait behind at most one of these. Lookups are kept for a week, so the next
 * load asks MusicBrainz only about new names.
 */
export async function sweepAliases(artists: Artist[]) {
  if (sweeping || !artists.length) return;
  sweeping = true;
  try {
    const { aliasOwner } = await import('./artistInfo');
    const aliasOf = aliasOfNow();
    const pairs = aliasCandidates(artists, (a) => aliasOf(a) !== undefined);
    const owner = async (a: Artist): Promise<AliasLink | null> => {
      const known = aliasOf(a);
      if (known !== undefined) return known;
      const hit = await aliasOwner(a.name).catch(() => null);
      return hit && { mbid: hit.id, name: hit.name };
    };
    for (const [short, long] of pairs) {
      const a = await owner(short);
      if (!a) continue;
      const b = await owner(long);
      if (b && b.mbid === a.mbid) putFound({ [norm(short.name)]: a, [norm(long.name)]: b });
    }
  } finally {
    sweeping = false;
  }
}

/**
 * On an artist page: every other name MusicBrainz has for this artist that's also a library artist joins this one,
 * once a lookup of that name finds the same MusicBrainz artist (so an alias two artists share doesn't join them).
 */
export async function checkAliases(artist: Artist, library: Artist[]) {
  const aliasOf = aliasOfNow();
  const mine = aliasOf(artist);
  if (mine === null) return;
  const { aliasOwner, aliasesOf } = await import('./artistInfo');
  const me = mine ?? await aliasOwner(artist.name).then((h) => h && { mbid: h.id, name: h.name }, () => null);
  if (!me) return;
  const all = await aliasesOf(me.mbid).catch(() => [] as string[]);
  const names = new Set(all.map((n) => norm(n)));
  const name = me.name ?? all[0];
  const own = new Set((artist.refs ?? [artist]).map((r) => norm(r.name)));
  const links: Record<string, AliasLink> = {};
  for (const other of library) {
    const k = norm(other.name);
    if (!names.has(k) || own.has(k)) continue;
    const known = aliasOf(other);
    if (known === null) continue;
    const theirs = known ?? await aliasOwner(other.name).then((h) => h && { mbid: h.id }, () => null);
    if (theirs?.mbid === me.mbid) links[k] = { mbid: me.mbid, name };
  }
  if (!Object.keys(links).length) return;
  for (const k of own) links[k] ??= { mbid: me.mbid, name };
  putFound(links);
}
