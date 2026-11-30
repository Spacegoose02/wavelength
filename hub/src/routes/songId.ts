import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.ts';
import { audit } from '../audit.ts';
import { featureOn, requireFeature } from '../features.ts';
import { clientIp, need, signedIn } from '../http.ts';
import { MAX_CLIP_BYTES, saveSongIdSettings, songIdReady, songIdSettings } from '../recognize.ts';

/** "What's this song?" (recognize.ts): listeners send a clip; admins save the service, its key and the limit. */
export function songIdRoutes(app: FastifyInstance, { db, config, songId }: Ctx) {
  /** Whether the app should offer "What's this song?" at all (on for this person, and a key saved). */
  app.get('/api/song-id', async (req) => {
    const { user } = signedIn(req);
    return { available: featureOn(db, 'songId', user) && songIdReady(db, config.secretKey, user.id) };
  });

  /** A clip (raw audio, any type ffmpeg reads) → `{ match: {…} | null, hidden? }`. */
  app.post('/api/song-id', { bodyLimit: MAX_CLIP_BYTES }, async (req) => {
    const { user } = signedIn(req);
    requireFeature(db, 'songId', user);
    const clip = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    return songId.identify(user, clip, String(req.headers['content-type'] ?? ''));
  });

  app.get('/api/admin/song-id', async (req) => {
    need(req, 'users.manage');
    return songIdSettings(db, config.secretKey);
  });

  app.put('/api/admin/song-id', async (req) => {
    const { user } = need(req, 'users.manage');
    const out = saveSongIdSettings(db, config.secretKey, req.body);
    audit(db, { actorId: user.id, action: 'songId.changed', target: out.provider, ip: clientIp(req) });
    return out;
  });
}
