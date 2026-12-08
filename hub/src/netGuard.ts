import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { HttpError } from './http.ts';

/**
 * Addresses only the Hub's own network has: loopback, private ranges, link-local, carrier NAT, unique-local IPv6 and
 * the like. A signed-in person who isn't an admin can't make the Hub connect to these (the radio title lookup,
 * yt-dlp links), so the Hub can't be used to look around the home network behind it (router, NAS, Docker API).
 */
const LOCAL = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) LOCAL.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) LOCAL.addSubnet(net, bits, 'ipv6');

/** Is this IP address one only the local network has? IPv4 written inside IPv6 (`::ffff:10.0.0.1`) counts as IPv4. */
export function isLocalAddress(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (mapped) return isLocalAddress(mapped);
  const v = isIP(ip);
  if (!v) return true; // not an address at all: refuse
  return LOCAL.check(ip, v === 4 ? 'ipv4' : 'ipv6');
}

export type Resolve = (host: string) => Promise<string[]>;
const resolveAll: Resolve = async (host) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

export class LocalAddressError extends Error {}

/**
 * The address to connect to for `host`, after checking that none of its addresses is a local one. Connect to the
 * address returned, not the name again, so a name that changes its answer in between can't slip through.
 */
export async function publicAddress(host: string, resolve: Resolve = resolveAll): Promise<string> {
  const bare = host.replace(/^\[|\]$/g, '');
  const ips = isIP(bare) ? [bare] : await resolve(bare).catch(() => [] as string[]);
  if (!ips.length) throw new LocalAddressError(`Couldn't find ${bare}`);
  if (ips.some(isLocalAddress)) throw new LocalAddressError('Only an admin can use addresses on the Hub’s own network');
  return ips[0];
}

/** For a link handed to another program (yt-dlp): refuse it if its host is on the local network. */
export async function refuseLocalLink(link: string, resolve: Resolve = resolveAll): Promise<void> {
  let host: string;
  try {
    host = new URL(link).hostname;
  } catch {
    return; // not a link: a search, which yt-dlp sends to YouTube
  }
  try {
    await publicAddress(host, resolve);
  } catch (e) {
    throw new HttpError(403, (e as Error).message);
  }
}
