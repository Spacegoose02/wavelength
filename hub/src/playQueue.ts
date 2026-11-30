import type { Db } from './db.ts';

/**
 * Each person's play queue and bookmarks on the Hub (Subsonic savePlayQueue / getPlayQueue and the bookmark calls,
 * answered in routes/relay.ts once Navidrome is off). Navidrome used to keep these, so Symfonium, Feishin and other
 * Subsonic apps could pick up where they (or another device) left off. Wavelength itself keeps its own queue on the
 * device (src/lib/resume.ts).
 */

/** At most this many songs are kept in a queue (Navidrome has no limit; a whole library queued is still fine). */
const MAX_SONGS = 5000;

export interface PlayQueue {
  songs: string[];
  /** index of the song playing in `songs`, or null */
  current: number | null;
  /** ms into that song */
  position: number;
  changed: number;
  /** the app that saved it (Subsonic `c`) */
  changedBy: string;
}

export function getPlayQueue(db: Db, userId: number): PlayQueue | null {
  const r = db.prepare('SELECT song_ids, current_index, position, changed_at, changed_by FROM play_queues WHERE user_id = ?').get(userId) as
    { song_ids: string; current_index: number | null; position: number; changed_at: number; changed_by: string } | undefined;
  if (!r) return null;
  let songs: string[] = [];
  try {
    const v = JSON.parse(r.song_ids);
    if (Array.isArray(v)) songs = v.map(String);
  } catch {
    // a broken row reads as an empty queue
  }
  return { songs, current: r.current_index, position: r.position, changed: r.changed_at, changedBy: r.changed_by };
}

/**
 * Save a person's queue. `current` is the playing song's index; an empty list clears the queue (as Subsonic says:
 * savePlayQueue without ids).
 */
export function savePlayQueue(db: Db, userId: number, songs: string[], current: number | null, position: number, changedBy: string, now = Date.now()) {
  if (!songs.length) {
    db.prepare('DELETE FROM play_queues WHERE user_id = ?').run(userId);
    return;
  }
  const kept = songs.slice(0, MAX_SONGS);
  const at = current !== null && Number.isInteger(current) && current >= 0 && current < kept.length ? current : null;
  const pos = Number.isFinite(position) && position > 0 ? Math.round(position) : 0;
  db.prepare(`INSERT INTO play_queues (user_id, song_ids, current_index, position, changed_at, changed_by) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET song_ids = excluded.song_ids, current_index = excluded.current_index, position = excluded.position, changed_at = excluded.changed_at, changed_by = excluded.changed_by`)
    .run(userId, JSON.stringify(kept), at, pos, now, changedBy.slice(0, 100));
}

export interface Bookmark {
  songId: string;
  position: number;
  comment: string;
  created: number;
  changed: number;
}

export function bookmarksOf(db: Db, userId: number): Bookmark[] {
  return (db.prepare('SELECT song_id, position, comment, created_at, changed_at FROM bookmarks WHERE user_id = ? ORDER BY changed_at DESC').all(userId) as
    { song_id: string; position: number; comment: string; created_at: number; changed_at: number }[])
    .map((r) => ({ songId: r.song_id, position: r.position, comment: r.comment, created: r.created_at, changed: r.changed_at }));
}

/** Create or move a bookmark (one per song). */
export function setBookmark(db: Db, userId: number, songId: string, position: number, comment = '', now = Date.now()) {
  db.prepare(`INSERT INTO bookmarks (user_id, song_id, position, comment, created_at, changed_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, song_id) DO UPDATE SET position = excluded.position, comment = excluded.comment, changed_at = excluded.changed_at`)
    .run(userId, songId, Number.isFinite(position) && position > 0 ? Math.round(position) : 0, comment.slice(0, 500), now, now);
}

export function deleteBookmark(db: Db, userId: number, songId: string) {
  db.prepare('DELETE FROM bookmarks WHERE user_id = ? AND song_id = ?').run(userId, songId);
}
