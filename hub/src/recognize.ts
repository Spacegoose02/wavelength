import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { seal, unseal } from './crypto.ts';
import type { Db } from './db.ts';
import { familyKeyFor } from './families.ts';
import { HttpError } from './http.ts';
import { songNotForKids } from './kidSafe.ts';
import type { User } from './users.ts';
import type { SongIdAdmin, SongIdAnswer, SongIdMatch } from './api/songId.ts';

export type { SongIdAnswer, SongIdMatch };

/**
 * "What's this song?" (the songId feature, docs/USER-GUIDE.md "What's this song?"): a short clip, from the
 * microphone or from the radio station that's playing, is named by a recognition service: **AudD** or
 * **ACRCloud**. Both match a few seconds from anywhere in a song, through a noisy room, which is what this needs.
 * (AcoustID / Chromaprint is free, but it fingerprints whole files from their start, so it can't name a clip
 * from the middle of a song.)
 *
 * The admin saves the service and its key under Settings → Features; the key is sealed like the AI DJ's and
 * never leaves the Hub. Devices send the audio here and get back the song. Lookups cost money after the
 * services' free allowance, so the Hub counts them per calendar month and stops at the admin's limit.
 */

const KEY = 'songId';
const USAGE_KEY = 'songId.usage';
const AAD_TOKEN = 'hub-setting:songId.token';
const AAD_SECRET = 'hub-setting:songId.secret';

export const SONG_ID_PROVIDERS = ['audd', 'acrcloud'] as const;
export type SongIdProvider = (typeof SONG_ID_PROVIDERS)[number];


/** The biggest clip the Hub takes: about 30 s of the app's recording, or 20 s of a 320 kb/s station. */
export const MAX_CLIP_BYTES = 3_000_000;
/** What the services get: the first 15 s of the clip, as mono MP3. */
const SEND_SECONDS = 15;

export interface SongIdSettings {
  provider: SongIdProvider;
  /** ACRCloud's project host, e.g. identify-eu-west-1.acrcloud.com. */
  host: string;
  /** Most lookups in a calendar month for the whole household. null = no limit. */
  monthlyLimit: number | null;
}

interface Stored extends SongIdSettings {
  /** AudD's api_token, or ACRCloud's access key. Sealed. */
  token?: string;
  /** ACRCloud's access secret. Sealed. */
  secret?: string;
}

const DEFAULTS: SongIdSettings = { provider: 'audd', host: '', monthlyLimit: 200 };

function read(db: Db): Stored {
  const row = db.prepare('SELECT value FROM hub_settings WHERE key = ?').get(KEY) as { value: string } | undefined;
  try {
    return { ...DEFAULTS, ...(row ? (JSON.parse(row.value) as Partial<Stored>) : {}) };
  } catch {
    return { ...DEFAULTS };
  }
}
const write = (db: Db, key: string, value: unknown) =>
  db.prepare('INSERT INTO hub_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));

const open = (secretKey: Buffer, sealed: string | undefined, aad: string): string | null => {
  if (!sealed) return null;
  try {
    return unseal(secretKey, sealed, aad);
  } catch {
    return null;
  }
};

/** The service's login: a family's own AudD token (families.ts) wins over the Hub's. */
export function songIdKeys(db: Db, secretKey: Buffer, userId?: number | null): { provider: SongIdProvider; token: string | null; secret: string | null; host: string } {
  const s = read(db);
  const own = s.provider === 'audd' ? familyKeyFor(db, secretKey, userId, 'audd') : null;
  return { provider: s.provider, token: own ?? open(secretKey, s.token, AAD_TOKEN), secret: open(secretKey, s.secret, AAD_SECRET), host: s.host };
}

/** Whether lookups can be made: a key (and for ACRCloud a secret and host). */
export function songIdReady(db: Db, secretKey: Buffer, userId?: number | null): boolean {
  const k = songIdKeys(db, secretKey, userId);
  return k.provider === 'audd' ? !!k.token : !!(k.token && k.secret && k.host);
}

const month = (at = Date.now()) => new Date(at).toISOString().slice(0, 7);

/** This month's lookups so far. */
export function songIdUsage(db: Db, at = Date.now()): number {
  const row = db.prepare('SELECT value FROM hub_settings WHERE key = ?').get(USAGE_KEY) as { value: string } | undefined;
  try {
    const u = row ? (JSON.parse(row.value) as { month?: string; count?: number }) : {};
    return u.month === month(at) ? Number(u.count) || 0 : 0;
  } catch {
    return 0;
  }
}
const countLookup = (db: Db, at = Date.now()) => write(db, USAGE_KEY, { month: month(at), count: songIdUsage(db, at) + 1 });

/** What admins see: never a key, only whether it's saved and its last four characters. */
export function songIdSettings(db: Db, secretKey: Buffer): SongIdAdmin {
  const s = read(db);
  const token = open(secretKey, s.token, AAD_TOKEN);
  const secret = open(secretKey, s.secret, AAD_SECRET);
  return {
    provider: s.provider,
    host: s.host,
    monthlyLimit: s.monthlyLimit,
    keySet: !!s.token,
    hint: token ? `…${token.slice(-4)}` : null,
    secretSet: !!s.secret,
    unreadable: (!!s.token && !token) || (!!s.secret && !secret),
    used: songIdUsage(db),
  };
}

/** `{ provider?, host?, monthlyLimit?, key?, secret? }`: a key or secret of '' removes it, missing keeps it. */
export function saveSongIdSettings(db: Db, secretKey: Buffer, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>;
  const cur = read(db);
  if (b.provider !== undefined) {
    if (!SONG_ID_PROVIDERS.includes(b.provider as SongIdProvider)) throw new HttpError(400, 'Pick AudD or ACRCloud');
    cur.provider = b.provider as SongIdProvider;
  }
  if (b.host !== undefined) {
    const h = typeof b.host === 'string' ? b.host.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase() : '';
    if (h && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.acrcloud\.(com|cn)$/.test(h)) throw new HttpError(400, 'The host is the one ACRCloud shows for your project, like identify-eu-west-1.acrcloud.com');
    cur.host = h;
  }
  if (b.monthlyLimit !== undefined) {
    if (b.monthlyLimit === null || b.monthlyLimit === '') cur.monthlyLimit = null;
    else {
      const n = Number(b.monthlyLimit);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new HttpError(400, 'The monthly limit is a number of lookups');
      cur.monthlyLimit = n;
    }
  }
  for (const [field, aad] of [['key', AAD_TOKEN], ['secret', AAD_SECRET]] as const) {
    if (typeof b[field] !== 'string') continue;
    const v = (b[field] as string).trim();
    if (v.length > 200) throw new HttpError(400, 'That key is too long');
    const at = field === 'key' ? 'token' : 'secret';
    if (v) cur[at] = seal(secretKey, v, aad);
    else delete cur[at];
  }
  write(db, KEY, cur);
  return songIdSettings(db, secretKey);
}

// ---- the services' answers ----

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** AudD's art from Apple Music has {w}x{h} in it. */
const appleArt = (url: unknown) => str(url)?.replace('{w}x{h}', '600x600').replace('{w}', '600').replace('{h}', '600');

/** "01:23" or "1:02:03" → seconds. */
function seconds(tc: unknown): number | undefined {
  const s = str(tc);
  if (!s || !/^\d+(:\d+){0,2}$/.test(s)) return undefined;
  return s.split(':').reduce((t, p) => t * 60 + Number(p), 0);
}

/** Pure: AudD's answer → the song, or null when it didn't know it. Throws on AudD's errors. */
export function fromAudd(j: unknown): SongIdMatch | null {
  const body = (j ?? {}) as { status?: string; result?: unknown; error?: { error_code?: number; error_message?: string } };
  if (body.status === 'error') {
    const code = Number(body.error?.error_code);
    if (code === 900 || code === 901) throw new HttpError(502, 'AudD refused the Hub’s key. Check it under Settings → Features');
    if (code === 902) throw new HttpError(429, 'The AudD account has run out of lookups');
    if (code === 300 || code === 500) return null; // too short or not audio it could read: same as no match
    throw new HttpError(502, `AudD had a problem${body.error?.error_message ? `: ${String(body.error.error_message).slice(0, 160)}` : ''}`);
  }
  const r = (Array.isArray(body.result) ? body.result[0] : body.result) as Record<string, unknown> | null | undefined;
  const title = str(r?.title), artist = str(r?.artist);
  if (!r || !title || !artist) return null;
  const deezer = (r.deezer ?? {}) as { id?: number | string; link?: string; explicit_lyrics?: boolean; album?: { cover_xl?: string; cover_big?: string } };
  const spotify = (r.spotify ?? {}) as { id?: string; explicit?: boolean; album?: { images?: { url?: string; width?: number }[] }; external_ids?: { isrc?: string } };
  const apple = (r.apple_music ?? {}) as { artwork?: { url?: string }; isrc?: string };
  const deezerLink = str(deezer.link) ?? (deezer.id ? `https://www.deezer.com/track/${deezer.id}` : undefined);
  const explicit = typeof deezer.explicit_lyrics === 'boolean' ? deezer.explicit_lyrics : typeof spotify.explicit === 'boolean' ? spotify.explicit : undefined;
  const spotifyArt = [...(spotify.album?.images ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;
  return clean({
    title,
    artist,
    album: str(r.album),
    released: str(r.release_date),
    label: str(r.label),
    isrc: str(spotify.external_ids?.isrc) ?? str(apple.isrc),
    cover: str(deezer.album?.cover_xl) ?? str(deezer.album?.cover_big) ?? str(spotifyArt) ?? appleArt(apple.artwork?.url),
    deezerLink,
    spotifyId: str(spotify.id),
    songLink: str(r.song_link),
    explicit,
    offset: seconds(r.timecode),
  });
}

/** Pure: ACRCloud's answer → the best match, or null. Throws on ACRCloud's errors. */
export function fromAcrcloud(j: unknown): SongIdMatch | null {
  const body = (j ?? {}) as { status?: { code?: number; msg?: string }; metadata?: { music?: unknown[] } };
  const code = Number(body.status?.code);
  if (code === 1001 || code === 2004 || code === 2005) return null; // no result / couldn't fingerprint it
  if (code === 3001 || code === 3014 || code === 3015) throw new HttpError(502, 'ACRCloud refused the Hub’s key. Check the key, secret and host under Settings → Features');
  if (code === 3003) throw new HttpError(429, 'The ACRCloud project has run out of lookups');
  if (code !== 0) throw new HttpError(502, `ACRCloud had a problem${body.status?.msg ? `: ${String(body.status.msg).slice(0, 160)}` : ''}`);
  const music = (body.metadata?.music ?? []) as {
    title?: string; artists?: { name?: string }[]; album?: { name?: string }; release_date?: string; label?: string; score?: number;
    play_offset_ms?: number; external_ids?: { isrc?: string };
    external_metadata?: { deezer?: { track?: { id?: string | number } }; spotify?: { track?: { id?: string } } };
  }[];
  const m = [...music].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
  const title = str(m?.title);
  const artist = (m?.artists ?? []).map((a) => str(a.name)).filter(Boolean).join(', ');
  if (!m || !title || !artist) return null;
  const dz = m.external_metadata?.deezer?.track?.id;
  return clean({
    title,
    artist,
    album: str(m.album?.name),
    released: str(m.release_date),
    label: str(m.label),
    isrc: str(m.external_ids?.isrc),
    deezerLink: dz ? `https://www.deezer.com/track/${dz}` : undefined,
    spotifyId: str(m.external_metadata?.spotify?.track?.id),
    offset: typeof m.play_offset_ms === 'number' ? Math.round(m.play_offset_ms / 1000) : undefined,
  });
}

const clean = (m: SongIdMatch): SongIdMatch => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) as unknown as SongIdMatch;

/** ACRCloud's request signature: HMAC-SHA1 over the method, path, key, data type, version and time. */
export function acrSignature(secret: string, accessKey: string, timestamp: string): string {
  return createHmac('sha1', secret).update(['POST', '/v1/identify', accessKey, 'audio', '1', timestamp].join('\n')).digest('base64');
}

// ---- turning the clip into something every service reads ----

export type Converter = (audio: Buffer, type: string) => Promise<{ audio: Buffer; type: string }>;

/**
 * The first 15 s as 44.1 kHz mono MP3, with the Hub's ffmpeg (the Docker image has it). The app records WebM/Opus
 * or MP4, which not every service reads; MP3 they all do. Without ffmpeg (running the Hub by hand), the clip goes
 * as it is.
 */
export const ffmpegConverter: Converter = (audio, type) =>
  new Promise((resolve) => {
    const asIs = () => resolve({ audio, type });
    let p: ReturnType<typeof spawn>;
    try {
      p = spawn(process.env.WAVELENGTH_FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-t', String(SEND_SECONDS), '-vn', '-ac', '1', '-ar', '44100', '-b:a', '128k', '-f', 'mp3', 'pipe:1'], { stdio: ['pipe', 'pipe', 'ignore'] });
    } catch {
      return asIs();
    }
    const out: Buffer[] = [];
    const timer = setTimeout(() => p.kill('SIGKILL'), 20_000);
    p.stdout?.on('data', (d: Buffer) => out.push(d));
    p.on('error', () => (clearTimeout(timer), asIs()));
    p.on('close', (code) => {
      clearTimeout(timer);
      const mp3 = Buffer.concat(out);
      if (code === 0 && mp3.length > 1000) resolve({ audio: mp3, type: 'audio/mpeg' });
      else asIs();
    });
    p.stdin?.on('error', () => undefined);
    p.stdin?.end(audio);
  });

const extOf = (type: string) => (/mpeg|mp3/.test(type) ? 'mp3' : /ogg/.test(type) ? 'ogg' : /mp4|m4a|aac/.test(type) ? 'm4a' : /wav/.test(type) ? 'wav' : /flac/.test(type) ? 'flac' : 'webm');

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export class SongId {
  private db: Db;
  private secretKey: Buffer;
  private fetcher: Fetch;
  private convert: Converter;

  constructor(db: Db, secretKey: Buffer, fetcher: Fetch = fetch, convert: Converter = ffmpegConverter) {
    this.db = db;
    this.secretKey = secretKey;
    this.fetcher = fetcher;
    this.convert = convert;
  }

  /** Name the song in a clip. Kids never see a song that isn't for them (kidSafe.ts songNotForKids). */
  async identify(user: Pick<User, 'id' | 'role'>, clip: Buffer, type: string): Promise<SongIdAnswer> {
    if (!clip.length) throw new HttpError(400, 'Nothing was recorded');
    if (clip.length > MAX_CLIP_BYTES) throw new HttpError(413, 'That clip is too long');
    const k = songIdKeys(this.db, this.secretKey, user.id);
    if (!songIdReady(this.db, this.secretKey, user.id)) throw new HttpError(409, 'Song recognition isn’t set up yet: an admin needs to add a key in Settings → Features');
    const { monthlyLimit } = read(this.db);
    if (monthlyLimit !== null && songIdUsage(this.db) >= monthlyLimit) throw new HttpError(429, `The household has used this month’s ${monthlyLimit} song lookups. An admin can raise the limit in Settings → Features`);
    const sample = await this.convert(clip, type);
    const match = k.provider === 'acrcloud' ? await this.acrcloud(k, sample) : await this.audd(k.token!, sample);
    countLookup(this.db); // only lookups the service answered
    if (match && user.role === 'kid' && songNotForKids(this.db, { title: match.title, artist: match.artist, album: match.album, explicitStatus: match.explicit ? 'explicit' : match.explicit === false ? 'clean' : '' })) {
      return { match: null, hidden: true };
    }
    return { match };
  }

  private async audd(token: string, sample: { audio: Buffer; type: string }): Promise<SongIdMatch | null> {
    const f = new FormData();
    f.append('api_token', token);
    f.append('return', 'deezer,spotify,apple_music');
    f.append('file', new Blob([new Uint8Array(sample.audio)], { type: sample.type }), `clip.${extOf(sample.type)}`);
    return fromAudd(await this.post('https://api.audd.io/', f, 'AudD'));
  }

  private async acrcloud(k: { token: string | null; secret: string | null; host: string }, sample: { audio: Buffer; type: string }): Promise<SongIdMatch | null> {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const f = new FormData();
    f.append('sample', new Blob([new Uint8Array(sample.audio)], { type: sample.type }), `clip.${extOf(sample.type)}`);
    f.append('sample_bytes', String(sample.audio.length));
    f.append('access_key', k.token!);
    f.append('data_type', 'audio');
    f.append('signature_version', '1');
    f.append('signature', acrSignature(k.secret!, k.token!, timestamp));
    f.append('timestamp', timestamp);
    return fromAcrcloud(await this.post(`https://${k.host}/v1/identify`, f, 'ACRCloud'));
  }

  private async post(url: string, body: FormData, who: string): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetcher(url, { method: 'POST', body, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      throw new HttpError(502, `${who} ${(e as Error)?.name === 'TimeoutError' ? 'took too long' : 'can’t be reached from the Hub'}`);
    }
    if (res.status === 401 || res.status === 403) throw new HttpError(502, `${who} refused the Hub’s key. Check it under Settings → Features`);
    if (!res.ok) throw new HttpError(502, `${who} had a problem (${res.status})`);
    return res.json().catch(() => {
      throw new HttpError(502, `${who} sent an answer the Hub couldn’t read`);
    });
  }
}
