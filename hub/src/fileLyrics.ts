import { spawn } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import type { Db } from './db.ts';

/**
 * Lyrics kept with the music files, for the Hub's own Subsonic answers once Navidrome is off (routes/relay.ts
 * `getLyricsBySongId`, `getLyrics`), the way Navidrome served them:
 *
 * - a `.lrc` file next to the song with the same name ("01 Song.mp3" → "01 Song.lrc", any case), and
 * - the lyrics tag inside the file (ID3 USLT, Vorbis / FLAC `LYRICS` or `UNSYNCEDLYRICS`, MP4 `©lyr`), which may
 *   itself be LRC with times.
 *
 * Synced lyrics come first. Enhanced LRC word times (`<00:12.34>word`) are taken out of the words other apps show and
 * kept per line as `words`, which Wavelength uses to light up each word (src/lib/lyrics.ts). Files are read when a
 * song's lyrics are asked for, not in the catalog scan, and kept in memory for a few minutes.
 */

const FFPROBE = process.env.WAVELENGTH_FFPROBE || 'ffprobe';
const KEEP_MS = 10 * 60_000;
const MAX_ENTRIES = 300;
const MAX_LRC_BYTES = 512 * 1024;

/** One word of an enhanced LRC line: when it starts (ms) and the word with its spacing. */
export interface LyricWord {
  start: number;
  value: string;
  /** when the word ends (ms), from a closing stamp with no word after it */
  end?: number;
}

/** One line, as OpenSubsonic's songLyrics extension has it (`start` in ms, only for synced lyrics). */
export interface LyricsLine {
  start?: number;
  value: string;
  /** Wavelength's own: the line's word times, from enhanced LRC. Other apps ignore it. */
  words?: LyricWord[];
}

/** OpenSubsonic `structuredLyrics`. */
export interface StructuredLyrics {
  lang: string;
  synced: boolean;
  offset?: number;
  displayArtist?: string;
  displayTitle?: string;
  line: LyricsLine[];
  /** Wavelength's own: where they came from ('lrc file' or 'tags') */
  source?: string;
}

const STAMP = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
/** a word time: `<mm:ss.xx>`, or `[mm:ss.xx]` inside the line as some taggers write it */
const WORD = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>|\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const toMs = (m: string, s: string, f?: string) => (Number(m) * 60 + Number(s)) * 1000 + (f ? Math.round((Number(f) / 10 ** f.length) * 1000) : 0);
const ms = (m: RegExpExecArray | RegExpMatchArray) => (m[1] !== undefined ? toMs(m[1], m[2], m[3]) : toMs(m[4], m[5], m[6]));

/** Does this text have LRC line times? */
export const isLrc = (text: string) => /^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/m.test(text);

/**
 * Text (LRC or plain) as structured lyrics. LRC: `[mm:ss.xx]` stamps (several per line allowed), `[offset:±ms]`,
 * `[la:]`/`[lang:]` for the language; other `[tag:…]` lines are skipped. Plain text: one line per line.
 */
export function structured(text: string, source: string, lang = 'xxx'): StructuredLyrics | null {
  const clean = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (!clean.trim()) return null;
  if (!isLrc(clean)) {
    const line = clean.trim().split('\n').map((value) => ({ value: value.trim() }));
    return { lang, synced: false, line, source };
  }
  const offset = Number(/^\[offset:\s*([+-]?\d+)\s*\]/im.exec(clean)?.[1] ?? 0) || 0;
  const la = /^\[(?:la|lang|language):\s*([a-z]{2,3})\s*\]/im.exec(clean)?.[1];
  const line: LyricsLine[] = [];
  for (const raw of clean.split('\n')) {
    // the line's times are the stamps in front of it; stamps further in are word times
    const stamps: number[] = [];
    let rest = raw.trim();
    for (let m = STAMP.exec(rest); m; m = STAMP.exec(rest)) {
      stamps.push(ms(m));
      rest = rest.slice(m[0].length);
    }
    if (!stamps.length) continue;
    const words: LyricWord[] = [];
    const marks = [...rest.matchAll(WORD)];
    // words before the first word time start with the line
    const lead = marks.length ? rest.slice(0, marks[0].index) : '';
    if (lead.trim()) words.push({ start: stamps[0], value: lead });
    marks.forEach((m, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].index! : rest.length;
      const value = rest.slice(m.index! + m[0].length, end);
      const prev = words[words.length - 1];
      if (value.trim()) words.push({ start: ms(m), value });
      // a stamp with nothing after it ("<00:14.00>" closing the line) is when the word before it ends
      else if (prev && prev.end === undefined && ms(m) > prev.start) prev.end = ms(m);
    });
    const value = rest.replace(WORD, '').replace(/\s+/g, ' ').trim();
    for (const s of stamps) line.push({ start: s, value, ...(words.length > 1 && stamps.length === 1 && { words }) });
  }
  if (!line.some((l) => l.value)) return null;
  line.sort((a, b) => a.start! - b.start!);
  return { lang: la ?? lang, synced: true, ...(offset && { offset }), line, source };
}

/** The `.lrc` next to a song (same name, any case), if there is one. */
async function sidecar(file: string): Promise<string | null> {
  const dir = dirname(file);
  const want = `${basename(file, extname(file))}.lrc`.toLowerCase();
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return null;
  }
  const name = names.find((n) => n.toLowerCase() === want);
  if (!name) return null;
  try {
    const p = join(dir, name);
    if ((await stat(p)).size > MAX_LRC_BYTES) return null;
    return await readFile(p, 'utf8');
  } catch {
    return null;
  }
}

/** The lyrics tags in a file, read with ffprobe: [language, text] pairs. */
export function lyricsTags(json: { format?: { tags?: Record<string, string> }; streams?: { tags?: Record<string, string> }[] }): [string, string][] {
  const out: [string, string][] = [];
  for (const t of [json.format?.tags, ...(json.streams ?? []).map((s) => s.tags)]) {
    for (const [k, v] of Object.entries(t ?? {})) {
      // "lyrics", "lyrics-eng" (ID3 USLT), "LYRICS", "UNSYNCEDLYRICS", "unsynced lyrics", "©lyr", "syncedlyrics"
      const m = /^(?:(?:un)?synced[\s_]?)?lyrics(?:[-_ ]([a-z]{3}))?$|^©lyr$/i.exec(k.trim());
      if (m && typeof v === 'string' && v.trim()) out.push([m[1]?.toLowerCase() ?? 'xxx', v]);
    }
  }
  return out;
}

function probeLyrics(file: string): Promise<[string, string][]> {
  return new Promise((done) => {
    const p = spawn(FFPROBE, ['-v', 'error', '-show_entries', 'format_tags:stream_tags', '-of', 'json', '--', file], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d: Buffer) => {
      if (out.length < 4_000_000) out += d.toString();
    });
    p.on('error', () => done([]));
    p.on('close', () => {
      try {
        done(lyricsTags(JSON.parse(out || '{}')));
      } catch {
        done([]);
      }
    });
  });
}

/** Synced first, then the `.lrc` file before the tag. */
const order = (a: StructuredLyrics, b: StructuredLyrics) => Number(b.synced) - Number(a.synced);

export class FileLyrics {
  private kept = new Map<string, { at: number; lyrics: StructuredLyrics[] }>();
  /** how a file's tags are read; tests swap it */
  probeFn = probeLyrics;
  private db: Db;
  private musicDir: string;
  private now: () => number;

  constructor(db: Db, musicDir: string, now: () => number = Date.now) {
    this.db = db;
    this.musicDir = musicDir;
    this.now = now;
  }

  /** A catalog song's file, by the id devices know it by. */
  pathOf(id: string): string | null {
    const r = this.db.prepare('SELECT path FROM catalog_songs WHERE nd_id = ? AND error IS NULL').get(id) as { path: string } | undefined;
    return r ? r.path : null;
  }

  /** A song by its artist and title (the old `getLyrics` call), the first the catalog has. */
  findByName(artist: string, title: string): string | null {
    if (!title) return null;
    const r = (artist
      ? this.db.prepare('SELECT nd_id FROM catalog_songs WHERE title = ? COLLATE NOCASE AND (artist = ? COLLATE NOCASE OR album_artist = ? COLLATE NOCASE) AND nd_id IS NOT NULL AND error IS NULL LIMIT 1').get(title, artist, artist)
      : this.db.prepare('SELECT nd_id FROM catalog_songs WHERE title = ? COLLATE NOCASE AND nd_id IS NOT NULL AND error IS NULL LIMIT 1').get(title)) as { nd_id: string } | undefined;
    return r?.nd_id ?? null;
  }

  /** Every set of lyrics this song's file has, best first; [] when none (or the song isn't known). */
  async forSong(id: string): Promise<StructuredLyrics[]> {
    if (!this.musicDir) return [];
    const rel = this.pathOf(id);
    if (!rel) return [];
    const hit = this.kept.get(rel);
    if (hit && this.now() - hit.at < KEEP_MS) return hit.lyrics;
    const file = join(this.musicDir, rel);
    const out: StructuredLyrics[] = [];
    const lrc = await sidecar(file);
    const fromLrc = lrc ? structured(lrc, 'lrc file') : null;
    if (fromLrc) out.push(fromLrc);
    for (const [lang, text] of await this.probeFn(file)) {
      const s = structured(text, 'tags', lang);
      if (s && !out.some((o) => o.synced === s.synced && o.line.map((l) => l.value).join('\n') === s.line.map((l) => l.value).join('\n'))) out.push(s);
    }
    out.sort(order);
    this.kept.set(rel, { at: this.now(), lyrics: out });
    if (this.kept.size > MAX_ENTRIES) this.kept.delete(this.kept.keys().next().value!);
    return out;
  }

  /** Forget what was read (a file's lyrics changed). */
  clear() {
    this.kept.clear();
  }
}

/** The plain words of structured lyrics, for the old `getLyrics` call. */
export const plainText = (s: StructuredLyrics) => s.line.map((l) => l.value).join('\n');
