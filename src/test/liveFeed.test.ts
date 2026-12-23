import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * Live radio through MediaSource (player/liveStream.ts): a connection that drops is opened again and playing carries
 * on; one that can't be reopened ends the stream, so the player can say the station stopped.
 */

/** Each call to http() gets the next of these: a stream we feed by hand, or a failure. */
let answers: (ReadableStreamDefaultController<Uint8Array> | 'fail')[] = [];
let opened = 0;

vi.mock('../lib/http', () => ({
  http: async () => {
    const next = answers[opened++];
    if (!next || next === 'fail') throw new Error('offline');
    return { ok: true, headers: new Headers({ 'content-type': 'audio/mpeg' }), body: (next as unknown as { stream: ReadableStream }).stream };
  },
}));

/** A station connection: push chunks into it, then close it or make it fail. */
function station() {
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) });
  const handle = Object.assign(ctrl, { stream });
  answers.push(handle);
  return {
    send: (...bytes: number[]) => ctrl.enqueue(new Uint8Array(bytes)),
    drop: () => ctrl.error(new Error('connection reset')),
    hangUp: () => ctrl.close(),
  };
}

class FakeSourceBuffer extends EventTarget {
  mode = 'segments';
  updating = false;
  appended: number[][] = [];
  resets = 0;
  seconds = 0;
  get buffered() {
    const end = this.seconds;
    return { length: end ? 1 : 0, start: () => 0, end: () => end };
  }
  appendBuffer(chunk: Uint8Array) {
    this.appended.push([...chunk]);
    this.seconds += chunk.length;
    this.updating = true;
    queueMicrotask(() => {
      this.updating = false;
      this.dispatchEvent(new Event('updateend'));
    });
  }
  abort() {
    this.resets++;
  }
  remove() {}
}

class FakeMediaSource extends EventTarget {
  static last: FakeMediaSource;
  static isTypeSupported = () => true;
  readyState = 'closed';
  buffer = new FakeSourceBuffer();
  ended = false;
  constructor() {
    super();
    FakeMediaSource.last = this;
  }
  addSourceBuffer() {
    return this.buffer;
  }
  endOfStream() {
    this.ended = true;
    this.readyState = 'ended';
  }
  open() {
    this.readyState = 'open';
    this.dispatchEvent(new Event('sourceopen'));
  }
}

const settle = () => new Promise((r) => setTimeout(r, 5));
const noWait = () => Promise.resolve();

beforeEach(() => {
  answers = [];
  opened = 0;
  vi.stubGlobal('MediaSource', FakeMediaSource);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:feed', revokeObjectURL: () => undefined }));
});
afterEach(() => vi.unstubAllGlobals());

describe('live radio feed', () => {
  test('a dropped connection is opened again and the audio carries on', async () => {
    const { openLiveFeed } = await import('../player/liveStream');
    const first = station();
    const second = station();
    const feed = await openLiveFeed('https://radio.example/live.mp3', () => 0, noWait);
    expect(feed).not.toBeNull();
    FakeMediaSource.last.open();
    first.send(1, 2);
    await settle();
    first.drop();
    await settle();
    second.send(3);
    await settle();
    const sb = FakeMediaSource.last.buffer;
    expect(sb.appended).toEqual([[1, 2], [3]]);
    // the new connection's audio starts with a fresh parser, so a half frame from the old one can't break it
    expect(sb.resets).toBe(1);
    expect(FakeMediaSource.last.ended).toBe(false);
    expect(feed?.range()).toEqual({ start: 0, end: 3 });
    feed?.stop();
  });

  test('a station that hangs up is called back too', async () => {
    const { openLiveFeed } = await import('../player/liveStream');
    const first = station();
    const second = station();
    const feed = await openLiveFeed('https://radio.example/live.mp3', () => 0, noWait);
    FakeMediaSource.last.open();
    first.hangUp();
    await settle();
    second.send(9);
    await settle();
    expect(FakeMediaSource.last.buffer.appended).toEqual([[9]]);
    feed?.stop();
  });

  test('a station that stays gone ends the stream after a few tries', async () => {
    const { openLiveFeed, RECONNECTS } = await import('../player/liveStream');
    const first = station();
    for (let i = 0; i < RECONNECTS; i++) answers.push('fail');
    const waits: number[] = [];
    const feed = await openLiveFeed('https://radio.example/live.mp3', () => 0, async (ms) => void waits.push(ms));
    FakeMediaSource.last.open();
    first.send(1);
    await settle();
    first.drop();
    await settle();
    expect(opened).toBe(1 + RECONNECTS);
    // further apart each time
    expect(waits).toEqual([1000, 2000, 4000]);
    // what's buffered plays out, then the element ends
    expect(FakeMediaSource.last.ended).toBe(true);
    feed?.stop();
  });

  test('a station that never answers plays as a plain stream', async () => {
    const { openLiveFeed } = await import('../player/liveStream');
    answers.push('fail');
    expect(await openLiveFeed('https://radio.example/live.mp3', () => 0, noWait)).toBeNull();
  });
});
