import type { AiArtist } from '../../hub/src/api/aiArtists';
import { http, trimSlash } from '../lib/http';
import type { DeemixItem } from '../lib/deemixQueue';
import type { Track } from './types';
import type { IndexedSong, LibrarySearchResponse } from '../../hub/src/api/library';
import type { LyricsCacheResponse, LyricsCachePut } from '../../hub/src/api/lyrics';
import type { SongIdAdmin, SongIdAdminPut, SongIdAnswer, SongIdStatus } from '../../hub/src/api/songId';
import type { ActivityReport, HouseActivity } from '../../hub/src/api/activity';

/**
 * The Wavelength Hub API (hub/, docs/HUB.md). The Hub owns accounts, roles and admin-only rules;
 * this is a thin typed client. Every call except sign-in carries the device token.
 */

export type HubRole = 'admin' | 'member' | 'kid';
export type HubPermission =
  | 'users.manage' | 'audit.view' | 'keys.manage' | 'subwave.control' | 'requests.create'
  | 'requests.approve' | 'downloads.run' | 'library.edit' | 'server.view';

export interface HubUser {
  id: number;
  username: string;
  displayName: string;
  role: HubRole;
  ssoSubject: string | null;
  hasPassword: boolean;
  autodownload: boolean;
  disabled: boolean;
  createdAt: number;
  /** The family they're in (docs/HUB.md "Families"); older Hubs leave these out. */
  familyId?: number | null;
  familyManager?: boolean;
  /** Has a PIN their family switches to them with. */
  hasSwitchPin?: boolean;
}

/** A family on the Hub, as the Hub admin sees it (and a family's manager sees their own). */
export interface HubFamily {
  id: number;
  name: string;
  /** Its managers may add people and make invite links into it. */
  canRegister: boolean;
  /** Its managers may set the family's own shared keys. */
  ownKeys: boolean;
  /** Its managers set bedtimes, limits and a grown-up PIN for its kids. */
  kidControls: boolean;
  /** Its managers approve music requests from people in it. */
  approveRequests?: boolean;
  /** What its people may get (hub/src/roles.ts `FamilyDownloads`); older Hubs don't say. */
  downloads?: HubFamilyDownloads;
  maxPeople: number | null;
  people: number;
}

/** person: each person's own Autodownload switch · auto: grown-ups download straight away · request: everyone requests · off: nothing. */
export type HubFamilyDownloads = 'person' | 'auto' | 'request' | 'off';

export type HubSharedKeyName = 'anthropic' | 'openai' | 'ollama' | 'tours' | 'audd' | 'lastfmKey' | 'lastfmSecret' | 'fanart' | 'discordAppId' | 'spotifyClientId' | 'spotifyClientSecret';
/** Whether Connect Spotify is set up for you, and who may set it up (hub/src/routes/spotify.ts). */
export interface HubSpotifyStatus {
  configured: boolean;
  /** What to paste into the Spotify app's Redirect URIs. */
  redirectUri: string;
  /** false when the Hub's public URL isn't https, which Spotify won't send people back to. */
  redirectOk: boolean;
  /** 'hub': you're the admin; 'family': you manage a family allowed its own keys. */
  setUp: 'hub' | 'family' | null;
}

export type HubSpotifyJob =
  | { state: 'working'; at: number; read?: number }
  | { state: 'ready'; at: number; data: import('../lib/spotifyExport').SpotifyBundle }
  | { state: 'error'; at: number; error: string };

/** A shared key's state: whether it's set and its last characters, never the value of a secret. */
export interface HubSharedKey {
  name: HubSharedKeyName;
  label: string;
  secret: boolean;
  /** Where the whole Hub's value lives: here, or the AI DJ's or tour dates' own settings. */
  hubWide: 'here' | 'dj' | 'tours' | 'songId';
  set: boolean;
  hint: string | null;
}

/** Someone in your family, for the profile picker. */
export interface HubFamilyPerson {
  id: number;
  displayName: string;
  role: HubRole;
  hasSwitchPin: boolean;
  /** GET /api/me/family only: you're this kid's parent (they're listed even in a Hub without families). */
  parent?: boolean;
  /** GET /api/me/family only: you switch to them without their PIN (your kid, or a kid in your family without one). */
  noPinNeeded?: boolean;
}

/** A person in the family a manager manages. */
export interface HubFamilyMember extends HubFamilyPerson {
  username: string;
  familyManager: boolean;
  disabled: boolean;
  devices: number;
  /** A kid's parents (grown-ups in the family), whose Inbox gets their requests and weekly report. */
  guardians?: number[];
}

export interface HubAppLogin {
  id: number;
  name: string;
  createdAt: number;
  path: string;
  username: string;
  password: string;
}

export interface HubDevice {
  id: number;
  userId: number;
  name: string;
  platform: string;
  createdAt: number;
  lastSeenAt: number;
}

export interface HubSession {
  token: string;
  user: HubUser;
  permissions: HubPermission[];
  device: HubDevice;
}

export interface HubHealth {
  ok: boolean;
  version: string;
  setupNeeded: boolean;
  sso: boolean;
  /** What the single sign-on button calls it ("tinyauth"), while it's on. */
  ssoName?: string;
  /** Single sign-on goes through OpenID Connect (the browser visits the provider), not only proxy headers. */
  ssoOidc?: boolean;
}

/** A profile that a family sign-in may pick (hub/src/familyLogins.ts). */
export interface HubPickProfile {
  id: number;
  displayName: string;
  role: HubRole;
  needsPin: boolean;
  /** A grown-up in a family with kids without a switching PIN yet: can't be picked until they set one. */
  needsPinSetup?: boolean;
}

/** What a family sign-in answers instead of a session: pick who's listening. */
export interface HubPickResponse {
  pick: { familyToken: string; family: { id: number; name: string }; profiles: HubPickProfile[] };
}

export const isPick = (r: unknown): r is HubPickResponse => !!r && typeof r === 'object' && 'pick' in r;

export interface HubSsoSettings {
  enabled: boolean;
  trustedProxies: string[];
  proxySecret: string;
  autoCreate: boolean;
  admins: string[];
  adminGroup: string;
  name: string;
  /** OpenID Connect sign-in (hub/src/oidc.ts). Older Hubs don't send these. */
  oidc?: boolean;
  oidcIssuer?: string;
  oidcClientId?: string;
  /** The client secret itself is never sent back; this says whether one is saved. */
  oidcClientSecretSet?: boolean;
  oidcScopes?: string;
  oidcUsernameClaim?: string;
  /** What to register with the provider as the redirect URI. */
  oidcRedirectUri?: string;
  oidcProblem?: string;
  /** Set by the container's environment, so not changeable here. */
  locked: string[];
  problem: string;
}

/** What POST /api/admin/sso/oidc/check found at the issuer. */
export interface HubOidcCheck {
  ok: boolean;
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint: string | null;
  pkce: boolean | null;
  scopes: string[] | null;
  redirectUri: string;
}

/** A sign-in that belongs to a whole family and picks a profile. */
export interface HubFamilyLogin {
  id: number;
  familyId: number;
  username: string | null;
  ssoSubject: string | null;
  hasPassword: boolean;
  createdAt: number;
}

export interface HubPairing {
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  verificationUrlComplete: string;
  expiresIn: number;
  interval: number;
}

export type HubPrefs = Record<string, { value: unknown; updatedAt: number }>;

export interface HubAdminUser extends HubUser {
  permissions: HubPermission[];
  /** Uses two-step sign-in (hub/src/totp.ts); older Hubs don't say. */
  twoFactor?: boolean;
  /** For kids: the people whose approval their requests need, besides the admins (hub/src/family.ts). */
  guardians?: number[];
  devices: number;
  lastSeenAt: number | null;
}

export interface HubAuditEntry {
  id: number;
  at: number;
  actor: string | null;
  action: string;
  target: string | null;
  detail: unknown;
  ip: string | null;
}

/** A server login kept by the Hub (hub/src/services.ts). Navidrome comes with this person's own login. */
export type HubServiceKind = 'plex' | 'audiobookshelf' | 'subwave' | 'navidrome' | 'deemix' | 'ytdlp' | 'slskd';

/** A folder someone shares on Soulseek (hub/src/slskd.ts): usually an album. */
export interface SlskdFolder {
  username: string;
  folder: string;
  name: string;
  files: { filename: string; name: string; size: number; bitRate?: number; length?: number }[];
  size: number;
  format: string;
  lossless: boolean;
  bitRate: number | null;
  freeSlot: boolean;
  speed: number;
  queue: number;
}
export interface SlskdDownload { username: string; folder: string; name: string; files: number; done: number; failed: number; progress: number; state: string }
export type HubAccess = 'everyone' | 'admins' | 'chosen';
type Config = Record<string, string | number>;

/** What this device gets: only servers its user may use, with the logins filled in. */
export interface HubService {
  id: number;
  kind: HubServiceKind;
  name: string;
  url: string;
  config: Config;
  secrets: Record<string, string>;
  ownLogin: boolean;
  /** SUB/WAVE: admin controls work through the Hub (the admin login itself stays there). */
  hubAdmin?: boolean;
  /** Navidrome through the Hub's relay at `/nd/<id>`: the login is for the Hub, the real one stays there. */
  relay?: boolean;
  /** Navidrome is off on the Hub: the Hub is the music server behind this login (docs/HUB.md "Without Navidrome"). */
  hubServed?: boolean;
  /** Audiobookshelf: this device's key for the Hub's relay at `/api/abs/<id>/…` (covers and audio). Older Hubs don't send it. */
  relayKey?: string;
}

/** What a yt-dlp download is, so the Hub names and tags the file as the song (hub/src/ytdlp.ts YtTags). */
export interface HubYtTags {
  artist: string;
  title: string;
  album?: string;
  cover?: string;
}

/** Tags the tag editor reads and writes (hub/src/tags.ts). */
export type HubTagKey = 'title' | 'artist' | 'album' | 'albumArtist' | 'track' | 'disc' | 'year' | 'genre'
  | 'albumSort' | 'artistSort' | 'albumArtistSort' | 'label' | 'releaseType' | 'mood';
/** How an artist page orders that artist's albums (hub/src/routes/artistMeta.ts); '' is the app's default, newest first. */
export type HubAlbumSort = '' | 'newest' | 'oldest' | 'title';
export interface HubArtistMeta {
  name: string;
  bio: string;
  albumSort: HubAlbumSort;
  /** A group's members set in Edit artist; null when not set (the page shows MusicBrainz's). An older Hub has none. */
  members?: string[] | null;
  /** The groups whose members list has this artist. */
  memberOf?: string[];
  /** Which MusicBrainz and Deezer artist they are, matched by hand in Edit artist → Match. An older Hub has none. */
  match?: HubArtistMatch;
  /** Facts filled in by hand, shown over MusicBrainz's; null when none. An older Hub has none. */
  facts?: HubArtistFacts | null;
  updatedAt: number | null;
}
/**
 * An artist matched by hand (hub/src/routes/artistMeta.ts): a MusicBrainz artist id and a Deezer artist id, 'none'
 * when they aren't on that site (nothing is looked up), or null to look them up by name.
 */
export interface HubArtistMatch {
  musicbrainz: string | 'none' | null;
  deezer: number | 'none' | null;
}
export type HubArtistType = '' | 'Person' | 'Group' | 'Orchestra' | 'Choir' | 'Character' | 'Other';
/** Facts filled in by hand. Dates are YYYY, YYYY-MM or YYYY-MM-DD; empty when not filled in. */
export interface HubArtistFacts {
  type: HubArtistType;
  area: string;
  began: string;
  ended: string;
  links: { label: string; url: string }[];
}
export type HubTags = Partial<Record<HubTagKey, string>>;
/** Styles, moods, collections and artist genres kept on the Hub (hub/src/itemTags.ts). */
export type HubFacet = 'genre' | 'style' | 'mood' | 'collection';
export interface HubItemTags {
  kind: 'artist' | 'album';
  /** The artist, or the album's album artist. */
  artist: string;
  /** The album's title ('' for an artist). */
  title: string;
  facets: Partial<Record<HubFacet, string[]>>;
  /** Who set each: an admin ('edit') or the Plex import ('plex'). */
  sources: Partial<Record<HubFacet, 'edit' | 'plex'>>;
  updatedAt: number | null;
}
export interface HubTagValue { name: string; albums: number; artists: number; tracks?: number }
/** A song's own styles and moods (hub/src/trackTags.ts), by its album artist, album and title. */
export type HubTrackFacet = 'style' | 'mood';
export interface HubTrackTags { artist: string; album: string; title: string; facets: Partial<Record<HubTrackFacet, string[]>>; sources: Partial<Record<HubTrackFacet, 'edit' | 'plex'>> }
export interface HubAllItemTags { artists: HubItemTags[]; albums: HubItemTags[]; values: Record<HubFacet, HubTagValue[]> }
/** Importing styles, moods and collections from Plex (hub/src/plexImport.ts). */
export interface HubPlexMatch { kind: 'artist' | 'album'; artist: string; title: string; facets: Partial<Record<HubFacet, string[]>>; changes: HubFacet[] }
export interface HubPlexPreview {
  at: number;
  server: string;
  albums: { plex: number; matched: number };
  artists: { plex: number; matched: number };
  /** Songs (an older Hub doesn't read them). */
  tracks?: { plex: number; matched: number; tagged: number };
  changes: { albums: number; artists: number; tracks?: number };
  unmatched: { artist: string; title: string }[];
  /** Albums with no genre in their files, and Plex's genre tidied by the genre rules (`id` is Navidrome's album id). */
  genres: { id: string; artist: string; title: string; plex: string; genre: string }[];
  sample: HubPlexMatch[];
}
export interface HubPlexImport {
  state: 'idle' | 'reading' | 'ready' | 'importing' | 'done' | 'error';
  step?: string;
  error?: string;
  preview?: HubPlexPreview;
  imported?: { at: number; albums: number; artists: number; tracks?: number };
  servers: { id: number; name: string; token: boolean }[];
}
/** What PUT /api/admin/item-tags takes: each list sent replaces what was there (albums have no `genres` here). */
export interface HubItemTagLists { genres?: string[]; styles?: string[]; moods?: string[]; collections?: string[] }
export interface HubTagSong { id: string; path: string; tags: HubTags }
/** A song whose title starts with its track number, and the title to write instead (GET /api/admin/tags/numbered). */
export interface TitleFixRow { path: string; albumId: string; artist: string; album: string; from: string; to: string }
export interface HubTagMatch {
  source: 'Deezer' | 'MusicBrainz';
  id: string;
  title: string;
  artist: string;
  year?: string;
  genre?: string;
  cover?: string;
  tracks: { title: string; artist: string; track: number; disc: number }[];
}
/** An album an admin deleted (GET /api/admin/trash): in the trash until `purgeAt`, unless restored or purged. */
export interface HubTrashAlbum { batch: string; label: string; at: number; files: number; by: string | null; restoredAt: number | null; purgedAt: number | null; purgeAt: number }
export interface HubTagEdit { batch: string; label: string; at: number; files: number; undoneAt: number | null; by: string | null }
/**
 * Tidy genres (hub/src/genres.ts): rules turn variants ("Hip Hop") into one genre ("Rap; Hip-Hop"); with `sub`,
 * the variant is kept as a sub-genre next to it ("Trap" → "Rap; Hip-Hop; Trap").
 */
export interface HubGenreRule { from: string; to: string; sub?: string }
export interface HubGenreSettings { auto: boolean; rules: HubGenreRule[]; defaults: boolean; kept: number; genres: string[]; subgenres?: Record<string, string[]> }
export interface HubGenreAlbum { id: string; name: string; artist: string; songs: number; current: string; proposed: string }
export interface HubGenreReview { albums: HubGenreAlbum[]; unknown: { genre: string; albums: number; examples: string[] }[]; total: number; kept: number; genres: string[] }

/** One of this person's Wavelength playlists, as kept on the Hub. `deleted` ones are tombstones. */
export interface HubPlaylist {
  id: string;
  name: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

/** A yt-dlp download the Hub is running. */
export interface HubYtJob {
  jobId: string;
  username: string;
  title: string;
  channel: string;
  url: string;
  status: 'queued' | 'downloading' | 'processing' | 'done' | 'error';
  percent: number;
  message?: string;
}

/** A music request (docs/USERS-AND-ADMIN.md §6.3). */
export interface HubRequest {
  id: number;
  userId: number;
  username: string;
  displayName: string;
  link: string;
  kind: string;
  title: string;
  artist: string;
  cover: string | null;
  note: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'have' | 'failed';
  reason: string | null;
  via: string | null;
  decidedBy: string | null;
  createdAt: number;
  decidedAt: number | null;
  /** The download finished. */
  downloadedAt: number | null;
  /** In the library (Navidrome scanned it in): "your song is ready". */
  readyAt: number | null;
  seen: boolean;
  /** Downloading with deemix: how it's going (hub/src/library.ts). */
  progress?: HubDownloadProgress;
}
export interface HubDownloadProgress {
  /** "Downloading · 5 of 12 songs", "Waiting · 2 in line", "Waiting for deemix to be free"… */
  label: string;
  percent: number;
  done: number;
  total: number;
  failed: number;
  stuck: boolean;
  errors: { title: string; artist: string; message: string }[];
}
export type HubRequestInput = { link: string; kind: string; title: string; artist: string; cover?: string; note?: string };

export interface HubPerson {
  id: number;
  username: string;
  displayName: string;
  kid: boolean;
}

export type ShareKind = 'playlist' | 'album' | 'track' | 'artist' | 'station' | 'favorites';
/** A song in a share: enough to find it again in someone else's library. */
export interface SharedTrack {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  coverUrl?: string;
}
export interface SharePayload {
  tracks?: SharedTrack[];
  station?: { name: string; streamUrl: string; favicon?: string; homepage?: string; nowPlayingUrl?: string };
  artist?: string;
}
/** Push notifications through ntfy (hub/src/push.ts). */
export interface HubPush {
  /** An admin has set up an ntfy server. */
  available: boolean;
  server: string | null;
  /** This person's topic, when they've turned it on. */
  topic: string | null;
  /** `ntfy://host/topic`: the ntfy app opens it and offers to subscribe. */
  subscribeUrl: string | null;
  webUrl: string | null;
}
/** A song the Hub analysed (hub/src/sonic/). `id` is the Navidrome song id. */
export interface HubSonicHit { id: string; title: string; artist: string; album: string; duration: number; bpm: number; key: string; energy: number; mood: string; match?: number }
export interface HubSonicFeatures extends HubSonicHit { beatStrength: number; beatPhase: number; offset: number; loudness: number }
export interface HubSonicStatus { on: boolean; blocked: string | null; total: number; analysed: number; failed: number; running: boolean; current: string | null; lastListAt: number | null; lastError: string | null }

/** A Made for you mix (hub/src/mixes.ts). Songs are found in each person's own library. */
export interface HubMixSong {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  coverUrl?: string;
  /** the track as a device played it, when this person played it */
  track?: Track;
  because?: string;
  /** a Deezer suggestion's link and 30-second clip (hub/src/mixes.ts MixSong.deezer) */
  deezer?: { link: string; preview?: string; explicit?: boolean };
}
export interface HubMix {
  id: string;
  name: string;
  description: string;
  kind: 'onRepeat' | 'daily' | 'discover' | 'forgotten' | 'capsule' | 'blend' | 'daylist';
  songs: HubMixSong[];
}

/** A playlist the household adds to together (hub/src/routes/household.ts). */
export interface HouseholdPlaylist {
  id: number;
  name: string;
  songs: number;
  cover: string | null;
  createdAt: number;
  updatedAt: number;
  owner: { id: number; displayName: string } | null;
}
export interface HouseholdEntry {
  id: number;
  track: SharedTrack;
  addedAt: number;
  addedBy: { id: number; displayName: string } | null;
}
/** Something the Hub tells this person about (hub/src/notify.ts), shown as a system notification. */
export interface HubNotice {
  id: number;
  kind: 'request.new' | 'request.ready' | 'request.rejected' | 'request.have' | 'request.failed' | 'share' | 'radar' | 'library' | 'report' | 'rewind';
  title: string;
  body: string;
  createdAt: number;
}

export interface HubShare {
  id: number;
  kind: ShareKind;
  title: string;
  subtitle: string | null;
  cover: string | null;
  note: string | null;
  payload: SharePayload;
  createdAt: number;
  from: { id: number; displayName: string; username: string };
  /** null: shared with everyone. */
  to: { id: number; displayName: string } | null;
  seen: boolean;
}
export type HubShareInput = { to: number | null; kind: ShareKind; title: string; subtitle?: string; cover?: string; note?: string; payload: SharePayload };

/** A kid-safe flag: `block` hides it from kids, `allow` lets something explicit through. */
export type FlagVersion = '' | 'explicit' | 'clean' | 'any';
export interface HubFlag {
  id: number;
  kind: 'track' | 'album' | 'artist';
  artist: string;
  /** Song or album title; '' for an artist. */
  title: string;
  /**
   * Which version of the song or album it's for (src/lib/kids.ts `FlagVersion`): '' untagged, 'explicit',
   * 'clean', or 'any' (artists). Missing from a Hub older than 0.17.2.
   */
  version?: FlagVersion;
  verdict: 'block' | 'allow';
  setBy: string | null;
  createdAt: number;
}

/** Explicit / clean, found by looking the library up on Deezer. `title` is '' for an album row. */
export interface HubRating {
  kind: 'album' | 'track';
  artist: string;
  album: string;
  title: string;
  rating: 'explicit' | 'clean' | 'unknown';
  cleanLink: string | null;
  checkedAt: number;
}
/**
 * Explicit or clean set by hand by an admin (Edit album, Edit song, the song menu), which wins over the file's tag
 * and the library check. `album` is the album's own title ("Loud (Clean)" is its own); `title` is '' for an album.
 * Missing from a Hub older than 0.64.
 */
export interface HubRatingOverride {
  kind: 'album' | 'track';
  artist: string;
  album: string;
  title: string;
  rating: 'explicit' | 'clean';
  setBy: string | null;
  setAt: number;
}
export interface HubCleanJob {
  link: string;
  state: 'waiting' | 'queued' | 'failed';
  error?: string;
  at: number;
  /** While waiting: what for. */
  detail?: string;
  /** deemix's queue has stopped moving. */
  stuck?: boolean;
  /** Place in the Hub's line of clean versions (1 = next). */
  position?: number;
  /** Being handed to deemix: too late to cancel. */
  starting?: boolean;
}
export interface HubAlbumRating {
  artist: string;
  album: string;
  rating: HubRating['rating'];
  cleanLink?: string;
  explicitTracks?: string[];
}

/** Cover art an admin picked on the Hub (docs/HUB.md "Cover art"). `url` is a path on the Hub; `album` is '' for an artist. */
export interface HubArtwork {
  id: number;
  kind: 'album' | 'artist';
  artist: string;
  album: string;
  url: string;
  source: string;
  setBy: string | null;
  updatedAt: number;
}
/** A picture the Hub's lookup found. */
export interface HubArtCandidate {
  source: string;
  title: string;
  subtitle?: string;
  thumb: string;
  url: string;
}
/** A picture someone picked for a playlist (docs/HUB.md "Playlist covers"). `url` is a path on the Hub. */
export interface HubPlaylistCover {
  key: string;
  url: string;
  updatedAt: number;
}
export type HubArtworkInput = { kind: HubArtwork['kind']; artist: string; album?: string; source?: string } & ({ url: string } | { image: string });

/** The admin server page (GET /api/admin/server). */
/** Nightly copies of the Hub's database (hub/src/autoBackup.ts). */
export interface HubBackups {
  on: boolean;
  keep: number;
  dir: string;
  dirFromEnv: boolean;
  files: { name: string; bytes: number; at: number }[];
  lastAt: number | null;
  lastError: string | null;
  running: boolean;
}

export interface HubServerStatus {
  version: string;
  node: string;
  startedAt: number;
  publicUrl: string;
  sso: boolean;
  web: boolean;
  data: { dir: string; dbBytes: number; disk: { free: number; total: number } | null };
  music: { dir: string; exists: boolean; writable: boolean; disk: { free: number; total: number } | null } | null;
  ytdlp: string | null;
  /** Who serves the music: the Hub itself or a Navidrome next to it (older Hubs leave it out). */
  musicServer?: 'hub' | 'navidrome';
  /** older Hubs don't send these */
  load?: { cpus: number; loadAvg: number[]; memory: { total: number; free: number; hub: number }; eventLoopMs: { p99: number; max: number } };
  index?: { songs: number; listedAt: number | null; lyrics: number };
  counts: { users: number; admins: number; kids: number; devices: number; activeToday: number; pendingRequests: number; services: number; flags: number; ratedAlbums: number };
}

/** A container admins may control (GET /api/admin/docker). `state` is Docker's, or 'missing'. */
export interface HubContainer {
  name: string;
  image: string;
  state: string;
  status: string;
  created: number | null;
}

/** Internet radio stations on the Hub (GET /api/radio/stations). */
export interface HubRadioList {
  /** the Hub copied Navidrome's stations and keeps them now */
  imported: boolean;
  importedAt: number | null;
  stations: { id: string; name: string; streamUrl: string; homePageUrl: string; logoUrl?: string; genre?: string }[];
}

/** Someone playing something right now (GET /api/admin/listening). */
export interface HubListening {
  userId: number;
  displayName: string;
  role: string;
  deviceId: number;
  deviceName: string;
  platform: string;
  title: string;
  artist: string;
  album: string;
  source: string;
  at: number;
  /** who sent the song: the Hub from the music folder, Navidrome through the Hub, Navidrome directly (absent on older Hubs) */
  playedBy?: 'hub' | 'navidrome' | 'direct' | null;
}

/** Rescans after downloads (GET /api/admin/library). */
/** The Hub's own catalog of the music folder (hub/src/catalog.ts, hub/src/routes/catalog.ts). */
export interface HubCatalogStatus {
  blocked: string | null;
  files: number;
  failed: number;
  linked: number;
  navidromeSongs: number;
  /** Navidrome's songs with no file in the catalog (first 100; absent on older Hubs) */
  missing?: { title: string; artist: string; album: string; path: string }[];
  scanning: boolean;
  progress: { step: 'walking' | 'reading'; done: number; total: number } | null;
  lastScanAt: number | null;
  lastScanMs: number | null;
  lastChanges: { added: number; changed: number; removed: number } | null;
  lastLinkAt: number | null;
  /** Library care, the tag editors and the genre review read the catalog (absent on older Hubs) */
  inUse?: boolean;
  /** answer browsing, search and covers from the catalog for devices that go through the Hub (absent on older Hubs) */
  serve?: boolean;
  /** serve is on and the catalog matches Navidrome, so it's happening */
  serving?: boolean;
  /** play songs from the music folder for devices that go through the Hub (absent on older Hubs) */
  stream?: boolean;
  /** stream is on and the catalog matches Navidrome, so it's happening */
  streaming?: boolean;
  /** keep hearts, plays and ratings on the Hub (absent on older Hubs) */
  userData?: boolean;
  /** whose hearts and plays the Hub has copied, and how many */
  people?: { people: number; stars: number; plays: number };
  /** Navidrome is off: the Hub answers everything itself (absent on older Hubs) */
  standalone?: boolean;
  /** Navidrome was never set up: the Hub has been the only music server from the start (older Hubs leave it out). */
  hubOnly?: boolean;
  /** after turning Navidrome off: whose data was copied, and whose couldn't be */
  copied?: string[];
  notCopied?: { user: string; error: string }[];
  lastError: string | null;
  summary: {
    albums: number;
    artists: number;
    hours: number;
    untagged: number;
    unlinked: number;
    formats: { codec: string; files: number }[];
    genres: { genre: string; files: number }[];
    failed: { path: string; error: string }[];
  };
}

export interface HubLibraryStatus {
  navidrome: { url: string; username: string } | null;
  scanning: boolean;
  lastScanAt: number | null;
  lastError: string | null;
  scanQueued: boolean;
}

/** A kid's bedtime ('HH:MM', device time) and daily listening limit; null = none. */
export interface KidRules {
  bedtimeFrom: string | null;
  bedtimeTo: string | null;
  dailyMinutes: number | null;
}

/** What an admin sees: which secrets are set, never their values. */
export interface HubAdminService {
  id: number;
  kind: HubServiceKind;
  name: string;
  url: string;
  access: HubAccess;
  config: Config;
  secretsSet: string[];
  unreadable: boolean;
  /** `allowed: false`: switched off for this person whatever the access says (older Hubs leave it out). */
  users: { userId: number; secretsSet: string[]; unreadable: boolean; allowed?: boolean }[];
  /** Only these families get it; empty = every family (older Hubs leave it out). */
  families?: number[];
}

/** One server as one person's switches show it (hub/src/services.ts servicesForPerson). */
export interface HubPersonService {
  id: number;
  kind: HubServiceKind;
  name: string;
  access: HubAccess;
  on: boolean;
  /** An admin: always on. */
  locked: boolean;
  /** Limited to families this person isn't in. */
  otherFamilies: boolean;
  ownLogin: boolean;
  /** Navidrome is on and they have no account on it yet. */
  needsAccount: boolean;
}

/** What someone new gets (hub/src/newPeople.ts). A server left out follows its access. */
export interface HubNewPeople {
  navidromeAccount: boolean;
  services: Record<string, boolean>;
}

/** Secrets to save: a value sets it, '' or null clears it, a missing key keeps it. */
export type HubServiceInput = Partial<{ kind: HubServiceKind; name: string; url: string; access: HubAccess; config: Record<string, string | number | null>; secrets: Record<string, string | null> }>;

export interface HubParty {
  id: string;
  name: string;
  host: string;
  isHost: boolean;
  guestsAdd: boolean;
  guestsControl: boolean;
  version: number;
  /** The Hub's clock when it answered, to line positions up. */
  now: number;
  state: { queue: Track[]; index: number; position: number; duration: number; playing: boolean; at: number };
  members: { name: string; device: string; host: boolean }[];
  /** Host only: the Guest Jam link, null while it's off (Hubs before Guest Jam leave it out). */
  jam?: string | null;
}
export interface HubPartyRequest { id: number; action: 'add' | 'playNext' | 'next' | 'prev' | 'toggle' | 'seek' | 'jump'; tracks?: Track[]; value?: number; index?: number; from: string; at: number }

export interface HubRemoteState { queue: Track[]; index: number; position: number; duration: number; playing: boolean; volume: number; at: number; live?: string; liveCover?: string }
export interface HubRemoteDevice { id: number; name: string; platform: string; current: boolean; listening: boolean; state: HubRemoteState | null }
export interface HubRemoteCommand {
  id: number;
  action: 'toggle' | 'play' | 'pause' | 'next' | 'prev' | 'seek' | 'volume' | 'jump' | 'load' | 'songs';
  value?: number;
  queue?: Track[];
  /** `songs`: library songs from the Hub's index (an AI assistant's pick, hub/src/routes/mcp.ts), of the Navidrome at `server` */
  songs?: IndexedSong[];
  server?: string;
  mode?: 'now' | 'next' | 'end';
  index?: number;
  position?: number;
  play?: boolean;
  from: string;
  at: number;
}

/** One person's year or month of listening (hub/src/rewind.ts). */
export interface HubRewind {
  year: number;
  month: number | null;
  plays: number;
  minutes: number;
  songs: number;
  artists: number;
  albums: number;
  topArtists: { artist: string; plays: number; minutes: number; track: Track }[];
  topSongs: { title: string; artist: string; plays: number; track: Track }[];
  topAlbums: { album: string; artist: string; plays: number; track: Track }[];
  favourite: { title: string; artist: string; plays: number; firstPlayedAt: number | null } | null;
  newArtists: { count: number; top: { artist: string; plays: number }[] };
  byHour: number[];
  byWeekday: number[];
  byMonth: number[] | null;
  busiestDay: { day: string; plays: number } | null;
  daysListened: number;
  streak: number;
  playlist: Track[];
}

/** An artist this person follows for Release Radar (hub/src/radar.ts), by Deezer artist id. */
export interface HubFollow {
  id: number;
  name: string;
  picture: string | null;
  followedAt: number;
  /** "Get new releases automatically" is on (since then); missing on older Hubs. */
  autoGetAt?: number | null;
}

/** A new release from a followed artist, found by the Hub on Deezer. */
export interface HubRadarRelease {
  id: number;
  artistId: number;
  artist: string;
  title: string;
  /** album, ep, single or compile */
  type: string;
  /** YYYY-MM-DD */
  released: string;
  cover: string | null;
  link: string;
  explicit: boolean;
  foundAt: number;
}

export interface HubRadar {
  follows: HubFollow[];
  releases: HubRadarRelease[];
  /** Announced, not out yet (older Hubs don't send it). */
  upcoming?: HubRadarRelease[];
  windowDays: number;
  /** When the Hub last looked any of them up; null before the first look. */
  checkedAt: number | null;
  /** Followed artists not looked up yet, and ones whose last look failed. */
  pending: number;
  failed: number;
}

/** A Navidrome song the Hub matched to a chart song (hub/src/libraryIndex.ts): Subsonic's own fields. */
export type HubLibrarySong = IndexedSong;

/** How a chart song moved (hub/src/chartHistory.ts): rank in the snapshot from about a week ago, weeks in a row. */
export interface HubChartMove {
  prev: number | null;
  weeks: number;
}

/** A song in this week's Weekly Mix (hub/src/radar.ts weeklyMix): Deezer's, with a 30-second preview. */
export interface HubMixTrack {
  id: number;
  title: string;
  artist: string;
  album: string;
  cover: string | null;
  link: string;
  preview: string | null;
  explicit: boolean;
  duration: number;
  because: string;
}

/** A ListenBrainz or Last.fm account plays are sent to (hub/src/scrobble.ts). */
export interface HubScrobbleAccount {
  service: 'listenbrainz' | 'lastfm';
  username: string;
  connectedAt: number;
  /** why sending stopped (a revoked token); null while it works */
  error: string | null;
}

/** An artist to follow: like ones you follow or play (`because`), or one you play a lot (`plays`). */
export interface HubSuggestion {
  id: number;
  name: string;
  picture: string | null;
  fans: number | null;
  because: string[];
  plays?: number;
}

export interface HubInvite {
  id: number;
  role: HubRole;
  displayName: string;
  autodownload: boolean;
  createdBy: string | null;
  createdAt: number;
  expiresAt: number;
  usedAt: number | null;
  usedBy: string | null;
}

/** An error the Hub answered with (as opposed to "couldn't reach it"). */
export class HubError extends Error {
  status: number;
  /** A password sign-in that also needs a two-step code (hub/src/totp.ts). */
  twoFactor: boolean;
  /** Everything else the Hub sent with the error (`pin`, `notLinked`, …). */
  data: Record<string, unknown>;
  constructor(status: number, message: string, twoFactor = false, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.twoFactor = twoFactor;
    this.data = data;
  }
}

export interface HubPublicLink {
  token: string;
  kind: string;
  title: string;
  subtitle: string | null;
  createdAt: number;
  expiresAt: number | null;
  views: number;
  songs?: number;
  url?: string;
}

export interface HubTourEvent {
  date: string;
  time?: string;
  venue: string;
  city: string;
  country?: string;
  url?: string;
}
export interface HubTourSettings {
  provider: 'ticketmaster' | 'bandsintown';
  keySet: boolean;
  hint: string | null;
}

/** AI DJ (hub/src/dj/, docs/AI-DJ.md): the chat runs on the Hub, which keeps the API key. */
export interface HubDjStatus { available: boolean; reason: string | null; model: string; spent: number; limit: number | null; web?: boolean }
export interface HubDjChat { id: number; title: string; createdAt: number; updatedAt: number; turns: number }
export interface HubDjCall { id: string; name: string; input: unknown }
export interface HubDjTurn { chat: HubDjChat; status: 'done' | 'tools'; reply: string; calls?: HubDjCall[]; full?: boolean; spent: number; limit: number | null }
export interface HubDjEntry { role: 'user' | 'assistant'; text: string; tools?: string[] }
export interface HubDjPrice { input: number; output: number; cacheRead: number; cacheWrite: number }
export interface HubDjSettings {
  enabled: boolean;
  provider: string;
  model: string;
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  baseUrl: string;
  fallback: boolean;
  prices: Record<string, HubDjPrice>;
  householdLimit: number | null;
  defaultUserLimit: number | null;
  webMaxSearches?: number;
  webSearchPrice?: number;
  voice?: HubDjVoiceSettings;
  ollamaUrl?: string;
  ollamaModel?: string;
  ollamaContext?: number;
  quickProvider?: 'same' | 'ollama';
}
export type HubStationKind = 'favourites' | 'discover' | 'throwbacks' | 'tophits' | 'ask' | 'playlist';
export interface HubStationSegment { kind: HubStationKind; title: string; songs: HubMixSong[]; intro: string | null; spent: number; limit: number | null }
export type HubVoiceEngine = 'device' | 'kokoro' | 'openai';
export interface HubDjVoiceInfo { engine: HubVoiceEngine; voices: string[]; default: string; error?: string }
export interface HubDjVoiceSettings {
  engine: HubVoiceEngine;
  kokoroUrl: string;
  kokoroVoice: string;
  openaiModel: string;
  openaiVoice: string;
  openaiPrice: number;
  /** Who understands spoken requests (hub/src/dj/voice.ts transcribe). */
  listen?: 'device' | 'whisper' | 'openai';
  whisperUrl?: string;
  whisperModel?: string;
}
export interface HubDjAdmin {
  settings: HubDjSettings;
  key: { set: boolean; hint: string | null; unreadable: boolean };
  openaiKey?: { set: boolean; hint: string | null; unreadable: boolean };
  ollamaKey?: { set: boolean; hint: string | null; unreadable: boolean };
  openaiVoiceModels?: string[];
  providers: string[];
  efforts: HubDjSettings['effort'][];
  models: { id: string; label: string; blurb: string; price: HubDjPrice }[];
  defaultModel: string;
  price: HubDjPrice | null;
  users: { id: number; displayName: string; username: string; role: HubRole; disabled: boolean; enabled: boolean; monthlyLimit: number | null; spent: number; calls: number }[];
  month: { spent: number; byModel: { model: string; calls: number; inputTokens: number; outputTokens: number; cost: number }[]; byDay: { day: string; cost: number; calls: number }[] };
  allTime: number;
}

export class HubClient {
  url: string;
  token?: string;
  constructor(url: string, token?: string) {
    this.url = trimSlash(url);
    this.token = token;
  }

  private async req<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    const res = await http(this.url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string; twoFactor?: boolean };
    if (!res.ok && res.status !== 202) throw new HubError(res.status, data.error || `${res.status} ${res.statusText || 'error'}`, !!data.twoFactor, data as Record<string, unknown>);
    return { status: res.status, data };
  }
  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    return (await this.req<T>(method, path, body)).data;
  }
  /** POST JSON, get bytes back (the talking DJ's audio). */
  private async blob(path: string, body: unknown): Promise<Blob> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    const res = await http(this.url + path, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new HubError(res.status, data.error || `${res.status} ${res.statusText || 'error'}`, false);
    }
    return res.blob();
  }

  health = () => this.call<HubHealth>('GET', '/api/health');
  setup = (b: { username: string; password: string; displayName?: string; deviceName: string; platform: string }) => this.call<HubSession>('POST', '/auth/setup', b);
  /** A profile's own sign-in gives a session; a family sign-in gives its profile picker (`pick`). */
  login = (b: { username: string; password: string; otp?: string; deviceName: string; platform: string }) => this.call<HubSession | HubPickResponse>('POST', '/auth/login', b);
  /** The family's profiles again, with a saved family token (hub/src/familyLogins.ts). */
  family = (familyToken: string) => this.call<HubPickResponse>('POST', '/auth/family', { familyToken });
  /** Sign this device in as a profile picked from a family sign-in. HubError with data.pin = the PIN is needed or wrong. */
  pick = (b: { familyToken: string; userId: number; pin?: string; deviceName: string; platform: string }) => this.call<HubSession>('POST', '/auth/pick', b);
  /**
   * The web page, already through tinyauth: a session or the family picker straight from the proxy's identity
   * headers. `redirect: manual`, so a proxy that sends this to tinyauth's login just fails here instead.
   */
  async ssoSession(b: { deviceName: string; platform: string }): Promise<HubSession | HubPickResponse> {
    const res = await fetch(`${this.url}/auth/sso/session`, { method: 'POST', redirect: 'manual', credentials: 'include', headers: { 'content-type': 'application/json', 'x-wavelength-web': '1' }, body: JSON.stringify(b) });
    const data = (await res.json().catch(() => ({}))) as (HubSession | HubPickResponse) & { error?: string };
    if (!res.ok) throw new HubError(res.status || 401, data.error || 'Single sign-on did not answer', false, data as unknown as Record<string, unknown>);
    return data;
  }
  logout = () => this.call<{ ok: true }>('POST', '/auth/logout', {});
  startPairing = (b: { deviceName: string; platform: string }) => this.call<HubPairing>('POST', '/auth/device', b);

  /** null while the code hasn't been approved yet; a family sign-in approves with its picker. Throws HubError 403 (denied) / 410 (expired). */
  async pollPairing(deviceCode: string): Promise<HubSession | HubPickResponse | null> {
    const r = await this.req<HubSession | HubPickResponse>('POST', '/auth/device/token', { deviceCode });
    return r.status === 202 ? null : r.data;
  }

  me = () => this.call<{ user: HubUser; device: HubDevice; permissions: HubPermission[]; twoFactor?: boolean; kids?: { id: number; displayName: string }[]; approvesFamily?: boolean; features?: Record<string, boolean>; shared?: { discordAppId?: string | null } }>('GET', '/api/me');
  /** With the device's time zone, so the Hub can add the daylist for this time of day. */
  mixes = (fresh = false) => this.call<{ mixes: HubMix[]; builtAt: number }>('GET', `/api/mixes?tz=${new Date().getTimezoneOffset()}${fresh ? '&fresh=1' : ''}`);
  blendPeople = () => this.call<{ optedIn: boolean; people: { id: number; displayName: string; optedIn: boolean }[] }>('GET', '/api/blend/people');
  setBlendOptIn = (on: boolean) => this.call<{ optedIn: boolean }>('PUT', '/api/blend/optin', { on });
  blend = (ids: number[]) => this.call<{ mix: HubMix }>('GET', `/api/blend?with=${ids.join(',')}`);
  sonicSimilar = (q: { id?: string; artist?: string; title?: string }, limit = 50) => this.call<{ song: HubSonicHit; songs: HubSonicHit[] }>('GET', `/api/sonic/similar?${new URLSearchParams({ ...(q.id && { id: q.id }), ...(q.artist && { artist: q.artist }), ...(q.title && { title: q.title }), limit: String(limit) })}`);
  sonicJourney = (from: { artist: string; title: string }, to: { id: string }, steps = 20) => this.call<{ songs: HubSonicHit[] }>('GET', `/api/sonic/journey?${new URLSearchParams({ fromArtist: from.artist, fromTitle: from.title, to: to.id, steps: String(steps) })}`);
  sonicSearch = (q: string) => this.call<{ songs: HubSonicHit[] }>('GET', `/api/sonic/search?q=${encodeURIComponent(q)}`);
  sonicLookup = (songs: { id?: string; artist?: string; title?: string }[]) => this.call<{ features: (HubSonicFeatures | null)[] }>('POST', '/api/sonic/lookup', { songs });
  /** Search the Hub's copy of its Navidrome library (hub/src/routes/search.ts): typo-tolerant, ranked by your plays. */
  /** The house's shared lyrics (hub/src/routes/lyrics.ts). */
  lyricsGet = (key: string) => this.call<LyricsCacheResponse>('GET', `/api/lyrics?key=${encodeURIComponent(key)}`);
  lyricsPut = (body: LyricsCachePut) => this.call<{ ok: true }>('PUT', '/api/lyrics', body);
  translateLyrics = (b: { key: string; lines: string[]; mode: 'translate' | 'romanize'; to: string }) => this.call<{ lines: string[]; cached: boolean }>('POST', '/api/lyrics/translate', b);
  librarySearch = (q: string) => this.call<LibrarySearchResponse>('GET', `/api/library/search?q=${encodeURIComponent(q)}`);
  /** Discover (hub/src/routes/discover.ts): chart songs the Hub's Navidrome has, movement, and For you. */
  discoverMatch = (songs: { title: string; artist: string }[]) =>
    this.call<{ ready: boolean; server: string | null; total: number; songs: (HubLibrarySong | null)[] }>('POST', '/api/discover/match', { songs });
  discoverPositions = (chart: string, songs: { title: string; artist: string }[]) =>
    this.call<{ since: string | null; moves: HubChartMove[] }>('POST', '/api/discover/positions', { chart, songs });
  discoverForYou = (songs: { title: string; artist: string }[]) =>
    this.call<{ basis: number; scores: { score: number; because?: string }[] }>('POST', '/api/discover/foryou', { songs });
  sonicStatus = () => this.call<HubSonicStatus>('GET', '/api/admin/sonic');
  sonicRescan = () => this.call<HubSonicStatus>('POST', '/api/admin/sonic/rescan', {});
  /** Music videos (hub/src/videos.ts): the official video's YouTube id, or null. */
  video = (artist: string, title: string, duration?: number) =>
    this.call<{ video: { id: string; title: string; channel: string; duration?: number } | null }>('GET', `/api/videos?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(title)}${duration ? `&duration=${Math.round(duration)}` : ''}`);
  /** A podcast episode's video on YouTube (hub/src/videos.ts), or null. Older Hubs answer 404 (no video). */
  episodeVideo = (show: string, title: string, duration?: number) =>
    this.call<{ video: { id: string; title: string; channel: string; duration?: number } | null }>('GET', `/api/videos/episode?show=${encodeURIComponent(show)}&title=${encodeURIComponent(title)}${duration ? `&duration=${Math.round(duration)}` : ''}`);
  /** Tour dates (hub/src/tours.ts). */
  tours = (artist: string) => this.call<{ events: HubTourEvent[] }>('GET', `/api/tours?artist=${encodeURIComponent(artist)}`);
  toursStatus = () => this.call<{ available: boolean }>('GET', '/api/tours/status');
  adminTours = () => this.call<HubTourSettings>('GET', '/api/admin/tours');
  saveAdminTours = (b: { provider?: string; key?: string }) => this.call<HubTourSettings>('PUT', '/api/admin/tours', b);
  adminFeatures = () => this.call<{ features: Record<string, { on: boolean; kids: boolean }> }>('GET', '/api/admin/features');
  saveAdminFeatures = (features: Record<string, { on?: boolean; kids?: boolean }>) => this.call<{ features: Record<string, { on: boolean; kids: boolean }> }>('PUT', '/api/admin/features', { features });
  setDisplayName = (displayName: string) => this.call<{ user: HubUser }>('PATCH', '/api/me', { displayName });
  changePassword = (currentPassword: string, newPassword: string) => this.call('PUT', '/api/me/password', { currentPassword, newPassword });
  myDevices = () => this.call<{ devices: (HubDevice & { current: boolean })[] }>('GET', '/api/me/devices');
  signOutMyDevice = (id: number) => this.call('DELETE', `/api/me/devices/${id}`);
  /** Logins for other music apps (SUB/WAVE, Symfonium…) on the Hub's relay; `path` goes after the Hub's address. */
  appLogins = () => this.call<{ available: boolean; logins: HubAppLogin[] }>('GET', '/api/me/app-logins');
  addAppLogin = (name: string) => this.call<{ login: HubAppLogin }>('POST', '/api/me/app-logins', { name });
  ssoLink = () => this.call<{ url: string; expiresIn: number }>('POST', '/api/me/sso-link', {});
  unlinkSso = () => this.call<{ user: HubUser }>('DELETE', '/api/me/sso');
  getPrefs = () => this.call<{ prefs: HubPrefs }>('GET', '/api/me/prefs');
  putPrefs = (changes: HubPrefs) => this.call<{ applied: string[]; stale: string[]; prefs: HubPrefs }>('PUT', '/api/me/prefs', { changes });

  services = () => this.call<{ services: HubService[] }>('GET', '/api/me/services');

  // ---- calls the Hub makes with its own saved logins ----
  /** A SUB/WAVE admin call (path relative to its API, e.g. `/dj/skip?x=1`). Needs subwave.control. */
  subwaveAdmin = <T>(serviceId: number, method: string, path: string, body?: unknown) => this.call<T>(method, `/api/admin/subwave/${serviceId}${path}`, body);
  /** Copy SUB/WAVE server `from` into `to`: everything but `to`'s name (its backup, restored there). */
  subwaveCopy = (from: number, to: number) =>
    this.call<{ restored: string[]; skipped: string[]; requiresRestart: boolean; bytes: number }>('POST', `/api/admin/subwave-copy/${from}/${to}`, {});
  /** A SUB/WAVE admin file (an archive hour), fetched through the Hub with its saved login. */
  async subwaveAdminFile(serviceId: number, path: string): Promise<{ name?: string; blob: Blob }> {
    const res = await http(`${this.url}/api/admin/subwave/${serviceId}${path}`, { headers: this.token ? { authorization: `Bearer ${this.token}` } : {} });
    if (!res.ok) throw new HubError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error || `${res.status} error`);
    return { name: /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1], blob: await res.blob() };
  }
  deemixStatus = () => this.call<{ user: string | null }>('GET', '/api/downloads/deemix');
  deemixQueue = () => this.call<any>('GET', '/api/downloads/deemix/queue');
  deemixAdd = (link: string, bitrate?: number) => this.call<any>('POST', '/api/downloads/deemix/queue', { link, bitrate });
  /** A clean version, into its own "… (Clean)" folder once deemix is free (hub/src/cleanDownloads.ts). */
  deemixClean = (link: string, bitrate?: number) => this.call<{ job: HubCleanJob }>('POST', '/api/downloads/deemix/clean', { link, bitrate });
  deemixCleanJobs = () => this.call<{ jobs: HubCleanJob[] }>('GET', '/api/downloads/deemix/clean');
  deemixCleanCancel = (link: string) => this.call('DELETE', '/api/downloads/deemix/clean', { link });
  /** deemix's queue made readable, with stalls noticed by the Hub (hub/src/deemixQueue.ts). */
  deemixProgress = () => this.call<{ items: DeemixItem[]; clean: HubCleanJob[] }>('GET', '/api/downloads/deemix/progress');
  deemixCancel = (uuid: string) => this.call('POST', `/api/downloads/deemix/queue/${encodeURIComponent(uuid)}/cancel`);
  deemixRetry = (uuid: string) => this.call('POST', `/api/downloads/deemix/queue/${encodeURIComponent(uuid)}/retry`);
  deemixClearFinished = () => this.call('POST', '/api/downloads/deemix/queue/clear');
  ytSearch = (query: string) => this.call<{ results: { id: string; title: string; channel: string; url: string; duration?: number; thumbnail?: string }[] }>('POST', '/api/downloads/ytdlp/search', { query });
  ytJobs = () => this.call<{ jobs: HubYtJob[] }>('GET', '/api/downloads/ytdlp/jobs');
  ytStart = (r: { url: string; title?: string; channel?: string; tags?: HubYtTags }) => this.call<{ job: HubYtJob }>('POST', '/api/downloads/ytdlp/jobs', r);
  ytClear = () => this.call('DELETE', '/api/downloads/ytdlp/jobs');

  // ---- requests and sharing ----
  request = (b: HubRequestInput) => this.call<{ request: HubRequest }>('POST', '/api/requests', b);
  myRequests = () => this.call<{ requests: HubRequest[] }>('GET', '/api/requests');
  requestCounts = () => this.call<{ unseen: number; pending: number }>('GET', '/api/requests/counts');
  requestsSeen = () => this.call('POST', '/api/requests/seen', {});
  cancelRequest = (id: number) => this.call('DELETE', `/api/requests/${id}`);
  people = () => this.call<{ people: HubPerson[] }>('GET', '/api/people');
  /** Public share links (hub/src/publicLinks.ts): a page anyone with the link can open. */
  makePublicLink = (b: Omit<HubShareInput, 'to' | 'note'> & { note?: string; days?: number }) => this.call<{ link: HubPublicLink; url: string }>('POST', '/api/public-links', b);
  publicLinks = () => this.call<{ links: HubPublicLink[] }>('GET', '/api/public-links');
  deletePublicLink = (token: string) => this.call('DELETE', `/api/public-links/${encodeURIComponent(token)}`);
  share = (b: HubShareInput) => this.call<{ share: HubShare }>('POST', '/api/shares', b);
  shares = (sent = false) => this.call<{ shares: HubShare[] }>('GET', `/api/shares${sent ? '?sent=1' : ''}`);
  shareCounts = () => this.call<{ unseen: number }>('GET', '/api/shares/counts');
  /** Notifications after `after` (the `last` from the previous call); without it, only where to start. */
  notifications = (after?: number) =>
    this.call<{ notifications: HubNotice[]; last: number }>('GET', `/api/notifications${after === undefined ? '' : `?after=${after}`}`);
  sharesSeen = (ids?: number[]) => this.call('POST', '/api/shares/seen', ids ? { ids } : {});
  hideShare = (id: number) => this.call('POST', `/api/shares/${id}/hide`, {});
  unshare = (id: number) => this.call('DELETE', `/api/shares/${id}`);

  // Release Radar (lib/follows.ts): artists this person follows and their new releases
  radar = () => this.call<HubRadar>('GET', '/api/radar');
  radarCheck = () => this.call<Pick<HubRadar, 'releases' | 'checkedAt' | 'pending' | 'failed'>>('POST', '/api/radar/check', {});
  /** By Deezer id, or by name alone (the Hub finds them on Deezer; HubError 404 when it can't). */
  follow = (a: { id?: number; name: string; picture?: string | null }) => this.call<{ follow: HubFollow }>('POST', '/api/radar/follows', a);
  unfollow = (id: number) => this.call('DELETE', `/api/radar/follows/${id}`);
  radarSuggestions = (fresh = false) => this.call<{ suggestions: HubSuggestion[] }>('GET', `/api/radar/suggestions${fresh ? '?fresh=1' : ''}`);
  hideSuggestion = (id: number) => this.call('POST', `/api/radar/suggestions/${id}/hide`, {});
  setAutoGet = (id: number, autoGet: boolean) => this.call<{ follow: HubFollow }>('PATCH', `/api/radar/follows/${id}`, { autoGet });
  weeklyMix = (fresh = false) => this.call<{ week: string; tracks: HubMixTrack[] }>('GET', `/api/radar/mix${fresh ? '?fresh=1' : ''}`);
  // Two-step sign-in (hub/src/totp.ts)
  twoFactor = () => this.call<{ enabled: boolean; recoveryLeft: number }>('GET', '/api/me/2fa');
  twoFactorSetup = (password: string) => this.call<{ secret: string; uri: string }>('POST', '/api/me/2fa/setup', { password });
  twoFactorEnable = (code: string) => this.call<{ recoveryCodes: string[] }>('POST', '/api/me/2fa/enable', { code });
  twoFactorOff = (password: string, otp: string) => this.call('DELETE', '/api/me/2fa', { password, otp });
  householdPlaylists = () => this.call<{ playlists: HouseholdPlaylist[] }>('GET', '/api/household/playlists');
  householdPlaylist = (id: number) => this.call<{ playlist: HouseholdPlaylist; tracks: HouseholdEntry[] }>('GET', `/api/household/playlists/${id}`);
  createHouseholdPlaylist = (name: string, tracks?: SharedTrack[]) => this.call<{ playlist: HouseholdPlaylist }>('POST', '/api/household/playlists', { name, tracks });
  renameHouseholdPlaylist = (id: number, name: string) => this.call<{ playlist: HouseholdPlaylist }>('PATCH', `/api/household/playlists/${id}`, { name });
  deleteHouseholdPlaylist = (id: number) => this.call<{ ok: true }>('DELETE', `/api/household/playlists/${id}`);
  addToHousehold = (id: number, tracks: SharedTrack[]) => this.call<{ added: number }>('POST', `/api/household/playlists/${id}/tracks`, { tracks });
  removeFromHousehold = (id: number, entry: number) => this.call<{ ok: true }>('DELETE', `/api/household/playlists/${id}/tracks/${entry}`);
  orderHousehold = (id: number, ids: number[]) => this.call<{ ok: true }>('PUT', `/api/household/playlists/${id}/order`, { ids });
  setGuardians = (kidId: number, ids: number[]) => this.call<{ user: HubAdminUser }>('PUT', `/api/admin/users/${kidId}/guardians`, { ids });
  resetTwoFactor = (userId: number) => this.call<{ user: HubAdminUser }>('DELETE', `/api/admin/users/${userId}/2fa`);
  // Scrobbling (hub/src/scrobble.ts)
  push = () => this.call<HubPush>('GET', '/api/me/push');
  pushOn = () => this.call<HubPush>('POST', '/api/me/push', {});
  pushOff = () => this.call<HubPush>('DELETE', '/api/me/push');
  pushTest = () => this.call<{ ok: true }>('POST', '/api/me/push/test', {});
  pushSettings = () => this.call<{ server: string; hasToken: boolean }>('GET', '/api/admin/push');
  /** `server: ''` turns push off; `token: null` removes the saved one, leaving it out keeps it. */
  savePushSettings = (b: { server: string; token?: string | null }) => this.call<{ server: string; hasToken: boolean }>('PUT', '/api/admin/push', b);
  scrobbleAccounts = () => this.call<{ accounts: HubScrobbleAccount[]; lastfmAvailable: boolean }>('GET', '/api/me/scrobble');
  connectListenBrainz = (token: string) => this.call<{ account: HubScrobbleAccount }>('POST', '/api/me/scrobble/listenbrainz', { token });
  connectLastfm = (username: string, password: string) => this.call<{ account: HubScrobbleAccount }>('POST', '/api/me/scrobble/lastfm', { username, password });
  disconnectScrobble = (service: HubScrobbleAccount['service']) => this.call('DELETE', `/api/me/scrobble/${service}`);

  flags = () => this.call<{ flags: HubFlag[] }>('GET', '/api/flags');
  server = () => this.call<HubServerStatus>('GET', '/api/admin/server');
  library = () => this.call<HubLibraryStatus>('GET', '/api/admin/library');
  catalog = () => this.call<HubCatalogStatus>('GET', '/api/admin/catalog');
  scanCatalog = () => this.call<HubCatalogStatus>('POST', '/api/admin/catalog/scan', {});
  setCatalogServe = (b: { serve?: boolean; stream?: boolean; userData?: boolean }) => this.call<HubCatalogStatus>('PUT', '/api/admin/catalog', b);
  /** Turn Navidrome off (copying everyone's hearts and playlists first) or back on. */
  setNavidromeOff = (off: boolean, force = false) => this.call<HubCatalogStatus>('PUT', '/api/admin/catalog/navidrome', { off, force });
  containers = () => this.call<{ enabled: boolean; containers: HubContainer[] }>('GET', '/api/admin/docker');
  container = (name: string, action: 'start' | 'stop' | 'restart') =>
    this.call<{ name: string; state: string; status: string }>('POST', `/api/admin/docker/${encodeURIComponent(name)}/${action}`, {});
  containerLogs = (name: string, lines = 200) => this.call<{ name: string; logs: string }>('GET', `/api/admin/docker/${encodeURIComponent(name)}/logs?lines=${lines}`);
  setScanLogin = (b: { url: string; username: string; password?: string }) => this.call<HubLibraryStatus>('PUT', '/api/admin/library/navidrome', b);
  removeScanLogin = () => this.call<HubLibraryStatus>('DELETE', '/api/admin/library/navidrome');
  scanLibrary = () => this.call<HubLibraryStatus>('POST', '/api/admin/library/scan', {});
  /** A copy of the Hub's database, as a file to save. */
  async backup(): Promise<{ name: string; blob: Blob }> {
    const res = await http(`${this.url}/api/admin/backup`, { headers: { authorization: `Bearer ${this.token}` } });
    if (!res.ok) throw new HubError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error || `${res.status} error`);
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'wavelength-hub.db';
    return { name, blob: await res.blob() };
  }
  backups = () => this.call<HubBackups>('GET', '/api/admin/backups');
  setBackups = (b: { on?: boolean; keep?: number }) => this.call<HubBackups>('PUT', '/api/admin/backups', b);
  backupNow = () => this.call<HubBackups>('POST', '/api/admin/backups/run', {});
  /** One of the nightly copies, as a file to save. */
  async keptBackup(name: string): Promise<Blob> {
    const res = await http(`${this.url}/api/admin/backups/${encodeURIComponent(name)}`, { headers: { authorization: `Bearer ${this.token}` } });
    if (!res.ok) throw new HubError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error || `${res.status} error`);
    return res.blob();
  }
  /** Put a backup back. The Hub checks it and restarts to swap it in; HubError 409 = locked with another secret key. */
  async restore(file: Blob, force = false): Promise<{ users: number; admins: number; keyMismatch: boolean }> {
    const res = await http(`${this.url}/api/admin/restore${force ? '?force=1' : ''}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/vnd.sqlite3' },
      body: new Uint8Array(await file.arrayBuffer()),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; users: number; admins: number; keyMismatch: boolean };
    if (!res.ok) throw new HubError(res.status, data.error || `${res.status} error`);
    return data;
  }
  ratings = () => this.call<{ ratings: HubRating[]; overrides?: HubRatingOverride[] }>('GET', '/api/ratings');
  artwork = () => this.call<{ artwork: HubArtwork[] }>('GET', '/api/artwork');
  playlistCovers = () => this.call<{ covers: HubPlaylistCover[] }>('GET', '/api/playlist-covers');
  setPlaylistCover = (key: string, image: string) => this.call<{ cover: HubPlaylistCover }>('PUT', '/api/playlist-covers', { key, image });
  deletePlaylistCover = (key: string) => this.call('DELETE', `/api/playlist-covers/${encodeURIComponent(key)}`);
  kidStatus = (day: string) => this.call<{ kid: boolean; rules: KidRules; usedSeconds: number; pinSet: boolean }>('GET', `/api/me/kid?day=${day}`);
  listened = (day: string, seconds: number) => this.call<{ usedSeconds: number }>('POST', '/api/me/listened', { day, seconds });
  kidUnlock = (pin: string) => this.call<{ ok: true }>('POST', '/api/kid/unlock', { pin });

  // ---- admin (the Hub refuses these unless the user holds the permission) ----
  users = () => this.call<{ users: HubAdminUser[] }>('GET', '/api/admin/users');
  createUser = (b: { username: string; role: HubRole; displayName?: string; password?: string; ssoSubject?: string; autodownload?: boolean }) =>
    this.call<{ user: HubAdminUser }>('POST', '/api/admin/users', b);
  updateUser = (id: number, b: Partial<{ displayName: string; role: HubRole; password: string | null; ssoSubject: string | null; autodownload: boolean; disabled: boolean }>) =>
    this.call<{ user: HubAdminUser }>('PATCH', `/api/admin/users/${id}`, b);
  deleteUser = (id: number) => this.call('DELETE', `/api/admin/users/${id}`);
  /** Fold profile `id` into `into`: its sign-ins, devices and data move there, then it's deleted. */
  mergeUser = (id: number, into: number) => this.call<{ user: HubUser }>('POST', `/api/admin/users/${id}/merge`, { into });
  // how people sign in (hub/src/routes/signins.ts)
  ssoSettings = () => this.call<{ sso: HubSsoSettings; publicUrl: string }>('GET', '/api/admin/sso');
  saveSsoSettings = (sso: Partial<Omit<HubSsoSettings, 'locked' | 'problem' | 'oidcProblem' | 'oidcClientSecretSet' | 'oidcRedirectUri'> & { oidcClientSecret: string | null }>) =>
    this.call<{ sso: HubSsoSettings; publicUrl: string }>('PUT', '/api/admin/sso', { sso });
  checkOidc = (issuer?: string) => this.call<HubOidcCheck>('POST', '/api/admin/sso/oidc/check', issuer ? { issuer } : {});
  newProxySecret = () => this.call<{ secret: string }>('POST', '/api/admin/sso/secret', {});
  familyLogins = () => this.call<{ logins: HubFamilyLogin[] }>('GET', '/api/admin/family-logins');
  createFamilyLogin = (b: { familyId: number; username?: string; password?: string; ssoSubject?: string }) => this.call<{ login: HubFamilyLogin }>('POST', '/api/admin/family-logins', b);
  updateFamilyLogin = (id: number, b: Partial<{ username: string | null; password: string; ssoSubject: string | null; signOutEverywhere: boolean }>) => this.call<{ login: HubFamilyLogin }>('PATCH', `/api/admin/family-logins/${id}`, b);
  deleteFamilyLogin = (id: number) => this.call('DELETE', `/api/admin/family-logins/${id}`);
  invites = () => this.call<{ invites: HubInvite[] }>('GET', '/api/admin/invites');
  createInvite = (b: { role: HubRole; displayName?: string; autodownload?: boolean; days?: number; familyId?: number | null }) =>
    this.call<{ id: number; url: string; code: string; expiresAt: number }>('POST', '/api/admin/invites', b);
  cancelInvite = (id: number) => this.call('DELETE', `/api/admin/invites/${id}`);
  /** Make an account from an invite link (or its code) and sign this device in. */
  acceptInvite = (b: { code: string; username: string; password: string; displayName?: string; deviceName: string; platform: string }) => this.call<HubSession>('POST', '/auth/invite', b);
  devices = () => this.call<{ devices: (HubDevice & { username?: string; displayName?: string })[] }>('GET', '/api/admin/devices');
  signOutDevice = (id: number) => this.call('DELETE', `/api/admin/devices/${id}`);
  adminServices = () => this.call<{ services: HubAdminService[] }>('GET', '/api/admin/services');
  createService = (b: HubServiceInput) => this.call<{ service: HubAdminService }>('POST', '/api/admin/services', b);
  updateService = (id: number, b: HubServiceInput) => this.call<{ service: HubAdminService }>('PATCH', `/api/admin/services/${id}`, b);
  deleteService = (id: number) => this.call('DELETE', `/api/admin/services/${id}`);
  setServiceUser = (id: number, userId: number, secrets?: Record<string, string | null>) =>
    this.call<{ service: HubAdminService }>('PUT', `/api/admin/services/${id}/users/${userId}`, { secrets });
  /** One person's switch for one server; off keeps their own login. */
  setServiceAccess = (id: number, userId: number, on: boolean) =>
    this.call<{ service: HubAdminService; services: HubPersonService[] }>('PUT', `/api/admin/services/${id}/users/${userId}/access`, { on });
  personServices = (userId: number) => this.call<{ services: HubPersonService[] }>('GET', `/api/admin/users/${userId}/services`);
  /** `navidromeOff`: the Hub serves the music itself (older Hubs leave it out). */
  newPeople = () => this.call<{ newPeople: HubNewPeople; navidromeOff?: boolean }>('GET', '/api/admin/new-people');
  setNewPeople = (b: { navidromeAccount?: boolean; services?: Record<string, boolean | null> }) => this.call<{ newPeople: HubNewPeople }>('PUT', '/api/admin/new-people', b);
  /** Make a Navidrome account for someone with the admin login the Hub keeps, saved as their own login. */
  createNavidromeAccount = (id: number, userId: number) => this.call<{ service: HubAdminService }>('POST', `/api/admin/services/${id}/users/${userId}/navidrome-account`, {});
  playing = (b: { title: string; artist?: string; album?: string; source?: string } | { stopped: true }) => this.call('POST', '/api/me/playing', b);
  listening = () => this.call<{ listening: HubListening[] }>('GET', '/api/admin/listening');
  /** Internet radio stations kept on the Hub (hub/src/radioStations.ts); `imported` false while it still asks Navidrome. */
  radioStations = () => this.call<HubRadioList>('GET', '/api/radio/stations');
  addRadioStation = (b: { name: string; streamUrl: string; homePageUrl?: string; logoUrl?: string; genre?: string }) => this.call<HubRadioList>('POST', '/api/admin/radio/stations', b);
  updateRadioStation = (id: string, b: { name?: string; streamUrl?: string; homePageUrl?: string; logoUrl?: string; genre?: string }) => this.call<HubRadioList>('PUT', `/api/admin/radio/stations/${encodeURIComponent(id)}`, b);
  deleteRadioStation = (id: string) => this.call<HubRadioList>('DELETE', `/api/admin/radio/stations/${encodeURIComponent(id)}`);
  // this person's own Wavelength playlists and play history (lib/librarySync.ts)
  myPlaylists = () => this.call<{ playlists: HubPlaylist[] }>('GET', '/api/me/playlists');
  putMyPlaylists = (playlists: HubPlaylist[]) => this.call<{ playlists: HubPlaylist[] }>('PUT', '/api/me/playlists', { playlists });
  myHistory = () => this.call<{ history: { playedAt: number; track: Track }[] }>('GET', '/api/me/history');
  /** One song's file and tags (Navidrome song id; its album id helps a Hub whose catalog hasn't matched it yet). */
  tagSong = (id: string, albumId?: string) => this.call<HubTagSong>('GET', `/api/admin/tags/song/${encodeURIComponent(id)}${albumId ? `?album=${encodeURIComponent(albumId)}` : ''}`);
  artistMeta = (name: string) => this.call<HubArtistMeta>('GET', `/api/artist-meta?name=${encodeURIComponent(name)}`);
  setArtistMeta = (name: string, meta: { bio?: string; albumSort?: HubAlbumSort; members?: string[] | null; musicbrainz?: HubArtistMatch['musicbrainz']; deezer?: HubArtistMatch['deezer']; facts?: HubArtistFacts | null }) =>
    this.call<HubArtistMeta>('PUT', '/api/admin/artist-meta', { name, ...meta });
  /** Every artist matched by hand (404 on an older Hub). */
  artistMatches = () => this.call<{ matches: (HubArtistMatch & { name: string })[] }>('GET', '/api/artist-matches');
  /** An artist was renamed: every group listing them as a member lists the new name. */
  renameMember = (from: string, to: string) => this.call<{ groups: string[] }>('PUT', '/api/admin/artist-meta/member-rename', { from, to });
  /** Artists an admin marked as AI-generated (hub/src/routes/aiArtists.ts). */
  aiArtists = () => this.call<{ artists: AiArtist[] }>('GET', '/api/ai-artists');
  setAiArtist = (name: string, ai: boolean) => this.call<{ artist: AiArtist | null }>('PUT', '/api/admin/ai-artists', { name, ai });
  renameAiArtist = (from: string, to: string) => this.call<{ moved: boolean }>('POST', '/api/admin/ai-artists/rename', { from, to });
  /** Every album's and artist's styles, moods, collections and artist genres (404 on an older Hub). */
  itemTags = () => this.call<HubAllItemTags>('GET', '/api/item-tags');
  itemTagsOf = (kind: 'artist' | 'album', artist: string, title = '') => this.call<HubItemTags>('GET', `/api/item-tags/one?${new URLSearchParams({ kind, artist, ...(kind === 'album' && { title }) })}`);
  setItemTags = (kind: 'artist' | 'album', artist: string, title: string, lists: HubItemTagLists) => this.call<HubItemTags>('PUT', '/api/admin/item-tags', { kind, artist, ...(kind === 'album' && { title }), ...lists });
  renameItemTags = (kind: 'artist' | 'album', from: { artist: string; title?: string }, to: { artist: string; title?: string }) => this.call<{ moved: number }>('POST', '/api/admin/item-tags/rename', { kind, from, to });
  /** Every song with a style or mood (404 on an older Hub). */
  trackTags = () => this.call<{ tracks: HubTrackTags[] }>('GET', '/api/item-tags/tracks');
  trackTagsOf = (artist: string, album: string, title: string) => this.call<HubTrackTags>('GET', `/api/item-tags/track?${new URLSearchParams({ artist, album, title })}`);
  setTrackTags = (artist: string, album: string, title: string, lists: { styles?: string[]; moods?: string[] }) => this.call<HubTrackTags>('PUT', '/api/admin/track-tags', { artist, album, title, ...lists });
  renameTrackTags = (from: { artist: string; album: string; title: string }, to: { artist: string; album: string; title: string }) => this.call<{ moved: number }>('POST', '/api/admin/track-tags/rename', { from, to });
  tagAlbum = (albumId: string) => this.call<{ songs: HubTagSong[] }>('GET', `/api/admin/tags/album/${encodeURIComponent(albumId)}`);
  tagMatches = (artist: string, album: string) => this.call<{ candidates: HubTagMatch[] }>('GET', `/api/admin/tags/match?${new URLSearchParams({ artist, album })}`);
  /** One Save; pass the same `batch` id with each part of a big one so it stays one Save (lib/tagSave.ts). */
  saveTags = (label: string, changes: { path: string; tags: HubTags }[], batch?: string) => this.call<{ batch: string | null; changed: string[]; failed: { path: string; error: string }[] }>('PUT', '/api/admin/tags', { label, changes, ...(batch && { batch }) });
  /** Library care → Numbered titles, a page of Navidrome's songs at a time (no files read). 404 on an older Hub. */
  numberedTitles = (offset: number, limit: number) => this.call<{ fixes: TitleFixRow[]; scanned: number; total: number }>('GET', `/api/admin/tags/numbered?${new URLSearchParams({ offset: String(offset), limit: String(limit) })}`);
  /** Several albums' songs (Navidrome album ids), each with `albumId`; `missing` = files the Hub can't find. */
  tagAlbums = (albumIds: string[]) => this.call<{ songs: (HubTagSong & { albumId: string })[]; missing: string[] }>('GET', `/api/admin/tags/albums?ids=${albumIds.map(encodeURIComponent).join(',')}`);
  tagValues = () => this.call<{ artists: string[]; genres: string[] }>('GET', '/api/admin/tags/values');
  deleteAlbum = (albumId: string) => this.call<{ batch: string; label: string; files: number; failed: string[] }>('DELETE', `/api/admin/library/album/${encodeURIComponent(albumId)}`);
  trash = () => this.call<{ albums: HubTrashAlbum[] }>('GET', '/api/admin/trash');
  restoreAlbum = (batch: string) => this.call<{ files: number; failed: string[] }>('POST', `/api/admin/trash/${encodeURIComponent(batch)}/restore`, {});
  purgeAlbum = (batch: string) => this.call('DELETE', `/api/admin/trash/${encodeURIComponent(batch)}`);
  tagHistory = () => this.call<{ edits: HubTagEdit[] }>('GET', '/api/admin/tags/history');
  genreSettings = () => this.call<HubGenreSettings>('GET', '/api/admin/genres');
  /** `rules: null` goes back to the default rules. */
  saveGenreSettings = (b: { auto?: boolean; rules?: HubGenreRule[] | null }) => this.call<HubGenreSettings>('PUT', '/api/admin/genres', b);
  genreReview = () => this.call<HubGenreReview>('GET', '/api/admin/genres/review');
  plexImport = () => this.call<HubPlexImport>('GET', '/api/admin/plex-import');
  readPlex = (serviceId?: number) => this.call<HubPlexImport>('POST', '/api/admin/plex-import/read', serviceId === undefined ? {} : { serviceId });
  importPlex = (facets?: HubFacet[]) => this.call<HubPlexImport>('POST', '/api/admin/plex-import/apply', facets ? { facets } : {});
  applyGenres = (albums: { id: string; genre: string }[]) =>
    this.call<{ batch: string | null; label: string; changed: string[]; failed: { path: string; error: string }[]; missing: string[] }>('POST', '/api/admin/genres/apply', { albums });
  keepGenres = (ids: string[], keep = true) => this.call<HubGenreSettings>('POST', '/api/admin/genres/keep', { ids, keep });
  /** Joined artist credits (hub/src/credits.ts): whether new downloads' "A;B" credits become "A; B". */
  creditSettings = () => this.call<{ auto: boolean }>('GET', '/api/admin/credits');
  saveCreditSettings = (auto: boolean) => this.call<{ auto: boolean }>('PUT', '/api/admin/credits', { auto });
  undoTags = (batch: string) => this.call<{ undone: number; failed: { path: string; error: string }[] }>('POST', `/api/admin/tags/undo/${encodeURIComponent(batch)}`);
  importYoutube = (url: string) => this.call<{ tracks: { title: string; artist: string; duration?: number }[] }>('POST', '/api/import/youtube', { url });
  // Move from Spotify by signing in (hub/src/spotify.ts, views/SpotifyImport.tsx)
  spotifyStatus = () => this.call<HubSpotifyStatus>('GET', '/api/spotify');
  spotifyConnect = () => this.call<{ url: string }>('POST', '/api/spotify/connect');
  spotifyImport = () => this.call<{ job: HubSpotifyJob | null }>('GET', '/api/spotify/import');
  spotifyForget = () => this.call('DELETE', '/api/spotify/import');
  // remote control and handoff between this person's devices (lib/remote.ts)
  remoteWait = () => this.call<{ commands: HubRemoteCommand[] }>('GET', '/api/me/remote/wait');
  remoteState = (s: Omit<HubRemoteState, 'at'>) => this.call('PUT', '/api/me/remote/state', s);
  remoteLeave = () => this.call('DELETE', '/api/me/remote');
  remoteDevices = () => this.call<{ devices: HubRemoteDevice[] }>('GET', '/api/me/remote/devices');
  remoteCommand = (deviceId: number, c: Omit<HubRemoteCommand, 'id' | 'from' | 'at'>) => this.call('POST', '/api/me/remote/command', { deviceId, ...c });
  // listen together (lib/together.ts)
  parties = () => this.call<{ parties: { id: string; name: string; host: string; hostId?: number; members: number; joined: boolean; isHost: boolean }[] }>('GET', '/api/together');
  // house activity (lib/houseActivity.ts)
  activityReport = (r: ActivityReport) => this.call('PUT', '/api/me/activity', r);
  activityClear = () => this.call('DELETE', '/api/me/activity');
  houseActivity = () => this.call<HouseActivity>('GET', '/api/activity');
  startParty = (b: { name?: string; guestsAdd?: boolean; guestsControl?: boolean }) => this.call<HubParty>('POST', '/api/together', b);
  joinParty = (id: string) => this.call<HubParty>('POST', `/api/together/${encodeURIComponent(id)}/join`, {});
  leaveParty = (id: string) => this.call('POST', `/api/together/${encodeURIComponent(id)}/leave`, {});
  setParty = (id: string, b: { guestsAdd?: boolean; guestsControl?: boolean }) => this.call<HubParty>('PATCH', `/api/together/${encodeURIComponent(id)}`, b);
  connectHomeAssistant = () => this.call<{ token: string; url: string; deviceId: number }>('POST', '/api/me/homeassistant', {});
  connectAssistant = (name: string) => this.call<{ token: string; url: string; deviceId: number }>('POST', '/api/me/assistant', { name });
  partyJam = (id: string, on: boolean) => this.call<HubParty>('POST', `/api/together/${encodeURIComponent(id)}/jam`, { on });
  partyState = (id: string, s: Omit<HubParty['state'], 'at'>) => this.call('PUT', `/api/together/${encodeURIComponent(id)}/state`, s);
  partyRequest = (id: string, r: { action: HubPartyRequest['action']; tracks?: Track[]; value?: number; index?: number }) => this.call('POST', `/api/together/${encodeURIComponent(id)}/request`, r);
  partyWait = (id: string, version: number) => this.call<{ party: HubParty | null; requests: HubPartyRequest[] }>('GET', `/api/together/${encodeURIComponent(id)}/wait?version=${version}`);
  rewindPeriods = () => this.call<{ periods: { year: number; month: number; plays: number }[] }>('GET', `/api/me/rewind/periods?tz=${new Date().getTimezoneOffset()}`);
  rewind = (year: number, month?: number) =>
    this.call<HubRewind>('GET', `/api/me/rewind?${new URLSearchParams({ year: String(year), ...(month && { month: String(month) }), tz: String(new Date().getTimezoneOffset()) })}`);
  addMyHistory = (plays: { playedAt: number; track: Track }[]) => this.call('POST', '/api/me/history', { plays });
  removeServiceUser = (id: number, userId: number) => this.call<{ service: HubAdminService }>('DELETE', `/api/admin/services/${id}/users/${userId}`);
  allRequests = (status?: string) => this.call<{ requests: HubRequest[] }>('GET', `/api/admin/requests${status ? `?status=${status}` : ''}`);
  approveRequest = (id: number, bitrate?: number, slskd?: { username: string; files: { filename: string; size: number }[] }) =>
    this.call<{ request: HubRequest }>('POST', `/api/admin/requests/${id}/approve`, { bitrate, slskd });

  slskdTest = () => this.call<{ message: string }>('POST', '/api/slskd/test', {});
  slskdSearch = (query: string) => this.call<{ id: string }>('POST', '/api/slskd/searches', { query });
  slskdResults = (id: string) => this.call<{ done: boolean; responses: number; folders: SlskdFolder[] }>('GET', `/api/slskd/searches/${encodeURIComponent(id)}`);
  slskdDownload = (f: Pick<SlskdFolder, 'username' | 'files' | 'name'>) => this.call<{ ok: true; files: number }>('POST', '/api/slskd/downloads', { username: f.username, files: f.files, label: f.name });
  slskdDownloads = () => this.call<{ downloads: SlskdDownload[] }>('GET', '/api/slskd/downloads');
  rejectRequest = (id: number, reason?: string) => this.call<{ request: HubRequest }>('POST', `/api/admin/requests/${id}/reject`, { reason });
  haveRequest = (id: number) => this.call<{ request: HubRequest }>('POST', `/api/admin/requests/${id}/have`, {});
  deleteRequest = (id: number) => this.call('DELETE', `/api/admin/requests/${id}`);
  saveRatings = (albums: HubAlbumRating[]) => this.call<{ saved: number }>('POST', '/api/admin/ratings', { albums });
  clearRatings = () => this.call('DELETE', '/api/admin/ratings');
  /** Explicit or clean by hand; `rating: ''` goes back to automatic (the tag and the library check). */
  setRatingOverride = (o: { kind: 'album' | 'track'; artist: string; album: string; title?: string; rating: HubRatingOverride['rating'] | '' }) =>
    this.call<{ ok: true }>('PUT', '/api/admin/rating-overrides', o);
  findArt = (kind: HubArtwork['kind'], artist: string, album = '') =>
    this.call<{ candidates: HubArtCandidate[]; failed: string[] }>('GET', `/api/admin/artwork/search?${new URLSearchParams({ kind, artist, album })}`);
  setArtwork = (b: HubArtworkInput) => this.call<{ artwork: HubArtwork }>('PUT', '/api/admin/artwork', b);
  deleteArtwork = (id: number) => this.call('DELETE', `/api/admin/artwork/${id}`);
  setFlag = (b: { kind: HubFlag['kind']; artist: string; title?: string; version?: FlagVersion; verdict: HubFlag['verdict'] }) => this.call<{ flag: HubFlag }>('POST', '/api/admin/flags', b);
  deleteFlag = (id: number) => this.call('DELETE', `/api/admin/flags/${id}`);
  adminKids = (day: string) => this.call<{ pinSet: boolean; kids: { userId: number; displayName: string; rules: KidRules; usedSeconds: number }[] }>('GET', `/api/admin/kids?day=${day}`);
  setKidRules = (userId: number, rules: Partial<KidRules>) => this.call<{ rules: KidRules }>('PUT', `/api/admin/kids/${userId}`, rules);
  setKidPin = (pin: string | null, familyId?: number) => this.call<{ pinSet: boolean }>('PUT', '/api/admin/kid-pin', { pin, ...(familyId && { familyId }) });
  // families (docs/HUB.md "Families"): the Hub admin
  families = () => this.call<{ families: HubFamily[] }>('GET', '/api/admin/families');
  createFamily = (b: Partial<Omit<HubFamily, 'id' | 'people'>> & { name: string }) => this.call<{ family: HubFamily }>('POST', '/api/admin/families', b);
  updateFamily = (id: number, b: Partial<Omit<HubFamily, 'id' | 'people'>>) => this.call<{ family: HubFamily }>('PATCH', `/api/admin/families/${id}`, b);
  deleteFamily = (id: number) => this.call('DELETE', `/api/admin/families/${id}`);
  setUserFamily = (userId: number, familyId: number | null, manager = false) => this.call<{ user: HubUser }>('PUT', `/api/admin/users/${userId}/family`, { familyId, manager });
  clearSwitchPin = (userId: number) => this.call<{ user: HubUser }>('DELETE', `/api/admin/users/${userId}/switch-pin`);
  /** familyId 0 = the whole Hub. */
  sharedKeys = (familyId = 0) => this.call<{ keys: HubSharedKey[]; env: { lastfmKey: boolean; lastfmSecret: boolean; fanart: boolean } }>('GET', `/api/admin/keys?familyId=${familyId}`);
  saveSharedKeys = (familyId: number, values: Partial<Record<HubSharedKeyName, string | null>>) => this.call<{ keys: HubSharedKey[] }>('PUT', '/api/admin/keys', { familyId, values });
  setServiceFamilies = (id: number, ids: number[]) => this.call<{ service: HubAdminService }>('PUT', `/api/admin/services/${id}/families`, { ids });
  // a family's managers
  myFamilyAdmin = () => this.call<{ family: HubFamily; people: HubFamilyMember[]; keys?: HubSharedKey[] }>('GET', '/api/family');
  addFamilyMember = (b: { username: string; displayName?: string; role: 'member' | 'kid'; password: string }) => this.call<{ user: HubFamilyMember }>('POST', '/api/family/users', b);
  updateFamilyMember = (id: number, b: Partial<{ displayName: string; role: 'member' | 'kid'; password: string; disabled: boolean }>) => this.call<{ user: HubFamilyMember }>('PATCH', `/api/family/users/${id}`, b);
  setFamilyGuardians = (kidId: number, ids: number[]) => this.call<{ ok: true }>('PUT', `/api/family/users/${kidId}/guardians`, { ids });
  saveFamilyKeys = (values: Partial<Record<HubSharedKeyName, string | null>>) => this.call<{ keys: HubSharedKey[] }>('PUT', '/api/family/keys', { values });
  // everyone: switching profiles on a shared device
  myFamily = () => this.call<{ name?: string | null; people: HubFamilyPerson[] }>('GET', '/api/me/family');
  setSwitchPin = (pin: string | null) => this.call<{ user: HubUser }>('PUT', '/api/me/switch-pin', { pin });
  switchTo = (userId: number, pin: string | undefined, device: { deviceName: string; platform: string }) => this.call<HubSession>('POST', '/api/me/switch', { userId, pin, ...device });
  // AI DJ
  djStatus = () => this.call<HubDjStatus>('GET', '/api/dj');
  djChats = () => this.call<{ chats: HubDjChat[]; spent: number; limit: number | null }>('GET', '/api/dj/chats');
  djChat = (id: number) => this.call<{ chat: HubDjChat; messages: HubDjEntry[]; calls: HubDjCall[] | null; full: boolean }>('GET', `/api/dj/chats/${id}`);
  djDeleteChat = (id: number) => this.call('DELETE', `/api/dj/chats/${id}`);
  djSend = (chatId: number | null, message: string) => this.call<HubDjTurn>('POST', '/api/dj/chat', { chatId: chatId ?? undefined, message });
  djToolResults = (chatId: number, results: { id: string; content: string; isError?: boolean }[]) => this.call<HubDjTurn>('POST', `/api/dj/chats/${chatId}/tools`, { results });
  /** The talking DJ's spoken link before `next` (needs the djVoice feature). */
  djPatter = (b: { previous?: { title: string; artist?: string; album?: string; year?: number }; next: { title: string; artist?: string; album?: string; year?: number }; name?: string; style?: string }) =>
    this.call<{ text: string; spent: number; limit: number | null }>('POST', '/api/dj/patter', b);
  /** DJ mode's next segment (hub/src/dj/station.ts; needs the djMode feature). */
  djStation = (b: { kind?: HubStationKind; ask?: string; playlist?: { name: string; songs: { title: string; artist: string }[] }; previous?: HubStationKind; recent?: { title: string; artist: string }[]; name?: string; style?: string; talk?: boolean }) =>
    this.call<HubStationSegment>('POST', '/api/dj/station', b);
  /** The talking DJ's Hub voices (Kokoro or OpenAI); `engine: 'device'` = read it with this device's voice. */
  djVoice = () => this.call<HubDjVoiceInfo>('GET', '/api/dj/voice');
  /** An MP3 of `text` in the Hub's voice. */
  djSpeak = (b: { text: string; voice?: string; speed?: number; style?: string }) => this.blob('/api/dj/speak', b);
  /** How spoken requests are understood (lib/voiceInput.ts): the device's own recognition, or Whisper / OpenAI on the Hub. */
  djListenEngine = () => this.call<{ engine: 'device' | 'whisper' | 'openai' }>('GET', '/api/dj/listen');
  /** A recorded request → its words. */
  async djListen(audio: Blob, seconds: number): Promise<string> {
    const headers: Record<string, string> = { 'content-type': audio.type || 'audio/webm' };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    const res = await http(`${this.url}/api/dj/listen?seconds=${Math.round(seconds)}`, { method: 'POST', headers, body: await audio.arrayBuffer() });
    const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
    if (!res.ok) throw new HubError(res.status, data.error || `${res.status} ${res.statusText || 'error'}`, false);
    return data.text ?? '';
  }
  /** "What's this song?" (lib/songId.ts): whether this person can use it. */
  songIdStatus = () => this.call<SongIdStatus>('GET', '/api/song-id');
  /** A clip (from the microphone or what's playing) → the song, or null. */
  async songId(clip: Blob): Promise<SongIdAnswer> {
    const type = /^audio\//.test(clip.type) ? clip.type : 'audio/mpeg';
    const headers: Record<string, string> = { 'content-type': type };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    const res = await http(`${this.url}/api/song-id`, { method: 'POST', headers, body: await clip.arrayBuffer() });
    const data = (await res.json().catch(() => ({}))) as SongIdAnswer & { error?: string };
    if (!res.ok) throw new HubError(res.status, data.error || `${res.status} ${res.statusText || 'error'}`, false);
    return { match: data.match ?? null, ...(data.hidden && { hidden: true }) };
  }
  adminSongId = () => this.call<SongIdAdmin>('GET', '/api/admin/song-id');
  saveAdminSongId = (b: SongIdAdminPut) => this.call<SongIdAdmin>('PUT', '/api/admin/song-id', b);
  djAdminVoice = () => this.call<HubDjVoiceInfo>('GET', '/api/admin/dj/voice');
  testDjVoice = (b: { voice?: string; text?: string }) => this.blob('/api/admin/dj/voice/test', b);
  djAdmin = () => this.call<HubDjAdmin>('GET', '/api/admin/dj');
  /** `apiKey`: a new key, '' to remove it, left out to keep it. */
  saveDjAdmin = (b: Omit<Partial<HubDjSettings>, 'voice'> & { voice?: Partial<HubDjVoiceSettings>; apiKey?: string; openaiKey?: string; ollamaKey?: string }) => this.call<HubDjAdmin>('PUT', '/api/admin/dj', b);
  setDjAccess = (userId: number, b: { enabled?: boolean; monthlyLimit?: number | null }) => this.call('PUT', `/api/admin/dj/users/${userId}`, b);
  testDj = (which: 'chat' | 'quick' = 'chat') => this.call<{ message: string }>('POST', '/api/admin/dj/test', { which });
  /** The models on the Hub's Ollama server. */
  djOllamaModels = () => this.call<{ models: { name: string; tools: boolean; size: number }[]; error: string | null }>('GET', '/api/admin/dj/ollama');
  audit = (limit = 50) => this.call<{ entries: HubAuditEntry[] }>('GET', `/api/admin/audit?limit=${limit}`);
}
