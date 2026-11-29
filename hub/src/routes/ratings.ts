import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.ts';
import { audit } from '../audit.ts';
import { tx } from '../db.ts';
import { clientIp, HttpError, need, signedIn } from '../http.ts';

/**
 * Explicit / clean ratings for the library (docs/USERS-AND-ADMIN.md §6.5). An admin's app looks each album
 * up on Deezer and sends what it found; every device uses it to badge music and to filter kid profiles.
 * Nothing is written to the music files.
 *
 * Overrides: an admin can also say by hand that an album or a song is explicit or clean (Edit album, Edit song,
 * the song menu). An override wins over the file's tag and the library check, on every device and in the Hub's
 * own kid-safe checks (kidSafe.ts). They're kept in their own table, so clearing the library check keeps them.
 */

interface OverrideRow { kind: string; artist: string; album: string; title: string; rating: string; set_at: number; by: string | null }
const OVERRIDES = ['explicit', 'clean'];
interface Row { kind: string; artist: string; album: string; title: string; rating: string; clean_link: string | null; checked_at: number }
const RATINGS = ['explicit', 'clean', 'unknown'];
const LINK = /^https:\/\/(www\.)?deezer\.com\/\S+$/i;
const s = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function ratingRoutes(app: FastifyInstance, { db }: Ctx) {
  app.get('/api/ratings', async (req) => {
    signedIn(req);
    const rows = db.prepare('SELECT kind, artist, album, title, rating, clean_link, checked_at FROM ratings').all() as unknown as Row[];
    const set = db.prepare(`SELECT o.kind, o.artist, o.album, o.title, o.rating, o.set_at, u.display_name AS by
      FROM rating_overrides o LEFT JOIN users u ON u.id = o.set_by`).all() as unknown as OverrideRow[];
    return {
      ratings: rows.map((r) => ({ kind: r.kind, artist: r.artist, album: r.album, title: r.title, rating: r.rating, cleanLink: r.clean_link, checkedAt: r.checked_at })),
      overrides: set.map((o) => ({ kind: o.kind, artist: o.artist, album: o.album, title: o.title, rating: o.rating, setBy: o.by, setAt: o.set_at })),
    };
  });

  /**
   * Set explicit or clean by hand: `{ kind: 'album' | 'track', artist, album, title?, rating: 'explicit' | 'clean' | '' }`.
   * `album` is the album's own title ("Loud (Clean)" is another album than "Loud"); `title` is the song's, for a
   * song. `rating: ''` takes the override off, so the tag and the library check decide again.
   */
  app.put('/api/admin/rating-overrides', async (req) => {
    const { user } = need(req, 'library.edit');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const kind = s(b.kind, 10), artist = s(b.artist), album = s(b.album), rating = s(b.rating, 10);
    const title = kind === 'track' ? s(b.title) : '';
    if (kind !== 'album' && kind !== 'track') throw new HttpError(400, "kind is 'album' or 'track'");
    if (!artist || !album || (kind === 'track' && !title)) throw new HttpError(400, kind === 'track' ? 'A song needs artist, album and title' : 'An album needs artist and album');
    if (rating && !OVERRIDES.includes(rating)) throw new HttpError(400, "rating is 'explicit', 'clean' or '' (automatic)");
    if (rating) {
      db.prepare(`INSERT INTO rating_overrides (kind, artist, album, title, rating, set_by, set_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (kind, artist COLLATE NOCASE, album COLLATE NOCASE, title COLLATE NOCASE)
        DO UPDATE SET artist = excluded.artist, album = excluded.album, title = excluded.title, rating = excluded.rating, set_by = excluded.set_by, set_at = excluded.set_at`)
        .run(kind, artist, album, title, rating, user.id, Date.now());
    } else {
      db.prepare('DELETE FROM rating_overrides WHERE kind = ? AND artist = ? COLLATE NOCASE AND album = ? COLLATE NOCASE AND title = ? COLLATE NOCASE').run(kind, artist, album, title);
    }
    const target = kind === 'track' ? `${artist} – ${title} (${album})` : `${artist} – ${album}`;
    audit(db, { actorId: user.id, action: rating ? `rating.${rating}` : 'rating.automatic', target, ip: clientIp(req) });
    return { ok: true, kind, artist, album, title, rating };
  });

  /**
   * `{ albums: [{ artist, album, rating, cleanLink?, explicitTracks?: string[] }] }`, up to 200 at a time.
   * An album sent again replaces what was there (its explicit songs included).
   */
  app.post('/api/admin/ratings', async (req) => {
    need(req, 'library.edit');
    const list = (req.body as { albums?: unknown } | null)?.albums;
    if (!Array.isArray(list) || list.length > 200) throw new HttpError(400, 'Send up to 200 albums');
    const now = Date.now();
    const albums = list.map((a: Record<string, unknown>) => {
      const artist = s(a?.artist), album = s(a?.album), rating = s(a?.rating, 10);
      if (!artist || !album || !RATINGS.includes(rating)) throw new HttpError(400, 'Each album needs artist, album and rating (explicit, clean or unknown)');
      const link = s(a.cleanLink, 300);
      const tracks = Array.isArray(a.explicitTracks) ? a.explicitTracks.map((t) => s(t)).filter(Boolean).slice(0, 300) : [];
      return { artist, album, rating, cleanLink: LINK.test(link) ? link : null, tracks };
    });
    const upsert = db.prepare(`INSERT INTO ratings (kind, artist, album, title, rating, clean_link, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (kind, artist COLLATE NOCASE, album COLLATE NOCASE, title COLLATE NOCASE)
      DO UPDATE SET rating = excluded.rating, clean_link = excluded.clean_link, checked_at = excluded.checked_at`);
    const clearTracks = db.prepare("DELETE FROM ratings WHERE kind = 'track' AND artist = ? COLLATE NOCASE AND album = ? COLLATE NOCASE");
    tx(db, () => {
      for (const a of albums) {
        upsert.run('album', a.artist, a.album, '', a.rating, a.cleanLink, now);
        clearTracks.run(a.artist, a.album);
        for (const t of a.tracks) upsert.run('track', a.artist, a.album, t, 'explicit', null, now);
      }
    });
    return { saved: albums.length };
  });

  /** Forget every rating, to check the library again from scratch. Overrides set by hand stay. */
  app.delete('/api/admin/ratings', async (req) => {
    const { user } = need(req, 'library.edit');
    db.prepare('DELETE FROM ratings').run();
    audit(db, { actorId: user.id, action: 'ratings.cleared', ip: clientIp(req) });
    return { ok: true };
  });
}
