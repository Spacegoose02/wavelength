import type { FastifyInstance } from 'fastify';
import type { Ctx } from '../app.ts';
import type { IndexedSong } from '../api/library.ts';
import { audit } from '../audit.ts';
import { createDevice } from '../devices.ts';
import { clientIp, HttpError, signedIn } from '../http.ts';
import { type CoverSong, songCover } from '../playerCover.ts';

/**
 * Remote control and handoff (docs/USERS-AND-ADMIN.md §7.1): a person's signed-in devices see each other,
 * show what each is playing, and send each other commands: play/pause, next, seek, volume, or "play this
 * queue from here" to move playback from one device to another. Devices wait for commands with a long
 * poll (GET /api/me/remote/wait) and report their state with PUT /api/me/remote/state. Only a person's own
 * devices can control each other. Everything is in memory; nothing is stored.
 *
 * Home Assistant (docs/HOME-ASSISTANT.md) gets a token of its own, a device with the `homeassistant` platform,
 * from POST /api/me/homeassistant. With it, Home Assistant lists the person's players (GET /api/ha/players) and
 * sends them the same commands (POST /api/ha/players/:id), or moves playback to another player
 * (POST /api/ha/players/:id/handoff). It never shows up as a player itself. A Car Thing (docs/CAR-THING.md) uses the
 * same routes, signed in with a pairing code, plus GET /api/ha/players/:id/cover for the picture on its screen.
 */

/** An http(s) link, or undefined: covers are only passed on when a browser or Home Assistant could load them. */
const webUrl = (v: unknown) => (typeof v === 'string' && /^https?:\/\//i.test(v) && v.length <= 2000 ? v : undefined);

export const HA_PLATFORM = 'homeassistant';
/** An AI assistant using the Hub's MCP server (routes/mcp.ts): like Home Assistant, a controller, never a player. */
export const ASSISTANT_PLATFORM = 'assistant';
/** The Car Thing's DeskThing app (deskthing/), a screen and remote for the other players. */
export const DESKTHING_PLATFORM = 'deskthing';
/** Devices that control players but aren't players themselves. */
const controller = (platform: string) => [HA_PLATFORM, ASSISTANT_PLATFORM, DESKTHING_PLATFORM].includes(platform);
const HA_ACTIONS = ['toggle', 'play', 'pause', 'next', 'prev', 'seek', 'volume'] as const;

const ONLINE_MS = 45_000; // a device that hasn't waited or reported for this long is gone
const MAX_WAIT_MS = 25_000;
const MAX_QUEUE = 300;
const ACTIONS = ['toggle', 'play', 'pause', 'next', 'prev', 'seek', 'volume', 'jump', 'load'] as const;
/**
 * `songs`: play songs from the Hub's library index (Subsonic ids of the Navidrome at `server`), which the device turns
 * into its own tracks. Sent by an assistant (routes/mcp.ts), which can't build a device's tracks itself.
 */
type Action = (typeof ACTIONS)[number] | 'songs';
export type SongsMode = 'now' | 'next' | 'end';

interface State { queue: unknown[]; index: number; position: number; duration: number; playing: boolean; volume: number; at: number; live?: string; liveCover?: string }
interface Command {
  id: number;
  action: Action;
  value?: number;
  queue?: unknown[];
  index?: number;
  position?: number;
  play?: boolean;
  songs?: IndexedSong[];
  server?: string;
  mode?: SongsMode;
  from: string;
  at: number;
}

/** A player as Home Assistant and assistants see it (`players`). */
export type Player = ReturnType<RemoteControl['players']>[number];

/** Remote control for code on the Hub (routes/mcp.ts): a person's players, and commands to them. */
export interface RemoteControl {
  players(userId: number): {
    id: number; name: string; platform: string; state: 'playing' | 'paused' | 'idle'; title?: string; artist?: string; album?: string;
    kind?: string; cover?: string; live?: string; position: number; duration: number; volume: number; queued: number;
  }[];
  /** Send one of this person's players (by id or name, any case) a command. Throws 404 when it isn't online. */
  send(userId: number, player: number | string, from: string, cmd: Omit<Command, 'id' | 'from' | 'at'>): { name: string };
}
interface Live {
  userId: number;
  deviceId: number;
  name: string;
  platform: string;
  seen: number;
  state?: State;
  commands: Command[];
  wake?: () => void;
}

const num = (v: unknown, min: number, max: number, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};

function readQueue(v: unknown): unknown[] {
  if (!Array.isArray(v)) throw new HttpError(400, 'queue must be a list of songs');
  if (v.length > MAX_QUEUE) return v.slice(0, MAX_QUEUE);
  return v.filter((t) => t && typeof t === 'object' && JSON.stringify(t).length <= 16 * 1024);
}

export function remoteRoutes(app: FastifyInstance, ctx: Ctx): RemoteControl {
  const { db, config } = ctx;
  const live = new Map<number, Live>(); // by device
  let nextId = 1;
  // let waiting devices go when the Hub shuts down, instead of holding it open
  app.addHook('preClose', async () => {
    for (const d of live.values()) d.wake?.();
  });

  const touch = (req: Parameters<typeof signedIn>[0]) => {
    const { user, device } = signedIn(req);
    if (controller(device.platform)) throw new HttpError(403, 'Home Assistant, assistants and the Car Thing use /api/ha');
    let d = live.get(device.id);
    if (!d) live.set(device.id, (d = { userId: user.id, deviceId: device.id, name: device.name, platform: device.platform, seen: 0, commands: [] }));
    d.seen = Date.now();
    return d;
  };
  const online = (d: Live) => !!d.wake || Date.now() - d.seen < ONLINE_MS;
  const sweep = () => {
    for (const [id, d] of live) if (!d.wake && Date.now() - d.seen > 10 * 60_000) live.delete(id);
  };

  app.put('/api/me/remote/state', { bodyLimit: 4 * 1024 * 1024 }, async (req) => {
    const d = touch(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const queue = readQueue(b.queue ?? []);
    d.state = {
      queue,
      index: Math.round(num(b.index, -1, queue.length - 1, -1)),
      position: num(b.position, 0, 24 * 3600),
      duration: num(b.duration, 0, 24 * 3600),
      playing: b.playing === true && queue.length > 0,
      volume: num(b.volume, 0, 1, 1),
      at: Date.now(),
      // radio: the song the station says it's playing, and its cover when the station sends one
      live: typeof b.live === 'string' && b.live.trim() ? b.live.trim().slice(0, 300) : undefined,
      liveCover: webUrl(b.liveCover),
    };
    return { ok: true };
  });

  /** Wait for commands for this device (up to `timeout` ms, 25 s at most). Being here is what makes a device show up. */
  app.get<{ Querystring: { timeout?: string } }>('/api/me/remote/wait', async (req) => {
    const d = touch(req);
    if (!d.commands.length) {
      d.wake?.(); // a newer wait from the same device replaces the old one
      await new Promise<void>((done) => {
        const timer = setTimeout(finish, num(req.query.timeout, 0, MAX_WAIT_MS, MAX_WAIT_MS));
        req.raw.once('close', finish);
        function finish() {
          clearTimeout(timer);
          req.raw.off('close', finish);
          if (d.wake === finish) d.wake = undefined;
          done();
        }
        d.wake = finish;
      });
      d.seen = Date.now();
    }
    const commands = d.commands;
    d.commands = [];
    return { commands };
  });

  /** This device stops showing up (the person turned remote control off on it). */
  app.delete('/api/me/remote', async (req) => {
    const { device } = signedIn(req);
    const d = live.get(device.id);
    live.delete(device.id);
    d?.wake?.();
    return { ok: true };
  });

  /** This person's devices that are online, with what each is playing (`position` is worked out to now). */
  app.get('/api/me/remote/devices', async (req) => {
    const me = touch(req);
    sweep();
    const devices = [...live.values()]
      .filter((d) => d.userId === me.userId && online(d))
      .map((d) => {
        const s = d.state;
        const position = s ? Math.min(s.position + (s.playing ? (Date.now() - s.at) / 1000 : 0), s.duration || Infinity) : 0;
        return {
          id: d.deviceId,
          name: d.name,
          platform: d.platform,
          current: d.deviceId === me.deviceId,
          listening: !!d.wake,
          state: s ? { ...s, position } : null,
        };
      })
      .sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name));
    return { devices };
  });

  /** A song by name only, for Home Assistant: links to songs carry the player's server login. */
  const named = (t: unknown) => {
    const x = (t ?? {}) as Record<string, unknown>;
    const s = (k: string) => (typeof x[k] === 'string' ? (x[k] as string).slice(0, 300) : undefined);
    return { title: s('title'), artist: s('artist'), album: s('album'), kind: s('kind'), cover: webUrl(x.coverUrl) };
  };

  /** Turns Home Assistant on for this person: a token of its own (shown once), revoked from the devices list. */
  app.post('/api/me/homeassistant', async (req) => {
    const { user } = signedIn(req);
    if (user.role === 'kid') throw new HttpError(403, 'Kid profiles can’t connect Home Assistant');
    const { device, token } = createDevice(db, user.id, 'Home Assistant', HA_PLATFORM);
    audit(db, { actorId: user.id, action: 'homeassistant.connected', target: String(device.id), ip: clientIp(req) });
    return { token, url: config.publicUrl, deviceId: device.id };
  });

  /** This person's players, flat for Home Assistant templates. `state`: playing, paused or idle. */
  const haPlayers = (userId: number) => {
    sweep();
    return [...live.values()]
      .filter((d) => d.userId === userId && online(d) && !controller(d.platform))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((d) => {
        const s = d.state;
        const t = s && s.index >= 0 ? s.queue[s.index] : undefined;
        const position = s ? Math.min(s.position + (s.playing ? (Date.now() - s.at) / 1000 : 0), s.duration || Infinity) : 0;
        return {
          id: d.deviceId,
          name: d.name,
          platform: d.platform,
          state: (!t ? 'idle' : s?.playing ? 'playing' : 'paused') as 'idle' | 'playing' | 'paused',
          ...named(t),
          // radio: what the station is playing now (its title stays the station's name)
          ...(s?.live ? { live: s.live } : {}),
          ...(s?.liveCover ? { cover: s.liveCover } : {}),
          position: Math.round(position),
          duration: Math.round(s?.duration ?? 0),
          volume: s?.volume ?? 1,
          queued: s ? Math.max(0, s.queue.length - s.index - 1) : 0,
        };
      });
  };

  app.get('/api/ha/players', async (req) => {
    const players = haPlayers(signedIn(req).user.id);
    return { players, playing: players.filter((p) => p.state === 'playing').length };
  });

  /** One player by name (any case), for one Home Assistant sensor; `{ state: 'off', name }` while it isn't open. */
  app.get<{ Querystring: { name?: string } }>('/api/ha/player', async (req) => {
    const name = String(req.query.name ?? '').trim().toLowerCase();
    const p = haPlayers(signedIn(req).user.id).find((x) => x.name.toLowerCase() === name);
    return p ?? { state: 'off', name: req.query.name ?? '' };
  });

  /** The picture of the library song a player is on (playerCover.ts); `cover` in the lists above has every other kind. */
  app.get<{ Params: { id: string } }>('/api/ha/players/:id/cover', async (req, reply) => {
    const { user } = signedIn(req);
    const target = live.get(Number(req.params.id));
    if (!target || target.userId !== user.id || !online(target) || controller(target.platform)) throw new HttpError(404, "That player isn't online");
    const s = target.state;
    const song = s && s.index >= 0 ? (s.queue[s.index] as CoverSong) : undefined;
    const art = song && (await songCover(ctx, song));
    if (!art) throw new HttpError(404, 'No cover for this song');
    return reply.header('content-type', art.type).header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(art.body);
  });

  /** Home Assistant sends a player a command: `{ action: toggle/play/pause/next/prev/seek/volume, value? }`. */
  app.post<{ Params: { id: string } }>('/api/ha/players/:id', async (req) => {
    const { user, device } = signedIn(req);
    const target = live.get(Number(req.params.id));
    if (!target || target.userId !== user.id || !online(target) || controller(target.platform)) throw new HttpError(404, "That player isn't online");
    const b = (req.body ?? {}) as Record<string, unknown>;
    const action = b.action as (typeof HA_ACTIONS)[number];
    if (!(HA_ACTIONS as readonly string[]).includes(action)) throw new HttpError(400, `action must be one of ${HA_ACTIONS.join(', ')}`);
    const cmd: Command = { id: nextId++, action, from: device.name, at: Date.now() };
    if (action === 'seek') cmd.value = num(b.value, 0, 24 * 3600);
    // Home Assistant's volume is 0–1; 0–100 is taken as a percentage
    if (action === 'volume') cmd.value = Number(b.value) > 1 ? num(Number(b.value) / 100, 0, 1, 1) : num(b.value, 0, 1, 1);
    target.commands = [...target.commands, cmd].slice(-50);
    target.wake?.();
    return { ok: true };
  });

  /**
   * Home Assistant (or another remote like a macro pad) moves playback from one player to another:
   * `{ to: <player id or name> }`. The other player loads this one's queue at the same song and spot and plays;
   * this one pauses. Same as "play this queue from here" in the Devices panel.
   */
  app.post<{ Params: { id: string } }>('/api/ha/players/:id/handoff', async (req) => {
    const { user, device } = signedIn(req);
    if (!controller(device.platform)) throw new HttpError(403, 'Devices hand off with /api/me/remote/command');
    const mine = (d: Live | undefined) => !!d && d.userId === user.id && online(d) && !controller(d.platform);
    const from = live.get(Number(req.params.id));
    if (!mine(from)) throw new HttpError(404, "That player isn't online");
    const want = (req.body ?? {}) as Record<string, unknown>;
    const name = String(want.to ?? '').trim().toLowerCase();
    const to = live.get(Number(want.to)) ?? [...live.values()].find((d) => mine(d) && d.name.toLowerCase() === name);
    if (!mine(to)) throw new HttpError(404, "The player to hand off to isn't online");
    if (to!.deviceId === from!.deviceId) throw new HttpError(400, 'That’s the same player');
    const s = from!.state;
    if (!s || s.index < 0 || !s.queue.length) throw new HttpError(409, 'Nothing is playing there to hand off');
    const position = Math.min(s.position + (s.playing ? (Date.now() - s.at) / 1000 : 0), s.duration || Infinity);
    const at = Date.now();
    to!.commands = [...to!.commands, { id: nextId++, action: 'load' as const, queue: s.queue, index: s.index, position, play: true, from: device.name, at }].slice(-50);
    from!.commands = [...from!.commands, { id: nextId++, action: 'pause' as const, from: device.name, at }].slice(-50);
    to!.wake?.();
    from!.wake?.();
    return { ok: true, from: from!.name, to: to!.name };
  });

  app.post('/api/me/remote/command', { bodyLimit: 4 * 1024 * 1024 }, async (req) => {
    const me = touch(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const target = live.get(Number(b.deviceId));
    if (!target || target.userId !== me.userId || !online(target)) throw new HttpError(404, "That device isn't online");
    if (target.deviceId === me.deviceId) throw new HttpError(400, 'That’s this device');
    const action = b.action as Action;
    if (!(ACTIONS as readonly string[]).includes(action)) throw new HttpError(400, `action must be one of ${ACTIONS.join(', ')}`);
    const cmd: Command = { id: nextId++, action, from: me.name, at: Date.now() };
    if (action === 'seek') cmd.value = num(b.value, 0, 24 * 3600);
    if (action === 'volume') cmd.value = num(b.value, 0, 1, 1);
    if (action === 'jump') cmd.index = Math.round(num(b.index, 0, MAX_QUEUE));
    if (action === 'load') {
      cmd.queue = readQueue(b.queue);
      if (!cmd.queue.length) throw new HttpError(400, 'Nothing to play');
      cmd.index = Math.round(num(b.index, 0, cmd.queue.length - 1));
      cmd.position = num(b.position, 0, 24 * 3600);
      cmd.play = b.play !== false;
    }
    target.commands = [...target.commands, cmd].slice(-50);
    target.wake?.();
    return { ok: true, id: cmd.id };
  });

  return {
    players: haPlayers,
    send(userId, player, from, c) {
      const mine = (d: Live | undefined) => !!d && d.userId === userId && online(d) && !controller(d.platform);
      const name = String(player).trim().toLowerCase();
      const target = live.get(Number(player)) ?? [...live.values()].find((d) => mine(d) && d.name.toLowerCase() === name);
      if (!mine(target)) throw new HttpError(404, "That player isn't online");
      target!.commands = [...target!.commands, { ...c, id: nextId++, from, at: Date.now() }].slice(-50);
      target!.wake?.();
      return { name: target!.name };
    },
  };
}
