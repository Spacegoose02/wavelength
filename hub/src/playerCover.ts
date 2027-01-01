import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Ctx } from './app.ts';
import { getScanSettings } from './library.ts';
import { cover } from './subsonicCatalog.ts';

/**
 * The cover of a library song for a screen with no login of its own (the Car Thing, docs/CAR-THING.md). Players
 * never send the Hub a library song's cover link, because it carries their login, so the Hub finds the picture
 * itself: one an admin picked for the album, then the music folder's, then Navidrome's with the scan login.
 */

const SIZE = 480;
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export interface CoverSong { id?: unknown; kind?: unknown; artist?: unknown; album?: unknown }
type Picture = { body: Buffer; type: string };

export async function songCover({ db, config, catalog, libraryIndex }: Pick<Ctx, 'db' | 'config' | 'catalog' | 'libraryIndex'>, t: CoverSong): Promise<Picture | null> {
  if (t.kind !== 'track' || typeof t.id !== 'string' || !t.id || t.id.length > 200) return null;
  if (typeof t.artist === 'string' && typeof t.album === 'string') {
    const row = db.prepare("SELECT file FROM artwork WHERE kind = 'album' AND artist = ? COLLATE NOCASE AND album = ? COLLATE NOCASE").get(t.artist, t.album) as { file: string } | undefined;
    const path = row && join(config.dataDir, 'artwork', row.file);
    if (path && existsSync(path)) return { body: readFileSync(path), type: TYPES[path.split('.').pop()!] ?? 'image/jpeg' };
  }
  if (config.musicDir) {
    const art = await cover(db, config.musicDir, join(config.dataDir, 'covers'), `mf-${t.id}`, SIZE).catch(() => null);
    if (art) return art;
  }
  const nd = catalog.standalone() ? null : getScanSettings(db, config.secretKey);
  if (!nd) return null;
  const salt = randomBytes(6).toString('hex');
  const q = new URLSearchParams({
    id: libraryIndex.get(t.id)?.coverArt ?? t.id,
    size: String(SIZE),
    u: nd.username, t: createHash('md5').update(nd.password + salt).digest('hex'), s: salt, v: '1.16.1', c: 'wavelength-hub',
  });
  try {
    const res = await fetch(`${nd.url.replace(/\/+$/, '')}/rest/getCoverArt?${q}`, { signal: AbortSignal.timeout(15_000) });
    const type = res.headers.get('content-type')?.split(';')[0].trim() ?? '';
    // Navidrome answers an unknown id with 200 and a JSON error
    if (!res.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type) || Number(res.headers.get('content-length')) > MAX_BYTES) return null;
    const body = Buffer.from(await res.arrayBuffer());
    return body.length <= MAX_BYTES ? { body, type } : null;
  } catch {
    return null;
  }
}
