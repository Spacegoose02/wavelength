import { trackArt } from '../lib/artwork';
import { kidSafe } from '../lib/kids';
import { create } from 'zustand';
import { engine } from '../player/engine';
import { getJson } from '../lib/http';
import { parseNowPlaying, parseNowPlayingCover, streamTitle } from '../sources/radio';
import { sourceFor } from '../sources/registry';
import { deezerLookup, previewExpired } from '../sources/charts';
import type { Track } from '../sources/types';
import { useSettings } from './settings';
import { useLibrary } from './library';
import { offlinePlaybackUrl, trackKey, useOffline } from './offline';
import { isAndroid } from '../lib/platform';
import { replayGainFactor } from '../player/replayGain';
import { openLiveFeed, type LiveFeed } from '../player/liveStream';
import { planTransition, toNextBeat, type SoundInfo, type Transition } from '../player/automix';
import { featuresFor } from '../lib/sonic';
import { featureOn } from '../lib/features';
import { onMobileData, withQuality } from '../lib/streamQuality';
import { markEnded } from '../lib/episodes';

export type Repeat = 'off' | 'all' | 'one';

/**
 * Who started the queue that's playing: you (a song, album or playlist you picked, anywhere in the app), the AI DJ
 * chat (`dj`, lib/dj.ts) or DJ mode (`station`, lib/djStation.ts). DJ Trash Panda only talks over, and only keeps
 * going on, music it started: a queue you start yourself ends any DJ session (docs/AI-DJ.md "Who's in charge").
 */
export type QueueBy = 'you' | 'dj' | 'station';

export interface PlayerState {
  queue: Track[];
  index: number;
  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: Repeat;
  liveTitle?: string;
  /** Radio stations that publish artwork (e.g. SubWave) — overrides the station logo. */
  liveCover?: string;
  error?: string;
  /** Counts new queues (each playTracks), so the DJ can tell a queue you started from songs added to its own. */
  queueId: number;
  /** Who started the queue that's playing (`QueueBy`). */
  queueBy: QueueBy;
  /** The queue ran out: the last song finished (or couldn't play) and nothing came after it. */
  ranOut: boolean;
  /**
   * Live radio held in a rewind buffer (player/liveStream.ts): how far behind the live edge you're listening, and how
   * far back you can go. Undefined for a station playing as a plain stream, and for everything else.
   */
  live?: { behind: number; back: number };
  /** No signal: the music server can't be reached, so saved songs are standing in (lib/deadZone.ts). */
  noSignal: boolean;
  current(): Track | undefined;
  playTracks(tracks: Track[], start?: number, startAt?: number, by?: QueueBy): void;
  enqueue(tracks: Track[]): void;
  playNext(tracks: Track[]): void;
  jump(i: number, startAt?: number): void;
  removeAt(i: number): void;
  toggle(): void;
  next(): void;
  prev(): void;
  seek(t: number): void;
  /** Jump `seconds` back (negative) or on, across an audiobook's files when it has several; on radio, within its rewind buffer. */
  skipBy(seconds: number): void;
  /** Radio you've rewound or paused: back to what the station is playing now. */
  goLive(): void;
  setVolume(v: number): void;
  toggleShuffle(): void;
  cycleRepeat(): void;
}

const savedVolume = (() => {
  try {
    return Number(localStorage.getItem('tonearm.volume') ?? 0.8);
  } catch {
    return 0.8;
  }
})();
engine.setVolume(savedVolume);
// equalizer: apply the saved settings, then follow changes from the EQ panel
engine.setEq(useSettings.getState().eq);
engine.setHeadphoneEq(useSettings.getState().headphones);
useSettings.subscribe((s, prev) => {
  if (s.eq !== prev.eq) engine.setEq(s.eq);
  if (s.headphones !== prev.headphones) engine.setHeadphoneEq(s.headphones);
  if (s.playback !== prev.playback) applyLevel(usePlayer.getState().current());
});

/** ReplayGain for a song (music only: radio, books and podcasts play as they are). */
function applyLevel(t: Track | undefined) {
  const { replayGain, replayGainPreamp } = useSettings.getState().playback;
  engine.setLevel(t?.kind === 'track' ? replayGainFactor(t.replayGain, replayGain, replayGainPreamp) : 1);
}

/** Audiobook and podcast speed (lib/spoken.ts plugs in here, since it imports this store); music plays at 1. */
let spokenSpeed: ((t: Track) => number) | undefined;
export const setSpokenSpeed = (fn?: (t: Track) => number) => {
  spokenSpeed = fn;
};

/** Sleep timer "end of this song" (lib/sleep.ts): stop when the current song ends instead of going on. */
let stopAfterTrack: (() => void) | undefined;
export const setStopAfterTrack = (fn?: () => void) => {
  stopAfterTrack = fn;
};

const sourceOf = (t: Track) => {
  const cfg = useSettings.getState().sources.find((s) => s.id === t.sourceId);
  return cfg ? sourceFor(cfg) : undefined;
};

/**
 * While this device is a guest in a listening party (lib/together.ts), the person's own queue and transport
 * actions go to the host instead. Returns true when it took the action.
 */
export type PlayerIntercept = (op: 'play' | 'enqueue' | 'playNext' | 'next' | 'prev' | 'toggle' | 'seek' | 'ended', arg?: Track[] | number) => boolean;
let intercept: PlayerIntercept | undefined;
export const setPlayerIntercept = (fn?: PlayerIntercept) => {
  intercept = fn;
};

/**
 * Dead zone cushion (lib/deadZone.ts) plugs in here, so this store doesn't import it (it imports this store).
 * `offline()`: the music server looked unreachable last time anyone checked. `check()`: look now (resolves true
 * when it's unreachable, and starts watching for the signal to come back). `standIn(t)`: a saved song to play in
 * place of `t` while there's no signal, or undefined when there's nothing left to play.
 */
export interface DeadZoneHook {
  offline(): boolean;
  check(): Promise<boolean>;
  standIn(instead?: Track): Track | undefined;
}
let deadZone: DeadZoneHook | undefined;
export const setDeadZoneHook = (h?: DeadZoneHook) => {
  deadZone = h;
};

/** A 30-second Deezer clip (Discover, Discover Weekly, Release Radar): it streams from Deezer, not the music server. */
export const isClip = (t?: Track) => t?.sourceId === 'preview';

/** How long the clip playing is: what the file says once it's known, else the length it was listed with. */
function clipLength(t: Track): number {
  const d = engine.el.duration;
  return Number.isFinite(d) && d > 0 ? d : t.duration || 30;
}

/**
 * A clip that waits for more data within a second of its end, or plays on past its length, is over: move on.
 * A Deezer clip whose stream stops there (or whose length the file misstates) otherwise sat on BUF for good,
 * since no "ended" ever came. Returns true when it moved on.
 */
let clipDoneFor = -1;
function clipOver(t: Track, slack: number): boolean {
  if (!isClip(t) || clipDoneFor === loadSeq || engine.el.currentTime < clipLength(t) - slack) return false;
  clipDoneFor = loadSeq;
  armStallWatch(false);
  songEnded(engine.el);
  return true;
}

/** Whether a song plays without the network: downloaded on this device (and not going to a speaker). */
const isSaved = (t: Track) => !engine.isRemote() && !!useOffline.getState().tracks[trackKey(t)];

/**
 * No signal and `t` isn't saved: put a saved song in front of it and play that instead. `t` stays where it was in
 * the queue, so once the signal is back it plays when the stand-in ends. Returns true when it did.
 */
function standInFor(t: Track | undefined, at: number): boolean {
  if (!deadZone || intercept || (t && (t.kind !== 'track' || isSaved(t)))) return false;
  const s = deadZone.standIn(t);
  if (!s) return false;
  usePlayer.setState((st) => {
    const queue = [...st.queue];
    queue.splice(at, 0, s);
    return { queue, index: at, noSignal: true };
  });
  failStreak = 0;
  void loadCurrent();
  return true;
}

export const usePlayer = create<PlayerState>()((set, get) => ({
  queue: [],
  index: -1,
  queueId: 0,
  queueBy: 'you',
  ranOut: false,
  noSignal: false,
  playing: false,
  buffering: false,
  position: 0,
  duration: 0,
  volume: savedVolume,
  shuffle: false,
  repeat: 'off',
  current: () => get().queue[get().index],

  playTracks(all, start = 0, startAt = 0, by = 'you') {
    // a listening-party guest playing something: it goes to the host rather than out of step with the party
    if (intercept?.('play', all.slice(start))) return;
    // kid profiles: drop what they may not play, keeping the chosen song's place when it stays
    const tracks = kidSafe(all);
    if (!tracks.length) return;
    if (tracks !== all) {
      const chosen = tracks.indexOf(all[start]);
      if (chosen >= 0) start = chosen;
      else if (get().shuffle) start = Math.floor(Math.random() * tracks.length); // Shuffle: not always the first song
      else {
        // the chosen song is hidden: start at the next one that isn't
        const kept = new Set(tracks);
        const after = all.slice(start).find((t) => kept.has(t));
        start = after ? tracks.indexOf(after) : 0;
      }
    }
    let queue = [...tracks];
    let index = start;
    if (get().shuffle && tracks.length > 1) {
      const first = queue.splice(start, 1)[0];
      queue = [first, ...shuffled(queue)];
      index = 0;
    }
    set((s) => ({ queue, index, queueId: s.queueId + 1, queueBy: by }));
    failStreak = 0;
    loadCurrent(startAt);
  },
  enqueue(all) {
    if (intercept?.('enqueue', all)) return;
    const tracks = kidSafe(all);
    if (!tracks.length) return;
    const wasEmpty = get().queue.length === 0;
    set((s) => ({ queue: [...s.queue, ...tracks], index: wasEmpty ? 0 : s.index }));
    if (wasEmpty) loadCurrent();
  },
  playNext(all) {
    if (intercept?.('playNext', all)) return;
    const tracks = kidSafe(all);
    if (!tracks.length) return;
    if (!get().queue.length) return get().playTracks(tracks);
    set((s) => {
      const queue = [...s.queue];
      queue.splice(s.index + 1, 0, ...tracks);
      return { queue };
    });
  },
  jump(i, startAt = 0) {
    if (i < 0 || i >= get().queue.length) return;
    set({ index: i });
    failStreak = 0;
    loadCurrent(startAt);
  },
  removeAt(i) {
    const { index } = get();
    if (i === index) return;
    set((s) => ({ queue: s.queue.filter((_, j) => j !== i), index: i < index ? index - 1 : index }));
  },
  toggle() {
    if (!get().current()) return;
    if (intercept?.('toggle')) return;
    if (pendingResume) {
      const resume = pendingResume;
      pendingResume = undefined;
      return resume();
    }
    if (engine.el.paused && liveIsStale()) return void loadCurrent();
    if (engine.el.paused) engine.play();
    else engine.pause();
  },
  next() {
    if (intercept?.('next')) return;
    const { index, queue, repeat } = get();
    if (index + 1 < queue.length) set({ index: index + 1 });
    else if (repeat === 'all' && queue.length) set({ index: 0 });
    // the queue ran out with no signal (DJ mode and song radio can't fetch more): keep going on saved songs
    else if (deadZone?.offline() && queue.length && standInFor(undefined, queue.length)) return;
    else {
      engine.pause();
      set({ ranOut: true });
      return;
    }
    loadCurrent();
  },
  prev() {
    if (intercept?.('prev')) return;
    if (engine.el.currentTime > 4) return engine.seek(0);
    const { index } = get();
    if (index > 0) {
      set({ index: index - 1 });
      loadCurrent();
    } else engine.seek(0);
  },
  seek(t) {
    if (intercept?.('seek', t)) return;
    // a restored queue that hasn't loaded yet: moving the bar moves where it starts
    if (pendingResume && get().current()?.kind !== 'book') {
      const at = Math.max(0, t);
      pendingResume = () => void loadCurrent(at);
      return set({ position: at });
    }
    engine.seek(t);
  },
  skipBy(seconds) {
    const t = get().current();
    if (t?.kind === 'radio') return liveSkip(seconds);
    if (!t || pendingResume) return;
    const pos = engine.el.currentTime;
    if (t.kind === 'book') return seekBook((t.bookOffset ?? 0) + pos + seconds);
    const dur = engine.el.duration || t.duration || 0;
    get().seek(Math.max(0, dur ? Math.min(dur - 1, pos + seconds) : pos + seconds));
  },
  goLive() {
    if (get().current()?.kind !== 'radio') return;
    if (liveIsStale()) return void loadCurrent();
    const r = liveFeed?.range();
    if (r) engine.seek(Math.max(r.start, r.end - LIVE_EDGE_S));
    if (engine.el.paused) engine.play();
  },
  setVolume(v) {
    engine.setVolume(v);
    set({ volume: v });
    try {
      localStorage.setItem('tonearm.volume', String(v));
    } catch {
      /* non-essential */
    }
  },
  toggleShuffle() {
    const { shuffle, queue, index } = get();
    if (!shuffle && queue.length > 1) {
      const rest = queue.filter((_, i) => i !== index);
      set({ shuffle: true, queue: [queue[index], ...shuffled(rest)], index: 0 });
    } else set({ shuffle: !shuffle });
  },
  cycleRepeat: () => set((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })),
}));

function shuffled<T>(arr: T[]) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- playback lifecycle -------------------------------------------------

let scrobbled = false;
let listened = 0;
let lastTick = 0;
let lastSync = 0;
let nowPlayingTimer: number | undefined;
let loadSeq = 0;
/** blob: URL of the downloaded song playing on Android (see offlinePlaybackUrl) */
let localBlob: string | undefined;
/** The song playing is coming over the network (not from a downloaded file). */
let fromStream = false;

function releaseLocalBlob() {
  if (localBlob) URL.revokeObjectURL(localBlob);
  localBlob = undefined;
}

/** Fresh state for a song that's starting: position, now-playing info, ReplayGain. Returns its load token. */
function begin(t: Track, startAt: number) {
  scrobbled = false;
  listened = 0;
  waitingForSignal = false;
  usePlayer.setState({ position: startAt, duration: t.duration ?? 0, error: undefined, liveTitle: undefined, liveCover: undefined, live: undefined, buffering: true, ranOut: false });
  liveStale = false;
  window.clearTimeout(livePauseTimer);
  armStallWatch(false);
  updateMediaSession(t);
  watchNowPlaying(t);
  applyLevel(t);
  engine.setSpeed(spokenSpeed?.(t) ?? 1);
  aheadFor = undefined;
  engine.setMeta({ title: t.title, artist: t.artist, album: t.album, cover: t.coverUrl, duration: t.duration });
  return ++loadSeq;
}

/** The link to stream a song from, at this network's quality (lib/streamQuality.ts); speakers get the original. */
function streamAt(t: Track): string {
  const url = t.streamUrl ?? '';
  if (t.kind !== 'track' || engine.isRemote()) return url;
  const q = useSettings.getState().streamQuality;
  return withQuality(url, onMobileData() ? q?.mobile ?? 'original' : q?.wifi ?? 'original');
}

/** Load the current song again at `startAt` (casting moved playback to a speaker or back here). */
export function reloadCurrent(startAt: number, play: boolean) {
  ahead = undefined;
  void loadCurrent(startAt).then(() => {
    if (!play) engine.pause();
  });
}

/**
 * A 30s Deezer clip whose signed link has run out (Discover charts, the Weekly Mix and Release Radar keep links for
 * hours or days): ask Deezer for a fresh one, so it plays instead of failing with "Playback failed".
 */
async function freshPreview(t: Track, urgent = true): Promise<{ track: Track; startAt?: number }> {
  if (t.sourceId !== 'preview' || !t.streamUrl || !previewExpired(t.streamUrl)) return { track: t };
  // Deezer slow to answer: try the link it has rather than sit on BUF (a dead one fails and moves on)
  const timeout = new Promise<{ preview?: string }>((r) => setTimeout(() => r({}), FRESH_PREVIEW_MS));
  const lookup = deezerLookup({ title: t.title, artist: t.artist ?? '' }, urgent).catch(() => ({}) as { preview?: string });
  const found = await Promise.race([lookup, timeout]);
  return { track: found.preview ? { ...t, streamUrl: found.preview } : t };
}
/** How long a clip about to play waits for Deezer's fresh link. */
const FRESH_PREVIEW_MS = 8000;

/**
 * Pick up where you left off (lib/resume.ts): the queue is back after a restart, paused, and nothing loads until
 * you press play. Then this runs (load the song at the saved spot, or reopen the audiobook).
 */
let pendingResume: (() => void) | undefined;

/** Put a saved queue back, paused at `at` seconds into song `index`. `onPlay` replaces loading it at `at`. */
export function restoreQueue(all: Track[], index: number, at: number, onPlay?: () => void) {
  const tracks = kidSafe(all);
  const t = all[index];
  const i = tracks.indexOf(t);
  if (!tracks.length || !t || i < 0 || usePlayer.getState().queue.length) return;
  usePlayer.setState((s) => ({ queue: tracks, index: i, position: at, duration: t.duration ?? 0, playing: false, queueId: s.queueId + 1, queueBy: 'you' }));
  updateMediaSession(t);
  pendingResume = onPlay ?? (() => void loadCurrent(at));
}

async function loadCurrent(startAt = 0) {
  pendingResume = undefined;
  const t = usePlayer.getState().current();
  if (!t) return;
  // a clip can't start past its end (a spot kept from a full song, a party's clock): start it from the top
  if (isClip(t) && startAt >= (t.duration || 30) - 1) startAt = 0;
  const token = begin(t, startAt);
  // the song that was playing stops now, not once this one is ready: while a clip waited for a fresh Deezer link,
  // the last song played on under this one's title, its clock running past this clip's 0:30 with BUF showing
  if (ahead?.key !== trackKey(t) && !engine.el.paused) engine.pause();
  try {
    // Loaded ahead on the idle deck while the last song played: starts with no gap
    if (ahead?.key === trackKey(t)) {
      const { url, local } = ahead;
      ahead = undefined;
      releaseLocalBlob();
      fromStream = !local;
      await engine.load(url, startAt);
      if (t.kind === 'track') sourceOf(t)?.scrobble?.(t, false).catch(() => {});
      return;
    }
    ahead = undefined;
    // Downloaded on this device? Play the local file — no server, works offline. (Not to a speaker: it can't reach it.)
    const local = engine.isRemote() ? undefined : await offlinePlaybackUrl(t);
    if (token !== loadSeq) {
      if (local?.startsWith('blob:')) URL.revokeObjectURL(local);
      return;
    }
    if (local) {
      releaseLocalBlob();
      if (local.startsWith('blob:')) localBlob = local;
      fromStream = false;
      await engine.load(local, startAt);
      if (t.kind === 'track') sourceOf(t)?.scrobble?.(t, false).catch(() => {});
      return;
    }
    // No signal (lib/deadZone.ts): don't wait for a server we know is out of reach, play a saved song first
    if (deadZone?.offline() && standInFor(t, usePlayer.getState().index)) return;
    if (t.kind === 'track' && usePlayer.getState().noSignal && !deadZone?.offline()) usePlayer.setState({ noSignal: false });
    // a song that was cut off by a dead zone picks up where it stopped
    if (!startAt && resumeAt?.key === trackKey(t)) startAt = resumeAt.at;
    resumeAt = undefined;
    // Refresh tokens / open listening sessions (podcast episodes, saved Navidrome tracks…)
    const prepared = (await sourceOf(t)?.prepare?.(t)) ?? (await freshPreview(t));
    if (token !== loadSeq) return;
    const ready = prepared.track;
    if (ready !== t) {
      usePlayer.setState((s) => ({ queue: s.queue.map((q, i) => (i === s.index ? ready : q)) }));
    }
    if (!ready.streamUrl) throw new Error('No stream for this item');
    releaseLocalBlob();
    fromStream = true;
    // Live radio: fed through MediaSource, which starts at once (a plain <audio src> waits ~40 s in Chromium 159)
    if (ready.kind === 'radio' && !engine.isRemote()) {
      const feed = await openLiveFeed(ready.streamUrl, () => engine.el.currentTime);
      if (token !== loadSeq) return feed?.stop();
      if (feed) {
        liveFeed = feed;
        const release = () => {
          feed.stop();
          if (liveFeed === feed) liveFeed = undefined;
        };
        try {
          await engine.load(feed.url, 0, true, { live: true, noFallback: true, release });
          return;
        } catch {
          release(); // didn't start: the station's own address below
          if (token !== loadSeq) return;
        }
      }
    }
    await engine.load(streamAt(ready), startAt || prepared.startAt || 0, true, { live: ready.kind === 'radio' });
    if (ready.kind === 'track') sourceOf(ready)?.scrobble?.(ready, false).catch(() => {});
  } catch (e) {
    if (token === loadSeq) failed(String((e as Error).message ?? e));
  }
}

// ---- songs that won't play ------------------------------------------------

/** Songs in a row that failed to play; after MAX_FAILS the player stops instead of running through the queue. */
let failStreak = 0;
const MAX_FAILS = 3;
let skipTimer: number | undefined;

/**
 * A song couldn't load or play: say so, and move on to the next one after a moment (a missing song shouldn't
 * stop a whole album). Not while a listening party's host is in charge, and not past the end of the queue.
 */
function failed(message: string, stalled = false) {
  window.clearTimeout(skipTimer);
  armStallWatch(false);
  const t = usePlayer.getState().current();
  // The song was streaming, and the dead zone cushion has saved it since: carry on from the file
  if (t && t.kind === 'track' && fromStream && isSaved(t) && !intercept) {
    rememberSpot(t);
    fromStream = false;
    void loadCurrent(resumeAt?.at ?? 0);
    resumeAt = undefined;
    return;
  }
  // A streamed song failed: if it's because the signal went (lib/deadZone.ts), play saved songs instead of
  // skipping through a queue that can't load either
  if (deadZone && t && t.kind === 'track' && !isSaved(t) && !intercept) {
    const seq = loadSeq;
    usePlayer.setState({ buffering: true });
    void deadZone.check().then((off) => {
      if (seq !== loadSeq) return; // the person picked something else meanwhile
      if (off) {
        rememberSpot(t);
        if (standInFor(t, usePlayer.getState().index)) return;
        // nothing saved to play: wait for the signal rather than skip through songs that can't load either
        waitingForSignal = true;
        usePlayer.setState({ error: 'No signal · it carries on when the signal is back', buffering: false, playing: false, noSignal: true });
        return;
      }
      // the server answers, so it's only a slow connection: keep waiting rather than skip a song that works.
      // Not a Deezer clip: the music server answering says nothing about Deezer, and waiting kept it on BUF for ever
      if (!off && stalled && !isClip(t)) return armStallWatch(true);
      skipOrStop(message);
    });
    return;
  }
  skipOrStop(message);
}

function skipOrStop(message: string) {
  const { index, queue, repeat } = usePlayer.getState();
  const more = index + 1 < queue.length || (repeat === 'all' && queue.length > 1);
  const skip = more && !intercept && ++failStreak < MAX_FAILS;
  usePlayer.setState({ error: skip ? `${message} · skipping to the next song` : message, buffering: false, playing: false, ...(!more && { ranOut: true }) });
  if (!skip) return;
  const seq = loadSeq;
  skipTimer = window.setTimeout(() => {
    // the person picked something else meanwhile
    if (seq === loadSeq) usePlayer.getState().next();
  }, 2000);
}

// ---- live radio: pause, rewind, go live ---------------------------------------

/** The station fed through MediaSource (player/liveStream.ts) that's loaded now, for rewinding. */
let liveFeed: LiveFeed | undefined;
/** Radio paused so long that what's buffered is old news: play reloads the station instead of resuming. */
let liveStale = false;
let livePauseTimer: number | undefined;
/**
 * Radio paused longer than this goes stale. A feed keeps downloading while paused (that's what lets a short pause
 * resume where it stopped), so it's let go then too, rather than filling memory and using data for nothing.
 */
export const LIVE_PAUSE_KEEP_MS = 60_000;
/** "Go live" lands this far before the newest audio, so it doesn't run dry and stall at once. */
const LIVE_EDGE_S = 1.5;

/** The radio station loaded now was paused so long it should be reloaded rather than resumed. */
function liveIsStale() {
  return liveStale && usePlayer.getState().current()?.kind === 'radio' && !engine.isRemote();
}

/** Radio paused: after LIVE_PAUSE_KEEP_MS still paused, stop downloading and mark it stale. */
function livePaused() {
  window.clearTimeout(livePauseTimer);
  if (usePlayer.getState().current()?.kind !== 'radio' || engine.isRemote()) return;
  const seq = loadSeq;
  livePauseTimer = window.setTimeout(() => {
    if (seq !== loadSeq || !engine.el.paused) return;
    liveStale = true;
    liveFeed?.stop();
    liveFeed = undefined;
    usePlayer.setState({ live: undefined });
  }, LIVE_PAUSE_KEEP_MS);
}

/** Radio started playing again: resume from the buffer, or reload the station when it's gone stale. */
function livePlaying() {
  window.clearTimeout(livePauseTimer);
  if (liveIsStale()) void loadCurrent();
}

/** Move within a station's rewind buffer: back (negative) or on, never past the live edge. */
function liveSkip(seconds: number) {
  if (liveIsStale()) return void loadCurrent();
  const r = liveFeed?.range();
  if (!r) return;
  const at = Math.min(r.end - LIVE_EDGE_S, Math.max(r.start, engine.el.currentTime + seconds));
  engine.seek(at);
  liveClock();
}

/** How far behind live, and how far back there is to go, for the LCD and the Go live button. */
function liveClock() {
  const r = liveFeed?.range();
  const prev = usePlayer.getState().live;
  if (!r) return prev && usePlayer.setState({ live: undefined });
  const now = engine.el.currentTime;
  // whole seconds, so the store changes once a second rather than with every chunk
  const live = { behind: Math.max(0, Math.round(r.end - now)), back: Math.max(0, Math.floor(now - r.start)) };
  if (prev?.behind !== live.behind || prev?.back !== live.back) usePlayer.setState({ live });
}

// ---- dead zones: a stream that stops coming ----------------------------------

/** Stopped because the signal went and nothing saved was left to play. */
let waitingForSignal = false;

/** The music server answers again (lib/deadZone.ts): clear the note, and carry on if the music had stopped. */
export function signalBack() {
  usePlayer.setState({ noSignal: false });
  if (!waitingForSignal) return;
  waitingForSignal = false;
  void loadCurrent();
}

/** Where a streamed song was when the signal went, so it carries on from there once it's back. */
let resumeAt: { key: string; at: number } | undefined;
const rememberSpot = (t: Track) => {
  const at = engine.el.currentTime;
  resumeAt = at > 5 ? { key: trackKey(t), at: Math.max(0, at - 2) } : undefined;
};

/**
 * A stream that's buffering for this long counts as failed. Losing signal often doesn't raise an error at
 * all: the `<audio>` element just waits, so without this the music would stop until the signal came back.
 * Songs from the music server are watched with the dead zone cushion on; Deezer clips always are, so a clip
 * that stops loading is skipped instead of leaving the player on BUF.
 */
export const STALL_SECONDS = 12;
let stallTimer: number | undefined;
function armStallWatch(on: boolean) {
  window.clearTimeout(stallTimer);
  stallTimer = undefined;
  if (!on) return;
  const t = usePlayer.getState().current();
  if (!t || t.kind !== 'track') return;
  const clip = isClip(t);
  if (!clip && (!deadZone || !fromStream)) return;
  const seq = loadSeq;
  stallTimer = window.setTimeout(() => {
    stallTimer = undefined;
    if (seq !== loadSeq || !usePlayer.getState().buffering || engine.el.paused) return;
    if (clip && clipOver(t, 3)) return;
    failed(clip ? 'The preview stopped loading' : 'The stream stopped', true);
  }, STALL_SECONDS * 1000);
}

// ---- gapless and crossfade ------------------------------------------------

/** The next song, loaded ahead on the idle deck (engine.preload): which song and its stream URL. */
let ahead: { key: string; url: string; local?: boolean; plan?: Transition } | undefined;
/** the song we last started preparing ahead, so it's only done once */
let aheadFor: string | undefined;
const AHEAD_SECONDS = 20;

/** Index of the song after the current one, as next() would pick it. */
function nextIndex(): number | undefined {
  const { queue, index, repeat } = usePlayer.getState();
  if (repeat === 'one') return undefined;
  if (index + 1 < queue.length) return index + 1;
  return repeat === 'all' && queue.length > 1 ? 0 : undefined;
}

/**
 * Near the end of a song: get the next one's stream ready on the idle deck. Music only, not while a listening
 * party or the sleep timer is in charge, and not for downloaded songs on Android (they load whole into memory).
 */
async function prepareAhead(cur: Track) {
  const i = nextIndex();
  const next = i === undefined ? undefined : usePlayer.getState().queue[i];
  if (!next || cur.kind !== 'track' || next.kind !== 'track' || intercept || stopAfterTrack) return;
  const key = trackKey(next);
  if (aheadFor === key) return;
  aheadFor = key;
  // no signal: nothing to fetch, and the stand-in decision is made when its turn comes
  if (deadZone?.offline() && !useOffline.getState().tracks[key]) return;
  try {
    if (useOffline.getState().tracks[key]) {
      if (isAndroid) return;
      const local = await offlinePlaybackUrl(next);
      if (local) {
        engine.preload(local);
        ahead = { key, url: local, local: true };
        void planAhead(cur, next, key);
      }
      return;
    }
    const ready = ((await sourceOf(next)?.prepare?.(next)) ?? (await freshPreview(next, false))).track;
    if (!ready.streamUrl || usePlayer.getState().queue[i!] !== next) return;
    if (ready !== next) usePlayer.setState((s) => ({ queue: s.queue.map((q, j) => (j === i ? ready : q)) }));
    const url = streamAt(ready);
    engine.preload(url);
    ahead = { key, url };
    void planAhead(cur, ready, key);
  } catch {
    /* it just loads normally when its turn comes */
  }
}

/** AutoMix on: work out how to blend into the song loaded ahead (player/automix.ts), with the Hub's analysis when there is one. */
async function planAhead(cur: Track, next: Track, key: string) {
  const pb = useSettings.getState().playback;
  if (!pb.automix || !featureOn('automix')) return;
  const [a, b] = await featuresFor([cur, next]).catch(() => [null, null]);
  const info = (f: typeof a): SoundInfo | null => (f ? { bpm: f.bpm, beatStrength: f.beatStrength, beatAt: f.offset + f.beatPhase, energy: f.energy } : null);
  if (ahead?.key === key) ahead.plan = planTransition(cur, next, info(a), info(b), pb.crossfade);
}

/** A beat-aligned blend waiting for its beat. */
let beatTimer: number | undefined;

/** Crossfade into the preloaded next song when the current one is `remaining` seconds from its end. */
function maybeCrossfade(remaining: number) {
  const plan = ahead?.plan;
  const seconds = plan ? plan.seconds : useSettings.getState().playback.crossfade;
  if (beatTimer !== undefined) return;
  // AutoMix with a beat: start on the beat of this song that comes just before the blend has to start
  if (plan?.beat && ahead && seconds && remaining <= seconds + plan.beat.period && remaining > seconds - 0.3 && !stopAfterTrack && !intercept) {
    const wait = toNextBeat(engine.el.currentTime, plan.beat);
    const key = ahead.key;
    beatTimer = window.setTimeout(() => {
      beatTimer = undefined;
      if (ahead?.key === key) startCrossfade(Math.max(1, engine.el.duration - engine.el.currentTime), plan.rate);
    }, wait * 1000);
    return;
  }
  if (!seconds || !ahead || remaining > seconds || stopAfterTrack || intercept) return;
  startCrossfade(remaining, plan?.rate ?? 1);
}

function startCrossfade(remaining: number, rate: number) {
  if (!ahead || stopAfterTrack || intercept) return;
  const i = nextIndex();
  const next = i === undefined ? undefined : usePlayer.getState().queue[i];
  if (!next || trackKey(next) !== ahead.key) return;
  const { replayGain, replayGainPreamp } = useSettings.getState().playback;
  const { url, local } = ahead;
  if (!engine.crossfade(url, Math.max(1, remaining), replayGainFactor(next.replayGain, replayGain, replayGainPreamp), rate)) return;
  ahead = undefined;
  fromStream = !local;
  usePlayer.setState({ index: i! });
  begin(next, 0);
  usePlayer.setState({ buffering: false });
  sourceOf(next)?.scrobble?.(next, false).catch(() => {});
}

engine.on('timeupdate', (_, el) => {
  const st = usePlayer.getState();
  const t = st.current();
  const now = el.currentTime;
  const delta = now - lastTick;
  if (delta > 0 && delta < 2) listened += delta;
  lastTick = now;
  usePlayer.setState({ position: now });
  if (!t) return;
  if (t.kind === 'radio') liveClock();
  // a clip playing on well past its length has really ended
  if (isClip(t) && now > (t.duration || 30) + 2 && clipOver(t, 0)) return;
  const dur = el.duration || t.duration || 0;
  if (t.kind === 'track' && dur > 0) {
    const remaining = dur - now;
    if (remaining < AHEAD_SECONDS) void prepareAhead(t);
    maybeCrossfade(remaining);
  }
  if (!scrobbled && t.kind !== 'radio' && dur > 30 && (now > dur / 2 || now > 240)) {
    scrobbled = true;
    useLibrary.getState().recordPlay(t);
    if (t.kind === 'track') sourceOf(t)?.scrobble?.(t, true).catch(() => {});
  }
  if ((t.kind === 'book' || t.kind === 'episode') && Date.now() - lastSync > 15_000) {
    lastSync = Date.now();
    sourceOf(t)?.syncBook?.(t, (t.bookOffset ?? 0) + now, listened).catch(() => {});
    listened = 0;
  }
  if ('mediaSession' in navigator && Number.isFinite(dur) && dur > 0) {
    try {
      navigator.mediaSession.setPositionState({ duration: dur, position: Math.min(now, dur), playbackRate: engine.speed() });
    } catch {
      /* ignore */
    }
  }
});
engine.on('durationchange', (_, el) => {
  if (Number.isFinite(el.duration)) usePlayer.setState({ duration: el.duration });
});
engine.on('play', () => {
  usePlayer.setState({ playing: true });
  livePlaying();
});
engine.on('playing', () => {
  failStreak = 0;
  armStallWatch(false);
  usePlayer.setState({ playing: true, buffering: false });
});
engine.on('waiting', () => {
  // a clip waiting for more at its very end has nothing more to come
  const t = usePlayer.getState().current();
  if (t && clipOver(t, 1)) return;
  usePlayer.setState({ buffering: true });
  armStallWatch(true);
});
engine.on('pause', () => {
  usePlayer.setState({ playing: false });
  livePaused();
});
engine.on('error', (_, el) => failed(`Playback failed (code ${el.error?.code ?? '?'})`));
engine.on('ended', (_, el) => songEnded(el));

/** The song playing reached its end: tell the server for books and episodes, then repeat it or go on. */
function songEnded(el: HTMLAudioElement) {
  // a book's file or an episode that played to the end: tell the server now, so it's marked finished (the
  // regular sync is every 15 s and would leave the last few seconds unheard)
  const ended = usePlayer.getState().current();
  if (ended && (ended.kind === 'book' || ended.kind === 'episode')) {
    const end = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : ended.duration ?? 0;
    sourceOf(ended)?.syncBook?.(ended, (ended.bookOffset ?? 0) + end, listened).catch(() => {});
    listened = 0;
    lastSync = Date.now();
    markEnded(ended);
  }
  // a station doesn't end: it dropped and couldn't be reopened (player/liveStream.ts). Say so, rather than move
  // on to the next thing in the queue (or stop) without a word
  if (ended?.kind === 'radio') return failed('The station stopped sending');
  if (stopAfterTrack) {
    const done = stopAfterTrack;
    stopAfterTrack = undefined;
    return done();
  }
  if (intercept?.('ended')) return;
  const st = usePlayer.getState();
  if (st.repeat === 'one') {
    clipDoneFor = -1;
    engine.seek(0);
    engine.play();
  } else st.next();
}

/**
 * Radio: every 15 s, the station's now-playing page (SUB/WAVE, AzuraCast, Icecast `status-json.xsl`…) and,
 * when that gives nothing, the title inside the stream itself (ICY metadata, sources/radio.ts streamTitle).
 * Whichever answers first is used from then on.
 */
function watchNowPlaying(t: Track) {
  window.clearInterval(nowPlayingTimer);
  if (t.kind !== 'radio') return;
  let use: 'page' | 'stream' | undefined;
  const noPage = !t.nowPlayingUrl;
  let noStream = !t.streamUrl;
  if (noPage && noStream) return;
  const fromPage = async () => {
    try {
      const json = await getJson(t.nowPlayingUrl!);
      return { title: parseNowPlaying(json, t.streamUrl), cover: parseNowPlayingCover(json, t.nowPlayingUrl!) };
    } catch {
      return undefined; // no such page, or not reachable right now
    }
  };
  const fromStream = async () => {
    try {
      const title = await streamTitle(t.streamUrl!);
      if (title === null) noStream = true;
      return { title: title || undefined, cover: undefined };
    } catch {
      return undefined; // couldn't reach it this time; try again next poll
    }
  };
  const poll = async () => {
    let got: { title?: string; cover?: string } | undefined;
    if (use !== 'stream' && !noPage) {
      got = await fromPage();
      if (got?.title) use = 'page';
    }
    if (!got?.title && use !== 'page' && !noStream) {
      got = await fromStream();
      if (got?.title) use = 'stream';
    }
    if (noPage && noStream) window.clearInterval(timer);
    if (!got) return; // couldn't reach the station this time: keep the last title
    // some stations send their own name as the "song"
    const title = got.title && got.title.toLowerCase() !== t.title.toLowerCase() ? got.title : undefined;
    if (usePlayer.getState().current() === t) {
      usePlayer.setState({ liveTitle: title, liveCover: got.cover });
      if (title) updateMediaSession(t, title, got.cover);
    }
  };
  const timer = window.setInterval(poll, 15_000);
  nowPlayingTimer = timer;
  poll();
}

function updateMediaSession(t: Track, live?: string, cover?: string) {
  if (!('mediaSession' in navigator)) return;
  const art = cover ?? trackArt(t);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: live ?? t.title,
    artist: live ? t.title : t.artist,
    album: t.album ?? '',
    artwork: art ? [{ src: art, sizes: '500x500' }] : [],
  });
}

if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => (pendingResume || liveIsStale() ? usePlayer.getState().toggle() : engine.play()));
  ms.setActionHandler('pause', () => engine.pause());
  ms.setActionHandler('nexttrack', () => usePlayer.getState().next());
  ms.setActionHandler('previoustrack', () => usePlayer.getState().prev());
  ms.setActionHandler('seekto', (d) => d.seekTime != null && engine.seek(d.seekTime));
  // lock screen and headphone skip buttons: audiobooks and podcasts jump 15 s back / 30 s on (lib/spoken.ts)
  try {
    ms.setActionHandler('seekbackward', (d) => usePlayer.getState().skipBy(-(d.seekOffset || 15)));
    ms.setActionHandler('seekforward', (d) => usePlayer.getState().skipBy(d.seekOffset || 30));
  } catch {
    /* not supported here */
  }
}

/**
 * Go to `abs` seconds into the audiobook that's playing (its parts are separate files in the queue, each with its
 * `bookOffset`): seek in this part, or load the part it falls in.
 */
export function seekBook(abs: number) {
  const { queue, index } = usePlayer.getState();
  const t = queue[index];
  if (!t) return;
  if (t.kind !== 'book') return usePlayer.getState().seek(Math.max(0, abs));
  const parts = queue.map((q, i) => ({ q, i })).filter(({ q }) => q.kind === 'book' && q.bookId === t.bookId);
  const total = t.bookDuration ?? parts.reduce((n, { q }) => Math.max(n, (q.bookOffset ?? 0) + (q.duration ?? 0)), 0);
  const at = Math.max(0, total ? Math.min(total - 1, abs) : abs);
  const part = [...parts].reverse().find(({ q }) => at >= (q.bookOffset ?? 0)) ?? parts[0];
  const within = at - (part.q.bookOffset ?? 0);
  if (part.i === index) usePlayer.getState().seek(within);
  else usePlayer.getState().jump(part.i, within);
}
