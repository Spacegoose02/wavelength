import { createHash } from 'node:crypto';
import { mkdir, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { ART_APIS, downloadImage } from './artwork.ts';
import type { Db } from './db.ts';
import { normName, sameNameArtist } from './radar.ts';
import { artistPlaces, cover, coverFrom } from './subsonicCatalog.ts';

/**
 * Artists' pictures when the Hub runs without Navidrome (docs/HUB.md, "Without Navidrome"). Navidrome used to find
 * these; the Hub's catalog alone only had album covers, so every artist showed their newest album. Now, best first:
 *
 * 1. A picture in the artist's own folder: `artist.*` in the folder above their albums (Artist/Album/…), or
 *    `folder.*` / `cover.*` there when that folder is named for the artist (deemix saves one as folder.jpg), then
 *    `artist.*` in one of their album folders (Navidrome's `album/artist.*`).
 * 2. Their Deezer picture: the artist an admin matched in Edit artist → Match, else the Deezer artist with exactly
 *    their name and the most fans. Downloaded once into `<data>/artist-pictures` and kept, so it's one lookup per
 *    artist, ever (an artist Deezer has no picture for is asked again after a month).
 * 3. Their newest album's cover, as before.
 *
 * The Artists page asks for every picture at once, so Deezer is asked a few at a time and no faster than its limit.
 * A picture still being looked up after a few seconds gets the album cover for now, sent so the device doesn't keep
 * it: the next look shows the real one.
 */

const ARTIST_FILE = /^artist\.(jpe?g|png|webp)$/i;
const NAMED_FOLDER_FILE = /^(artist|folder|cover)\.(jpe?g|png|webp)$/i;
/** How long a request waits for a Deezer lookup before sending the album cover for now. */
export const PICTURE_WAIT = { ms: 6_000 };
/** Deezer has nobody (or only its grey placeholder) by that name: asked again after this. */
const NONE_MS = 30 * 24 * 3600_000;
/** A lookup that failed (offline, rate limited) is tried again after this. */
const FAILED_MS = 10 * 60_000;
const LOOKUPS_AT_ONCE = 3;
/** Deezer allows 50 calls per 5 seconds; stay under it. */
const API_GAP_MS = 125;

/** A kept picture, Deezer has none ('none'), or Deezer couldn't be asked just now ('failed'). */
type Found = { file: string } | 'none' | 'failed';

const lookups = new Map<string, Promise<Found>>();
const failed = new Map<string, number>();

let running = 0;
const queue: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running < LOOKUPS_AT_ONCE) running++;
  else await new Promise<void>((ok) => queue.push(ok));
  try {
    return await fn();
  } finally {
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}

let nextCall = 0;
async function deezerApi(path: string): Promise<any> {
  const now = Date.now();
  const at = Math.max(now, nextCall);
  nextCall = at + API_GAP_MS;
  if (at > now) await new Promise((ok) => setTimeout(ok, at - now));
  const res = await fetch(`${ART_APIS.deezer}${path}`, { signal: AbortSignal.timeout(12_000), headers: { accept: 'application/json', 'user-agent': 'Wavelength-Hub' } });
  if (!res.ok) throw new Error(`Deezer answered ${res.status}`);
  const body = (await res.json()) as any;
  // rate limits come back as 200 { error }
  if (body?.error) throw new Error(`Deezer: ${body.error.message ?? 'error'}`);
  return body;
}

/** Deezer's grey placeholder has no image id: .../images/artist//1000x1000-... */
const realPicture = (url: unknown) => (typeof url === 'string' && url && !url.includes('/artist//') ? url : null);

/** The Deezer picture for this name (or this Deezer artist id), or null when there is none. Throws when Deezer can't be asked. */
async function deezerPictureUrl(name: string, match: number | null): Promise<string | null> {
  if (match) return realPicture((await deezerApi(`/artist/${match}`))?.picture_xl);
  const r = await deezerApi(`/search/artist?${new URLSearchParams({ q: name, limit: '25' })}`);
  const list = ((r?.data ?? []) as any[]).map((a) => ({ name: String(a?.name ?? ''), fans: Number(a?.nb_fan) || 0, picture: realPicture(a?.picture_xl) }));
  return sameNameArtist(name, list.filter((a) => a.picture))?.picture ?? null;
}

/** The match an admin set in Edit artist → Match: a Deezer artist id, 'none' (don't look them up), or null. */
function deezerMatch(db: Db, name: string): number | 'none' | null {
  const r = db.prepare('SELECT deezer_match FROM artist_meta WHERE name = ?').get(name) as { deezer_match: string | null } | undefined;
  const m = r?.deezer_match ?? null;
  return m === 'none' ? 'none' : m && /^\d+$/.test(m) ? Number(m) : null;
}

/** The kept Deezer picture for this artist, looking it up (once) when there isn't one yet. */
function deezerPicture(db: Db, dataDir: string, name: string): Promise<Found> | Found {
  const match = deezerMatch(db, name);
  if (match === 'none' || !normName(name) || /^various artists$/i.test(name.trim())) return 'none';
  const key = createHash('sha256').update(`${normName(name)}|${match ?? ''}`).digest('hex').slice(0, 32);
  const lastFail = failed.get(key);
  if (lastFail !== undefined && Date.now() - lastFail < FAILED_MS) return 'failed';
  let p = lookups.get(key);
  if (!p) {
    p = lookUp(dataDir, key, name, match).finally(() => lookups.delete(key));
    lookups.set(key, p);
  }
  return p;
}

async function lookUp(dataDir: string, key: string, name: string, match: number | null): Promise<Found> {
  const dir = join(dataDir, 'artist-pictures');
  const have = await readdir(dir).catch(() => [] as string[]);
  const kept = have.find((f) => f.startsWith(`${key}.`) && f !== `${key}.none`);
  if (kept) return { file: join(dir, kept) };
  if (have.includes(`${key}.none`)) {
    const st = await stat(join(dir, `${key}.none`)).catch(() => null);
    if (st && Date.now() - st.mtimeMs < NONE_MS) return 'none';
  }
  try {
    return await slot(async () => {
      const url = await deezerPictureUrl(name, match);
      await mkdir(dir, { recursive: true });
      if (!url) {
        await writeFile(join(dir, `${key}.none`), name);
        return 'none' as const;
      }
      const img = await downloadImage(url);
      const file = join(dir, `${key}.${img.type}`);
      await writeFile(`${file}.tmp`, img.bytes);
      await rename(`${file}.tmp`, file);
      return { file };
    });
  } catch {
    failed.set(key, Date.now());
    return 'failed';
  }
}

/** The first picture file in `dir` that `pattern` takes. */
async function pictureIn(musicDir: string, dir: string, pattern: RegExp): Promise<string | null> {
  const files = await readdir(join(musicDir, dir)).catch(() => [] as string[]);
  const f = files.filter((x) => pattern.test(x)).sort()[0];
  return f ? join(musicDir, dir, f) : null;
}

/**
 * An artist's picture ("ar-<id>") without Navidrome, `size` pixels across when asked. `final` is false when it's the
 * album cover standing in while Deezer is still being asked (or couldn't be): the device shouldn't keep that one.
 * null for an artist the catalog doesn't know, or with no picture anywhere.
 */
export async function artistPicture(db: Db, musicDir: string, dataDir: string, coverCache: string, id: string, size: number): Promise<{ body: Buffer; type: string; final: boolean } | null> {
  const px = size > 0 ? Math.min(Math.max(size, 32), 1500) : 0;
  const place = artistPlaces(db, id);
  if (!place) return null;
  const fromFile = async (file: string | null) => (file ? coverFrom(file, basename(file), coverCache, px) : null);

  const named = new Set([normName(place.name)]);
  for (const dir of place.artistDirs) {
    const art = await fromFile(await pictureIn(musicDir, dir, named.has(normName(basename(dir))) ? NAMED_FOLDER_FILE : ARTIST_FILE));
    if (art) return { ...art, final: true };
  }
  for (const dir of place.albumDirs) {
    const art = await fromFile(await pictureIn(musicDir, dir, ARTIST_FILE));
    if (art) return { ...art, final: true };
  }

  const lookup = deezerPicture(db, dataDir, place.name);
  const found = lookup instanceof Promise ? await Promise.race([lookup, new Promise<'waiting'>((ok) => setTimeout(() => ok('waiting'), PICTURE_WAIT.ms).unref())]) : lookup;
  if (typeof found === 'object') {
    const art = await fromFile(found.file);
    if (art) return { ...art, final: true };
  }
  const album = await cover(db, musicDir, coverCache, id, px);
  // Deezer has nobody: the album cover is their picture. Still looking, or Deezer couldn't be asked: only for now.
  return album && { ...album, final: found === 'none' };
}

/** For tests: forget lookups in progress and failures. */
export function resetArtistPictures() {
  lookups.clear();
  failed.clear();
  nextCall = 0;
}
