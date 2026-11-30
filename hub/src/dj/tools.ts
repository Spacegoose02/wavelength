import type { Db } from '../db.ts';
import { HttpError } from '../http.ts';
import { releaseNotForKids } from '../kidSafe.ts';
import { deezer, sameNameArtist } from '../radar.ts';
import { sharedListenBrainz, type ListenBrainz } from '../listenbrainz.ts';
import type { User } from '../users.ts';
import type { DjTool } from './provider.ts';

/**
 * What the DJ can do. Two kinds of tool:
 *
 * - App tools run in the Wavelength app, because the music lives there: the app reaches each person's
 *   Navidrome / Plex with their own logins, plays the songs and keeps their playlists. The Hub hands these
 *   calls to the app and waits for the answers (routes/dj.ts, src/lib/dj.ts in the app).
 * - Hub tools run here: listening history (the plays table), Deezer lookups and download requests.
 *
 * Songs and albums the app found are named by short refs ("t3", "a1") that only mean something in that chat.
 * Keep the list in a fixed order: it is part of the cached prompt.
 */

export const APP_TOOLS: DjTool[] = [
  {
    name: 'search_library',
    description: 'Search the listener’s own music library (every server they use) for songs, albums and artists. Use short queries: an artist, an album or a song title. Returns refs to use with play and save_playlist.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What to look for, e.g. "Fleetwood Mac" or "Dreams"' },
        limit: { type: 'integer', description: 'Most songs to return (default 20, at most 50)' },
      },
      required: ['query'],
    },
  },
  {
    name: 'find_songs',
    description: 'Check which of these songs are in the library, by title and artist. Use it to turn recommendations into playable songs: pass many at once (up to 60). Returns refs for the ones found and lists the missing ones.',
    input_schema: {
      type: 'object',
      properties: {
        songs: {
          type: 'array',
          items: { type: 'object', properties: { title: { type: 'string' }, artist: { type: 'string' } }, required: ['title', 'artist'] },
        },
      },
      required: ['songs'],
    },
  },
  {
    name: 'library_albums',
    description: 'List the albums the library has by one artist. Compare with artist_discography to find albums that are missing.',
    input_schema: { type: 'object', properties: { artist: { type: 'string' } }, required: ['artist'] },
  },
  {
    name: 'now_playing',
    description: 'What is playing right now and what is coming up in the queue.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'play',
    description: 'Play songs or albums from refs. mode "now" replaces the queue and starts playing, "next" plays them after the current song, "end" adds them to the end of the queue.',
    input_schema: {
      type: 'object',
      properties: {
        refs: { type: 'array', items: { type: 'string' }, description: 'Song refs (t…) and album refs (a…), in order' },
        mode: { type: 'string', enum: ['now', 'next', 'end'] },
        shuffle: { type: 'boolean', description: 'Shuffle the songs first' },
      },
      required: ['refs', 'mode'],
    },
  },
  {
    name: 'save_playlist',
    description: 'Save songs as a new Wavelength playlist, which follows the listener to all their devices. Album refs add the whole album.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        refs: { type: 'array', items: { type: 'string' } },
      },
      required: ['name', 'refs'],
    },
  },
  {
    name: 'list_playlists',
    description: 'The listener’s own playlists: their Wavelength playlists and the ones on their music servers. Returns refs (p…) to use with playlist_songs.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'playlist_songs',
    description: 'The songs in one of the listener’s playlists, with refs to use with play and save_playlist. Use it to build on a playlist they made: its mood, its artists, more like it.',
    input_schema: {
      type: 'object',
      properties: {
        playlist: { type: 'string', description: 'A playlist ref (p…) from list_playlists' },
        limit: { type: 'integer', description: 'Most songs to return (default 100, at most 300)' },
      },
      required: ['playlist'],
    },
  },
];

export const HUB_TOOLS: DjTool[] = [
  {
    name: 'listening_stats',
    description: 'The listener’s own listening: top artists and songs for a period, and the last songs they played.',
    input_schema: {
      type: 'object',
      properties: { period: { type: 'string', enum: ['week', 'month', 'year', 'all'] } },
      required: ['period'],
    },
  },
  {
    name: 'deezer_search',
    description: 'Search Deezer’s full catalog (not just the library), e.g. to find an album to download or check a song exists. Returns Deezer links.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' }, type: { type: 'string', enum: ['track', 'album', 'artist'] } },
      required: ['query', 'type'],
    },
  },
  {
    name: 'artist_discography',
    description: 'An artist’s albums, EPs and singles on Deezer, newest first, with Deezer links.',
    input_schema: { type: 'object', properties: { artist: { type: 'string' } }, required: ['artist'] },
  },
  {
    name: 'similar_artists',
    description: 'Artists related to this one (from Deezer, or ListenBrainz when Deezer can’t answer). Good for recommendations.',
    input_schema: { type: 'object', properties: { artist: { type: 'string' } }, required: ['artist'] },
  },
  {
    name: 'artist_top_songs',
    description: 'An artist’s best-known songs (from Deezer, or ListenBrainz when Deezer can’t answer). Pair with find_songs to play them from the library.',
    input_schema: { type: 'object', properties: { artist: { type: 'string' } }, required: ['artist'] },
  },
  {
    name: 'request_download',
    description: 'Ask the Hub to get an album or song that isn’t in the library, from its Deezer link. People with automatic downloads get it straight away; for everyone else it waits for an admin (or a parent) to approve. Only use this when the listener asked for it or agreed.',
    input_schema: {
      type: 'object',
      properties: {
        link: { type: 'string', description: 'Deezer link, e.g. https://www.deezer.com/album/302127' },
        kind: { type: 'string', enum: ['track', 'album'] },
        title: { type: 'string' },
        artist: { type: 'string' },
        note: { type: 'string', description: 'Why, shown to whoever approves it' },
      },
      required: ['link', 'kind', 'title', 'artist'],
    },
  },
];

/**
 * Web search for the DJ on Ollama, which can't search itself: the Hub runs these with ollama.com's web search
 * (ollama.ts `ollamaWeb`). On Anthropic the provider's own server tools do this instead (provider.ts).
 */
export const OLLAMA_WEB_TOOLS: DjTool[] = [
  {
    name: 'web_search',
    description: 'Search the web: today’s charts and top hits, a festival or DJ setlist, news about an artist. Returns titles, links and a snippet of each page.',
    input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'web_fetch',
    description: 'Read a web page: a link the listener pasted, or one from web_search. Returns the page’s text.',
    input_schema: { type: 'object', properties: { url: { type: 'string', description: 'https://…' } }, required: ['url'] },
  },
];

export const ALL_TOOLS = [...APP_TOOLS, ...HUB_TOOLS];
export const isAppTool = (name: string) => APP_TOOLS.some((t) => t.name === name);
export const isHubTool = (name: string) => HUB_TOOLS.some((t) => t.name === name) || OLLAMA_WEB_TOOLS.some((t) => t.name === name);

/** At most this many download requests per message the listener sends. */
export const MAX_REQUESTS_PER_TURN = 10;

const s = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

interface HubToolCtx {
  db: Db;
  user: User;
  /** Make a download request as this person (routes/requests.ts). */
  request(b: { link: string; kind: string; title: string; artist: string; note: string }): Promise<{ status: string }>;
  /** Download requests made so far this turn. */
  requestsThisTurn: number;
  /** Discovery's backup when Deezer fails (listenbrainz.ts); the Hub's shared one when not given. */
  listenBrainz?: ListenBrainz;
  /** ollama.com's web search, when the DJ runs on Ollama with web search on. */
  web?: { search(q: string): Promise<unknown>; fetch(url: string): Promise<unknown> };
  /** Web searches this message, and the most allowed. */
  searches: number;
  maxSearches?: number;
}

async function artistId(name: string): Promise<{ id: number; name: string } | null> {
  const r = await deezer(`/search/artist?${new URLSearchParams({ q: name, limit: '25' })}`);
  const list = ((r?.data ?? []) as { id: number; name: string; nb_fan?: number }[]).map((a) => ({ id: a.id, name: a.name, fans: a.nb_fan ?? 0 }));
  // the same-name artist with the most fans, else Deezer's best guess
  const a = sameNameArtist(name, list) ?? list[0];
  return a ? { id: a.id, name: a.name } : null;
}

function since(period: string): number {
  const day = 24 * 3600_000;
  return period === 'week' ? Date.now() - 7 * day : period === 'month' ? Date.now() - 30 * day : period === 'year' ? Date.now() - 365 * day : 0;
}

/** Run one Hub tool. Returns what the model reads (JSON text). Throws HttpError for a tool error it should see. */
export async function runHubTool(name: string, input: Record<string, unknown>, c: HubToolCtx): Promise<unknown> {
  const kid = c.user.role === 'kid';
  switch (name) {
    case 'listening_stats': {
      const from = since(s(input.period, 10));
      const top = (col: string) =>
        c.db.prepare(`SELECT ${col} AS name, COUNT(*) AS plays FROM plays WHERE user_id = ? AND played_at >= ? AND ${col} != '' GROUP BY ${col} COLLATE NOCASE ORDER BY plays DESC LIMIT 15`)
          .all(c.user.id, from) as { name: string; plays: number }[];
      const songs = c.db.prepare(`SELECT title, artist, COUNT(*) AS plays FROM plays WHERE user_id = ? AND played_at >= ?
        GROUP BY title COLLATE NOCASE, artist COLLATE NOCASE ORDER BY plays DESC LIMIT 20`).all(c.user.id, from);
      const recent = c.db.prepare('SELECT title, artist, album, played_at FROM plays WHERE user_id = ? ORDER BY played_at DESC LIMIT 15').all(c.user.id) as { played_at: number }[];
      return { topArtists: top('artist'), topSongs: songs, recent: recent.map(({ played_at, ...r }) => ({ ...r, playedAt: new Date(played_at).toISOString().slice(0, 16) })) };
    }
    case 'deezer_search': {
      const type = ['track', 'album', 'artist'].includes(s(input.type, 10)) ? s(input.type, 10) : 'track';
      const q = s(input.query, 200);
      if (!q) throw new HttpError(400, 'Empty search');
      const r = await deezer(`/search/${type}?${new URLSearchParams({ q, limit: '10' })}`);
      const list = ((r?.data ?? []) as any[]).filter((x) => !kid || !x.explicit_lyrics);
      if (type === 'artist') return list.map((a) => ({ name: a.name, fans: a.nb_fan, link: a.link }));
      if (type === 'album') return list.map((a) => ({ title: a.title, artist: a.artist?.name, type: a.record_type, explicit: !!a.explicit_lyrics, link: a.link }));
      return list.map((t) => ({ title: t.title, artist: t.artist?.name, album: t.album?.title, explicit: !!t.explicit_lyrics, link: t.link }));
    }
    case 'artist_discography': {
      const a = await artistId(s(input.artist, 200));
      if (!a) return { error: 'Deezer doesn’t know that artist' };
      const r = await deezer(`/artist/${a.id}/albums?limit=100`);
      const albums = ((r?.data ?? []) as any[])
        .map((x) => ({ title: String(x.title ?? ''), type: x.record_type, released: x.release_date, explicit: !!x.explicit_lyrics, link: x.link ?? `https://www.deezer.com/album/${x.id}` }))
        .filter((x) => !kid || !releaseNotForKids(c.db, { artist: a.name, title: x.title, explicit: x.explicit }))
        .sort((x, y) => String(y.released ?? '').localeCompare(String(x.released ?? '')));
      return { artist: a.name, albums };
    }
    case 'similar_artists': {
      const name = s(input.artist, 200);
      const fromDeezer = async () => {
        const a = await artistId(name);
        if (!a) return null;
        const r = await deezer(`/artist/${a.id}/related?limit=20`);
        const similar = ((r?.data ?? []) as any[]).map((x) => String(x.name ?? '')).filter(Boolean);
        return similar.length ? { artist: a.name, similar } : null;
      };
      const dz = await fromDeezer().catch(() => null);
      if (dz) return dz;
      // Deezer is down or doesn't know them: ListenBrainz (listenbrainz.ts)
      const similar = await (c.listenBrainz ?? sharedListenBrainz()).similar(name, 20).catch(() => []);
      return similar.length ? { artist: name, similar } : { error: 'Neither Deezer nor ListenBrainz knows that artist' };
    }
    case 'artist_top_songs': {
      const name = s(input.artist, 200);
      const fromDeezer = async () => {
        const a = await artistId(name);
        if (!a) return null;
        const r = await deezer(`/artist/${a.id}/top?limit=20`);
        const list = (r?.data ?? []) as any[];
        return list.length ? { artist: a.name, songs: list.filter((t) => !kid || !t.explicit_lyrics).map((t) => ({ title: t.title, album: t.album?.title })) } : null;
      };
      const dz = await fromDeezer().catch(() => null);
      if (dz) return dz;
      // ListenBrainz can't say which songs are explicit, so kids don't get its list
      if (kid) return { error: 'Deezer can’t be asked about that artist just now' };
      const songs = await (c.listenBrainz ?? sharedListenBrainz()).top(name, 20).catch(() => []);
      return songs.length ? { artist: name, songs: songs.map((t) => ({ title: t.title, album: t.album })) } : { error: 'Neither Deezer nor ListenBrainz knows that artist' };
    }
    case 'web_search':
    case 'web_fetch': {
      if (!c.web) throw new HttpError(400, 'Web search isn’t turned on');
      if (name === 'web_fetch') {
        const url = s(input.url, 2000);
        if (!/^https?:\/\/\S+$/i.test(url)) throw new HttpError(400, 'Give a full https:// link');
        return c.web.fetch(url);
      }
      if (c.searches >= (c.maxSearches ?? 9)) throw new HttpError(429, 'That’s enough searching for one message: answer with what you found');
      const q = s(input.query, 300);
      if (!q) throw new HttpError(400, 'Empty search');
      c.searches++;
      return c.web.search(q);
    }
    case 'request_download': {
      if (c.requestsThisTurn >= MAX_REQUESTS_PER_TURN) throw new HttpError(429, `At most ${MAX_REQUESTS_PER_TURN} download requests per message`);
      const link = s(input.link, 500);
      if (!/^https:\/\/(www\.)?deezer\.com\/(?:[a-z]{2}\/)?(track|album)\/\d+/i.test(link)) throw new HttpError(400, 'Use a Deezer track or album link (from deezer_search or artist_discography)');
      c.requestsThisTurn++;
      const r = await c.request({ link, kind: s(input.kind, 10) === 'track' ? 'track' : 'album', title: s(input.title), artist: s(input.artist), note: s(input.note, 400) || 'Asked for through the AI DJ' });
      return { status: r.status, meaning: r.status === 'pending' ? 'Waiting for an admin or parent to approve it' : r.status === 'approved' ? 'Downloading now; it shows up in the library when done' : r.status };
    }
  }
  throw new HttpError(400, `Unknown tool ${name}`);
}
