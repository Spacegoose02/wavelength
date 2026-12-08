import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.ts';
import { audit } from '../audit.ts';
import { itemLink } from '../deemixQueue.ts';
import { clientIp, HttpError, need } from '../http.ts';
import { refuseLocalLink } from '../netGuard.ts';
import type { Db } from '../db.ts';
import { serviceForHub, serviceIdOfKind } from '../services.ts';
import { deemixFor, subwaveAdmin, subwaveCopyStation, type SubwaveTarget } from '../upstream.ts';

/**
 * Calls the Hub makes for people with its own saved logins, so no device needs the SUB/WAVE admin
 * password, the deemix ARL or a share login: SUB/WAVE admin (`subwave.control`), deemix and yt-dlp
 * (`downloads.run`: admins, and members with Autodownload).
 */
export function proxyRoutes(app: FastifyInstance, { db, config, ytdlp, library, clean }: Ctx) {
  const key = config.secretKey;
  const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

  // ---- SUB/WAVE admin: /api/admin/subwave/<server id>/<API path> ----
  app.route<{ Params: { id: string; '*': string } }>({
    method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    url: '/api/admin/subwave/:id/*',
    handler: async (req, reply) => {
      const { user } = need(req, 'subwave.control');
      const s = serviceForHub(db, key, Number(req.params.id));
      if (!s || s.kind !== 'subwave') throw new HttpError(404, 'No such SUB/WAVE server');
      if (!s.secrets.username || !s.secrets.password) throw new HttpError(409, 'Add the SUB/WAVE admin login to this server in Settings → Sources');
      const q = req.url.indexOf('?');
      const r = await subwaveAdmin(
        { url: s.url, apiUrl: s.config.apiUrl as string | undefined, username: s.secrets.username, password: s.secrets.password, token: s.secrets.token },
        req.method,
        req.params['*'],
        q >= 0 ? req.url.slice(q) : '',
        req.body ?? undefined,
      );
      // changes on air are worth knowing about; reads aren't
      if (req.method !== 'GET') audit(db, { actorId: user.id, action: 'subwave.admin', target: s.name, detail: { method: req.method, path: req.params['*'].slice(0, 200) }, ip: clientIp(req) });
      if ('file' in r) {
        // an archive hour: stream it on rather than holding a whole hour of MP3 in memory
        reply.code(r.status).type(r.type);
        if (r.disposition) reply.header('content-disposition', r.disposition);
        if (r.length) reply.header('content-length', r.length);
        return reply.send(Readable.fromWeb(r.file.body as any));
      }
      return reply.code(r.status).send(r.body ?? {});
    },
  });

  // ---- SUB/WAVE: copy one station into another (everything but its name) ----
  app.post<{ Params: { from: string; to: string } }>('/api/admin/subwave-copy/:from/:to', async (req) => {
    const { user } = need(req, 'subwave.control');
    const target = (id: string): { name: string; t: SubwaveTarget } => {
      const s = serviceForHub(db, key, Number(id));
      if (!s || s.kind !== 'subwave') throw new HttpError(404, 'No such SUB/WAVE server');
      if (!s.secrets.username || !s.secrets.password) throw new HttpError(409, `Add the SUB/WAVE admin login to ${s.name} in Settings → Sources`);
      return { name: s.name, t: { url: s.url, apiUrl: s.config.apiUrl as string | undefined, username: s.secrets.username, password: s.secrets.password, token: s.secrets.token } };
    };
    if (req.params.from === req.params.to) throw new HttpError(400, 'Pick a different station to copy from');
    const from = target(req.params.from);
    const to = target(req.params.to);
    const r = await subwaveCopyStation(from.t, to.t);
    audit(db, { actorId: user.id, action: 'subwave.copy', target: to.name, detail: { from: from.name, restored: r.restored }, ip: clientIp(req) });
    return r;
  });

  // ---- deemix ----
  const deemix = () => hubDeemix(db, key);

  app.get('/api/downloads/deemix', async (req) => {
    need(req, 'downloads.run');
    return deemix().client.status();
  });

  app.get('/api/downloads/deemix/queue', async (req) => {
    need(req, 'downloads.run');
    return deemix().client.getQueue();
  });

  /**
   * deemix's queue made readable (deemixQueue.ts): each download with its songs done and failed, why each failed,
   * its place in line, and whether it has stopped moving; plus the clean versions the Hub holds back.
   */
  app.get('/api/downloads/deemix/progress', async (req) => {
    need(req, 'downloads.run');
    return { items: await library.readDeemix(), clean: clean.list() };
  });

  /** Cancel a download (or take a finished one off deemix's list). */
  app.post<{ Params: { uuid: string } }>('/api/downloads/deemix/queue/:uuid/cancel', async (req) => {
    const { user } = need(req, 'downloads.run');
    const uuid = req.params.uuid.slice(0, 100);
    await deemix().client.removeFromQueue(uuid);
    audit(db, { actorId: user.id, action: 'download.cancelled', target: uuid, detail: { via: 'deemix' }, ip: clientIp(req) });
    return { ok: true };
  });

  /** Download it again: off deemix's list, then queued afresh (a clean version goes back through the clean folder). */
  app.post<{ Params: { uuid: string } }>('/api/downloads/deemix/queue/:uuid/retry', async (req) => {
    const { user } = need(req, 'downloads.run');
    const { s, client } = deemix();
    const item = (await library.readDeemix()).find((i) => i.uuid === req.params.uuid);
    const link = item && itemLink(item);
    if (!item || !link) throw new HttpError(404, 'deemix doesn’t have that download any more');
    const bitrate = item.bitrate && [1, 3, 9].includes(item.bitrate) ? item.bitrate : Number(s.config.bitrate) || 9;
    await client.removeFromQueue(item.uuid);
    library.activity();
    if (clean.list().some((j) => j.link === link)) clean.add(link, bitrate);
    else {
      await clean.beforeQueue();
      await client.addToQueue(link, bitrate);
    }
    audit(db, { actorId: user.id, action: 'download.queued', target: link, detail: { via: 'deemix', bitrate, retry: true }, ip: clientIp(req) });
    return { ok: true };
  });

  /** Clear finished and failed downloads off deemix's list (after noting which requests finished). */
  app.post('/api/downloads/deemix/queue/clear', async (req) => {
    need(req, 'downloads.run');
    await library.deemixTick();
    await deemix().client.removeFinished();
    return { ok: true };
  });

  app.post('/api/downloads/deemix/queue', async (req) => {
    const { user } = need(req, 'downloads.run');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const link = str(b.link, 500);
    if (!isDeezerLink(link)) throw new HttpError(400, 'Send a Deezer link');
    const { s, client } = deemix();
    const bitrate = typeof b.bitrate === 'number' && [1, 3, 9].includes(b.bitrate) ? b.bitrate : Number(s.config.bitrate) || 9;
    library.activity();
    await clean.beforeQueue();
    const r = await client.addToQueue(link, bitrate);
    audit(db, { actorId: user.id, action: 'download.queued', target: link, detail: { via: 'deemix', bitrate }, ip: clientIp(req) });
    return r ?? { ok: true };
  });

  /** A clean version: into its own "… (Clean)" folder, so it doesn't clash with the explicit one (cleanDownloads.ts). */
  app.post('/api/downloads/deemix/clean', async (req) => {
    const { user } = need(req, 'downloads.run');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const link = str(b.link, 500);
    if (!isDeezerLink(link)) throw new HttpError(400, 'Send a Deezer link');
    const { s } = deemix();
    const bitrate = typeof b.bitrate === 'number' && [1, 3, 9].includes(b.bitrate) ? b.bitrate : Number(s.config.bitrate) || 9;
    const job = clean.add(link, bitrate);
    audit(db, { actorId: user.id, action: 'download.queued', target: link, detail: { via: 'deemix', bitrate, clean: true }, ip: clientIp(req) });
    return { job };
  });

  /** Clean versions waiting for deemix to be free, or that failed to queue. */
  app.get('/api/downloads/deemix/clean', async (req) => {
    need(req, 'downloads.run');
    return { jobs: clean.list() };
  });

  /** Take a clean version out of the line before deemix gets it: `{ link }`. */
  app.delete('/api/downloads/deemix/clean', async (req) => {
    const { user } = need(req, 'downloads.run');
    const link = str(((req.body ?? {}) as Record<string, unknown>).link, 500);
    clean.cancel(link);
    audit(db, { actorId: user.id, action: 'download.cancelled', target: link, detail: { via: 'deemix', clean: true }, ip: clientIp(req) });
    return { ok: true };
  });

  // ---- yt-dlp ----
  const ytSettings = () => hubYtSettings(db, key);

  app.post('/api/downloads/ytdlp/search', async (req) => {
    const { user } = need(req, 'downloads.run');
    const query = str((req.body as Record<string, unknown> | null)?.query, 500);
    // yt-dlp fetches any link it's given: nobody but an admin may aim it at the Hub's own network (netGuard.ts)
    if (user.role !== 'admin') await refuseLocalLink(query);
    return { results: await ytdlp.search(query) };
  });

  app.get('/api/downloads/ytdlp/jobs', async (req) => {
    const { user } = need(req, 'downloads.run');
    return { jobs: ytdlp.list(user.role === 'admin' ? null : user.id) };
  });

  app.post('/api/downloads/ytdlp/jobs', async (req) => {
    const { user } = need(req, 'downloads.run');
    const b = (req.body ?? {}) as Record<string, unknown>;
    // `tags`: what the song is, when the app knows (Discover's yt-dlp backup), so it isn't named after the video
    const t = (b.tags ?? null) as Record<string, unknown> | null;
    const tags = t && typeof t === 'object' && str(t.artist, 200) && str(t.title, 300)
      ? { artist: str(t.artist, 200), title: str(t.title, 300), album: str(t.album, 300) || undefined, cover: str(t.cover, 2000) || undefined }
      : undefined;
    if (user.role !== 'admin') await refuseLocalLink(str(b.url, 1000));
    const job = ytdlp.start(user, { url: str(b.url, 1000), title: str(b.title, 300), channel: str(b.channel, 200), tags }, ytSettings());
    audit(db, { actorId: user.id, action: 'download.queued', target: job.url, detail: { via: 'yt-dlp', title: job.title }, ip: clientIp(req) });
    const { tags: _, ...shown } = job;
    return { job: shown };
  });

  app.delete('/api/downloads/ytdlp/jobs', async (req) => {
    const { user } = need(req, 'downloads.run');
    ytdlp.clearFinished(user.role === 'admin' ? null : user.id);
    return { ok: true };
  });
}

/** The Hub's deemix server and a logged-in client for it. 404 when none is set up. */
export function hubDeemix(db: Db, key: Buffer) {
  const id = serviceIdOfKind(db, 'deemix');
  const s = id === undefined ? undefined : serviceForHub(db, key, id);
  if (!s) throw new HttpError(404, 'The Hub has no deemix set up. An admin adds it in Settings → Downloads');
  return { s, client: deemixFor(s.id, s.url, s.secrets.arl ?? '') };
}

/** Where and how the Hub's yt-dlp saves. */
export function hubYtSettings(db: Db, key: Buffer) {
  const id = serviceIdOfKind(db, 'ytdlp');
  const s = id === undefined ? undefined : serviceForHub(db, key, id);
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return { folder: text(s?.config.folder) || 'yt-dlp', format: text(s?.config.format) || 'opus' };
}

export const isDeezerLink = (link: string) =>
  /^https:\/\/(www\.)?deezer\.com\/\S+$/i.test(link) || /^https:\/\/(deezer\.page\.link|link\.deezer\.com)\/\S+$/i.test(link);
