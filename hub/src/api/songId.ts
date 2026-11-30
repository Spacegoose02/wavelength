/**
 * The app–Hub contract for "What's this song?" (hub/src/recognize.ts, routes/songId.ts). Types only, see
 * api/library.ts.
 */

/** A recognised song. */
export interface SongIdMatch {
  title: string;
  artist: string;
  album?: string;
  /** YYYY or YYYY-MM-DD */
  released?: string;
  label?: string;
  isrc?: string;
  /** Large album art, when the service sent a link to it. */
  cover?: string;
  /** https://www.deezer.com/track/…, for Get (src/lib/getSong.ts), when the service knows it. */
  deezerLink?: string;
  spotifyId?: string;
  /** A page with links to every service (AudD's lis.tn). */
  songLink?: string;
  explicit?: boolean;
  /** How far into the song the clip was, in seconds. */
  offset?: number;
}

/** `POST /api/song-id` (a clip as raw audio). */
export interface SongIdAnswer {
  match: SongIdMatch | null;
  /** A kid profile asked, and the song isn't for kids: no match is shown. */
  hidden?: boolean;
}

/** `GET /api/song-id`: whether to offer it (the feature is on for this person and a key is saved). */
export interface SongIdStatus {
  available: boolean;
}

export type SongIdProvider = 'audd' | 'acrcloud';

/** `GET` / `PUT /api/admin/song-id`. Never a key: only whether it's saved and its last four characters. */
export interface SongIdAdmin {
  provider: SongIdProvider;
  /** ACRCloud's project host, e.g. identify-eu-west-1.acrcloud.com. */
  host: string;
  /** Most lookups in a calendar month for the whole household. null = no limit. */
  monthlyLimit: number | null;
  keySet: boolean;
  hint: string | null;
  secretSet: boolean;
  /** A key was saved with a different secret key and can't be read: enter it again. */
  unreadable: boolean;
  /** Lookups so far this month. */
  used: number;
}

/** `PUT /api/admin/song-id`: a key or secret of '' removes it, left out keeps it. */
export interface SongIdAdminPut {
  provider?: SongIdProvider;
  host?: string;
  monthlyLimit?: number | null;
  key?: string;
  secret?: string;
}
