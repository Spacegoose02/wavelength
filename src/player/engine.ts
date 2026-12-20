/**
 * Three <audio> elements. Two "decks" are routed through Web Audio (for the visualizer, EQ, ReplayGain and
 * crossfades) and need CORS; a plain one is for servers/radio streams that don't send CORS headers. We try a
 * deck first and fall back per-host, remembering hosts that failed.
 *
 * The deck that isn't playing preloads the next song (`preload`), so the next song starts the moment this one
 * ends (gapless), or fades in over the end of this one (`crossfade`). Songs on the plain element never overlap.
 */
import { EQ_BANDS, type EqSettings } from './eq';
import { HP_MAX_FILTERS, type HeadphoneEq } from './headphoneEq';

type Listener = (e: Event, el: HTMLAudioElement) => void;

function deck() {
  const a = new Audio();
  a.crossOrigin = 'anonymous';
  a.preload = 'auto';
  return a;
}
const decks = [deck(), deck()];
const plain = new Audio();
plain.preload = 'auto';
const all = [...decks, plain];

/**
 * Hosts whose streams play only on the plain element (no CORS), kept across launches so a radio station that once
 * needed it starts on the plain element straight away instead of trying a deck first.
 */
const NO_CORS_KEY = 'wavelength-no-cors-hosts';
const noCorsHosts = new Set<string>(readNoCors());
function readNoCors(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(NO_CORS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function rememberNoCors(h: string) {
  if (noCorsHosts.has(h)) return;
  noCorsHosts.add(h);
  try {
    localStorage.setItem(NO_CORS_KEY, JSON.stringify([...noCorsHosts].slice(-200)));
  } catch {
    /* storage full or off: remembered for this run only */
  }
}
/**
 * How long a live stream (radio, SUB/WAVE) may take to get ready on a deck before the plain element is tried. A
 * station without CORS should fail on the deck at once, but Windows' WebView2 can sit on such a stream for 30-45 s
 * before giving up, so the station showed BUF all that time. Songs have no limit: a slow first byte is normal there.
 */
export const LIVE_DECK_WAIT_MS = 4000;
let current: HTMLAudioElement = decks[0];
let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
/** mid (L+R) and side (L−R) spectra for finding the lead vocal (player/voice.ts) */
let midTap: AnalyserNode | null = null;
let sideTap: AnalyserNode | null = null;
/** every deck's sound before the EQ and Sing mode: what "What's this song?" listens to (lib/songId.ts) */
let clipBus: GainNode | null = null;
let preamp: GainNode | null = null;
/** Sing mode: the centre of the vocal range, taken back off both channels (−amount); 0 = off. */
let vocalCut: GainNode | null = null;
let vocalCutValue = 0;
let bands: BiquadFilterNode[] = [];
/** per deck: ReplayGain for its song, and the crossfade */
const deckGain = new Map<HTMLAudioElement, GainNode>();
let eqState: EqSettings | null = null;
/** headphone correction (player/headphoneEq.ts): its preamp, then HP_MAX_FILTERS filters, after the analyser */
let hpPreamp: GainNode | null = null;
let hpFilters: BiquadFilterNode[] = [];
let hpState: HeadphoneEq | null = null;
let loadToken = 0;
/** what the loaded stream holds on to (a MediaSource feed), let go when the next one loads */
let releaseFn: (() => void) | undefined;
function releaseLoaded() {
  const f = releaseFn;
  releaseFn = undefined;
  f?.();
}
let fallbackPending = false;
/** ReplayGain (player/replayGain.ts) for the song playing */
let levelValue = 1;
/** the volume slider; the plain element also carries ReplayGain cuts in its volume (it can't boost) */
let volume = 1;
/** Playback speed for spoken word (audiobooks, podcasts: lib/spoken.ts); music always plays at 1. */
let speed = 1;
/** what the idle deck holds, ready to play */
let preloaded: { url: string; el: HTMLAudioElement } | undefined;
/** the deck still fading out after a crossfade, and a preload waiting for it to finish */
let fading: HTMLAudioElement | undefined;
let pendingPreload: string | undefined;
const listeners = new Map<string, Listener[]>();

/**
 * Casting (lib/cast.ts): while a speaker plays, songs, play/pause, seek and volume go to it instead of the
 * decks, and its status comes back through `remoteUpdate` as the same events the decks send, on a stand-in
 * element. No EQ, visualizer analysis, ReplayGain or crossfade there: the speaker plays the stream as is.
 */
export interface RemoteOutput {
  load(url: string, startAt: number, meta: RemoteMeta): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(t: number): Promise<void>;
  setVolume(v: number): Promise<void>;
}
export interface RemoteMeta {
  title: string;
  artist?: string;
  album?: string;
  cover?: string;
  duration?: number;
}
let remote: RemoteOutput | null = null;
let remoteMeta: RemoteMeta = { title: '' };
const remoteEl = { currentTime: 0, duration: NaN, paused: true, error: null as MediaError | null, readyState: 4, volume: 1 };
const emit = (type: string) => listeners.get(type)?.forEach((fn) => fn(new Event(type), remoteEl as unknown as HTMLAudioElement));

function host(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

const isDeck = (el: HTMLAudioElement) => el !== plain;
const idleDeck = () => (current === decks[0] ? decks[1] : decks[0]);

function ensureGraph() {
  if (ctx) return;
  ctx = new AudioContext();
  analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.78;
  // each deck → its gain (ReplayGain × crossfade) → preamp → 10 EQ bands → analyser (so the visualizer shows the
  // EQ'd sound) → speakers. With the EQ off every gain is 0 dB, which leaves the signal untouched.
  const c = ctx;
  preamp = c.createGain();
  bands = EQ_BANDS.map((hz, i) => {
    const f = c.createBiquadFilter();
    f.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
    f.frequency.value = hz;
    f.Q.value = 1.41;
    return f;
  });
  // headphone correction comes last, after the analyser: it fixes the headphones, not the song, so the
  // visualizer and the critters' singing don't see it. Unused filters are 0 dB peaking (no change).
  hpPreamp = c.createGain();
  hpFilters = Array.from({ length: HP_MAX_FILTERS }, () => {
    const f = c.createBiquadFilter();
    f.type = 'peaking'; // 0 dB until a profile sets it (the default, lowpass at 350 Hz, would muffle everything)
    return f;
  });
  [preamp, ...bands, analyser, hpPreamp, ...hpFilters, c.destination].reduce((a: AudioNode, b) => (a.connect(b), b));
  // vocal taps: split the EQ'd signal into mid and side, each into its own analyser, then into a muted gain so
  // the browser keeps pulling them. Mono sources upmix to L = R (side silent).
  // (a splitter is always 'discrete', so a 2-channel 'speakers' gain in front does the mono → L = R upmix)
  const stereo = c.createGain();
  stereo.channelCount = 2;
  stereo.channelCountMode = 'explicit';
  stereo.channelInterpretation = 'speakers';
  const split = c.createChannelSplitter(2);
  stereo.connect(split);
  const mute = c.createGain();
  mute.gain.value = 0;
  mute.connect(c.destination);
  const tap = () => {
    const a = c.createAnalyser();
    a.fftSize = 2048;
    a.smoothingTimeConstant = 0.3;
    a.connect(mute);
    return a;
  };
  midTap = tap();
  sideTap = tap();
  const mix = (ch: number, k: number, to: AnalyserNode) => {
    const g = c.createGain();
    g.gain.value = k;
    split.connect(g, ch).connect(to);
  };
  mix(0, 0.5, midTap);
  mix(1, 0.5, midTap);
  mix(0, 0.5, sideTap);
  mix(1, -0.5, sideTap);
  analyser.connect(stereo);
  // Sing mode (vocal reduction): the lead vocal usually sits in the centre (equal in both channels). Take the
  // centre (L+R)/2, keep only the voice's range so bass and kick stay, and subtract it from both channels. Side
  // sound (L−R: guitars, reverb, backing panned wide) is untouched. A mono song loses its whole mid range.
  const deckBus = c.createGain();
  deckBus.channelCount = 2;
  deckBus.channelCountMode = 'explicit';
  deckBus.channelInterpretation = 'speakers';
  deckBus.connect(preamp);
  clipBus = deckBus;
  const centre = c.createGain();
  centre.channelCount = 1;
  centre.channelCountMode = 'explicit';
  centre.channelInterpretation = 'speakers'; // stereo → mono is (L+R)/2
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 180;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 6500;
  vocalCut = c.createGain();
  vocalCut.gain.value = -vocalCutValue;
  const back = c.createGain(); // mono → both channels
  back.channelCount = 2;
  back.channelCountMode = 'explicit';
  back.channelInterpretation = 'speakers';
  deckBus.connect(centre);
  [centre, hp, lp, vocalCut, back, preamp].reduce((a: AudioNode, b) => (a.connect(b), b));
  for (const d of decks) {
    const g = c.createGain();
    g.gain.value = d === current ? levelValue : 0;
    c.createMediaElementSource(d).connect(g).connect(deckBus);
    deckGain.set(d, g);
  }
  applyEq();
}

function applyEq() {
  if (!ctx || !preamp) return;
  const on = !!eqState?.enabled;
  const now = ctx.currentTime;
  // short ramps so dragging a slider doesn't click
  preamp.gain.setTargetAtTime(on ? Math.pow(10, eqState!.preamp / 20) : 1, now, 0.02);
  bands.forEach((f, i) => f.gain.setTargetAtTime(on ? eqState!.gains[i] ?? 0 : 0, now, 0.02));
  applyHeadphones();
}

function applyHeadphones() {
  if (!ctx || !hpPreamp) return;
  const hp = hpState?.enabled ? hpState : null;
  const now = ctx.currentTime;
  hpPreamp.gain.setTargetAtTime(hp ? Math.pow(10, hp.preamp / 20) : 1, now, 0.02);
  hpFilters.forEach((f, i) => {
    const p = hp?.filters[i];
    // a filter's type can't ramp, so a change of model may click once; that's when the user picks one
    f.type = p?.type ?? 'peaking';
    f.frequency.value = p?.freq ?? 1000;
    f.Q.value = p?.q ?? 1;
    f.gain.setTargetAtTime(p?.gain ?? 0, now, 0.02);
  });
}

/** Set a deck's gain now (cancelling any fade on it). */
function setGain(el: HTMLAudioElement, value: number) {
  const g = deckGain.get(el);
  if (!ctx || !g) return;
  g.gain.cancelScheduledValues(ctx.currentTime);
  g.gain.setTargetAtTime(value, ctx.currentTime, 0.02);
}

function reset(el: HTMLAudioElement) {
  el.pause();
  el.playbackRate = 1;
  el.removeAttribute('src');
  el.load();
  if (preloaded?.el === el) preloaded = undefined;
}

for (const el of all) {
  for (const type of ['timeupdate', 'durationchange', 'play', 'pause', 'ended', 'error', 'waiting', 'playing', 'seeked']) {
    el.addEventListener(type, (e) => {
      if (el !== current) return;
      if (type === 'error' && isDeck(el) && fallbackPending) return;
      listeners.get(type)?.forEach((fn) => fn(e, el));
    });
  }
  // a preload that fails (CORS, gone) is simply not used
  el.addEventListener('error', () => {
    if (preloaded?.el === el && el !== current) preloaded = undefined;
  });
}

/** Turned down under the talking DJ (lib/djVoice.ts); 1 = not ducked. */
let duckValue = 1;
let duckTimer: ReturnType<typeof setInterval> | undefined;
const effectiveVolume = (el: HTMLAudioElement) => (el === plain ? volume * Math.min(1, levelValue) : volume) * duckValue;
function applyVolume() {
  for (const el of all) el.volume = effectiveVolume(el);
}

/** Resolves true once `el` can play, false on an error, or false after `limitMs` (when given). */
const waitReady = (el: HTMLAudioElement, limitMs?: number) =>
  new Promise<boolean>((resolve) => {
    if (el.readyState >= 3) return resolve(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = (v: boolean) => {
      if (timer !== undefined) clearTimeout(timer);
      el.removeEventListener('canplay', yes);
      el.removeEventListener('error', no);
      resolve(v);
    };
    const yes = () => done(true);
    const no = () => done(false);
    el.addEventListener('canplay', yes, { once: true });
    el.addEventListener('error', no, { once: true });
    if (limitMs !== undefined) timer = setTimeout(() => done(false), limitMs);
  });

/**
 * A deck couldn't load `url`: CORS, or the song itself is broken (gone, corrupt, the server erred). Try the plain
 * element, and only remember the host as having no CORS when the plain element then manages it, so one broken
 * song doesn't turn off the EQ, visualizer, crossfade and gapless for the whole server.
 */
async function loadPlain(url: string, startAt: number, autoplay: boolean, token: number) {
  reset(current);
  current = plain;
  applyVolume();
  plain.src = url;
  if (startAt > 0) plain.currentTime = startAt;
  void waitReady(plain).then((ok) => {
    if (ok && token === loadToken) rememberNoCors(host(url));
  });
  if (token !== loadToken) return;
  if (autoplay) await engine.play();
}

/** Stop the deck still fading out after a crossfade (pause, seek, sleep timer), then do any preload it held up. */
function endFade() {
  const old = fading;
  if (!old) return;
  fading = undefined;
  if (old !== current) reset(old);
  const wanted = pendingPreload;
  pendingPreload = undefined;
  if (wanted) engine.preload(wanted);
}

export const engine = {
  get el(): HTMLAudioElement {
    return remote ? (remoteEl as unknown as HTMLAudioElement) : current;
  },
  analyser() {
    return isDeck(current) && !remote ? analyser : null;
  },
  /** The player's Web Audio context while it's running (the talking DJ plays through it: lib/djVoice.ts). */
  audioContext(): AudioContext | null {
    return ctx && ctx.state === 'running' ? ctx : null;
  },
  /**
   * The sound that's playing, as a stream to record (lib/songId.ts), before the EQ and Sing mode touch it. null when
   * it can't be read: a radio station without CORS on the plain element, a speaker, or audio not started yet.
   */
  captureStream(): { stream: MediaStream; stop(): void } | null {
    if (!ctx || !clipBus || remote || !isDeck(current) || ctx.state !== 'running') return null;
    const dest = ctx.createMediaStreamDestination();
    const bus = clipBus;
    bus.connect(dest);
    return { stream: dest.stream, stop: () => bus.disconnect(dest) };
  },
  /** Mid and side spectra for vocal detection (player/voice.ts), or null when the song can't be read. */
  voiceTaps() {
    return isDeck(current) && !remote && midTap && sideTap ? { mid: midTap, side: sideTap, sampleRate: ctx!.sampleRate } : null;
  },
  /** Send playback to a speaker (lib/cast.ts), or back to this device with null. */
  setRemote(r: RemoteOutput | null) {
    remote = r;
    endFade();
    for (const el of all) el.pause();
    preloaded = undefined;
    Object.assign(remoteEl, { currentTime: 0, duration: NaN, paused: true, error: null });
  },
  isRemote() {
    return !!remote;
  },
  /** Whether `r` is the output in use right now. */
  remoteIs(r: RemoteOutput) {
    return remote === r;
  },
  /** The song about to load, for the speaker's display. */
  setMeta(m: RemoteMeta) {
    remoteMeta = m;
  },
  /** The speaker's state, from lib/cast.ts's polling: sends the usual events. */
  remoteUpdate(st: { state: string; position: number; duration: number }) {
    if (!remote) return;
    const wasPaused = remoteEl.paused;
    remoteEl.currentTime = st.position;
    if (st.duration > 0 && st.duration !== remoteEl.duration) {
      remoteEl.duration = st.duration;
      emit('durationchange');
    }
    if (st.state === 'playing') {
      remoteEl.paused = false;
      if (wasPaused) emit('play');
      emit('playing');
      emit('timeupdate');
    } else if (st.state === 'paused' || st.state === 'idle') {
      remoteEl.paused = true;
      if (!wasPaused) emit('pause');
    } else if (st.state === 'buffering') emit('waiting');
    else if (st.state === 'ended' && !wasPaused) {
      remoteEl.paused = true;
      emit('ended');
    } else if (st.state === 'error' && !wasPaused) {
      remoteEl.paused = true;
      remoteEl.error = { code: 4 } as MediaError;
      emit('error');
    }
  },
  on(type: string, fn: Listener) {
    listeners.set(type, [...(listeners.get(type) ?? []), fn]);
  },
  /**
   * `live`: a radio stream, which gets LIVE_DECK_WAIT_MS on a deck before the plain element is tried.
   * `noFallback`: a MediaSource feed (player/liveStream.ts), which can't move to the plain element: throws instead,
   * so the caller can play the station's own URL. `release` is called when the next load (or stop) replaces this one.
   */
  async load(url: string, startAt = 0, autoplay = true, opts: { live?: boolean; noFallback?: boolean; release?: () => void } = {}): Promise<void> {
    const token = ++loadToken;
    releaseLoaded();
    releaseFn = opts.release;
    current.pause();
    if (remote) {
      Object.assign(remoteEl, { currentTime: startAt, duration: remoteMeta.duration ?? NaN, paused: true, error: null });
      emit('waiting');
      await remote.load(url, startAt, remoteMeta);
      if (token === loadToken && !autoplay) await remote.pause();
      return;
    }
    fading = undefined;
    pendingPreload = undefined;
    // the next song is already loaded on the idle deck: switch to it straight away
    if (preloaded?.url === url && preloaded.el !== current) {
      const el = preloaded.el;
      preloaded = undefined;
      const old = current;
      current = el;
      reset(old);
      setGain(el, levelValue);
      applyVolume();
      if (startAt > 0) el.currentTime = startAt;
      if (autoplay) await engine.play();
      return;
    }
    const usePlain = noCorsHosts.has(host(url));
    const el = usePlain ? plain : isDeck(current) ? current : decks[0];
    for (const other of all) if (other !== el && other !== preloaded?.el) reset(other);
    if (preloaded?.el === el) preloaded = undefined;
    current = el;
    applyVolume();
    el.src = url;
    el.preservesPitch = true;
    el.playbackRate = speed;
    if (startAt > 0) el.currentTime = startAt;

    if (!usePlain) {
      ensureGraph();
      setGain(el, levelValue);
      fallbackPending = true;
      const ok = await waitReady(el, opts.live ? LIVE_DECK_WAIT_MS : undefined);
      fallbackPending = false;
      if (token !== loadToken) return;
      if (!ok && opts.noFallback) throw new Error('The stream didn't start');
      if (!ok) return loadPlain(url, startAt, autoplay, token);
    }
    if (startAt > 0 && Math.abs(el.currentTime - startAt) > 1) el.currentTime = startAt;
    if (autoplay) await engine.play();
  },
  /** Load the next song on the idle deck so it can start without a gap. Hosts without CORS are skipped. */
  preload(url: string) {
    if (remote) return;
    if (preloaded?.url === url || noCorsHosts.has(host(url)) || !isDeck(current)) return;
    ensureGraph();
    const el = idleDeck();
    if (el === fading) {
      pendingPreload = url;
      return;
    }
    reset(el);
    setGain(el, 0);
    el.src = url;
    el.load();
    preloaded = { url, el };
  },
  /** True when `url` is preloaded and buffered enough to fade in now. */
  canCrossfade(url: string) {
    return !remote && !!ctx && preloaded?.url === url && isDeck(current) && preloaded.el.readyState >= 3;
  },
  /**
   * Fade the preloaded `url` in over `seconds` while the current song fades out, then make it the current song.
   * `level` is the new song's ReplayGain. Returns false (and does nothing) when it isn't ready.
   */
  crossfade(url: string, seconds: number, level: number, rate = 1): boolean {
    if (!engine.canCrossfade(url) || !ctx) return false;
    const next = preloaded!.el;
    const old = current;
    preloaded = undefined;
    ++loadToken;
    const now = ctx.currentTime;
    const fadeIn = deckGain.get(next)!.gain;
    const fadeOut = deckGain.get(old)!.gain;
    // equal-power curves: the overall loudness stays even through the blend
    const steps = 64;
    const from = Math.max(0.0001, fadeOut.value);
    const inCurve = Float32Array.from({ length: steps }, (_, i) => Math.max(0.0001, level * Math.sin(((i / (steps - 1)) * Math.PI) / 2)));
    const outCurve = Float32Array.from({ length: steps }, (_, i) => from * Math.cos(((i / (steps - 1)) * Math.PI) / 2));
    fadeIn.cancelScheduledValues(now);
    fadeIn.setValueCurveAtTime(inCurve, now, seconds);
    fadeOut.cancelScheduledValues(now);
    fadeOut.setValueCurveAtTime(outCurve, now, seconds);
    // AutoMix: the new song at the old one's tempo during the blend, then eased back to its own
    next.preservesPitch = true;
    next.playbackRate = rate;
    if (rate !== 1) {
      const started = Date.now();
      const ease = window.setInterval(() => {
        const t = (Date.now() - started) / 1000 - seconds;
        if (current !== next) return window.clearInterval(ease);
        if (t < 0) return;
        const r = rate + (1 - rate) * Math.min(1, t / 8);
        next.playbackRate = r;
        if (r === 1 || t >= 8) {
          next.playbackRate = 1;
          window.clearInterval(ease);
        }
      }, 250);
    }
    levelValue = level;
    current = next;
    fading = old;
    applyVolume();
    void next.play().catch(() => {});
    window.setTimeout(() => {
      if (fading === old) endFade();
    }, seconds * 1000 + 250);
    return true;
  },
  async play() {
    if (remote) return remote.play();
    if (ctx?.state === 'suspended') await ctx.resume();
    try {
      await current.play();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') throw e;
    }
  },
  pause() {
    if (remote) return void remote.pause().catch(() => undefined);
    // a crossfade under way: the old song stops too, not just the new one
    endFade();
    current.pause();
  },
  /** Playback speed for what's loaded now and next (1 = normal). Speakers and bit-perfect output ignore it. */
  setSpeed(rate: number) {
    speed = Math.min(3, Math.max(0.5, rate || 1));
    // a new src resets playbackRate to defaultPlaybackRate, so set both
    for (const el of all) {
      el.preservesPitch = true;
      el.defaultPlaybackRate = speed;
    }
    if (remote) return;
    current.playbackRate = speed;
  },
  speed() {
    return remote ? 1 : speed;
  },
  seek(t: number) {
    if (!Number.isFinite(t)) return;
    if (remote) {
      remoteEl.currentTime = t;
      return void remote.seek(t).catch(() => undefined);
    }
    endFade();
    current.currentTime = t;
  },
  /** Apply equalizer settings now, or as soon as the audio graph exists. */
  setEq(eq: EqSettings) {
    eqState = eq;
    applyEq();
  },
  /** Apply a headphone correction profile (player/headphoneEq.ts) now, or as soon as the audio graph exists. */
  setHeadphoneEq(hp: HeadphoneEq) {
    hpState = hp;
    applyHeadphones();
  },
  /** False while playing through the plain (no-CORS) element, which the EQ can't reach. */
  eqAvailable() {
    return isDeck(current);
  },
  setVolume(v: number) {
    volume = v;
    if (remote) void remote.setVolume(v).catch(() => undefined);
    applyVolume();
  },
  /** Sing mode: turn the lead vocal down by `amount` (0 = off, 1 = as far as it goes). Not on the plain element. */
  setVocalCut(amount: number) {
    vocalCutValue = Math.max(0, Math.min(1, amount));
    if (ctx && vocalCut) vocalCut.gain.setTargetAtTime(-vocalCutValue, ctx.currentTime, 0.05);
  },
  /** False while playing through the plain (no-CORS) element or a speaker, which sing mode can't reach. */
  vocalCutAvailable() {
    return !remote && isDeck(current);
  },
  /** Glide the music to `level` (0..1 of the set volume) over `seconds`: the talking DJ speaks over it. */
  duck(level: number, seconds = 0.6) {
    clearInterval(duckTimer);
    const from = duckValue, to = Math.max(0, Math.min(1, level)), steps = Math.max(1, Math.round(seconds * 20));
    let i = 0;
    duckTimer = setInterval(() => {
      i++;
      duckValue = from + (to - from) * (i / steps);
      if (i >= steps) clearInterval(duckTimer);
      if (!remote) applyVolume();
    }, 50);
  },
  /** ReplayGain for the song about to play or playing (linear; 1 = unchanged). */
  setLevel(g: number) {
    levelValue = g;
    if (isDeck(current)) setGain(current, g);
    applyVolume();
  },
  /**
   * Fade the volume to silence over `seconds`, pause, and put the volume back (the sleep timer). Resolves when
   * paused; a new load or play in the meantime cancels the fade.
   */
  async fadeOut(seconds: number) {
    if (remote) return remote.pause();
    endFade();
    const token = loadToken;
    const el = current;
    const steps = Math.max(1, Math.round(seconds * 10));
    for (let i = steps - 1; i >= 0; i--) {
      if (token !== loadToken || el.paused) break;
      el.volume = effectiveVolume(el) * (i / steps);
      await new Promise((r) => setTimeout(r, 100));
    }
    if (token === loadToken) el.pause();
    applyVolume();
  },
  stop() {
    for (const el of all) reset(el);
    releaseLoaded();
  },
};
