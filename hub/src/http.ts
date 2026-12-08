import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Device } from './devices.ts';
import type { Permission } from './roles.ts';
import type { User } from './users.ts';

export interface Auth {
  user: User;
  device: Device;
  permissions: Permission[];
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: Auth | null;
  }
}

/** Throw from a handler to answer `{ error }` with this status. */
export class HttpError extends Error {
  statusCode: number;
  /** More fields for the JSON answer, next to `error`. */
  extra?: Record<string, unknown>;
  constructor(statusCode: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.statusCode = statusCode;
    this.extra = extra;
  }
}

/** The signed-in caller, or 401. */
export function signedIn(req: FastifyRequest): Auth {
  if (!req.auth) throw new HttpError(401, 'Sign in to the Hub first');
  return req.auth;
}

/** The signed-in caller if they hold `perm`, else 401/403. This is the admin-only check: UI hiding is not. */
export function need(req: FastifyRequest, perm: Permission): Auth {
  const auth = signedIn(req);
  if (!auth.permissions.includes(perm)) throw new HttpError(403, 'You do not have permission to do that');
  return auth;
}

/** Remote address without the IPv4-mapped prefix. */
export const clientIp = (req: FastifyRequest) => (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');

/** Small in-memory limiter for sign-in endpoints. Good enough for one Hub process. */
export class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  private max: number;
  private windowMs: number;
  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  /** Count a hit for `key`; throws 429 once the window's budget is spent. */
  hit(key: string) {
    const now = Date.now();
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k);
    const h = this.hits.get(key);
    if (!h || h.reset < now) this.hits.set(key, { n: 1, reset: now + this.windowMs });
    else if (++h.n > this.max) throw new HttpError(429, 'Too many attempts. Wait a minute and try again');
  }

  clear(key: string) {
    this.hits.delete(key);
  }
}

/**
 * Query parameters that carry a login: Subsonic's `p` / `t` + `s` (a token and salt can be replayed), the relay key
 * `k` covers and audio carry (routes/absRelay.ts), `apiKey`, one-time links and codes, OIDC's `code` and `state`.
 */
const SECRET_PARAMS = new Set(['p', 't', 's', 'k', 'token', 'apikey', 'jwt', 'link', 'code', 'state', 'otp', 'password', 'devicecode', 'familytoken']);

/** A request URL for the log, with every login in its query string replaced by `[redacted]`. */
export function redactUrl(url: string): string {
  const q = url.indexOf('?');
  if (q < 0) return url;
  const parts = url.slice(q + 1).split('&').map((kv) => {
    const i = kv.indexOf('=');
    const name = i < 0 ? kv : kv.slice(0, i);
    let key = name;
    try {
      key = decodeURIComponent(name.replace(/\+/g, ' '));
    } catch {
      /* keep it as sent */
    }
    return i >= 0 && SECRET_PARAMS.has(key.toLowerCase()) ? `${name}=[redacted]` : kv;
  });
  return `${url.slice(0, q)}?${parts.join('&')}`;
}

/**
 * Guessing a 4-to-8-digit PIN (kid unlock, profile switching, the family picker). Counted per PIN owner, never per
 * IP or device, because a kid can get new device tokens (re-pick on a family device) and change IP at will. Ten tries
 * an hour and 25 a day leave a 4-digit PIN at well over a year of guessing, where 10 a minute took one night.
 */
export class PinGuard {
  private hour = new RateLimiter(10, 60 * 60_000);
  private day = new RateLimiter(25, 24 * 60 * 60_000);
  /** Count a try at `key`'s PIN; 429 once spent. */
  hit(key: string) {
    this.hour.hit(key);
    this.day.hit(key);
  }
  /** The right PIN: start counting again. */
  clear(key: string) {
    this.hour.clear(key);
    this.day.clear(key);
  }
}

export const html = (reply: FastifyReply, body: string, status = 200) =>
  reply
    .code(status)
    .header('content-type', 'text/html; charset=utf-8')
    .header('cache-control', 'no-store')
    .header('x-frame-options', 'DENY')
    .header('referrer-policy', 'no-referrer')
    .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'")
    .send(body);

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Read a string field from a JSON or form body, trimmed and length-capped. */
export function str(body: unknown, key: string, max = 200): string {
  const v = (body as Record<string, unknown> | null | undefined)?.[key];
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
