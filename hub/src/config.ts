import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Everything the Hub reads from its environment. See docs/HUB.md for the full list. */
export interface Config {
  version: string;
  port: number;
  host: string;
  dataDir: string;
  /** Public base URL people open in a browser, e.g. https://hub.example.com. Used for the pairing link. */
  publicUrl: string;
  /** 32 random bytes. Signs pairing forms and (through a derived key) encrypts stored server logins. */
  secretKey: Buffer;
  /** Single sign-on as the container's environment sets it. Admins can change the rest in the app (sso.ts `ssoSettings`). */
  sso: SsoConfig;
  /** The SSO settings that came from environment variables: fixed, the app shows them but can't change them. */
  ssoEnv?: (keyof SsoConfig)[];
  /** The music library folder (mounted at /music in Docker). yt-dlp saves into it. Empty = not mounted. */
  musicDir: string;
  /** Where Navidrome sees the same music (its paths are mapped onto musicDir for the tag editor). */
  navidromeMusicDir: string;
  /** yt-dlp command; the Docker image ships it with ffmpeg. */
  ytdlpBin: string;
  /** The app's web build, served at / so Wavelength works in a browser. Empty or missing = not served. */
  webDir: string;
  /** fanart.tv API key: adds its artist pictures and album covers to the art picker. Empty = not used. */
  fanartKey: string;
  /** Last.fm API account (https://www.last.fm/api/account/create) for scrobbling; empty = Last.fm is off. */
  lastfmKey: string;
  lastfmSecret: string;
  /**
   * Docker control (routes/docker.ts): a Docker API reached through a socket proxy, e.g.
   * http://docker-socket-proxy:2375. Empty = off.
   */
  dockerUrl: string;
  /** Container names admins may see and start, stop or restart. Empty = none, even with dockerUrl set. */
  dockerContainers: string[];
  /** Where the nightly database copies go (autoBackup.ts): WAVELENGTH_BACKUP_DIR, else `backups` in the data folder. */
  backupDir?: string;
  /** backupDir came from WAVELENGTH_BACKUP_DIR (the app says so, and doesn't suggest setting it). */
  backupDirFromEnv?: boolean;
}

export interface SsoConfig {
  enabled: boolean;
  /** Proxy addresses allowed to send identity headers (exact IPs). */
  trustedProxies: string[];
  /** If set, the proxy must also send `X-Wavelength-Proxy-Secret` with this value. */
  proxySecret: string;
  /** Create a Wavelength user the first time an SSO user signs in. Off = the admin adds people first. */
  autoCreate: boolean;
  /** SSO usernames that are always admins. */
  admins: string[];
  /** tinyauth group whose members are admins. */
  adminGroup: string;
  /** What the sign-in button calls it ("Sign in with tinyauth"). */
  name?: string;
  /**
   * OpenID Connect sign-in (oidc.ts, docs/HUB.md "Sign in with OIDC"): the Hub is a client of tinyauth (or any
   * OIDC provider). Works next to, or instead of, the proxy headers above.
   */
  oidc?: boolean;
  /** The provider's issuer URL, e.g. https://auth.example.com. Discovery is `<issuer>/.well-known/openid-configuration`. */
  oidcIssuer?: string;
  oidcClientId?: string;
  /** Never sent to the app; saved sealed (crypto.ts seal) when an admin sets it in the app. */
  oidcClientSecret?: string;
  /** Space-separated. Default `openid profile email groups`. */
  oidcScopes?: string;
  /** The claim that names the person, matched like `Remote-User`. Default `preferred_username`. */
  oidcUsernameClaim?: string;
}

const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const bool = (v: string | undefined, def: boolean) => (v === undefined || v === '' ? def : /^(1|true|yes|on)$/i.test(v));

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = env.WAVELENGTH_DATA_DIR || './data';
  mkdirSync(dataDir, { recursive: true });
  const sso: SsoConfig = {
    enabled: bool(env.WAVELENGTH_SSO, false),
    trustedProxies: list(env.WAVELENGTH_TRUSTED_PROXIES),
    proxySecret: env.WAVELENGTH_PROXY_SECRET ?? '',
    autoCreate: bool(env.WAVELENGTH_SSO_AUTO_CREATE, false),
    admins: list(env.WAVELENGTH_ADMINS).map((s) => s.toLowerCase()),
    adminGroup: env.WAVELENGTH_ADMIN_GROUP ?? '',
    name: env.WAVELENGTH_SSO_NAME || 'tinyauth',
    oidc: bool(env.WAVELENGTH_OIDC, false),
    oidcIssuer: (env.WAVELENGTH_OIDC_ISSUER ?? '').trim().replace(/\/+$/, ''),
    oidcClientId: (env.WAVELENGTH_OIDC_CLIENT_ID ?? '').trim(),
    oidcClientSecret: secretFrom(env.WAVELENGTH_OIDC_CLIENT_SECRET, env.WAVELENGTH_OIDC_CLIENT_SECRET_FILE),
    oidcScopes: (env.WAVELENGTH_OIDC_SCOPES ?? '').trim(),
    oidcUsernameClaim: (env.WAVELENGTH_OIDC_USERNAME_CLAIM ?? '').trim(),
  };
  const fromEnv: Record<keyof SsoConfig, string> = {
    enabled: 'WAVELENGTH_SSO',
    trustedProxies: 'WAVELENGTH_TRUSTED_PROXIES',
    proxySecret: 'WAVELENGTH_PROXY_SECRET',
    autoCreate: 'WAVELENGTH_SSO_AUTO_CREATE',
    admins: 'WAVELENGTH_ADMINS',
    adminGroup: 'WAVELENGTH_ADMIN_GROUP',
    name: 'WAVELENGTH_SSO_NAME',
    oidc: 'WAVELENGTH_OIDC',
    oidcIssuer: 'WAVELENGTH_OIDC_ISSUER',
    oidcClientId: 'WAVELENGTH_OIDC_CLIENT_ID',
    oidcClientSecret: 'WAVELENGTH_OIDC_CLIENT_SECRET',
    oidcScopes: 'WAVELENGTH_OIDC_SCOPES',
    oidcUsernameClaim: 'WAVELENGTH_OIDC_USERNAME_CLAIM',
  };
  // Empty variables (the Unraid template's blanks) leave the setting to the app.
  const ssoEnv = (Object.keys(fromEnv) as (keyof SsoConfig)[]).filter((k) => (env[fromEnv[k]] ?? '') !== '' || (k === 'oidcClientSecret' && !!sso.oidcClientSecret));
  return {
    version: (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version,
    port: Number(env.PORT || 7780),
    host: env.HOST || '0.0.0.0',
    dataDir,
    publicUrl: (env.WAVELENGTH_PUBLIC_URL || `http://localhost:${env.PORT || 7780}`).replace(/\/+$/, ''),
    secretKey: loadSecretKey(env.WAVELENGTH_SECRET_KEY, dataDir),
    sso,
    ssoEnv,
    musicDir: (env.WAVELENGTH_MUSIC_DIR ?? '').replace(/\/+$/, ''),
    navidromeMusicDir: (env.WAVELENGTH_NAVIDROME_MUSIC_DIR || '/music').replace(/\/+$/, ''),
    ytdlpBin: env.WAVELENGTH_YTDLP || 'yt-dlp',
    // the image puts the web build next to src/
    fanartKey: (env.WAVELENGTH_FANART_KEY ?? '').trim(),
    lastfmKey: (env.WAVELENGTH_LASTFM_KEY ?? '').trim(),
    lastfmSecret: (env.WAVELENGTH_LASTFM_SECRET ?? '').trim(),
    dockerUrl: (env.WAVELENGTH_DOCKER_URL ?? '').trim().replace(/\/+$/, ''),
    dockerContainers: list(env.WAVELENGTH_DOCKER_CONTAINERS).map((s) => s.replace(/^\//, '')),
    backupDir: (env.WAVELENGTH_BACKUP_DIR ?? '').trim().replace(/\/+$/, '') || join(dataDir, 'backups'),
    backupDirFromEnv: !!(env.WAVELENGTH_BACKUP_DIR ?? '').trim(),
    webDir: (env.WAVELENGTH_WEB_DIR ?? fileURLToPath(new URL('../web', import.meta.url))).replace(/\/+$/, ''),
  };
}

/** A secret from its variable, or from a file (Docker secrets), trimmed. */
function secretFrom(value: string | undefined, file: string | undefined): string {
  if (value) return value.trim();
  if (file) return readFileSync(file, 'utf8').trim();
  return '';
}

/** From the environment (base64 or hex, 32 bytes), else a key generated once into the data folder. */
function loadSecretKey(value: string | undefined, dataDir: string): Buffer {
  if (value) {
    const key = /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, 'hex') : Buffer.from(value, 'base64');
    if (key.length !== 32) throw new Error('WAVELENGTH_SECRET_KEY must be 32 bytes (64 hex characters or base64)');
    return key;
  }
  const file = join(dataDir, 'secret.key');
  if (existsSync(file)) return Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
  const key = randomBytes(32);
  writeFileSync(file, key.toString('base64'), { mode: 0o600 });
  return key;
}
