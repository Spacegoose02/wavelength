import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

/**
 * A live radio stream that never gets ready on a deck (WebView2 sat 30-45 s on stations without CORS) moves to the
 * plain element after LIVE_DECK_WAIT_MS, and the host is remembered so the next time skips the deck.
 */

// any Web Audio node: callable methods, AudioParams with value and ramps
const node = (): any =>
  new Proxy({}, {
    get: (t: any, k) => {
      if (k in t) return t[k];
      if (k === 'connect') return (n: unknown) => n;
      if (['gain', 'frequency', 'Q', 'pan', 'delayTime'].includes(String(k))) return (t[k] = { value: 1, setTargetAtTime() {}, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
      return () => undefined;
    },
    set: (t: any, k, v) => ((t[k] = v), true),
  });

class FakeAudio extends EventTarget {
  static made: FakeAudio[] = [];
  crossOrigin: string | null = null;
  preload = '';
  readyState = 0;
  paused = true;
  volume = 1;
  playbackRate = 1;
  preservesPitch = true;
  currentTime = 0;
  private url = '';
  constructor() {
    super();
    FakeAudio.made.push(this);
  }
  get src() {
    return this.url;
  }
  set src(v: string) {
    this.url = v;
    // without CORS the plain element plays at once; a deck (crossOrigin) never gets ready nor fails
    if (this.crossOrigin === null && v) setTimeout(() => ((this.readyState = 4), this.dispatchEvent(new Event('canplay'))), 10);
  }
  removeAttribute() {
    this.url = '';
  }
  load() {}
  pause() {
    this.paused = true;
  }
  async play() {
    this.paused = false;
  }
}

let engine: typeof import('../player/engine').engine;
let LIVE_DECK_WAIT_MS: number;

beforeAll(async () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    currentTime = 0;
    destination = node();
    constructor() {
      // biome-ignore lint/correctness/noConstructorReturn: a stand-in for every create*() call
      return new Proxy(this, { get: (t: any, k) => (k in t ? t[k] : String(k).startsWith('create') ? () => node() : () => undefined) });
    }
  });
  ({ engine, LIVE_DECK_WAIT_MS } = await import('../player/engine'));
});

afterEach(() => vi.useRealTimers());

describe('live streams', () => {
  test('a station stuck on the deck moves to the plain element instead of sitting on BUF', async () => {
    vi.useFakeTimers();
    const loading = engine.load('https://radio.example/stream.mp3', 0, true, { live: true });
    await vi.advanceTimersByTimeAsync(LIVE_DECK_WAIT_MS + 50);
    await loading;
    expect(engine.el.crossOrigin).toBeNull();
    expect(engine.el.src).toBe('https://radio.example/stream.mp3');
    expect(engine.el.paused).toBe(false);
    expect(JSON.parse(localStorage.getItem('wavelength-no-cors-hosts') ?? '[]')).toContain('radio.example');
  });

  test('a remembered station goes straight to the plain element', async () => {
    const decksBefore = FakeAudio.made.filter((a) => a.crossOrigin && a.src).length;
    await engine.load('https://radio.example/other.mp3', 0, true, { live: true });
    expect(engine.el.crossOrigin).toBeNull();
    expect(FakeAudio.made.filter((a) => a.crossOrigin && a.src).length).toBe(decksBefore);
  });
});
