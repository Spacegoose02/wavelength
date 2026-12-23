import { join } from 'node:path';
import { SonicWorker } from './sonic/worker.ts';
import { answer } from './subsonicCatalog.ts';
import { compressReplies } from './compress.ts';
import { sonicRoutes } from './routes/sonic.ts';
import { tourRoutes, videoRoutes } from './routes/tours.ts';
import { Videos } from './videos.ts';
import { publicLinkRoutes } from './routes/publicLinks.ts';
import { Tours } from './tours.ts';
import { SongId, type Converter as SongIdConverter } from './recognize.ts';
import { songIdRoutes } from './routes/songId.ts';
import { deezerLookups, Mixes, type MixLookups, type MixSong } from './mixes.ts';
import { sharedListenBrainz, listenBrainzLookups, withBackup, type ListenBrainz } from './listenbrainz.ts';
import { mixRoutes } from './routes/mixes.ts';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { deviceForToken } from './devices.ts';
import { HttpError, PinGuard, RateLimiter, redactUrl } from './http.ts';
import { permissionsFor } from './roles.ts';
import { adminRoutes } from './routes/admin.ts';
import { signInRoutes } from './routes/signins.ts';
import { familyRoutes } from './routes/families.ts';
import { artworkRoutes } from './routes/artwork.ts';
import { aiArtistRoutes } from './routes/aiArtists.ts';
import { artistMetaRoutes } from './routes/artistMeta.ts';
import { itemTagRoutes } from './routes/itemTags.ts';
import { plexImportRoutes } from './routes/plexImport.ts';
import { PlexImport } from './plexImport.ts';
import { radioStationRoutes } from './routes/radioStations.ts';
import { playlistCoverRoutes } from './routes/playlistCovers.ts';
import { authRoutes } from './routes/auth.ts';
import { listeningRoutes } from './routes/listening.ts';
import { meRoutes } from './routes/me.ts';
import { navidromeRoutes } from './routes/navidrome.ts';
import { relayRoutes } from './routes/relay.ts';
import { remoteRoutes } from './routes/remote.ts';
import { mcpRoutes } from './routes/mcp.ts';
import { togetherRoutes } from './routes/together.ts';
import { activityRoutes } from './routes/activity.ts';
import { dockerRoutes } from './routes/docker.ts';
import { trashRoutes } from './routes/trash.ts';
import { notificationRoutes } from './routes/notifications.ts';
import { slskdRoutes } from './routes/slskd.ts';
import { mineRoutes } from './routes/mine.ts';
import { importRoutes } from './routes/imports.ts';
import { spotifyRoutes } from './routes/spotify.ts';
import { SpotifyConnect, type Fetch as SpotifyFetch } from './spotify.ts';
import { inviteRoutes } from './routes/invites.ts';
import { tagRoutes } from './routes/tags.ts';
import { genreRoutes } from './routes/genres.ts';
import { creditRoutes } from './routes/credits.ts';
import { flagRoutes } from './routes/flags.ts';
import { kidRoutes } from './routes/kids.ts';
import { proxyRoutes } from './routes/proxy.ts';
import { absRelayRoutes } from './routes/absRelay.ts';
import { ratingRoutes } from './routes/ratings.ts';
import { requestRoutes } from './routes/requests.ts';
import { serverRoutes } from './routes/server.ts';
import { serviceRoutes } from './routes/services.ts';
import { shareRoutes } from './routes/shares.ts';
import { webFetchRoutes } from './routes/webfetch.ts';
import { radioRoutes } from './routes/radio.ts';
import { discoverRoutes } from './routes/discover.ts';
import { searchRoutes } from './routes/search.ts';
import { lyricsRoutes } from './routes/lyrics.ts';
import { FileLyrics } from './fileLyrics.ts';
import { AutoBackups } from './autoBackup.ts';
import { LyricsCache } from './lyricsCache.ts';
import { ChartCache } from './discover.ts';
import { ChartHistory } from './chartHistory.ts';
import { LibraryIndex } from './libraryIndex.ts';
import { Catalog } from './catalog.ts';
import { navidromeRealPaths } from './libraryAdmin.ts';
import { catalogRoutes } from './routes/catalog.ts';
import { ReleaseRadar } from './radar.ts';
import { radarRoutes } from './routes/radar.ts';
import { scrobbleRoutes } from './routes/scrobble.ts';
import { pushRoutes } from './routes/push.ts';
import { householdRoutes } from './routes/household.ts';
import { Scrobbler } from './scrobble.ts';
import { Digests } from './digests.ts';
import { getUser } from './users.ts';
import { Library } from './library.ts';
import { CleanDownloads } from './cleanDownloads.ts';
import { webRoutes } from './web.ts';
import { YtdlpRunner, type YtResult } from './ytdlp.ts';
import { DjAgent } from './dj/agent.ts';
import { DjVoice, type Fetch } from './dj/voice.ts';
import { Station } from './dj/station.ts';
import { ollamaProvider } from './dj/ollama.ts';
import { anthropicProvider, type ProviderFactory } from './dj/provider.ts';
import { djRoutes } from './routes/dj.ts';
import { Oidc } from './oidc.ts';

declare module 'fastify' {
  interface FastifyInstance {
    hubRoutes: { method: string; url: string }[];
    hubLibrary: Library;
    hubClean: CleanDownloads;
    hubScrobbler: Scrobbler;
    hubRadar: ReleaseRadar;
  }
}

/** What every route module gets. */
export interface Ctx {
  db: Db;
  config: Config;
  limits: { login: RateLimiter; pairing: RateLimiter; poll: RateLimiter; pin: PinGuard };
  ytdlp: YtdlpRunner;
  library: Library;
  /** Clean versions downloaded into their own folder (cleanDownloads.ts). */
  clean: CleanDownloads;
  /** Discover's charts, fetched and kept by the Hub so the apps don't each pull them (discover.ts). */
  charts: ChartCache;
  /** Discover's chart movement: a snapshot of each chart per day (chartHistory.ts). */
  chartHistory: ChartHistory;
  /** Every Navidrome song, kept to match Discover's charts against in one go (libraryIndex.ts). */
  libraryIndex: LibraryIndex;
  /** Styles, moods and collections read from a Plex server (plexImport.ts). */
  plexImport: PlexImport;
  /** The Hub's own catalog of the music folder (catalog.ts). */
  catalog: Catalog;
  /** Lyrics the house's apps found, shared and searchable (lyricsCache.ts). */
  lyrics: LyricsCache;
  /** Lyrics in the music files and .lrc files next to them, for the Hub's own Subsonic answers (fileLyrics.ts). */
  fileLyrics: FileLyrics;
  /** Nightly copies of the database (autoBackup.ts). */
  backups: AutoBackups;
  /** ListenBrainz and MusicBrainz: discovery's second source when Deezer fails (listenbrainz.ts). */
  listenBrainz: ListenBrainz;
  /** Related artists and top songs (mixes.ts), for Made for you and Discover's For you: Deezer, then ListenBrainz. */
  mixLookups: MixLookups;
  /** Release Radar: followed artists and their new releases, looked up in the background (radar.ts). */
  radar: ReleaseRadar;
  /** Plays sent on to ListenBrainz / Last.fm (scrobble.ts). */
  scrobbler: Scrobbler;
  /** Kid reports and "your month in music" notifications (digests.ts). */
  digests: Digests;
  /** Stop the Hub so Docker starts it again (main.ts); used after a restore is staged. */
  restart: () => void;
  /** The AI DJ's chats and agent loop (dj/agent.ts). */
  dj: DjAgent;
  /** The talking DJ's Hub voices: Kokoro or OpenAI (dj/voice.ts). */
  voice: DjVoice;
  /** DJ mode's segments (dj/station.ts). */
  station: Station;
  /** Made for you mixes and Blends (mixes.ts). */
  mixes: Mixes;
  /** Sound-alike analysis of the library (sonic/). */
  sonic: SonicWorker;
  /** Tour dates (tours.ts). */
  tours: Tours;
  /** "What's this song?" (recognize.ts). */
  songId: SongId;
  /** Music videos (videos.ts). */
  videos: Videos;
  /** Sign in with OpenID Connect, e.g. tinyauth (oidc.ts). */
  oidc: Oidc;
  /** Move from Spotify by signing in (spotify.ts). */
  spotify: SpotifyConnect;
}

export function buildApp(db: Db, config: Config, opts: { logger?: boolean; watchLibrary?: boolean; restart?: () => void; djProvider?: ProviderFactory; mixLookups?: MixLookups; listenBrainz?: ListenBrainz; tourFetch?: (url: string) => Promise<unknown>; videoSearch?: (q: string, n: number) => Promise<YtResult[]>; ttsFetch?: Fetch; stationChart?: (kid: boolean) => Promise<MixSong[]>; ollamaFetch?: Fetch; plexFetch?: Fetch; oidcFetch?: Fetch; spotifyFetch?: SpotifyFetch; songIdFetch?: Fetch; songIdConvert?: SongIdConverter } = {}): FastifyInstance {
  // Each request is logged with its URL: Subsonic apps and covers carry their login in it, so that's taken out first
  const logger = opts.logger
    ? { serializers: { req: (req: { method: string; url: string; host?: string; ip?: string }) => ({ method: req.method, url: redactUrl(req.url), host: req.host, remoteAddress: req.ip }) } }
    : false;
  const app = Fastify({ logger, bodyLimit: 2 * 1024 * 1024 });
  const lb = opts.listenBrainz ?? sharedListenBrainz();
  const ctx: Ctx = {
    db,
    config,
    limits: {
      login: new RateLimiter(10, 60_000), // per IP + username
      pairing: new RateLimiter(30, 60_000), // per IP
      poll: new RateLimiter(120, 60_000), // per IP
      pin: new PinGuard(), // per PIN owner (kid unlock, switching, the family picker)
    },
    ytdlp: new YtdlpRunner(config.ytdlpBin, config.musicDir),
    charts: new ChartCache(),
    restart: opts.restart ?? (() => undefined),
    dj: new DjAgent(db, config, opts.djProvider ?? anthropicProvider, ollamaProvider(opts.ollamaFetch), opts.ollamaFetch),
    voice: new DjVoice(db, config.secretKey, opts.ttsFetch),
    // Deezer first, ListenBrainz for any artist Deezer fails on or doesn't know (listenbrainz.ts)
    listenBrainz: lb,
    mixLookups: opts.mixLookups ?? withBackup(deezerLookups(), listenBrainzLookups(lb)),
    chartHistory: new ChartHistory(db),
    sonic: new SonicWorker(db, config.secretKey, config.musicDir, config.navidromeMusicDir),
    tours: new Tours(db, config.secretKey, opts.tourFetch),
    songId: new SongId(db, config.secretKey, opts.songIdFetch, opts.songIdConvert),
    videos: undefined as unknown as Videos,
    plexImport: new PlexImport(db, config.secretKey, opts.plexFetch),
    oidc: new Oidc(opts.oidcFetch),
    spotify: new SpotifyConnect(db, config, opts.spotifyFetch),
  } as Omit<Ctx, 'library' | 'clean'> as Ctx;
  ctx.mixes = new Mixes(db, ctx.mixLookups);
  ctx.mixes.mood = (song) => {
    try {
      const id = typeof song.track?.id === 'string' ? song.track.id : undefined;
      const i = ctx.sonic.index.find({ id, artist: song.artist, title: song.title });
      return i === undefined ? undefined : ctx.sonic.index.hit(i).mood;
    } catch {
      return undefined;
    }
  };
  ctx.station = new Station(db, ctx.dj, ctx.mixes, opts.stationChart);
  ctx.videos = new Videos(opts.videoSearch ?? ((q, n) => ctx.ytdlp.search(q, n)));
  ctx.library = new Library(db, config.secretKey, ctx.ytdlp);
  ctx.lyrics = new LyricsCache(db);
  ctx.fileLyrics = new FileLyrics(db, config.musicDir);
  ctx.backups = new AutoBackups(db, config.backupDir || join(config.dataDir, 'backups'), !!config.backupDirFromEnv);
  if (opts.watchLibrary ?? true) ctx.backups.start();
  app.addHook('onClose', async () => ctx.backups.stop());
  // with Navidrome off the index lists the catalog, again after each of its scans
  ctx.libraryIndex = new LibraryIndex(db, config.secretKey, () => (ctx.catalog.standalone() ? ctx.catalog.lastScan() : ctx.library.status().lastScanAt));
  // New for you in DJ mode fills up with library songs you haven't played (dj/station.ts)
  ctx.station.library = async () => ((await ctx.libraryIndex.ensure()) ? ctx.libraryIndex : null);
  ctx.libraryIndex.fromCatalog = () => (ctx.catalog.standalone() && ctx.catalog.usable() ? (m, p) => answer(db, m, p, new Map())?.['subsonic-response'] : null);
  ctx.sonic.standalone = () => ctx.catalog.standalone();
  // one listing of Navidrome for the whole Hub: the catalog and sound-alike analysis take the library index's
  // sound-alike analysis reads the files: their real paths from the catalog, Subsonic's (often made up) otherwise
  ctx.sonic.listSongs = async () => {
    const songs = await ctx.libraryIndex.navidromeSongs();
    const files = ctx.catalog.pathsById();
    return songs && songs.map((x) => ({ ...x, path: files.get(x.id) ?? x.path }));
  };
  ctx.catalog = new Catalog(db, config.musicDir, config.navidromeMusicDir);
  ctx.catalog.listNavidrome = () => ctx.libraryIndex.navidromeSongs();
  ctx.catalog.listRealPaths = () => navidromeRealPaths(db, config.secretKey);
  // Navidrome's scans prompt the catalog's; with Navidrome off the catalog's scan is the only one
  ctx.catalog.scannedAt = () => (ctx.catalog.standalone() ? null : ctx.library.status().lastScanAt);
  ctx.library.ownScan = () => (ctx.catalog.standalone() ? () => ctx.catalog.scan() : null);
  if (opts.watchLibrary ?? true) ctx.catalog.start();
  app.addHook('onClose', async () => ctx.catalog.stop());
  ctx.clean = new CleanDownloads(db, config.secretKey, config.musicDir, ctx.library);
  if (opts.watchLibrary ?? true) ctx.library.start();
  app.addHook('onClose', async () => ctx.library.stop());
  ctx.charts.start();
  app.addHook('onClose', async () => ctx.charts.stop());
  ctx.radar = new ReleaseRadar(db);
  if (opts.watchLibrary ?? true) ctx.radar.start();
  app.addHook('onClose', async () => ctx.radar.stop());
  ctx.scrobbler = new Scrobbler(db, config);
  if (opts.watchLibrary ?? true) ctx.scrobbler.start();
  app.addHook('onClose', async () => ctx.scrobbler.stop());
  if (opts.watchLibrary ?? true) ctx.sonic.start();
  app.addHook('onClose', async () => ctx.sonic.stop());
  ctx.digests = new Digests(db);
  if (opts.watchLibrary ?? true) ctx.digests.start();
  app.addHook('onClose', async () => ctx.digests.stop());
  app.decorate('hubLibrary', ctx.library);
  app.decorate('hubClean', ctx.clean);
  app.decorate('hubScrobbler', ctx.scrobbler);
  app.decorate('hubRadar', ctx.radar);
  app.decorate('hubSonic', ctx.sonic);
  app.decorate('hubCatalog', ctx.catalog);
  app.decorate('hubFileLyrics', ctx.fileLyrics);
  app.decorate('hubBackups', ctx.backups);
  app.decorate('hubStation', ctx.station);

  // database backups, for restore (routes/server.ts); the route sets how big
  app.addContentTypeParser(['application/octet-stream', 'application/vnd.sqlite3', 'application/x-sqlite3'], { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
  // spoken requests to the DJ (routes/dj.ts /api/dj/listen) and clips to name (routes/songId.ts)
  app.addContentTypeParser(/^audio\//, { parseAs: 'buffer', bodyLimit: 3_000_000 }, (_req, body, done) => done(null, body));

  // HTML forms post url-encoded bodies
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 16 * 1024 }, (_req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(body as string)));
  });

  // JSON answers zipped for clients that ask (compress.ts)
  compressReplies(app);

  // The app's own requests go through Rust (no CORS), but the browser dev preview needs it. Auth is a
  // bearer token, never a cookie, so allowing any origin doesn't let other sites act as the user.
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/') && !req.url.startsWith('/auth/')) return;
    reply.header('access-control-allow-origin', '*');
    reply.header('access-control-allow-headers', 'authorization, content-type');
    reply.header('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') return reply.code(204).send();
  });

  // What the Hub passes on from other servers (Audiobookshelf, Navidrome, /api/fetch) is served from the Hub's own
  // address, where the web app keeps its sign-in. An HTML or SVG file from one of them must never run as a page
  // here, so every API answer without a policy of its own gets a sandbox. Pictures, audio and fetch() don't use it.
  app.addHook('onSend', async (req, reply, payload) => {
    if (!/^\/(api|nd|rest)\//.test(req.url) || reply.hasHeader('content-security-policy')) return payload;
    reply.header('content-security-policy', "default-src 'none'; sandbox; frame-ancestors 'none'");
    return payload;
  });

  // Who is calling. Routes decide what that allows with signedIn()/need().
  app.decorateRequest('auth', null);
  app.addHook('preHandler', async (req) => {
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '');
    if (!m) return;
    const device = deviceForToken(db, m[1]);
    const user = device && getUser(db, device.userId);
    if (device && user && !user.disabled) req.auth = { user, device, permissions: permissionsFor(user) };
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ ...err.extra, error: err.message });
    const { statusCode: status, message } = err as { statusCode?: number; message?: string };
    if (status && status < 500) return reply.code(status).send({ error: message });
    req.log.error(err);
    return reply.code(500).send({ error: 'Something went wrong on the Hub' });
  });

  // Recorded so tests can check every admin route refuses non-admins, including ones added later.
  const routes: { method: string; url: string }[] = [];
  app.decorate('hubRoutes', routes);
  app.addHook('onRoute', (r) => {
    for (const method of [r.method].flat()) if (method !== 'HEAD') routes.push({ method, url: r.url });
  });

  authRoutes(app, ctx);
  meRoutes(app, ctx);
  adminRoutes(app, ctx);
  signInRoutes(app, ctx);
  familyRoutes(app, ctx);
  inviteRoutes(app, ctx);
  serviceRoutes(app, ctx);
  proxyRoutes(app, ctx);
  absRelayRoutes(app, ctx);
  requestRoutes(app, ctx);
  shareRoutes(app, ctx);
  flagRoutes(app, ctx);
  kidRoutes(app, ctx);
  ratingRoutes(app, ctx);
  artworkRoutes(app, ctx);
  artistMetaRoutes(app, ctx);
  aiArtistRoutes(app, ctx);
  itemTagRoutes(app, ctx);
  plexImportRoutes(app, ctx);
  radioStationRoutes(app, ctx);
  playlistCoverRoutes(app, ctx);
  listeningRoutes(app, ctx);
  const remote = remoteRoutes(app, ctx);
  mcpRoutes(app, ctx, remote);
  togetherRoutes(app, ctx);
  activityRoutes(app, ctx);
  dockerRoutes(app, ctx);
  trashRoutes(app, ctx);
  notificationRoutes(app, ctx);
  slskdRoutes(app, ctx);
  navidromeRoutes(app, ctx);
  relayRoutes(app, ctx);
  mineRoutes(app, ctx);
  importRoutes(app, ctx);
  spotifyRoutes(app, ctx);
  tagRoutes(app, ctx);
  genreRoutes(app, ctx);
  creditRoutes(app, ctx);
  serverRoutes(app, ctx);
  webFetchRoutes(app, ctx);
  radioRoutes(app, ctx);
  discoverRoutes(app, ctx);
  searchRoutes(app, ctx);
  lyricsRoutes(app, ctx);
  radarRoutes(app, ctx);
  scrobbleRoutes(app, ctx);
  pushRoutes(app, ctx);
  householdRoutes(app, ctx);
  djRoutes(app, ctx);
  mixRoutes(app, ctx);
  sonicRoutes(app, ctx);
  catalogRoutes(app, ctx);
  tourRoutes(app, ctx);
  songIdRoutes(app, ctx);
  videoRoutes(app, ctx);
  publicLinkRoutes(app, ctx);
  webRoutes(app, config.webDir);
  return app;
}
