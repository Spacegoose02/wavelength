import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { IndexedSong } from '../api/library.ts';
import type { Ctx } from '../app.ts';
import { audit } from '../audit.ts';
import { createDevice } from '../devices.ts';
import { runHubTool } from '../dj/tools.ts';
import { clientIp, HttpError, signedIn, type Auth } from '../http.ts';
import { ASSISTANT_PLATFORM, type RemoteControl, type SongsMode } from './remote.ts';

/**
 * The Hub's MCP server (docs/HUB.md "MCP server"): lets an AI assistant such as Claude search your library, see and
 * control your players, play songs, albums and playlists on them, and read your listening, as you. It speaks MCP's
 * Streamable HTTP transport without sessions: every `POST /mcp` is one JSON-RPC request answered with JSON, signed in
 * with a Hub token (`Authorization: Bearer …`) like any device. People make a token of its own for an assistant
 * (`POST /api/me/assistant`, Settings → Account → AI assistants), shown in their devices as one, and removed there.
 *
 * Playing goes through remote control (routes/remote.ts): the assistant picks a player, and the device turns the
 * library songs into its own tracks (`songs` command, src/lib/remote.ts). Kids get no explicit songs and can't make
 * an assistant token, but a kid's own device token works, with the same limits as the app.
 */

/** MCP versions this server answers in, newest first. */
export const MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const MAX_SONGS = 200;

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; openWorldHint?: boolean };
}

const PLAYER = { type: 'string', description: 'The player: its name or id from list_players' };
const MODE = { type: 'string', enum: ['now', 'next', 'end'], description: '"now" replaces the queue and plays, "next" plays after the current song, "end" adds to the end of the queue. Default "now".' };

export const MCP_TOOLS: Tool[] = [
  {
    name: 'search_library',
    title: 'Search the library',
    description: 'Search the music library on this Wavelength Hub for songs, albums and artists (typo-tolerant, ranked by what the listener plays). Songs whose lyrics contain the words are listed too.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number', description: 'Most results of each kind, default 15' } }, required: ['query'] },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'album_songs',
    title: 'Songs on an album',
    description: 'The songs on an album in the library, in order, by its album_id from search_library.',
    inputSchema: { type: 'object', properties: { album_id: { type: 'string' } }, required: ['album_id'] },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'list_players',
    title: 'List players',
    description: "The listener's devices that are open now (phone, desktop, TV…), with what each is playing, its position, volume and how many songs are queued after it.",
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'play',
    title: 'Play songs or an album',
    description: 'Play library songs (song_ids) or a whole album (album_id) on one of the listener\'s players. Ids come from search_library or album_songs.',
    inputSchema: {
      type: 'object',
      properties: {
        player: PLAYER,
        song_ids: { type: 'array', items: { type: 'string' }, description: 'Song ids, in the order to play' },
        album_id: { type: 'string' },
        mode: MODE,
        shuffle: { type: 'boolean' },
      },
      required: ['player'],
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: 'control_player',
    title: 'Control a player',
    description: 'Play/pause, skip, seek or set the volume of one of the listener\'s players. value: seconds for seek, 0 to 1 for volume.',
    inputSchema: {
      type: 'object',
      properties: { player: PLAYER, action: { type: 'string', enum: ['toggle', 'play', 'pause', 'next', 'prev', 'seek', 'volume'] }, value: { type: 'number' } },
      required: ['player', 'action'],
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: 'list_playlists',
    title: 'List playlists',
    description: "The listener's Wavelength playlists, with how many songs each has.",
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'playlist_songs',
    title: 'Songs in a playlist',
    description: 'The songs in one of the listener\'s playlists, by its playlist_id from list_playlists.',
    inputSchema: { type: 'object', properties: { playlist_id: { type: 'string' } }, required: ['playlist_id'] },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'play_playlist',
    title: 'Play a playlist',
    description: 'Play one of the listener\'s playlists on one of their players, replacing the queue.',
    inputSchema: { type: 'object', properties: { player: PLAYER, playlist_id: { type: 'string' }, shuffle: { type: 'boolean' } }, required: ['player', 'playlist_id'] },
    annotations: { readOnlyHint: false },
  },
  {
    name: 'listening_stats',
    title: 'Listening stats',
    description: "The listener's own listening: top artists and songs for a period, and the last songs they played.",
    inputSchema: { type: 'object', properties: { period: { type: 'string', enum: ['week', 'month', 'year', 'all'] } }, required: ['period'] },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'similar_artists',
    title: 'Similar artists',
    description: 'Artists like the one named, from Deezer (outside the library: search_library to see what is in it).',
    inputSchema: { type: 'object', properties: { artist: { type: 'string' } }, required: ['artist'] },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'artist_top_songs',
    title: "An artist's top songs",
    description: "An artist's most popular songs, from Deezer (outside the library: search_library to see what is in it).",
    inputSchema: { type: 'object', properties: { artist: { type: 'string' } }, required: ['artist'] },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
];

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const shuffled = <T>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const song = (s: IndexedSong) => ({ id: s.id, title: s.title, artist: s.artist, album: s.album, album_id: s.albumId, year: s.year, duration: s.duration });

interface PlaylistRow { id: string; name: string; tracks: string }
interface PlaylistTrack { title?: string; artist?: string; album?: string; kind?: string; explicit?: 'explicit' | 'clean' }

/** Run one tool as this person. Returns what the assistant reads; throws HttpError for an error it should see. */
async function runTool(name: string, input: Record<string, unknown>, auth: Auth, ctx: Ctx, remote: RemoteControl): Promise<unknown> {
  const { user, device } = auth;
  const kid = user.role === 'kid';
  const safe = (s: IndexedSong) => !kid || s.explicitStatus !== 'explicit';
  const library = async () => {
    if (!(await ctx.libraryIndex.ensure())) throw new HttpError(503, "The Hub hasn't listed the library yet. Try again in a minute");
    return ctx.libraryIndex;
  };
  const playlist = (id: string) => {
    const row = ctx.db.prepare('SELECT id, name, tracks FROM user_playlists WHERE user_id = ? AND id = ? AND deleted = 0').get(user.id, id) as PlaylistRow | undefined;
    if (!row) throw new HttpError(404, 'No playlist with that id. list_playlists has them');
    return { ...row, tracks: (JSON.parse(row.tracks) as PlaylistTrack[]).filter((t) => !kid || t.explicit !== 'explicit') };
  };
  switch (name) {
    case 'search_library': {
      const q = str(input.query, 200);
      if (q.length < 2) throw new HttpError(400, 'Search for at least 2 characters');
      const limit = Math.min(Math.max(Number(input.limit) || 15, 1), 50);
      const idx = await library();
      const found = idx.search(q);
      const hits = ctx.lyrics.search(q);
      const byLyrics = idx.match(hits).flatMap((s, i) => (s && safe(s) ? [{ ...song(s), line: hits[i].line }] : [])).slice(0, limit);
      return {
        songs: found.songs.filter(safe).slice(0, limit).map(song),
        albums: found.albums.slice(0, limit).map((a) => ({ id: a.id, name: a.name, artist: a.artist, year: a.year, songs: a.songCount })),
        artists: found.artists.slice(0, limit).map((a) => ({ name: a.name, albums: a.albumCount })),
        ...(byLyrics.length && { songs_by_lyrics: byLyrics }),
        ...(found.didYouMean && { did_you_mean: found.didYouMean }),
      };
    }
    case 'album_songs': {
      const id = str(input.album_id, 200);
      const songs = (await library()).all().filter((s) => s.albumId === id && safe(s));
      if (!songs.length) throw new HttpError(404, 'No album with that id. search_library has them');
      return songs.sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.track ?? 0) - (b.track ?? 0)).map(song);
    }
    case 'list_players':
      return remote.players(user.id).map(({ cover: _cover, ...p }) => p);
    case 'play': {
      const idx = await library();
      let songs: IndexedSong[];
      if (input.album_id) {
        const id = str(input.album_id, 200);
        songs = idx.all().filter((s) => s.albumId === id).sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.track ?? 0) - (b.track ?? 0));
      } else {
        const ids = Array.isArray(input.song_ids) ? input.song_ids.slice(0, MAX_SONGS).map((x) => str(x, 200)) : [];
        songs = ids.flatMap((id) => idx.get(id) ?? []);
      }
      songs = songs.filter(safe);
      if (!songs.length) throw new HttpError(400, 'None of those songs are in the library. Use ids from search_library or album_songs');
      if (input.shuffle === true) songs = shuffled(songs);
      const mode: SongsMode = ['now', 'next', 'end'].includes(str(input.mode, 10)) ? (str(input.mode, 10) as SongsMode) : 'now';
      const server = idx.status().server ?? undefined;
      const { name: on } = remote.send(user.id, str(input.player), device.name, { action: 'songs', songs, server, mode });
      return { ok: true, player: on, songs: songs.length, mode };
    }
    case 'control_player': {
      const action = str(input.action, 10);
      if (!['toggle', 'play', 'pause', 'next', 'prev', 'seek', 'volume'].includes(action)) throw new HttpError(400, 'action must be toggle, play, pause, next, prev, seek or volume');
      const v = Number(input.value);
      if ((action === 'seek' || action === 'volume') && !Number.isFinite(v)) throw new HttpError(400, `${action} needs a value`);
      const value = action === 'seek' ? Math.min(Math.max(v, 0), 24 * 3600) : action === 'volume' ? Math.min(Math.max(v > 1 ? v / 100 : v, 0), 1) : undefined;
      const { name: on } = remote.send(user.id, str(input.player), device.name, { action: action as 'toggle', ...(value !== undefined && { value }) });
      return { ok: true, player: on, action, ...(value !== undefined && { value }) };
    }
    case 'list_playlists':
      return (ctx.db.prepare('SELECT id, name, tracks FROM user_playlists WHERE user_id = ? AND deleted = 0 ORDER BY name COLLATE NOCASE').all(user.id) as unknown as PlaylistRow[])
        .map((p) => ({ id: p.id, name: p.name, songs: (JSON.parse(p.tracks) as unknown[]).length }));
    case 'playlist_songs': {
      const p = playlist(str(input.playlist_id, 80));
      return { name: p.name, songs: p.tracks.map((t) => ({ title: t.title, artist: t.artist, album: t.album })) };
    }
    case 'play_playlist': {
      const p = playlist(str(input.playlist_id, 80));
      if (!p.tracks.length) throw new HttpError(400, 'That playlist is empty');
      const queue = (input.shuffle === true ? shuffled(p.tracks) : p.tracks).slice(0, 300);
      const { name: on } = remote.send(user.id, str(input.player), device.name, { action: 'load', queue, index: 0, position: 0, play: true });
      return { ok: true, player: on, playlist: p.name, songs: queue.length };
    }
    case 'listening_stats':
    case 'similar_artists':
    case 'artist_top_songs':
      // the AI DJ's own tools (dj/tools.ts), which already keep kids to clean songs
      return runHubTool(name, input, {
        db: ctx.db,
        user,
        listenBrainz: ctx.listenBrainz,
        request: async () => {
          throw new HttpError(403, 'Not available here');
        },
        requestsThisTurn: 0,
        searches: 0,
      });
    default:
      throw new HttpError(404, `No tool called ${name}`);
  }
}

type RpcId = string | number | null;
const rpcError = (id: RpcId, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

export function mcpRoutes(app: FastifyInstance, ctx: Ctx, remote: RemoteControl) {
  /** A token of its own for an AI assistant (shown once), listed under the person's devices to remove it. */
  app.post('/api/me/assistant', async (req) => {
    const { user } = signedIn(req);
    if (user.role === 'kid') throw new HttpError(403, "Kid profiles can't connect an AI assistant");
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = str(b.name, 60) || 'AI assistant';
    const { device, token } = createDevice(ctx.db, user.id, name, ASSISTANT_PLATFORM);
    audit(ctx.db, { actorId: user.id, action: 'assistant.connected', target: String(device.id), ip: clientIp(req) });
    return { token, url: `${ctx.config.publicUrl.replace(/\/$/, '')}/mcp`, deviceId: device.id };
  });

  const refuse = (reply: FastifyReply) => reply.code(405).header('allow', 'POST').send({ error: 'This MCP server answers POST only (no event stream)' });
  app.get('/mcp', async (_req, reply) => refuse(reply));
  app.delete('/mcp', async (_req, reply) => refuse(reply));

  app.post('/mcp', { bodyLimit: 256 * 1024 }, async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.auth) {
      return reply.code(401).header('www-authenticate', 'Bearer realm="Wavelength Hub"')
        .send(rpcError(null, -32001, 'Sign in with a Hub token: Authorization: Bearer <token> (Settings → Account → AI assistants)'));
    }
    const msg = req.body as { jsonrpc?: string; id?: RpcId; method?: string; params?: Record<string, unknown> } | null;
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return reply.code(400).send(rpcError(null, -32600, 'Send one JSON-RPC 2.0 request'));
    }
    const id = msg.id ?? null;
    // a notification (no id) gets no answer
    if (msg.id === undefined) return reply.code(202).send();
    switch (msg.method) {
      case 'initialize': {
        const asked = str(msg.params?.protocolVersion, 20);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_VERSIONS.includes(asked) ? asked : MCP_VERSIONS[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'wavelength-hub', title: 'Wavelength Hub', version: ctx.config.version },
            instructions:
              "This is the listener's Wavelength music Hub. Find music with search_library, then play it on one of their players (list_players) " +
              'with play. Ids only come from this server: search first. Deezer tools look outside the library.',
          },
        };
      }
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
      case 'tools/call': {
        const name = str(msg.params?.name, 60);
        if (!MCP_TOOLS.some((t) => t.name === name)) return rpcError(id, -32602, `No tool called ${name}`);
        const args = msg.params?.arguments;
        const input = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
        try {
          const out = await runTool(name, input, req.auth, ctx, remote);
          return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out) }] } };
        } catch (e) {
          // a tool error the assistant should read and act on, not a protocol error
          const message = e instanceof HttpError ? e.message : 'Something went wrong on the Hub';
          if (!(e instanceof HttpError)) req.log.error(e);
          return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: message }], isError: true } };
        }
      }
      default:
        return rpcError(id, -32601, `Unknown method ${msg.method}`);
    }
  });
}
