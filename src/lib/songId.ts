/**
 * "What's this song?" (docs/USER-GUIDE.md): listen for 10 seconds, to the room through the microphone or to what's
 * playing in the app (a radio station that doesn't say what it plays), and the Hub names the song with AudD or
 * ACRCloud (hub/src/recognize.ts). The answer shows with Play from your library, or Get / Request it
 * (components/SongId.tsx). The last songs named are kept on this device.
 */
import { create } from 'zustand';
import type { SongIdAnswer, SongIdMatch } from '../../hub/src/api/songId';
import { engine } from '../player/engine';
import { usePlayer } from '../store/player';
import { hubClient, useHub } from '../store/hub';
import { useFeature } from './features';
import { http } from './http';
import { mimeType } from './voiceInput';
import { useEffect } from 'react';
import { load, remember, save as store, type ListenFrom, type Named } from './songIdHistory';

export type { SongIdMatch };
export type { ListenFrom, Named };

/** How long to listen. Both services name most songs from 5–10 s; longer only costs upload time. */
export const CLIP_SECONDS = 10;
/** A station's stream bytes, at most (10 s of 320 kb/s is 400 KB). */
const STREAM_MAX_BYTES = 1_200_000;

export interface Clip {
  /** resolves with the recording, or null when it was cancelled */
  done: Promise<Blob | null>;
  /** stop now and use what's been heard */
  stop(): void;
  cancel(): void;
}

/** Whether "listen to what's playing" makes sense: something is playing on this device. */
export function canHearPlaying(): boolean {
  const t = usePlayer.getState().current();
  return !!t && usePlayer.getState().playing && !engine.isRemote();
}

/**
 * Record a clip. From what's playing: the player's own sound when it can be read; for a radio station on the
 * plain player (no CORS), the station's stream itself, fetched again for 10 s. Throws when neither works.
 */
export async function listen(from: ListenFrom, seconds = CLIP_SECONDS): Promise<Clip> {
  if (from === 'mic') {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('This device can\'t record from a microphone');
    let stream: MediaStream;
    try {
      // no echo cancelling or noise suppression: they take the music out, which is the part we want
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
    } catch {
      throw new Error('Wavelength isn\'t allowed to use the microphone');
    }
    return record(stream, seconds, () => stream.getTracks().forEach((t) => t.stop()));
  }
  const tap = typeof MediaRecorder !== 'undefined' ? engine.captureStream() : null;
  if (tap) return record(tap.stream, seconds, tap.stop);
  const t = usePlayer.getState().current();
  if (t?.kind === 'radio' && t.streamUrl) return grabStream(t.streamUrl, seconds);
  throw new Error('Can\'t listen to what\'s playing here. Try the microphone instead');
}

function record(stream: MediaStream, seconds: number, release: () => void): Clip {
  const type = mimeType();
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  let cancelled = false;
  const done = new Promise<Blob | null>((resolve) => {
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      release();
      resolve(cancelled || !chunks.length ? null : new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }));
    };
  });
  rec.start();
  const timer = window.setTimeout(() => rec.state === 'recording' && rec.stop(), seconds * 1000);
  const stop = () => {
    window.clearTimeout(timer);
    if (rec.state === 'recording') rec.stop();
  };
  return { done, stop, cancel: () => { cancelled = true; stop(); } };
}

/** A station's own stream for `seconds` (the app's http() has no CORS limits). HLS playlists can't be read so. */
function grabStream(url: string, seconds: number): Clip {
  const ctl = new AbortController();
  let cancelled = false;
  let stopNow: () => void = () => undefined;
  const done = (async (): Promise<Blob | null> => {
    const res = await http(url, { signal: ctl.signal });
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!res.ok || !res.body || /mpegurl|x-scpls|text\//.test(type)) throw new Error('Can\'t listen to this station directly. Try the microphone instead');
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    const until = Date.now() + seconds * 1000;
    const ended = new Promise<void>((r) => (stopNow = r));
    while (!cancelled && Date.now() < until && size < STREAM_MAX_BYTES) {
      const next = await Promise.race([reader.read(), ended.then(() => ({ done: true, value: undefined }))]);
      if (next.done || !next.value) break;
      parts.push(next.value);
      size += next.value.length;
    }
    void reader.cancel().catch(() => undefined);
    ctl.abort();
    if (cancelled || !size) return null;
    return new Blob(parts as BlobPart[], { type: /^audio\//.test(type) ? type : 'audio/mpeg' });
  })();
  return {
    done,
    stop: () => stopNow(),
    cancel: () => {
      cancelled = true;
      stopNow();
      ctl.abort();
    },
  };
}

/** Send a clip to the Hub. */
export async function identify(clip: Blob): Promise<SongIdAnswer> {
  const c = hubClient();
  if (!c) throw new Error('Sign in to your Hub to name songs');
  return c.songId(clip);
}

// ---- the songs named on this device ----

export const useNamed = create<{ list: Named[]; add(n: Named): void; remove(at: number): void; clear(): void }>()((set, get) => {
  const save = (list: Named[]) => {
    set({ list });
    store(list);
  };
  return {
    list: load(),
    add: (n) => save(remember(get().list, n)),
    remove: (at) => save(get().list.filter((n) => n.at !== at)),
    clear: () => save([]),
  };
});

// ---- whether to offer it ----

const status = create<{ available: boolean; checked: string }>()(() => ({ available: false, checked: '' }));

/**
 * Whether "What's this song?" is on for this person and the Hub has a key. The feature switch comes with the
 * Hub's /api/me; the key is asked once per sign-in.
 */
export function useSongIdAvailable(): boolean {
  const on = useFeature('songId');
  const who = useHub((s) => (s.token ? `${s.user?.id ?? ''}:${s.token.slice(-8)}` : ''));
  const { available, checked } = status();
  useEffect(() => {
    if (!on || !who || checked === who) return;
    status.setState({ checked: who });
    void hubClient()?.songIdStatus().then((r) => status.setState({ available: r.available }), () => status.setState({ available: false }));
  }, [on, who, checked]);
  return on && !!who && checked === who && available;
}
