import type { Auth } from './http.ts';
import { hmac, seal, unseal } from './crypto.ts';
import type { Db } from './db.ts';
import { tx } from './db.ts';
import { HttpError } from './http.ts';

/**
 * Server logins the Hub keeps for the household: Plex, Audiobookshelf, SUB/WAVE, deemix and yt-dlp, and
 * each person's own Navidrome login (made with the Navidrome admin login, which stays on the Hub). Secrets are sealed at rest and handed to a device
 * only when its user may use them (servicesFor); admin and download logins never leave the Hub, which
 * makes those calls itself (routes/proxy.ts). The admin view never includes a secret, only which
 * fields are set. See docs/HUB.md "Server logins".
 */

interface KindSpec {
  /** Secret fields, sealed at rest. */
  secrets: readonly string[];
  /** Secret fields a person can have their own value for (their own Plex token, their own ABS key). */
  own: readonly string[];
  /** Settings that aren't secret. */
  config: readonly string[];
  /** Secret fields the Hub uses itself and never hands to a device (routes/proxy.ts). */
  hubOnly?: readonly string[];
  /** Download tools: one per Hub, run by the Hub for people allowed to download (admins, Autodownload). */
  download?: boolean;
}

export const KINDS = {
  plex: { secrets: ['token'], own: ['token'], config: [] },
  audiobookshelf: { secrets: ['token'], own: ['token'], config: [] },
  subwave: { secrets: ['username', 'password', 'token'], own: [], config: ['streamUrl', 'apiUrl', 'nowPlayingUrl'], hubOnly: ['username', 'password'] },
  deemix: { secrets: ['arl'], own: [], config: ['bitrate'], hubOnly: ['arl'], download: true },
  // Each person gets their own Navidrome login (made by the Hub with the admin login, or entered by an
  // admin); the admin login only creates accounts and starts scans, and never leaves the Hub.
  // `relay: 'everyone'` sends everyone's Navidrome through the Hub; kids always go through it (routes/relay.ts).
  navidrome: { secrets: ['adminUsername', 'adminPassword', 'username', 'password'], own: ['username', 'password'], config: ['relay'], hubOnly: ['adminUsername', 'adminPassword'] },
  // runs inside the Hub container and saves into its music folder, so there's no share login
  ytdlp: { secrets: [], own: [], config: ['folder', 'format'], download: true },
  // Soulseek through slskd's API (slskd.ts); it saves into its own downloads folder, inside the library
  slskd: { secrets: ['apiKey'], own: [], config: [], hubOnly: ['apiKey'], download: true },
} satisfies Record<string, KindSpec>;
export type ServiceKind = keyof typeof KINDS;
const spec = (k: ServiceKind): KindSpec => KINDS[k];
export const isKind = (v: unknown): v is ServiceKind => typeof v === 'string' && Object.hasOwn(KINDS, v);

export const ACCESS = ['everyone', 'admins', 'chosen'] as const;
export type Access = (typeof ACCESS)[number];

type Fields = Record<string, string>;
type Config = Record<string, string | number>;

interface Row {
  id: number;
  kind: ServiceKind;
  name: string;
  url: string;
  access: Access;
  config: string;
  secrets: string | null;
  position: number;
}

/** What an admin sees: never a secret value, only which ones are set. */
export interface AdminService {
  id: number;
  kind: ServiceKind;
  name: string;
  url: string;
  access: Access;
  config: Config;
  secretsSet: string[];
  /** The secret key changed since these were saved, so they can't be read. Re-enter them. */
  unreadable: boolean;
  /** `allowed: false`: switched off for this person (setServiceAccess), whatever the access says. */
  users: { userId: number; secretsSet: string[]; unreadable: boolean; allowed: boolean }[];
  /** Only these families get it (families.ts); empty = every family. Admins always do. */
  families: number[];
}

/** What a device gets for its user. */
export interface DeviceService {
  id: number;
  kind: ServiceKind;
  name: string;
  url: string;
  config: Config;
  secrets: Fields;
  /** This person has their own login rather than the shared one. */
  ownLogin: boolean;
  /** SUB/WAVE: admin controls work through the Hub for this person (the login itself stays on the Hub). */
  hubAdmin?: boolean;
  /**
   * Navidrome through the Hub: the device gets a login for the Hub's relay at `/nd/<id>` (url is left
   * empty, the device knows the Hub's address) and the person's real Navidrome login stays on the Hub.
   */
  relay?: boolean;
  /**
   * Navidrome is off for this household (`navidromeOff`): the Hub itself is the music server behind this login, so
   * the app labels it as the Hub rather than Navidrome. Missing (not false) when Navidrome is on.
   */
  hubServed?: boolean;
  /**
   * Audiobookshelf: this device's key for the Hub's relay at `/api/abs/<id>/…` (routes/absRelay.ts), for covers and
   * audio, which a browser loads without headers. A browser page goes through the relay, since Audiobookshelf
   * usually refuses it (CORS), may be http under an https page, or may only be reachable from the Hub.
   */
  relayKey?: string;
}

const aadShared = (id: number) => `service:${id}`;
const aadUser = (id: number, userId: number) => `service:${id}:user:${userId}`;

function open(key: Buffer, sealed: string | null, aad: string): { fields: Fields; unreadable: boolean } {
  if (!sealed) return { fields: {}, unreadable: false };
  try {
    return { fields: JSON.parse(unseal(key, sealed, aad)) as Fields, unreadable: false };
  } catch {
    return { fields: {}, unreadable: true };
  }
}
const close = (key: Buffer, fields: Fields, aad: string) => (Object.keys(fields).length ? seal(key, JSON.stringify(fields), aad) : null);

const rows = (db: Db) => db.prepare('SELECT * FROM services ORDER BY position, id').all() as unknown as Row[];
const getRow = (db: Db, id: number) => db.prepare('SELECT * FROM services WHERE id = ?').get(id) as unknown as Row | undefined;
const familyIds = (db: Db, id: number) =>
  (db.prepare('SELECT family_id FROM service_families WHERE service_id = ? ORDER BY family_id').all(id) as { family_id: number }[]).map((r) => r.family_id);

/**
 * The families a person counts as part of for a server's family list: their own, or, for a kid who isn't in one,
 * their parents' (family.ts guardians). A kid an admin made and gave parents is then covered by the parents' family
 * without also being put in it by hand.
 */
const familiesOf = (db: Db, user: { id: number; role: string; familyId: number | null }): number[] => {
  if (user.familyId !== null) return [user.familyId];
  if (user.role !== 'kid') return [];
  return (db.prepare(`SELECT DISTINCT u.family_id FROM guardians g JOIN users u ON u.id = g.guardian_id
    WHERE g.kid_id = ? AND u.family_id IS NOT NULL AND u.role <> 'kid' AND u.disabled = 0`).all(user.id) as { family_id: number }[]).map((r) => r.family_id);
};

/** A server limited to some families is only for people in them (and admins, and kids whose parents are). */
const familyAllows = (db: Db, id: number, user: { id: number; role: string; familyId: number | null }) => {
  if (user.role === 'admin') return true;
  const ids = familyIds(db, id);
  return !ids.length || familiesOf(db, user).some((f) => ids.includes(f));
};

/** Which families get this server; an empty list means every family. */
export function setServiceFamilies(db: Db, key: Buffer, id: number, ids: unknown): AdminService {
  if (!getRow(db, id)) throw new HttpError(404, 'No such server');
  if (!Array.isArray(ids) || ids.length > 50) throw new HttpError(400, 'Send ids: the families’ ids, or none for every family');
  const list = [...new Set(ids.map(Number))];
  tx(db, () => {
    for (const f of list) if (!db.prepare('SELECT 1 FROM families WHERE id = ?').get(f)) throw new HttpError(400, 'No such family');
    db.prepare('DELETE FROM service_families WHERE service_id = ?').run(id);
    const add = db.prepare('INSERT INTO service_families (service_id, family_id) VALUES (?, ?)');
    for (const f of list) add.run(id, f);
  });
  return getService(db, key, id)!;
}

const userRows = (db: Db, id: number) => db.prepare('SELECT user_id, secrets, allowed FROM service_users WHERE service_id = ? ORDER BY user_id').all(id) as { user_id: number; secrets: string | null; allowed: number }[];

type Mine = { secrets: string | null; allowed: number } | undefined;
const mineOf = (db: Db, id: number, userId: number) =>
  db.prepare('SELECT secrets, allowed FROM service_users WHERE service_id = ? AND user_id = ?').get(id, userId) as Mine;

/**
 * May this person use this (non-download) server? Admins always may. Otherwise the server's access decides, and a
 * per-person switch that's off (`allowed = 0`) wins over it. Families are checked separately (familyAllows).
 */
const accessAllows = (r: { access: Access }, role: string, mine: Mine) =>
  role === 'admin' || (mine?.allowed !== 0 && (r.access === 'everyone' || (r.access === 'chosen' && !!mine)));

export function listServices(db: Db, key: Buffer): AdminService[] {
  return rows(db).map((r) => {
    const shared = open(key, r.secrets, aadShared(r.id));
    return {
      id: r.id,
      kind: r.kind,
      name: r.name,
      url: r.url,
      access: r.access,
      config: JSON.parse(r.config) as Config,
      secretsSet: Object.keys(shared.fields),
      unreadable: shared.unreadable,
      users: userRows(db, r.id).map((u) => {
        const own = open(key, u.secrets, aadUser(r.id, u.user_id));
        return { userId: u.user_id, secretsSet: Object.keys(own.fields), unreadable: own.unreadable, allowed: u.allowed !== 0 };
      }),
      families: familyIds(db, r.id),
    };
  });
}

export const getService = (db: Db, key: Buffer, id: number) => listServices(db, key).find((s) => s.id === id);

/** `{ field: value }` to set, `{ field: '' | null }` to clear; fields left out are kept. */
function patchFields(cur: Fields, patch: unknown, allowed: readonly string[], what: string): Fields {
  if (patch === undefined) return cur;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new HttpError(400, `${what} must be an object`);
  const out = { ...cur };
  for (const [k, v] of Object.entries(patch)) {
    if (!allowed.includes(k)) throw new HttpError(400, `${what}: ${k.slice(0, 40)} isn't a field here`);
    if (v === null || v === '') delete out[k];
    else if (typeof v === 'string' && v.length <= 4096) out[k] = v;
    else throw new HttpError(400, `${what}: ${k} must be text`);
  }
  return out;
}

function readConfig(kind: ServiceKind, cur: Config, patch: unknown): Config {
  if (patch === undefined) return cur;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new HttpError(400, 'config must be an object');
  const out = { ...cur };
  for (const [k, v] of Object.entries(patch)) {
    if (!spec(kind).config.includes(k)) throw new HttpError(400, `config: ${k.slice(0, 40)} isn't a setting here`);
    if (v === null || v === '') delete out[k];
    else if ((typeof v === 'string' && v.length <= 1024) || (typeof v === 'number' && Number.isFinite(v))) out[k] = v;
    else throw new HttpError(400, `config: ${k} must be text or a number`);
  }
  return out;
}

const readAccess = (v: unknown, def: Access): Access => {
  if (v === undefined) return def;
  if (!(ACCESS as readonly unknown[]).includes(v)) throw new HttpError(400, 'access must be everyone, admins or chosen');
  return v as Access;
};

function readUrl(v: unknown, kind: ServiceKind): string {
  const url = typeof v === 'string' ? v.trim().slice(0, 1024) : '';
  // yt-dlp runs on the device and only needs a folder; every other kind is a server
  if (kind !== 'ytdlp' && !/^https?:\/\/\S+$/i.test(url)) throw new HttpError(400, 'Server URL must start with http:// or https://');
  return url.replace(/\/+$/, '');
}

const readName = (v: unknown, kind: ServiceKind) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : kind);

export function createService(db: Db, key: Buffer, b: Record<string, unknown>): AdminService {
  if (!isKind(b.kind)) throw new HttpError(400, `Kind must be one of ${Object.keys(KINDS).join(', ')}`);
  const kind = b.kind;
  const name = readName(b.name, kind);
  const url = readUrl(b.url, kind);
  const access = spec(kind).download ? 'admins' : readAccess(b.access, 'everyone');
  const config = readConfig(kind, {}, b.config);
  const secrets = patchFields({}, b.secrets, spec(kind).secrets, 'secrets');
  const id = tx(db, () => {
    if (spec(kind).download && rows(db).some((r) => r.kind === kind)) throw new HttpError(409, `The Hub already has ${kind} set up. Edit that one instead`);
    const now = Date.now();
    const { p } = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM services').get() as { p: number };
    const r = db
      .prepare('INSERT INTO services (kind, name, url, access, config, secrets, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)')
      .run(kind, name, url, access, JSON.stringify(config), p, now, now);
    const id = Number(r.lastInsertRowid);
    db.prepare('UPDATE services SET secrets = ? WHERE id = ?').run(close(key, secrets, aadShared(id)), id);
    return id;
  });
  return getService(db, key, id)!;
}

/** Returns the service and the names of the fields that changed (for the audit log; never values). */
export function updateService(db: Db, key: Buffer, id: number, b: Record<string, unknown>): { service: AdminService; changed: string[] } {
  const changed: string[] = [];
  tx(db, () => {
    const r = getRow(db, id);
    if (!r) throw new HttpError(404, 'No such server');
    const name = b.name === undefined ? r.name : readName(b.name, r.kind);
    const url = b.url === undefined ? r.url : readUrl(b.url, r.kind);
    const access = spec(r.kind).download ? 'admins' : readAccess(b.access, r.access);
    const config = readConfig(r.kind, JSON.parse(r.config) as Config, b.config);
    const cur = open(key, r.secrets, aadShared(id));
    // fields that can't be read any more are dropped rather than kept as junk
    const secrets = patchFields(cur.fields, b.secrets, spec(r.kind).secrets, 'secrets');
    if (name !== r.name) changed.push('name');
    if (url !== r.url) changed.push('url');
    if (access !== r.access) changed.push('access');
    if (JSON.stringify(config) !== r.config) changed.push('config');
    for (const k of spec(r.kind).secrets) if (cur.fields[k] !== secrets[k]) changed.push(k);
    db.prepare('UPDATE services SET name = ?, url = ?, access = ?, config = ?, secrets = ?, updated_at = ? WHERE id = ?').run(
      name, url, access, JSON.stringify(config), close(key, secrets, aadShared(id)), Date.now(), id,
    );
  });
  return { service: getService(db, key, id)!, changed };
}

export function deleteService(db: Db, id: number): Row {
  const r = getRow(db, id);
  if (!r) throw new HttpError(404, 'No such server');
  db.prepare('DELETE FROM services WHERE id = ?').run(id);
  return r;
}

/**
 * Give someone access (for 'chosen'), and/or their own login. `secrets` follows patchFields. Without `secrets` it's
 * "let them use it", which also turns their switch back on; setting a login leaves the switch as it is.
 */
export function setServiceUser(db: Db, key: Buffer, id: number, userId: number, secretsPatch: unknown): AdminService {
  tx(db, () => {
    const r = getRow(db, id);
    if (!r) throw new HttpError(404, 'No such server');
    const cur = db.prepare('SELECT secrets FROM service_users WHERE service_id = ? AND user_id = ?').get(id, userId) as { secrets: string | null } | undefined;
    const own = patchFields(open(key, cur?.secrets ?? null, aadUser(id, userId)).fields, secretsPatch, spec(r.kind).own, 'secrets');
    db.prepare(
      `INSERT INTO service_users (service_id, user_id, secrets) VALUES (?, ?, ?)
       ON CONFLICT (service_id, user_id) DO UPDATE SET secrets = excluded.secrets${secretsPatch === undefined ? ', allowed = 1' : ''}`,
    ).run(id, userId, close(key, own, aadUser(id, userId)));
  });
  return getService(db, key, id)!;
}

export function removeServiceUser(db: Db, key: Buffer, id: number, userId: number): AdminService {
  if (!getRow(db, id)) throw new HttpError(404, 'No such server');
  db.prepare('DELETE FROM service_users WHERE service_id = ? AND user_id = ?').run(id, userId);
  return getService(db, key, id)!;
}

/**
 * The per-person switch (Settings → Hub admin → Users → a person → Services, and a server's "Who can use it"). On: an
 * admins-only server becomes "People I choose" so this person can be added (admins keep it either way); a server for
 * everyone needs nothing more. Off: kept as a row with `allowed = 0`, so the person's own login (their Navidrome
 * account, their own Plex token) survives and turning it back on gives them the same one. Admins can't be switched off.
 */
export function setServiceAccess(db: Db, key: Buffer, id: number, user: { id: number; role: string }, on: boolean): AdminService {
  tx(db, () => {
    const r = getRow(db, id);
    if (!r) throw new HttpError(404, 'No such server');
    if (spec(r.kind).download) throw new HttpError(400, 'Who may download is set by Autodownload, not per server');
    if (user.role === 'admin') {
      if (!on) throw new HttpError(400, 'Admins can always use every server');
      return;
    }
    if (on && r.access === 'admins') db.prepare("UPDATE services SET access = 'chosen', updated_at = ? WHERE id = ?").run(Date.now(), id);
    db.prepare(
      `INSERT INTO service_users (service_id, user_id, secrets, allowed) VALUES (?, ?, NULL, ?)
       ON CONFLICT (service_id, user_id) DO UPDATE SET allowed = excluded.allowed`,
    ).run(id, user.id, on ? 1 : 0);
  });
  return getService(db, key, id)!;
}

/** One server as a person's switch shows it (GET /api/admin/users/:id/services). */
export interface PersonService {
  id: number;
  kind: ServiceKind;
  name: string;
  access: Access;
  /** They can use it now. */
  on: boolean;
  /** An admin: always on. */
  locked: boolean;
  /** The server is limited to families this person isn't in, so the switch alone doesn't give it to them. */
  otherFamilies: boolean;
  /** Navidrome: they have their own Navidrome login (without one, the switch on still gives them no music). */
  ownLogin: boolean;
  /** Navidrome is on and they have no account on it yet. */
  needsAccount: boolean;
}

export function servicesForPerson(db: Db, user: { id: number; role: string; familyId: number | null }): PersonService[] {
  const off = navidromeOff(db);
  return rows(db).filter((r) => !spec(r.kind).download).map((r) => {
    const mine = mineOf(db, r.id, user.id);
    const own = !!mine?.secrets;
    return {
      id: r.id,
      kind: r.kind,
      name: r.name,
      access: r.access,
      on: accessAllows(r, user.role, mine),
      locked: user.role === 'admin',
      otherFamilies: !familyAllows(db, r.id, user),
      ownLogin: own,
      needsAccount: r.kind === 'navidrome' && !off && !own,
    };
  });
}

/**
 * The servers this person's devices may use, with the logins filled in. This is the only place a secret
 * leaves the Hub, so every rule about who gets what lives here.
 */
export function servicesFor(db: Db, key: Buffer, { user, device, permissions }: Auth): DeviceService[] {
  const out: DeviceService[] = [];
  for (const r of rows(db)) {
    const s = spec(r.kind);
    const mine = mineOf(db, r.id, user.id);
    const allowed = s.download ? permissions.includes('downloads.run') : accessAllows(r, user.role, mine);
    if (!allowed || !familyAllows(db, r.id, user)) continue;
    const own = open(key, mine?.secrets ?? null, aadUser(r.id, user.id)).fields;
    const off = r.kind === 'navidrome' && navidromeOff(db);
    // Navidrome is per person: no own login yet, nothing to hand over (unless the Hub answers everything itself)
    if (r.kind === 'navidrome' && !off && !(own.username && own.password)) continue;
    const config = JSON.parse(r.config) as Config;
    if (r.kind === 'navidrome' && (off || relayed(user.role, config))) {
      out.push({ id: r.id, kind: r.kind, name: r.name, url: '', config, secrets: { username: relayUsername(user.username, device.id), password: relayPassword(key, device.id) }, ownLogin: true, relay: true, ...(off && { hubServed: true }) });
      continue;
    }
    const secrets = { ...open(key, r.secrets, aadShared(r.id)).fields, ...own };
    const hubAdmin = r.kind === 'subwave' ? permissions.includes('subwave.control') && !!secrets.username && !!secrets.password : undefined;
    for (const f of s.hubOnly ?? []) delete secrets[f];
    const relayKey = r.kind === 'audiobookshelf' ? absRelayKey(key, device.id) : undefined;
    out.push({ id: r.id, kind: r.kind, name: r.name, url: r.url, config, secrets, ownLogin: Object.keys(own).length > 0, ...(hubAdmin !== undefined && { hubAdmin }), ...(relayKey && { relayKey }) });
  }
  return out;
}

/** A server with its shared login, for the Hub's own calls to it. */
export function serviceForHub(db: Db, key: Buffer, id: number): { id: number; kind: ServiceKind; name: string; url: string; config: Config; secrets: Fields; updatedAt: number } | undefined {
  const r = db.prepare('SELECT * FROM services WHERE id = ?').get(id) as unknown as (Row & { updated_at: number }) | undefined;
  if (!r) return undefined;
  return { id: r.id, kind: r.kind, name: r.name, url: r.url, config: JSON.parse(r.config) as Config, secrets: open(key, r.secrets, aadShared(r.id)).fields, updatedAt: r.updated_at };
}

export const serviceIdOfKind = (db: Db, kind: ServiceKind) =>
  (db.prepare('SELECT id FROM services WHERE kind = ? ORDER BY id LIMIT 1').get(kind) as { id: number } | undefined)?.id;

// ---- Navidrome relay (routes/relay.ts) ----

/**
 * Navidrome is off for this household (catalog.ts `standalone`, docs/HUB.md "Without Navidrome"): every device goes
 * through the Hub, which answers everything itself, so nobody needs a Navidrome login any more.
 */
export const navidromeOff = (db: Db) =>
  (db.prepare("SELECT value FROM hub_settings WHERE key = 'catalog.standalone'").get() as { value: string } | undefined)?.value === 'true';

/**
 * The Hub is the music server out of the box (docs/HUB.md "Your music server"). On a Hub with a music folder that has
 * no Navidrome and hasn't chosen either way (`catalog.standalone` never set), add the library row devices sign in to
 * (kind `navidrome`, because devices talk Subsonic to it, named "Hub", at the Hub's own address) and turn Navidrome
 * off, so the Hub scans the folder, gives every song its own id and answers everything itself. A Hub that was set up
 * with a Navidrome keeps it. Also puts the row back if it was removed while the Hub serves the music. Runs at start
 * (main.ts). Returns the row's id when it made one.
 */
export function ensureHubLibrary(db: Db, key: Buffer, { musicDir, publicUrl }: { musicDir: string; publicUrl: string }): number | undefined {
  if (!musicDir || serviceIdOfKind(db, 'navidrome') !== undefined) return undefined;
  const chosen = (db.prepare("SELECT value FROM hub_settings WHERE key = 'catalog.standalone'").get() as { value: string } | undefined)?.value;
  if (chosen === 'false') return undefined;
  const url = /^https?:\/\/\S+$/i.test(publicUrl) ? publicUrl : 'http://localhost:7780';
  const { id } = createService(db, key, { kind: 'navidrome', name: 'Hub', url, access: 'everyone' });
  const set = db.prepare('INSERT INTO hub_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
  set.run('catalog.standalone', 'true');
  set.run('catalog.hubLibrary', String(id));
  return id;
}

/** The library row ensureHubLibrary made: it is the Hub itself, so there's no Navidrome behind it to turn back on. */
export const hubLibraryId = (db: Db) => {
  const v = (db.prepare("SELECT value FROM hub_settings WHERE key = 'catalog.hubLibrary'").get() as { value: string } | undefined)?.value;
  return v ? Number(v) : undefined;
};

/** Kids always reach Navidrome through the Hub, so their login never sits on a device they hold. */
export const relayed = (role: string, config: Config) => role === 'kid' || config.relay === 'everyone';
/** The relay login is per device, so revoking a device ends its access straight away. */
export const relayUsername = (username: string, deviceId: number) => `${username}~${deviceId}`;
export const relayPassword = (key: Buffer, deviceId: number) => hmac(key, `navidrome-relay:${deviceId}`).slice(0, 32);

/** Every person's own login on this Navidrome (for copying their hearts and playlists before it goes off). */
export function navidromeLogins(db: Db, key: Buffer, id: number): { userId: number; url: string; username: string; password: string }[] {
  const r = getRow(db, id);
  if (!r || r.kind !== 'navidrome') return [];
  const rows = db.prepare('SELECT user_id, secrets FROM service_users WHERE service_id = ?').all(id) as { user_id: number; secrets: string | null }[];
  return rows.flatMap((x) => {
    const own = open(key, x.secrets, aadUser(id, x.user_id)).fields;
    return own.username && own.password ? [{ userId: x.user_id, url: r.url, username: own.username, password: own.password }] : [];
  });
}

/** The real Navidrome login the relay uses for this person, if they may still use this server. */
export function relayTarget(db: Db, key: Buffer, id: number, userId: number, role: string): { url: string; username: string; password: string } | undefined {
  const r = getRow(db, id);
  const off = navidromeOff(db);
  if (!r || r.kind !== 'navidrome' || !(off || relayed(role, JSON.parse(r.config) as Config))) return undefined;
  const mine = mineOf(db, id, userId);
  if (!accessAllows(r, role, mine)) return undefined;
  const familyId = (db.prepare('SELECT family_id FROM users WHERE id = ?').get(userId) as { family_id: number | null } | undefined)?.family_id ?? null;
  if (!familyAllows(db, id, { id: userId, role, familyId })) return undefined;
  const own = open(key, mine?.secrets ?? null, aadUser(id, userId)).fields;
  if (own.username && own.password) return { url: r.url, username: own.username, password: own.password };
  // without Navidrome the login isn't used; the Hub still checks who may use the library above
  return off ? { url: r.url, username: '', password: '' } : undefined;
}

// ---- Audiobookshelf relay (routes/absRelay.ts) ----

/** Per device, so revoking a device ends its access straight away. `<device id>.<signature>` */
export const absRelayKey = (key: Buffer, deviceId: number) => `${deviceId}.${hmac(key, `abs-relay:${deviceId}`)}`;

/** The Audiobookshelf address and API key the relay uses for this person, if they may use that server. */
export function absTarget(db: Db, key: Buffer, id: number, auth: Auth): { url: string; token: string } | undefined {
  const s = servicesFor(db, key, auth).find((x) => x.id === id && x.kind === 'audiobookshelf');
  return s?.url && s.secrets.token ? { url: s.url, token: s.secrets.token } : undefined;
}
