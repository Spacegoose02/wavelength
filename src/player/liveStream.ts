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
}

/** Keep this much audio behind the playhead; older audio is dropped so a station left on for hours doesn't grow. */
const KEEP_BEHIND_S = 30;
/** How long to wait for the station's headers before giving up on MediaSource. */
const HEADERS_MS = 10_000;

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

/**
 * Open a live stream for MediaSource playback. `playhead` gives the audio element's current time, for dropping old
 * audio. Resolves null when the stream can't be played this way; the caller then uses the URL as it is.
 */
export async function openLiveFeed(streamUrl: string, playhead: () => number): Promise<LiveFeed | null> {
  if (typeof MediaSource === 'undefined' || !/^https?:/i.test(streamUrl) || /\.m3u8?(\?|$)|\.pls(\?|$)/i.test(streamUrl)) return null;
  const abort = new AbortController();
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

  const reader = res.body.getReader();
  const source = new MediaSource();
  const url = URL.createObjectURL(source);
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

  source.addEventListener(
    'sourceopen',
    () => {
      let buffer: SourceBuffer;
      try {
        buffer = source.addSourceBuffer(mime);
        // a live stream has no timestamps of its own to keep: chunks play one after another
        buffer.mode = 'sequence';
      } catch {
        stop();
        return;
      }
      const queue: Uint8Array[] = [];
      let ended = false;
      const next = () => {
        if (stopped || buffer.updating || source.readyState !== 'open') return;
        // drop what's long been played, one step at a time (a removal is an update of its own)
        const b = buffer.buffered;
        const now = playhead();
        if (b.length && now - b.start(0) > KEEP_BEHIND_S * 2) {
          buffer.remove(b.start(0), now - KEEP_BEHIND_S);
          return;
        }
        const chunk = queue.shift();
        if (chunk) {
          try {
            buffer.appendBuffer(chunk as BufferSource);
          } catch (e) {
            // full: put it back and make room first
            if ((e as DOMException)?.name === 'QuotaExceededError' && b.length && now - b.start(0) > 5) {
              queue.unshift(chunk);
              buffer.remove(b.start(0), now - 2);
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
      buffer.addEventListener('updateend', next);
      buffer.addEventListener('error', stop);
      void (async () => {
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (stopped) return;
            if (done) break;
            if (value?.length) queue.push(value);
            next();
          }
        } catch {
          if (stopped) return;
        }
        // the station hung up: play out what's buffered, then the element ends
        ended = true;
        next();
      })();
    },
    { once: true },
  );

  return { url, stop };
}
