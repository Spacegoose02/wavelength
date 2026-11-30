import { musicBrainzId } from './artistInfo';
import { getJson } from './http';
import { cleanTitle, primaryArtist } from './match';

/**
 * Discovery's second source (docs/SOURCES.md "Discovery"): ListenBrainz, free and open, with no key. Song radio
 * and an artist page's Popular songs ask Deezer first; when Deezer is down, rate limiting or doesn't know the
 * artist, they ask these instead. The Hub does the same for Made for you, For you and the DJ (hub/src/listenbrainz.ts).
 *
 * The artist is found on MusicBrainz first (lib/artistInfo.ts, the hand-made match when there is one), since
 * ListenBrainz goes by MusicBrainz ids.
 */

const LB = 'https://api.listenbrainz.org/1';
const LB_LABS = 'https://labs.api.listenbrainz.org';
/** ListenBrainz's default similar-artists model (the one its own artist pages use). */
const SIMILAR_ALGORITHM = 'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30';
const TTL = 24 * 60 * 60_000;

export interface LbSong {
  title: string;
  artist: string;
  album?: string;
}

/** ListenBrainz's top recordings, most listened first, one per song (it lists live and other versions apart). Pure, for tests. */
export function lbTopSongs(raw: unknown, fallbackArtist: string, limit: number): LbSong[] {
  const seen = new Set<string>();
  const out: LbSong[] = [];
  for (const r of (Array.isArray(raw) ? raw : []) as any[]) {
    if (typeof r?.recording_name !== 'string' || !r.recording_name) continue;
    const key = cleanTitle(r.recording_name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ title: String(r.recording_name), artist: String(r.artist_name || fallbackArtist), ...(r.release_name && { album: String(r.release_name) }) });
    if (out.length >= limit) break;
  }
  return out;
}

const cache = new Map<string, { at: number; v: Promise<unknown> }>();
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.v as Promise<T>;
  const v = load();
  cache.set(key, { at: Date.now(), v });
  // a failed lookup isn't kept, so the next one asks again
  v.catch(() => cache.get(key)?.v === v && cache.delete(key));
  return v;
}

export interface LbArtist {
  name: string;
  /** MusicBrainz id */
  mbid: string;
}

/** ListenBrainz's similar artists, most similar first. Pure, for tests. */
export function lbSimilar(raw: unknown, limit: number): LbArtist[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((a: any) => a && typeof a.name === 'string' && a.name && typeof a.artist_mbid === 'string')
    .sort((a: any, b: any) => (Number(b.score) || 0) - (Number(a.score) || 0))
    .map((a: any) => ({ name: String(a.name), mbid: String(a.artist_mbid) }))
    .slice(0, limit);
}

/** The artist as ListenBrainz knows them (by MusicBrainz id), or null. */
export async function lbArtist(name: string): Promise<LbArtist | null> {
  const artist = primaryArtist(name);
  const mbid = await musicBrainzId(artist);
  return mbid ? { name: artist, mbid } : null;
}

/** Artists like this one, most similar first. */
export function lbSimilarArtists(a: LbArtist, limit = 12): Promise<LbArtist[]> {
  return cached(`sim:${a.mbid}`, async () => lbSimilar(await getJson(`${LB_LABS}/similar-artists/json?artist_mbids=${a.mbid}&algorithm=${SIMILAR_ALGORITHM}`), 25)).then((l) => l.slice(0, limit));
}

/** The artist's most listened songs on ListenBrainz, most first. */
export function lbTopSongsFor(a: LbArtist, limit = 25): Promise<LbSong[]> {
  return cached(`top:${a.mbid}`, async () => lbTopSongs(await getJson(`${LB}/popularity/top-recordings-for-artist/${a.mbid}`), a.name, 50)).then((l) => l.slice(0, limit));
}
