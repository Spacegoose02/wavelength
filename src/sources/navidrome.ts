import { mbidOf } from '../lib/mbid';
import { splitGenres } from '../lib/genreNames';
import { hubClient } from '../store/hub';
import SparkMD5 from 'spark-md5';
import { withoutTrackNumber } from '../lib/trackTitles';
import { getJson, http, qs, trimSlash } from '../lib/http';
import type { SongFacts } from '../lib/smartPlaylists';
import type { Lyrics } from '../lib/lyrics';
import { appearsOnSongs, type CreditedSong } from '../lib/appearsOn';
import { tidyCredit } from '../lib/songIssues';
import type { Album, Artist, HistoryEntry, MusicSource, ReplayGain, SearchResults, ServerPlaylist, SourceConfig, Station, Track } from './types';

/** Navidrome (or any Subsonic-compatible server) via the Subsonic REST API. */

/** OpenSubsonic `explicitStatus`: 'explicit', 'clean', or '' when the file doesn't say. */
const rating = (v: unknown) => (v === 'explicit' || v === 'clean' ? v : undefined);

/** OpenSubsonic `replayGain` → ours; undefined when the file has no loudness tags. */
function replayGain(r: any): ReplayGain | undefined {
  if (!r) return undefined;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const out: ReplayGain = { trackGain: num(r.trackGain), albumGain: num(r.albumGain), trackPeak: num(r.trackPeak), albumPeak: num(r.albumPeak) };
  return out.trackGain === undefined && out.albumGain === undefined ? undefined : out;
}
export class NavidromeSource implements MusicSource {
  private ndToken?: string;
  constructor(public config: SourceConfig) {}

  /** Navidrome's own REST API (not Subsonic) — needed for per-track play history. */
  private async native(path: string, retry = true): Promise<any> {
    const base = trimSlash(this.config.url);
    if (!this.ndToken) {
      const login = await getJson(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: this.config.username, password: this.config.password }),
      });
      this.ndToken = login.token;
    }
    const res = await http(`${base}${path}`, { headers: { 'x-nd-authorization': `Bearer ${this.ndToken}` } });
    if (res.status === 401 && retry) {
      this.ndToken = undefined;
      return this.native(path, false);
    }
    if (!res.ok) throw new Error(`${res.status} from Navidrome`);
    return res.json();
  }

  /**
   * A Subsonic address with the login in it. Each call gets a fresh salt; pictures get the same one every time
   * (`stable`), so a cover has one address for good and the webview's cache keeps it between visits and launches.
   * With a new salt each time, every cover was fetched again on every launch (or when the library reloaded), which is
   * what left Browse and genre pages blank for half a minute.
   */
  private url(method: string, params: Record<string, string | number | undefined | string[] | number[]> = {}, stable = false) {
    const salt = stable ? this.picSalt : Math.random().toString(36).slice(2, 10);
    const auth = {
      u: this.config.username ?? '',
      t: SparkMD5.hash((this.config.password ?? '') + salt),
      s: salt,
      v: '1.16.1',
      c: 'Wavelength',
      f: 'json',
    };
    return `${trimSlash(this.config.url)}/rest/${method}?${qs({ ...auth, ...params })}`;
  }

  private async call(method: string, params?: Record<string, string | number | undefined | string[] | number[]>) {
    const json = await getJson(this.url(method, params));
    const res = json['subsonic-response'];
    if (res?.status !== 'ok') throw new Error(res?.error?.message ?? 'Subsonic request failed');
    return res;
  }

  /** The salt for picture addresses: fixed for this source and login, and not made from the password. */
  private get picSalt() {
    return SparkMD5.hash(`wavelength-cover|${this.config.id}|${this.config.url ?? ''}|${this.config.username ?? ''}`).slice(0, 10);
  }

  private cover(id?: string) {
    return id ? this.url('getCoverArt', { id, size: 500 }, true) : undefined;
  }

  private album = (a: any): Album => ({
    id: a.id,
    sourceId: this.config.id,
    title: a.name ?? a.title ?? a.album,
    // "Lil Durk;Drake" shows as "Lil Durk feat. Drake" (the first artist is the main one) until the tag is tidied
    artist: a.artist ? tidyCredit(a.artist) : 'Unknown artist',
    artistId: a.artistId,
    year: a.year,
    coverUrl: this.cover(a.coverArt),
    trackCount: a.songCount,
    explicit: rating(a.explicitStatus),
    addedAt: a.created ? Date.parse(a.created) : undefined,
    // OpenSubsonic lists every genre; plain Subsonic gives one tag, which may hold several ("Pop; Dance")
    genres: splitGenres(Array.isArray(a.genres) && a.genres.length ? a.genres.map((g: { name?: string }) => g.name ?? '') : a.genre),
    // OpenSubsonic: the release type tags (lib/releaseKind.ts splits an artist's albums into Albums / Singles & EPs)
    releaseTypes: Array.isArray(a.releaseTypes) && a.releaseTypes.length ? a.releaseTypes.map(String) : undefined,
    compilation: a.isCompilation === true || undefined,
    plays: Number(a.playCount) || undefined,
    playedAt: typeof a.played === 'string' && a.played ? Date.parse(a.played) || undefined : undefined,
    rating: Number(a.userRating) || undefined,
    starred: a.starred ? true : undefined,
    labels: Array.isArray(a.recordLabels) && a.recordLabels.length ? a.recordLabels.map((l: { name?: string }) => l.name ?? '').filter(Boolean) : undefined,
  });

  private artist = (a: any): Artist => ({
    id: a.id,
    sourceId: this.config.id,
    name: a.name,
    coverUrl: a.coverArt ? this.cover(a.coverArt) : a.artistImageUrl,
    albumCount: a.albumCount,
    mbid: mbidOf(a.musicBrainzId),
  });

  private track = (s: any): Track => ({
    id: s.id,
    sourceId: this.config.id,
    kind: 'track',
    title: withoutTrackNumber(s.title ?? '', s.track, s.artist),
    artist: s.artist ? tidyCredit(s.artist) : 'Unknown artist',
    album: s.album,
    albumId: s.albumId,
    duration: s.duration,
    trackNumber: s.track,
    discNumber: s.discNumber,
    coverUrl: this.cover(s.coverArt),
    streamUrl: this.url('stream', { id: s.id }),
    starred: !!s.starred,
    explicit: rating(s.explicitStatus),
    replayGain: replayGain(s.replayGain),
  });

  /** A song in Subsonic's own fields (as the Hub sends them, hub/src/libraryIndex.ts) as a playable track here. */
  fromSubsonic(s: Record<string, unknown>): Track {
    return this.track(s);
  }

  /** The Hub's search answer (hub/src/api/library.ts), in Subsonic's fields, as this server's results. */
  fromSubsonicSearch(r: { songs: object[]; albums: object[]; artists: { id: string }[] }): Partial<SearchResults> {
    return {
      // an artist the Hub only knows by name can't be opened here
      artists: r.artists.filter((a) => !a.id.startsWith('name:')).map(this.artist),
      albums: r.albums.map(this.album),
      tracks: r.songs.map(this.track),
    };
  }

  /**
   * OpenSubsonic `getLyricsBySongId` (Navidrome 0.53+, and the Hub with Navidrome off): lyrics from tags or a .lrc
   * file. Synced preferred. The Hub also sends each line's word times (`words`, from enhanced LRC).
   */
  async getLyrics(t: Track): Promise<Lyrics | undefined> {
    if (t.kind !== 'track') return undefined;
    const res = await this.call('getLyricsBySongId', { id: t.id });
    const list: any[] = res.lyricsList?.structuredLyrics ?? [];
    const best = list.find((l) => l.synced && l.line?.length) ?? list.find((l) => l.line?.length);
    if (!best) return undefined;
    const offset = (Number(best.offset) || 0) / 1000;
    const at = (ms: unknown) => Math.max(0, (Number(ms) || 0) / 1000 - offset);
    return {
      synced: !!best.synced,
      // only the Hub says where in the files they were
      source: best.source ? 'your music files' : 'Navidrome',
      lines: best.line.map((l: any) => {
        const words = best.synced && Array.isArray(l.words) ? l.words.filter((w: any) => typeof w?.value === 'string').map((w: any) => ({ time: at(w.start), text: String(w.value), ...(Number(w.end) > Number(w.start) && { end: at(w.end) }) })) : [];
        return { text: String(l.value ?? '').trim(), time: best.synced ? at(l.start) : undefined, ...(words.length > 1 && { words }) };
      }),
    };
  }

  /** Build a playable track from just an id (e.g. a SubWave like — same Navidrome library). */
  trackFromId(id: string, meta: { title?: string; artist?: string; album?: string; albumId?: string; duration?: number } = {}): Track {
    // the album's cover when the album is known: one picture for all its songs (the browser and the server keep it
    // once), and a song whose own file has no picture still gets one
    return this.track({ id, coverArt: meta.albumId ? `al-${meta.albumId}` : id, title: meta.title ?? 'Unknown', artist: meta.artist, album: meta.album, albumId: meta.albumId, duration: meta.duration });
  }

  /** The library's genres, most songs first (Subsonic getGenres). */
  async getGenres(): Promise<{ name: string; songs: number }[]> {
    const list = ((await this.call('getGenres')).genres?.genre ?? []) as { value: string; songCount?: number }[];
    return list.map((g) => ({ name: g.value, songs: g.songCount ?? 0 })).filter((g) => g.name).sort((a, b) => b.songs - a.songs);
  }

  /**
   * Songs with what smart playlists filter on (lib/smartPlaylists.ts): every song in a genre, or without one a
   * random sample of the library (Subsonic allows 500 at a time). At most `max`.
   */
  async songsWithFacts(q: { genre?: string; fromYear?: number; toYear?: number }, max = 3000): Promise<{ track: Track; facts: SongFacts }[]> {
    const raw: any[] = [];
    if (q.genre) {
      for (let offset = 0; offset < max; offset += 500) {
        const page = (await this.call('getSongsByGenre', { genre: q.genre, count: 500, offset })).songsByGenre?.song ?? [];
        raw.push(...page);
        if (page.length < 500) break;
      }
    } else {
      const seen = new Set<string>();
      // a few random draws, so a big library gets a fair sample
      for (let i = 0; i < Math.ceil(max / 500) && raw.length < max; i++) {
        const page = (await this.call('getRandomSongs', { size: 500, fromYear: q.fromYear, toYear: q.toYear })).randomSongs?.song ?? [];
        const fresh = page.filter((s: any) => !seen.has(s.id) && seen.add(s.id));
        raw.push(...fresh);
        if (fresh.length < 50) break;
      }
    }
    return this.withFacts(raw);
  }

  /** An album's songs with what smart playlists filter on (lib/smartPlaylists.ts, rules on styles, moods or collections). */
  async albumSongsWithFacts(albumId: string): Promise<{ track: Track; facts: SongFacts }[]> {
    const album = (await this.call('getAlbum', { id: albumId })).album;
    // the record label is the album's (OpenSubsonic recordLabels), not each song's
    const label = Array.isArray(album?.recordLabels) ? album.recordLabels.map((l: { name?: string }) => l.name).filter(Boolean).join('; ') : undefined;
    return this.withFacts(album?.song ?? [], label || undefined);
  }

  private withFacts(raw: any[], label?: string): { track: Track; facts: SongFacts }[] {
    const time = (v: unknown) => (typeof v === 'string' && v ? Date.parse(v) || undefined : undefined);
    return raw.map((s) => ({
      track: this.track(s),
      facts: {
        rating: Number(s.userRating) || 0,
        starred: !!s.starred,
        plays: Number(s.playCount) || 0,
        playedAt: time(s.played),
        addedAt: time(s.created),
        year: Number(s.year) || undefined,
        genre: typeof s.genre === 'string' ? s.genre : Array.isArray(s.genres) ? s.genres.map((g: { name: string }) => g.name).join('; ') : undefined,
        format: typeof s.suffix === 'string' ? s.suffix.toLowerCase() : undefined,
        bitRate: Number(s.bitRate) || undefined,
        label,
        path: typeof s.path === 'string' ? s.path : undefined,
      },
    }));
  }

  async getFavorites() {
    const r = await this.call('getStarred2');
    const s = r.starred2 ?? {};
    return {
      tracks: (s.song ?? []).map(this.track),
      albums: (s.album ?? []).map(this.album),
      artists: (s.artist ?? []).map(this.artist),
    };
  }

  async setFavorite(track: Track, on: boolean) {
    await this.call(on ? 'star' : 'unstar', { id: track.id });
  }

  async test() {
    const r = await this.call('ping');
    return `Connected — ${r.type ?? 'subsonic'} ${r.serverVersion ?? r.version}`;
  }

  async getAlbums() {
    const out: Album[] = [];
    for (let offset = 0; offset < 50_000; offset += 500) {
      const r = await this.call('getAlbumList2', { type: 'alphabeticalByName', size: 500, offset });
      const page = r.albumList2?.album ?? [];
      out.push(...page.map(this.album));
      if (page.length < 500) break;
    }
    return out;
  }

  async getRecentAlbums(limit = 24) {
    const r = await this.call('getAlbumList2', { type: 'newest', size: Math.min(limit, 500) });
    return (r.albumList2?.album ?? []).map(this.album);
  }

  async getArtists() {
    const r = await this.call('getArtists');
    return (r.artists?.index ?? []).flatMap((i: any) => i.artist ?? []).map(this.artist);
  }

  async getArtistAlbums(artistId: string) {
    const r = await this.call('getArtist', { id: artistId });
    return (r.artist?.album ?? []).map(this.album);
  }

  /**
   * Albums by other artists where this one is featured on a song (lib/appearsOn.ts). Navidrome's search finds songs
   * that name the artist in their artists or title; the album artist must be someone else. At most 1500 songs.
   */
  async getAppearsOn(artist: { id: string; name: string }, ownAlbumIds: string[] = []): Promise<Album[]> {
    const raw: any[] = [];
    for (let offset = 0; offset < 1500; offset += 500) {
      const page = (await this.call('search3', { query: artist.name, artistCount: 0, albumCount: 0, songCount: 500, songOffset: offset })).searchResult3?.song ?? [];
      raw.push(...page);
      if (page.length < 500) break;
    }
    const songs = raw.map((s): CreditedSong & { raw: any } => ({
      raw: s,
      albumId: s.albumId,
      title: s.title ?? '',
      artist: s.artist,
      artists: Array.isArray(s.artists) ? s.artists : undefined,
      albumArtist: s.displayAlbumArtist ?? (Array.isArray(s.albumArtists) ? s.albumArtists.map((a: any) => a.name).join(', ') : undefined),
      albumArtistIds: Array.isArray(s.albumArtists) ? s.albumArtists.map((a: any) => a.id).filter(Boolean) : undefined,
    }));
    return appearsOnSongs(songs, { ids: new Set([artist.id]), name: artist.name }, new Set(ownAlbumIds)).map(({ raw: s }) =>
      this.album({ id: s.albumId, name: s.album, artist: s.displayAlbumArtist ?? s.artist, year: s.year, coverArt: s.coverArt ?? s.albumId }),
    );
  }

  async getAlbumTracks(albumId: string) {
    const r = await this.call('getAlbum', { id: albumId });
    return (r.album?.song ?? []).map(this.track);
  }

  /** Navidrome's top songs for an artist, from Last.fm when the server has it set up; empty otherwise. */
  async getTopSongs(artistName: string, count = 10) {
    const r = await this.call('getTopSongs', { artist: artistName, count });
    return (r.topSongs?.song ?? []).map(this.track);
  }

  async search(q: string): Promise<Partial<SearchResults>> {
    const r = await this.call('search3', { query: q, artistCount: 20, albumCount: 30, songCount: 60 });
    const s = r.searchResult3 ?? {};
    return {
      artists: (s.artist ?? []).map(this.artist),
      albums: (s.album ?? []).map(this.album),
      tracks: (s.song ?? []).map(this.track),
    };
  }

  /**
   * The Hub's own Navidrome keeps its radio stations on the Hub once the Hub has copied them (hub/src/radioStations.ts),
   * with Navidrome's ids, so the saved order and hidden stations still match. Other Navidromes, and a Hub that hasn't
   * copied them yet, answer as before.
   */
  private async hubStations() {
    if (!this.config.hubId) return null;
    const c = hubClient();
    if (!c) return null;
    const r = await c.radioStations().catch(() => null);
    return r?.imported ? { c, list: r.stations } : null;
  }

  async getStations(): Promise<Station[]> {
    const hub = await this.hubStations();
    if (hub) return hub.list.map((s) => ({ id: s.id, sourceId: this.config.id, name: s.name, streamUrl: s.streamUrl, homepage: s.homePageUrl || undefined, favicon: s.logoUrl || undefined, genre: s.genre || undefined }));
    const r = await this.call('getInternetRadioStations');
    return (r.internetRadioStations?.internetRadioStation ?? []).map((s: any) => ({
      id: s.id,
      sourceId: this.config.id,
      name: s.name,
      streamUrl: s.streamUrl,
      homepage: s.homePageUrl,
    }));
  }

  async addStation(st: { name: string; streamUrl: string; homepage?: string; logo?: string; genre?: string }) {
    const hub = await this.hubStations();
    if (hub) {
      await hub.c.addRadioStation({ name: st.name, streamUrl: st.streamUrl, homePageUrl: st.homepage || undefined, logoUrl: st.logo || undefined, genre: st.genre || undefined });
      return;
    }
    // a Navidrome the Hub doesn't keep stations for: no logos there, and only its admins may add
    await this.call('createInternetRadioStation', { name: st.name, streamUrl: st.streamUrl, homepageUrl: st.homepage || undefined });
  }

  async setStationLogo(id: string, logo: string) {
    const hub = await this.hubStations();
    if (!hub) throw new Error('Only stations kept on the Wavelength Hub can have a logo');
    await hub.c.updateRadioStation(id, { logoUrl: logo });
  }

  async updateStation(id: string, st: { name: string; streamUrl: string; homepage?: string; logo?: string; genre?: string }) {
    const hub = await this.hubStations();
    if (hub) {
      await hub.c.updateRadioStation(id, { name: st.name, streamUrl: st.streamUrl, homePageUrl: st.homepage ?? '', logoUrl: st.logo ?? '', genre: st.genre ?? '' });
      return;
    }
    // a Navidrome the Hub doesn't keep stations for: name and links only, and only its admins may change them
    await this.call('updateInternetRadioStation', { id, name: st.name, streamUrl: st.streamUrl, homepageUrl: st.homepage || undefined });
  }

  async deleteStation(id: string) {
    const hub = await this.hubStations();
    if (hub) {
      await hub.c.deleteRadioStation(id);
      return;
    }
    // Navidrome answers non-admins with a Subsonic error 50 ("not authorized"), which `call` throws
    await this.call('deleteInternetRadioStation', { id });
  }

  async getHistory(): Promise<HistoryEntry[]> {
    const songs: any[] = await this.native(`/api/song?${qs({ _start: 0, _end: 150, _sort: 'play_date', _order: 'DESC' })}`);
    return songs
      .filter((s) => s.playDate)
      .map((s) => ({
        track: this.track({ ...s, track: s.trackNumber, coverArt: s.albumId }),
        playedAt: Date.parse(s.playDate),
        playCount: s.playCount,
      }));
  }

  async getRecentlyPlayedAlbums() {
    const r = await this.call('getAlbumList2', { type: 'recent', size: 30 });
    return (r.albumList2?.album ?? []).map(this.album);
  }

  /** Stream URLs embed a salted token, so regenerate on every play (saved playlists stay valid). */
  async prepare(track: Track) {
    return { track: track.kind === 'track' ? { ...track, streamUrl: this.url('stream', { id: track.id }) } : track };
  }

  async scrobble(track: Track, submission: boolean) {
    await this.call('scrobble', { id: track.id, submission: String(submission) });
  }

  async rescan() {
    await this.call('startScan');
  }

  // ---- playlists (Subsonic) ----
  async getPlaylists(): Promise<ServerPlaylist[]> {
    const r = await this.call('getPlaylists');
    return (r.playlists?.playlist ?? []).map((p: any) => ({
      id: p.id,
      sourceId: this.config.id,
      name: p.name,
      trackCount: p.songCount,
      duration: p.duration,
      coverUrl: this.cover(p.coverArt),
      readOnly: p.readonly === true || (p.owner && this.config.username && p.owner !== this.config.username),
    }));
  }

  async getPlaylistTracks(id: string) {
    const r = await this.call('getPlaylist', { id });
    return (r.playlist?.entry ?? []).map(this.track);
  }

  async createPlaylist(name: string, trackIds: string[]) {
    const r = await this.call('createPlaylist', { name, songId: trackIds });
    return r.playlist?.id ?? '';
  }

  async addToPlaylist(id: string, trackIds: string[]) {
    await this.call('updatePlaylist', { playlistId: id, songIdToAdd: trackIds });
  }

  async removeFromPlaylist(id: string, index: number) {
    await this.call('updatePlaylist', { playlistId: id, songIndexToRemove: index });
  }

  async renamePlaylist(id: string, name: string) {
    await this.call('updatePlaylist', { playlistId: id, name });
  }

  async deletePlaylist(id: string) {
    await this.call('deletePlaylist', { id });
  }
}
