import type { MixLookups, MixSong } from './mixes.ts';
import { normName, primaryArtist } from './radar.ts';

/**
 * Discovery's second source (docs/SOURCES.md "Discovery"): ListenBrainz, free and open, with no key. Deezer's
 * public API answers "who is this artist like" and "what are their best-known songs" for Made for you, For you,
 * the DJ and Release Radar's mixes, but it has no key or promise behind it. When Deezer fails or doesn't know
 * an artist, these answer the same two questions instead:
 *
 * - who the artist is: MusicBrainz's artist search (one request a second, as MusicBrainz asks);
 * - who they're like: ListenBrainz's similar artists (labs.api.listenbrainz.org, worked out from listening sessions);
 * - their best-known songs: ListenBrainz's most listened recordings of the artist.
 *
 * ListenBrainz has no 30-second clips and no explicit flag, so its songs come without a Deezer clip (the app
 * finds one when it needs it) and kids get none of them.
 */

export const MB = 'https://musicbrainz.org/ws/2';
export const LB = 'https://api.listenbrainz.org/1';
export const LB_LABS = 'https://labs.api.listenbrainz.org';
/** ListenBrainz's default similar-artists model (the one its own artist pages use). */
export const SIMILAR_ALGORITHM = 'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30';
const UA = 'Wavelength-Hub (https://github.com/Spacegoose02/wavelength)';
const DAY = 86_400_000;

export type GetJson = (url: string) => Promise<any>;

async function plainGet(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json', 'user-agent': UA } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res.json();
}

/** MusicBrainz allows one request a second: calls queue, and a "busy" 503 is tried once more after a pause. */
function musicBrainzQueue(get: GetJson, gapMs: number): GetJson {
  let queue: Promise<unknown> = Promise.resolve();
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return (url) => {
    const run = queue.then(async () => {
      try {
        return await get(url);
      } catch (e) {
        if (!/\b503\b/.test(String((e as Error)?.message))) throw e;
        await wait(gapMs * 2);
        return get(url);
      }
    });
    queue = run.catch(() => undefined).then(() => wait(gapMs));
    return run;
  };
}

const quote = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`;

/** The MusicBrainz artist with exactly this name (case, accents and "The" don't matter), best match first. Pure, for tests. */
export function pickMbArtist(name: string, artists: { id: string; name: string; score?: number }[]): string | null {
  const key = normName(name);
  if (!key) return null;
  const same = artists.filter((a) => normName(a.name) === key && (a.score ?? 100) >= 80);
  return same[0]?.id ?? null;
}

/** ListenBrainz's similar artists as names, most similar first. Pure, for tests. */
export function similarNames(raw: unknown, limit: number): string[] {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .filter((a: any) => a && typeof a.name === 'string' && a.name)
    .sort((a: any, b: any) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .map((a: any) => String(a.name))
    .slice(0, limit);
}

/** ListenBrainz's top recordings as mix songs, one per title, most listened first. Pure, for tests. */
export function topSongs(raw: unknown, fallbackArtist: string, limit: number): MixSong[] {
  const seen = new Set<string>();
  const out: MixSong[] = [];
  for (const r of (Array.isArray(raw) ? raw : []) as any[]) {
    const title = typeof r?.recording_name === 'string' ? r.recording_name : '';
    const key = normName(title.replace(/\s*[([].*?[)\]]\s*/g, ' '));
    if (!title || !key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      title,
      artist: String(r.artist_name || fallbackArtist),
      ...(r.release_name && { album: String(r.release_name) }),
      ...(Number(r.length) > 0 && { duration: Math.round(Number(r.length) / 1000) }),
      ...(r.caa_release_mbid && r.caa_id && { coverUrl: `https://coverartarchive.org/release/${r.caa_release_mbid}/${r.caa_id}-250.jpg` }),
    });
    if (out.length >= limit) break;
  }
  return out;
}

export interface ListenBrainz {
  /** The MusicBrainz id of the artist with this name, or null when MusicBrainz has nobody by that exact name. */
  artistId(name: string): Promise<string | null>;
  similar(name: string, limit?: number): Promise<string[]>;
  top(name: string, limit?: number): Promise<MixSong[]>;
}

/** ListenBrainz lookups, kept for a day (similar artists and top songs change slowly). `get` is swapped in tests. */
export function listenBrainz(opts: { get?: GetJson; mbGapMs?: number; now?: () => number } = {}): ListenBrainz {
  const get = opts.get ?? plainGet;
  const mb = musicBrainzQueue(get, opts.mbGapMs ?? 1100);
  const now = opts.now ?? Date.now;
  const cache = new Map<string, { at: number; v: Promise<unknown> }>();
  const cached = <T>(k: string, fn: () => Promise<T>): Promise<T> => {
    const hit = cache.get(k);
    if (hit && now() - hit.at < DAY) return hit.v as Promise<T>;
    const v = fn();
    cache.set(k, { at: now(), v });
    // a failed lookup isn't kept, so the next one asks again
    v.catch(() => cache.get(k)?.v === v && cache.delete(k));
    if (cache.size > 3000) cache.delete(cache.keys().next().value!);
    return v;
  };
  const key = (name: string) => normName(primaryArtist(name));
  const artistId = (name: string) =>
    cached(`id:${key(name)}`, async () => {
      const n = primaryArtist(name);
      if (!normName(n)) return null;
      const r = await mb(`${MB}/artist/?fmt=json&limit=10&query=${encodeURIComponent(`artist:${quote(n)}`)}`);
      return pickMbArtist(n, r?.artists ?? []);
    });
  return {
    artistId,
    similar: (name, limit = 12) =>
      cached(`sim:${key(name)}`, async () => {
        const id = await artistId(name);
        if (!id) return [] as string[];
        const r = await get(`${LB_LABS}/similar-artists/json?artist_mbids=${id}&algorithm=${SIMILAR_ALGORITHM}`);
        // the mixes ask for these artists' songs next: their ids are known now, so MusicBrainz needn't be asked
        for (const a of Array.isArray(r) ? r : []) {
          const k = `id:${key(String(a?.name ?? ''))}`;
          if (typeof a?.artist_mbid === 'string' && k !== 'id:' && !cache.has(k)) cache.set(k, { at: now(), v: Promise.resolve(a.artist_mbid) });
        }
        return similarNames(r, 25);
      }).then((l) => l.slice(0, limit)),
    top: (name, limit = 10) =>
      cached(`top:${key(name)}`, async () => {
        const id = await artistId(name);
        if (!id) return [] as MixSong[];
        const r = await get(`${LB}/popularity/top-recordings-for-artist/${id}`);
        return topSongs(r, primaryArtist(name), 25);
      }).then((l) => l.slice(0, limit)),
  };
}

let shared: ListenBrainz | undefined;
/** The Hub's one ListenBrainz, so every part of it shares the cache and MusicBrainz's one-a-second queue. */
export const sharedListenBrainz = () => (shared ??= listenBrainz());

/** Made for you's lookups from ListenBrainz. No songs for kids: ListenBrainz can't say which are explicit. */
export function listenBrainzLookups(lb: ListenBrainz = sharedListenBrainz()): MixLookups {
  return {
    related: (artist) => lb.similar(artist, 12),
    top: async (artist, kid) => (kid ? [] : lb.top(artist, 10)),
  };
}

/**
 * `primary` (Deezer), and `backup` (ListenBrainz) for any artist the first fails on or knows nothing about. Each
 * answer says nothing about where it came from: the mixes treat them the same.
 */
export function withBackup(primary: MixLookups, backup: MixLookups): MixLookups {
  const either = async <T>(a: () => Promise<T[]>, b: () => Promise<T[]>): Promise<T[]> => {
    const first = await a().catch(() => [] as T[]);
    return first.length ? first : b().catch(() => [] as T[]);
  };
  return {
    related: (artist) => either(() => primary.related(artist), () => backup.related(artist)),
    top: (artist, kid) => either(() => primary.top(artist, kid), () => backup.top(artist, kid)),
  };
}
