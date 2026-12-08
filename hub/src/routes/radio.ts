import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.ts';
import { HttpError, signedIn } from '../http.ts';
import { IcyError, StationTitles, streamUrl } from '../radio.ts';
import { listStations } from '../radioStations.ts';

/**
 * The song a radio station is playing, read from inside its stream (radio.ts), for the browser app. Only
 * the title comes back, never the station's audio or headers, so this can't be used to read other pages.
 */
export function radioRoutes(app: FastifyInstance, { db }: Ctx, titles = new StationTitles()) {
  app.get('/api/radio/now-playing', async (req, reply) => {
    const { user } = signedIn(req);
    const raw = String((req.query as Record<string, unknown>).url ?? '');
    try {
      const url = streamUrl(raw).toString();
      // only admins may point the Hub at its own network, unless the station is one of the Hub's saved ones
      const saved = listStations(db).some((s) => s.streamUrl === url || s.streamUrl === raw);
      const r = await titles.get(url, user.role !== 'admin' && !saved);
      return reply.header('cache-control', 'no-store').send({ icy: r.icy, title: r.title || null });
    } catch (e) {
      if (e instanceof IcyError) throw new HttpError(e.message.startsWith('Send') ? 400 : e.message.startsWith('Only an admin') ? 403 : 502, e.message);
      throw e;
    }
  });
}
