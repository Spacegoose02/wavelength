import type { LyricLine, LyricWord } from './lyrics';

/**
 * LRCLIB's Lyricsfile: the YAML that LRCGET 2 publishes with word-by-word timing, which LRCLIB hands out beside its
 * line-timed `syncedLyrics` (as `lyricsfile`, with `hasWordSync`). Version 1.0 looks like
 *
 * ```yaml
 * version: "1.0"
 * metadata: { title: Song, artist: Artist, instrumental: false }
 * lines:
 *   - text: Hello world
 *     start_ms: 1000
 *     end_ms: 2400          # optional
 *     words:                # optional
 *       - { text: "Hello ", start_ms: 1000, end_ms: 1400 }
 *       - { text: world, start_ms: 1500 }
 * plain: Hello world
 * ```
 *
 * The format is new and may change, so anything unexpected is skipped rather than trusted: a line without a start
 * is dropped, words without one are left out, and a file with no word times at all gives `undefined` (the
 * entry's `syncedLyrics` serve instead). The YAML itself is read by lib/lyrics.ts, which loads a parser only when
 * an entry has one of these.
 */

const MAX_LINES = 400;
const MAX_WORDS = 120;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);

interface RawWord {
  text: string;
  start: number;
  end?: number;
}

/**
 * Each word's text with the spacing around it taken from the line, so the words put back together read exactly as
 * the line does: "Hello" + "world" in "Hello world" become "Hello " and "world", and syllables ("Hel", "lo")
 * stay joined. When the words can't all be found in the line, they're used as written, with a space between them
 * only when none of them carries its own.
 */
export function spaceWords(line: string, words: RawWord[]): LyricWord[] {
  const at: number[] = [];
  let from = 0;
  for (const w of words) {
    const i = line.indexOf(w.text.trim(), from);
    if (i < 0) break;
    at.push(i);
    from = i + w.text.trim().length;
  }
  const out = (text: (w: RawWord, i: number) => string) =>
    words.map((w, i) => ({ time: w.start, text: text(w, i), ...(w.end !== undefined && w.end > w.start && { end: w.end }) }));
  if (at.length === words.length) return out((_, i) => line.slice(i ? at[i] : 0, i + 1 < at.length ? at[i + 1] : line.length));
  const ownSpaces = words.some((w) => /\s/.test(w.text));
  return out((w, i) => (ownSpaces || i === words.length - 1 ? w.text : `${w.text} `));
}

/** A parsed Lyricsfile as timed lines with word times, or undefined when it has no word times to add. */
export function linesFromLyricsfile(doc: unknown): LyricLine[] | undefined {
  const raw = (doc as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(raw)) return undefined;
  const lines: LyricLine[] = [];
  let worded = 0;
  for (const l of raw.slice(0, MAX_LINES)) {
    const start = num((l as { start_ms?: unknown })?.start_ms);
    if (start === undefined) continue;
    const lineEnd = num((l as { end_ms?: unknown }).end_ms);
    const ws: RawWord[] = [];
    const list = (l as { words?: unknown }).words;
    if (Array.isArray(list)) {
      for (const w of list.slice(0, MAX_WORDS)) {
        const text = (w as { text?: unknown })?.text;
        const s = num((w as { start_ms?: unknown }).start_ms);
        if (typeof text !== 'string' || !text.trim() || s === undefined) continue;
        const e = num((w as { end_ms?: unknown }).end_ms);
        ws.push({ text, start: s / 1000, ...(e !== undefined && { end: e / 1000 }) });
      }
    }
    ws.sort((a, b) => a.start - b.start);
    // the line's own end closes its last word when the word doesn't say
    const last = ws[ws.length - 1];
    if (last && last.end === undefined && lineEnd !== undefined && lineEnd / 1000 > last.start) last.end = lineEnd / 1000;
    const given = (l as { text?: unknown }).text;
    const text = (typeof given === 'string' && given.trim() ? given : spaceWords('', ws).map((w) => w.text).join('')).replace(/\s+/g, ' ').trim();
    const words = ws.length > 1 ? spaceWords(text, ws) : undefined;
    if (words) worded++;
    lines.push({ time: start / 1000, text, ...(words && { words }) });
  }
  if (!worded) return undefined;
  return lines.sort((a, b) => a.time! - b.time!);
}
