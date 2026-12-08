/**
 * When is someone singing? From the song's synced lyrics (lib/lyrics.ts: Navidrome's own or LRCLIB), for the
 * critters' mouths: shut through intros, solos and gaps, open only while a line is being sung. On streams the
 * app can't read, the mouths also keep time with the words in each line (syllables per second).
 *
 * Lyrics come from the same per-song cache as the Lyrics panel, so this costs no extra lookups.
 */
import { lyricsFor, onLyricsPicked, type LyricLine } from './lyrics';
import { syllableShapes, type SyllableShape } from '../player/visemes';
import type { Track } from '../sources/types';

export interface SungLine {
  start: number;
  end: number;
  syllables: number;
  /** each syllable's mouth shape (player/visemes.ts), for the critters' faces */
  shapes: SyllableShape[];
}

/** Rough syllable count: vowel groups per word, at least one per word. */
export function syllables(text: string): number {
  return text
    .toLowerCase()
    .split(/[^a-zà-ÿ']+/)
    .filter(Boolean)
    .reduce((n, w) => n + Math.max(1, (w.replace(/e$/, '').match(/[aeiouyà-ÿ]+/g) ?? []).length), 0);
}

/**
 * Sung spans from synced lines. A line runs from its time until the next line, but not longer than its words
 * take to sing (≈ 0.32 s a syllable plus a breath), so a long instrumental gap after a line counts as quiet.
 * Empty lines (often used to mark a break) aren't sung.
 */
export function sungLines(lines: LyricLine[], perSyllable = 0.32): SungLine[] {
  const out: SungLine[] = [];
  lines.forEach((l, i) => {
    if (l.time === undefined || !l.text.trim()) return;
    const next = lines[i + 1]?.time ?? l.time + 8;
    const syl = syllables(l.text);
    const shapes = syllableShapes(l.text);
    const last = l.words?.[l.words.length - 1];
    if (last && last.time >= l.time) {
      // word times (enhanced LRC): the line ends when its last word does, and a long pause between words is a gap
      // a word's own end when the source gives one (Lyricsfile, a closing enhanced-LRC stamp), else a guess from its syllables
      const endOf = (w: NonNullable<LyricLine['words']>[number]) => w.end ?? w.time + syllables(w.text) * perSyllable + 0.3;
      const lastEnd = Math.min(next, endOf(last));
      let start = l.time;
      let from = 0;
      l.words!.forEach((w, j) => {
        const prev = l.words![j - 1];
        const prevEnd = prev ? endOf(prev) : 0;
        if (prev && w.time - prevEnd > 1.5) {
          const part = l.words!.slice(from, j).map((x) => x.text).join('');
          out.push({ start, end: prevEnd, syllables: syllables(part), shapes: syllableShapes(part) });
          start = w.time;
          from = j;
        }
      });
      const part = from ? l.words!.slice(from).map((x) => x.text).join('') : l.text;
      out.push({ start, end: lastEnd, syllables: from ? syllables(part) : syl, shapes: from ? syllableShapes(part) : shapes });
      return;
    }
    out.push({ start: l.time, end: Math.min(next, l.time + syl * perSyllable + 0.8), syllables: syl, shapes });
  });
  return out;
}

/**
 * The sung line at `t` (with a little slack for lyrics timed a beat early or late), null in a gap, or undefined
 * when the song has no synced lyrics (unknown: let the audio decide).
 */
export function lineAt(sung: SungLine[] | undefined, t: number, offset = 0): SungLine | null | undefined {
  if (!sung) return undefined;
  t -= offset;
  for (const l of sung) if (t >= l.start - 0.25 && t <= l.end + 0.3) return l;
  return null;
}

let key = '';
let sung: SungLine[] | undefined;
let raw: LyricLine[] | undefined;
let rawSyllable = 0.32;
// other lyrics picked for the playing song ("Wrong lyrics?"): look them up again on the next ask
onLyricsPicked((k) => {
  if (k === key) key = '';
});

/**
 * The current song's sung spans: `undefined` until (and unless) synced lyrics arrive, `[]` for an instrumental.
 * Starts the lookup the first time it's asked about a song (`source` is only called then).
 */
export function sungLinesFor(track: Track | undefined, source?: () => Parameters<typeof lyricsFor>[1], perSyllable = 0.32): SungLine[] | undefined {
  const k = track ? `${track.sourceId}:${track.id}` : '';
  if (k === key && raw && perSyllable !== rawSyllable) {
    rawSyllable = perSyllable;
    sung = sungLines(raw, perSyllable);
  }
  if (k !== key) {
    key = k;
    sung = undefined;
    raw = undefined;
    rawSyllable = perSyllable;
    if (track && track.kind === 'track') {
      lyricsFor(track, source?.())
        .then((ly) => {
          if (key !== k || !ly) return;
          if (ly.instrumental) sung = [];
          else if (ly.synced) {
            raw = ly.lines;
            sung = sungLines(ly.lines, rawSyllable);
          }
        })
        .catch(() => undefined);
    }
  }
  return sung;
}
