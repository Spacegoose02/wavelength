/**
 * Live radio through MediaSource. Chromium 159 (WebView2 on Windows, Edge, Chrome) probes a live MP3 stream given to
 * `<audio src>` until it holds about 1.45 MB before it plays: with a 192 kbps station after its opening burst that is
 * 30-45 s on BUF, although the bytes arrive at once (measured in the app on Windows, December 2026). Fetching the
 * stream ourselves and appending it to a SourceBuffer skips that probe, so a station starts as soon as its first
 * chunk arrives. The blob: URL is same-origin, so the EQ and visualiser work on every station, CORS or not.
 *
 * Only for formats MediaSource takes (MP3, AAC); anything else (Ogg, HLS, a station that won't answer) returns null
 * and plays as a plain `<audio src>` as before.
 */
import { http } from '../lib/http';

export interface LiveFeed {
  /** blob: URL of the MediaSource, for an audio element's src */
  url: string;
  /** Stop downloading and let go of the MediaSource. */
  stop(): void;
  /** The audio held, in the element's time: from the oldest kept to the newest arrived (the live edge). */
  range(): { start: number; end: number } | undefined;
}

/** Keep this much audio behind the playhead, for rewinding; older audio is dropped so a station left on for hours doesn't grow. */
export const KEEP_BEHIND_S = 60;
/** How long to wait for the station's headers before giving up on MediaSource. */
const HEADERS_MS = 10_000;
/** A dropped connection is tried again this many times in a row (1 s, 2 s, 4 s apart) before the station is let go. */
export const RECONNECTS = 3;
/** Marks where one connection's audio ends and the next one's starts, so the parser starts afresh. */
const SEAM = Symbol('seam');

/** The MediaSource type for a station's content-type, if MediaSource can play it. */
export function liveMime(contentType: string | null, url = ''): string | undefined {
  const ct = (contentType ?? '').split(';')[0].trim().toLowerCase();
  const mime =
    ct === 'audio/mpeg' || ct === 'audio/mp3' || ct === 'audio/mpeg3' ? 'audio/mpeg'
    : ct === 'audio/aac' || ct === 'audio/aacp' || ct === 'audio/x-aac' ? 'audio/aac'
    // some Icecast mounts say octet-stream: go by the name
    : !ct || ct === 'application/octet-stream' ? (/\.mp3(\?|$)/i.test(url) ? 'audio/mpeg' : /\.aac(\?|$)/i.test(url) ? 'audio/aac' : undefined)
    : undefined;
  if (!mime || typeof MediaSource === 'undefined' || !MediaSource.isTypeSupported(mime)) return undefined;
  return mime;
}

/** Fetch the station; null when it doesn't answer, or answers with something MediaSource can't play. */
async function connect(streamUrl: string, abort: AbortController): Promise<{ reader: ReadableStreamDefaultReader<Uint8Array>; mime: string } | null> {
  const timer = setTimeout(() => abort.abort(), HEADERS_MS);
  let res: Response;
  try {
    res = await http(streamUrl, { signal: abort.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  const mime = liveMime(res.headers.get('content-type'), streamUrl);
  if (!res.ok || !res.body || !mime) {
    abort.abort();
    res.body?.cancel().catch(() => undefined);
    return null;
  }
  return { reader: res.body.getReader(), mime };
}

/**
 * Open a live stream for MediaSource playback. `playhead` gives the audio element's current time, for dropping old
 * audio. Resolves null when the stream can't be played this way; the caller then uses the URL as it is.
 *
 * A connection that drops (a Wi-Fi blip, the station restarting) is opened again, up to RECONNECTS times in a row,
 * and playing carries on from the buffer meanwhile. When it can't be reopened the feed ends, so the element plays
 * out what it has and fires `ended`; the player treats a station ending as a failure (store/player.ts `songEnded`).
 */
export async function openLiveFeed(streamUrl: string, playhead: () => number, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<LiveFeed | null> {
  if (typeof MediaSource === 'undefined' || !/^https?:/i.test(streamUrl) || /\.m3u8?(\?|$)|\.pls(\?|$)/i.test(streamUrl)) return null;
  let abort = new AbortController();
  const first = await connect(streamUrl, abort);
  if (!first) return null;
  const { mime } = first;
  let reader = first.reader;

  const source = new MediaSource();
  const url = URL.createObjectURL(source);
  let buffer: SourceBuffer | undefined;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    abort.abort();
    reader.cancel().catch(() => undefined);
    URL.revokeObjectURL(url);
    if (source.readyState === 'open') {
      try {
        source.endOfStream();
      } catch {
        /* already closing */
      }
    }
  };
  const range = () => {
    try {
      const b = buffer?.buffered;
      return b?.length ? { start: b.start(0), end: b.end(b.length - 1) } : undefined;
    } catch {
      return undefined; // the buffer was removed from its MediaSource
    }
  };

  source.addEventListener(
    'sourceopen',
    () => {
      let sb: SourceBuffer;
      try {
        sb = source.addSourceBuffer(mime);
        // a live stream has no timestamps of its own to keep: chunks play one after another
        sb.mode = 'sequence';
        buffer = sb;
      } catch {
        stop();
        return;
      }
      const queue: (Uint8Array | typeof SEAM)[] = [];
      let ended = false;
      const next = () => {
        if (stopped || sb.updating || source.readyState !== 'open') return;
        // drop what's long been played, one step at a time (a removal is an update of its own)
        const b = sb.buffered;
        const now = playhead();
        if (b.length && now - b.start(0) > KEEP_BEHIND_S * 2) {
          sb.remove(b.start(0), now - KEEP_BEHIND_S);
          return;
        }
        let chunk = queue.shift();
        // a new connection: forget any half frame the old one left, so its audio parses cleanly
        while (chunk === SEAM) {
          try {
            sb.abort();
          } catch {
            /* nothing to reset */
          }
          chunk = queue.shift();
        }
        if (chunk) {
          try {
            sb.appendBuffer(chunk as BufferSource);
          } catch (e) {
            // full: put it back and make room first
            if ((e as DOMException)?.name === 'QuotaExceededError' && b.length && now - b.start(0) > 5) {
              queue.unshift(chunk);
              sb.remove(b.start(0), now - 2);
            } else stop();
          }
        } else if (ended) {
          try {
            source.endOfStream();
          } catch {
            /* closed meanwhile */
          }
        }
      };
      sb.addEventListener('updateend', next);
      sb.addEventListener('error', stop);
      void (async () => {
        let failures = 0;
        for (;;) {
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (stopped) return;
              if (done) break;
              if (value?.length) {
                failures = 0;
                queue.push(value);
                next();
              }
            }
          } catch {
            if (stopped) return;
          }
          // the connection dropped or the station hung up: open it again, playing on from the buffer meanwhile
          let again: Awaited<ReturnType<typeof connect>> = null;
          while (!again && failures < RECONNECTS) {
            await wait(1000 * 2 ** failures++);
            if (stopped) return;
            abort = new AbortController();
            again = await connect(streamUrl, abort);
            if (stopped) {
              again?.reader.cancel().catch(() => undefined);
              return;
            }
          }
          if (!again) break;
          reader = again.reader;
          queue.push(SEAM);
        }
        // gone for good: play out what's buffered, then the element ends
        ended = true;
        next();
      })();
    },
    { once: true },
  );

  return { url, stop, range };
}
