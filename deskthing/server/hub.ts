import type { Command, Player } from '../shared/types.ts';

/** The few Hub calls the Car Thing needs: pairing, the players, a command, a cover. */

export class HubError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export interface Pairing { deviceCode: string; userCode: string; verificationUrl: string; verificationUrlComplete: string; expiresIn: number; interval: number }
export type PairingAnswer = { status: 'pending' | 'expired' | 'denied' | 'family' } | { status: 'approved'; token: string };

const TIMEOUT_MS = 10_000;
const MAX_COVER = 4 * 1024 * 1024;

/** "192.168.1.10:7780" and "hub.example.com/" as people type them: http at home, https anywhere else. '' when it isn't an address. */
export function hubAddress(typed: string): string {
  const t = typed.trim().replace(/\/+$/, '');
  if (!t) return '';
  const home = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^./:]+(:\d+)?$|[^/:]+\.(local|lan|home)(:\d+)?$)/i.test(t);
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `${home ? 'http' : 'https'}://${t}`);
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

async function call(hub: string, path: string, init: RequestInit & { token?: string } = {}): Promise<Response> {
  const { token, ...rest } = init;
  try {
    return await fetch(`${hub}${path}`, {
      ...rest,
      headers: { ...(rest.body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new HubError(`Couldn't reach your Hub at ${hub}. Check that it's running, and its address in DeskThing's Wavelength settings`);
  }
}

async function read<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!body || typeof body !== 'object') {
    // no status on these: a proxy's own 401 page doesn't mean the Hub signed this device out
    throw new HubError(res.ok || res.status < 500 ? "That address answered with a web page, not a Wavelength Hub. Check it in DeskThing's Wavelength settings" : `Your Hub isn't answering (${res.status}). Check that it's running`);
  }
  if (!res.ok) throw new HubError(body.error || `The Hub answered ${res.status}. Try again in a minute`, res.status);
  return body;
}

export async function startPairing(hub: string): Promise<Pairing> {
  return read(await call(hub, '/auth/device', { method: 'POST', body: JSON.stringify({ deviceName: 'Car Thing', platform: 'deskthing' }) }));
}

export async function pollPairing(hub: string, deviceCode: string): Promise<PairingAnswer> {
  const res = await call(hub, '/auth/device/token', { method: 'POST', body: JSON.stringify({ deviceCode }) });
  if (res.status === 202) return { status: 'pending' };
  if (res.status === 410) return { status: 'expired' };
  if (res.status === 403) return { status: 'denied' };
  const b = await read<{ token?: string }>(res);
  // a family sign-in answers with profiles to pick from instead of a token
  return b.token ? { status: 'approved', token: b.token } : { status: 'family' };
}

export async function players(hub: string, token: string): Promise<Player[]> {
  const b = await read<{ players?: Player[] }>(await call(hub, '/api/ha/players', { token }));
  return Array.isArray(b.players) ? b.players : [];
}

export async function command(hub: string, token: string, id: number, c: Command): Promise<void> {
  await read(await call(hub, `/api/ha/players/${id}`, { method: 'POST', token, body: JSON.stringify(c) }));
}

/** The picture for what this player is on, as a data: link (the Car Thing has no network of its own). null: none. */
export async function cover(hub: string, token: string, p: Player): Promise<string | null> {
  const res = p.cover
    ? await fetch(p.cover, { signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null)
    : await call(hub, `/api/ha/players/${p.id}/cover`, { token });
  const type = res?.headers.get('content-type')?.split(';')[0].trim() ?? '';
  if (!res?.ok || !type.startsWith('image/') || Number(res.headers.get('content-length')) > MAX_COVER) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  return bytes.length <= MAX_COVER ? `data:${type};base64,${bytes.toString('base64')}` : null;
}
