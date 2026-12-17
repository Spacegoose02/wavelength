import { getJson, http, hubEndpoint, isTauri, qs, trimSlash } from '../lib/http';
import type { Book, BookDetails, BookPlayback, Chapter, MusicSource, Podcast, SearchResults, SourceConfig, Track } from './types';

/** Continue listening: how many episodes, how far back the latest list reaches, and how many older shows to read. */
const IN_PROGRESS_MAX = 20;
const IN_PROGRESS_LATEST = 200;
const IN_PROGRESS_SHOW_READS = 5;
/** Podcasts → History: how many episodes, and how many shows the latest list misses to read (one at a time). */
const HISTORY_MAX = 100;
const HISTORY_SHOW_READS = 15;

type ProgressEntry = { progress: number; currentTime: number; finished: boolean; lastUpdate?: number };
type Progress = Map<string, ProgressEntry>;

/** Audiobookshelf: audiobooks + podcasts (kept separate), with progress synced back to the server. */
export class AudiobookshelfSource implements MusicSource {
  constructor(public config: SourceConfig) {}

  /**
   * In a browser, an Audiobookshelf kept on the Hub is reached through the Hub (hub/src/routes/absRelay.ts). Called
   * directly, the browser blocks it unless Audiobookshelf lists this page under Allowed CORS Origins, and also when
   * it's plain http under an https page or its address only works from the Hub; all the page gets back is
   * "NetworkError when attempting to fetch resource". The apps call it directly, as there's no CORS there.
   */
  private get relay() {
    if (isTauri || this.config.hubId === undefined || !this.config.hubRelayKey) return undefined;
    const hub = hubEndpoint();
    return hub && { base: `${trimSlash(hub.url)}/api/abs/${this.config.hubId}`, token: hub.token, key: this.config.hubRelayKey };
  }

  private url(path: string) {
    return `${this.relay?.base ?? trimSlash(this.config.url)}${path}`;
  }

  private headers(json = false): Record<string, string> {
    const h: Record<string, string> = { Authorization: `Bearer ${this.relay?.token ?? this.config.token ?? ''}` };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }

  private get(path: string) {
    return getJson(this.url(path), { headers: this.headers() });
  }

  private post(path: string, body: unknown) {
    return getJson(this.url(path), { method: 'POST', headers: this.headers(true), body: JSON.stringify(body) });
  }

  /** For covers and audio, which <img> and <audio> load without headers. */
  private withToken(path: string) {
    const relay = this.relay;
    return `${this.url(path)}${path.includes('?') ? '&' : '?'}${qs(relay ? { k: relay.key } : { token: this.config.token })}`;
  }

  private cover(itemId: string) {
    return this.withToken(`/api/items/${itemId}/cover`);
  }

  private async libraries(type: 'book' | 'podcast') {
    const r = await this.get('/api/libraries');
    return (r.libraries ?? []).filter((l: any) => (l.mediaType ?? 'book') === type);
  }

  /** Keyed by itemId, or itemId:episodeId for podcast episodes. */
  private async progressMap(): Promise<Progress> {
    const me = await this.get('/api/me');
    return new Map(
      (me.mediaProgress ?? []).map((p: any) => [
        p.episodeId ? `${p.libraryItemId}:${p.episodeId}` : p.libraryItemId,
        { progress: p.isFinished ? 1 : p.progress ?? 0, currentTime: p.currentTime ?? 0, finished: !!p.isFinished, lastUpdate: p.lastUpdate },
      ]),
    );
  }

  private async items(libId: string) {
    const r = await this.get(`/api/libraries/${libId}/items?${qs({ limit: 2000, sort: 'media.metadata.title' })}`);
    return r.results ?? [];
  }

  private book = (item: any, progress?: Progress): Book => {
    const meta = item.media?.metadata ?? {};
    return {
      id: item.id,
      sourceId: this.config.id,
      title: meta.title ?? 'Untitled',
      author: meta.authorName ?? (meta.authors ?? []).map((a: any) => a.name).join(', '),
      narrator: meta.narratorName,
      coverUrl: this.cover(item.id),
      duration: item.media?.duration,
      progress: progress?.get(item.id)?.progress,
      finished: progress?.get(item.id)?.finished,
      lastPlayedAt: progress?.get(item.id)?.lastUpdate,
      addedAt: item.addedAt,
      publishedYear: Number.parseInt(meta.publishedYear, 10) || undefined,
      series: meta.seriesName || undefined,
    };
  };

  private podcast = (item: any, progress?: Progress): Podcast => {
    const meta = item.media?.metadata ?? {};
    return {
      id: item.id,
      sourceId: this.config.id,
      title: meta.title ?? 'Untitled',
      author: meta.author ?? '',
      description: meta.description,
      coverUrl: this.cover(item.id),
      episodeCount: item.media?.numEpisodes ?? item.media?.episodes?.length,
      addedAt: item.addedAt,
      updatedAt: Math.max(item.updatedAt ?? 0, item.mtimeMs ?? 0) || undefined,
      lastPlayedAt: progress && lastPlayed(progress, item.id),
    };
  };

  async test() {
    const r = await this.get('/api/libraries');
    const libs = r.libraries ?? [];
    const pods = libs.filter((l: any) => l.mediaType === 'podcast').length;
    return `Connected — ${libs.length - pods} book and ${pods} podcast librar${pods === 1 ? 'y' : 'ies'}`;
  }

  async getBooks() {
    const [libs, progress] = await Promise.all([this.libraries('book'), this.progressMap()]);
    const lists = await Promise.all(libs.map((l: any) => this.items(l.id)));
    return lists.flat().map((i: any) => this.book(i, progress));
  }

  async getPodcasts() {
    const [libs, progress] = await Promise.all([this.libraries('podcast'), this.progressMap().catch(() => undefined)]);
    const lists = await Promise.all(libs.map((l: any) => this.items(l.id)));
    return lists.flat().map((i: any) => this.podcast(i, progress));
  }

  async getEpisodes(podcastId: string): Promise<Track[]> {
    return this.showEpisodes(podcastId, await this.progressMap());
  }

  private async showEpisodes(podcastId: string, progress: Progress): Promise<Track[]> {
    const item = await this.get(`/api/items/${podcastId}?expanded=1`);
    const show = item.media?.metadata?.title ?? '';
    return (item.media?.episodes ?? []).map((e: any) => this.episode(e, podcastId, show, progress)).sort(newestFirst);
  }

  /** Audiobookshelf's own "latest episodes" list for each podcast library, put together newest first. */
  async getLatestEpisodes(limit = 200): Promise<Track[]> {
    return this.latestEpisodes(limit, await this.progressMap());
  }

  private async latestEpisodes(limit: number, progress: Progress): Promise<Track[]> {
    const libs = await this.libraries('podcast');
    const lists = await Promise.all(libs.map((l: any) => this.get(`/api/libraries/${l.id}/recent-episodes?${qs({ limit, page: 0 })}`)));
    return lists
      .flatMap((r: any) => (r.episodes ?? []).map((e: any) => {
        const showId = e.libraryItemId ?? e.podcast?.libraryItemId;
        return showId ? this.episode(e, showId, e.podcast?.metadata?.title ?? '', progress) : undefined;
      }))
      .filter((t): t is Track => !!t)
      .sort(newestFirst)
      .slice(0, limit);
  }

  /**
   * Episodes you're part way through, most recently played first. Worked out from your saved progress (/api/me)
   * and the latest-episodes list, never /api/me/items-in-progress: to answer that, Audiobookshelf loads every
   * episode of every show you've part-listened to at once, which ran a server with big shows out of memory
   * (exit 134, "JavaScript heap out of memory"). An episode too old for the latest list is read from its own show,
   * one show at a time and only for the few most recent, so the server only ever holds one show.
   */
  async getEpisodesInProgress(): Promise<Track[]> {
    return this.episodesFromProgress((p) => !p.finished && p.currentTime > 0, IN_PROGRESS_MAX, IN_PROGRESS_SHOW_READS);
  }

  /**
   * Podcasts → History: episodes you've listened to, finished or not, most recently played first. Read the same way
   * as Continue listening (your saved progress, then the latest list, then a few shows one at a time). An episode only
   * marked played, never listened to, has no position, so it's left out.
   */
  async getEpisodeHistory(): Promise<Track[]> {
    return this.episodesFromProgress((p) => p.currentTime > 0, HISTORY_MAX, HISTORY_SHOW_READS);
  }

  private async episodesFromProgress(keep: (p: ProgressEntry) => boolean, max: number, showReads: number): Promise<Track[]> {
    const progress = await this.progressMap();
    const wanted = [...progress.entries()]
      .filter(([key, p]) => key.includes(':') && keep(p))
      .sort(([, a], [, b]) => (b.lastUpdate ?? 0) - (a.lastUpdate ?? 0))
      .slice(0, max)
      .map(([key]) => key);
    if (!wanted.length) return [];
    const want = new Set(wanted);
    const found = new Map<string, Track>();
    const latest = await this.latestEpisodes(IN_PROGRESS_LATEST, progress).catch(() => [] as Track[]);
    for (const t of latest) if (want.has(t.id)) found.set(t.id, t);
    const shows = [...new Set(wanted.filter((k) => !found.has(k)).map((k) => k.split(':')[0]))].slice(0, showReads);
    for (const showId of shows) {
      const episodes = await this.showEpisodes(showId, progress).catch(() => [] as Track[]);
      for (const t of episodes) if (want.has(t.id)) found.set(t.id, t);
    }
    return wanted.map((k) => found.get(k)).filter((t): t is Track => !!t);
  }

  async setPlayed(tracks: Track[], played: boolean) {
    const updates = tracks
      .filter((t) => t.kind === 'episode' && t.bookId && t.episodeId)
      .map((t) => ({ libraryItemId: t.bookId, episodeId: t.episodeId, ...progressUpdate(played) }));
    if (!updates.length) return;
    if (updates.length === 1) {
      const u = updates[0];
      await this.patch(`/api/me/progress/${u.libraryItemId}/${u.episodeId}`, progressUpdate(played));
    } else await this.patch('/api/me/progress/batch/update', updates);
  }

  async getBookDetails(bookId: string): Promise<BookDetails> {
    const [item, me] = await Promise.all([this.get(`/api/items/${bookId}?expanded=1`), this.get(`/api/me`).catch(() => undefined)]);
    const meta = item.media?.metadata ?? {};
    const p = (me?.mediaProgress ?? []).find((x: any) => x.libraryItemId === bookId && !x.episodeId);
    return {
      description: meta.description ? stripHtml(meta.description) : undefined,
      chapters: chapters(item.media?.chapters),
      publisher: meta.publisher || undefined,
      genres: Array.isArray(meta.genres) && meta.genres.length ? meta.genres : undefined,
      currentTime: p?.currentTime,
    };
  }

  async setBookFinished(bookId: string, finished: boolean) {
    await this.patch(`/api/me/progress/${bookId}`, progressUpdate(finished));
  }

  private patch(path: string, body: unknown) {
    return http(this.url(path), { method: 'PATCH', headers: this.headers(true), body: JSON.stringify(body) }).then((res) => {
      if (!res.ok) throw new Error(`Audiobookshelf said ${res.status}`);
    });
  }

  private episode(e: any, showId: string, show: string, progress: Progress): Track {
    const p = progress.get(`${showId}:${e.id}`);
    return {
      id: `${showId}:${e.id}`,
      sourceId: this.config.id,
      kind: 'episode',
      title: e.title,
      artist: show,
      album: show,
      duration: e.audioFile?.duration ?? e.duration,
      coverUrl: this.cover(showId),
      bookId: showId,
      episodeId: e.id,
      publishedAt: e.publishedAt,
      description: e.subtitle || stripHtml(e.description ?? '').slice(0, 220),
      progress: p?.progress,
      lastPlayedAt: p?.lastUpdate,
      chapters: chapters(e.chapters),
    };
  }

  async search(q: string): Promise<Partial<SearchResults>> {
    const libs = (await this.get('/api/libraries')).libraries ?? [];
    const results = await Promise.all(libs.map((l: any) => this.get(`/api/libraries/${l.id}/search?${qs({ q, limit: 20 })}`)));
    return {
      books: results.flatMap((r: any) => (r.book ?? []).map((b: any) => this.book(b.libraryItem))),
      podcasts: results.flatMap((r: any) => (r.podcast ?? []).map((p: any) => this.podcast(p.libraryItem))),
    };
  }

  private session(path: string) {
    return this.post(path, {
      deviceInfo: { clientName: 'Wavelength', deviceId: 'tonearm-desktop' },
      mediaPlayer: 'html5',
      forceDirectPlay: true,
      supportedMimeTypes: ['audio/flac', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/aac', 'audio/webm'],
    });
  }

  async startBook(bookId: string): Promise<BookPlayback> {
    const s = await this.session(`/api/items/${bookId}/play`);
    const cover = this.cover(bookId);
    const tracks: Track[] = (s.audioTracks ?? []).map((t: any, i: number) => ({
      id: `${bookId}:${i}`,
      sourceId: this.config.id,
      kind: 'book',
      title: s.audioTracks.length > 1 ? `${s.displayTitle} — part ${i + 1}` : s.displayTitle,
      artist: s.displayAuthor ?? '',
      album: s.displayTitle,
      duration: t.duration,
      coverUrl: cover,
      streamUrl: this.withToken(t.contentUrl),
      bookId,
      bookOffset: t.startOffset ?? 0,
      bookDuration: s.duration,
      sessionId: s.id,
      chapters: chapters(s.chapters),
    }));
    return { tracks, resumeAt: s.currentTime ?? 0 };
  }

  /** Episodes are stored without a session; open one (and find the resume point) at play time. */
  async prepare(track: Track) {
    if (track.kind !== 'episode' || !track.bookId || !track.episodeId) return { track };
    const s = await this.session(`/api/items/${track.bookId}/play/${track.episodeId}`);
    const audio = s.audioTracks?.[0];
    if (!audio) throw new Error('Episode has no audio file');
    const resume = s.currentTime ?? 0;
    const finished = track.duration && resume > track.duration - 15;
    return {
      track: { ...track, streamUrl: this.withToken(audio.contentUrl), sessionId: s.id, bookOffset: 0, bookDuration: s.duration, chapters: chapters(s.chapters) ?? track.chapters },
      startAt: finished ? 0 : resume,
    };
  }

  async syncBook(track: Track, absoluteTime: number, listened: number) {
    if (!track.sessionId) return;
    await http(this.url(`/api/session/${track.sessionId}/sync`), {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify({ currentTime: absoluteTime, timeListened: listened, duration: track.bookDuration }),
    });
  }
}

const newestFirst = (a: Track, b: Track) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0);

/** Played is finished; unplayed goes back to the start, so it plays from the top next time. */
const progressUpdate = (played: boolean) => (played ? { isFinished: true } : { isFinished: false, progress: 0, currentTime: 0 });

/** The latest listen across a show's episodes (progress keys are `showId:episodeId`). */
function lastPlayed(progress: Progress, showId: string): number | undefined {
  let last = 0;
  for (const [k, v] of progress) if (k.startsWith(`${showId}:`) && (v.lastUpdate ?? 0) > last) last = v.lastUpdate!;
  return last || undefined;
}

/** Audiobookshelf chapters (`{ start, end, title }` in seconds), or undefined when there are fewer than two. */
export function chapters(list: any): Chapter[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out = list
    .map((c: any, i: number) => ({ start: Number(c.start) || 0, end: Number(c.end) || 0, title: String(c.title || `Chapter ${i + 1}`) }))
    .filter((c) => c.end > c.start)
    .sort((a, b) => a.start - b.start);
  return out.length > 1 ? out : undefined;
}

function stripHtml(s: string) {
  return s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}
