import type { Track } from './types';
import type { IndexedSong } from '../../hub/src/api/library';

/**
 * The shapes the Hub's API sends and takes (hub/src/routes), as the app reads them. Types only; HubClient in hub.ts
 * makes the calls. Import them from either file.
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

/**
 * person: each person's own Autodownload switch · auto: grown-ups download straight away · request: everyone requests
 * · off: nothing.
 */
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
  /**
   * Audiobookshelf: this device's key for the Hub's relay at `/api/abs/<id>/…` (covers and audio). Older Hubs don't
   * send it.
   */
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

/**
 * How an artist page orders that artist's albums (hub/src/routes/artistMeta.ts); '' is the app's default, newest
 * first.
 */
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

/**
 * Cover art an admin picked on the Hub (docs/HUB.md "Cover art"). `url` is a path on the Hub; `album` is '' for an
 * artist.
 */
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
  /**
   * who sent the song: the Hub from the music folder, Navidrome through the Hub, Navidrome directly (absent on older
   * Hubs)
   */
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
  /**
   * `songs`: library songs from the Hub's index (an AI assistant's pick, hub/src/routes/mcp.ts), of the Navidrome at
   * `server`
   */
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

export const isPick = (r: unknown): r is HubPickResponse => !!r && typeof r === 'object' && 'pick' in r;
