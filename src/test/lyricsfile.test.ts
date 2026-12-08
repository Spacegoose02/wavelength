import { parse } from 'yaml';
import { describe, expect, test } from 'vitest';
import { linesFromLyricsfile, spaceWords } from '../lib/lyricsfile';

const doc = `version: "1.0"
metadata:
  title: Song
  artist: Artist
  instrumental: false
lines:
  - text: Hello world
    start_ms: 1000
    end_ms: 2400
    words:
      - text: "Hello "
        start_ms: 1000
        end_ms: 1400
      - text: world
        start_ms: 1500
  - text: No words here
    start_ms: 3000
  - text: Late
plain: |
  Hello world
  No words here
`;

describe('Lyricsfile', () => {
  test('lines and word times come out in seconds, the line end closing its last word', () => {
    const lines = linesFromLyricsfile(parse(doc))!;
    expect(lines.map((l) => [l.time, l.text])).toEqual([[1, 'Hello world'], [3, 'No words here']]);
    expect(lines[0].words).toEqual([{ time: 1, text: 'Hello ', end: 1.4 }, { time: 1.5, text: 'world', end: 2.4 }]);
    expect(lines[1].words).toBeUndefined();
  });

  test('a file without word times adds nothing to the line-timed lyrics', () => {
    expect(linesFromLyricsfile(parse('lines:\n  - text: Hi\n    start_ms: 0\n'))).toBeUndefined();
    expect(linesFromLyricsfile(parse('plain: Hi'))).toBeUndefined();
    expect(linesFromLyricsfile(null)).toBeUndefined();
  });

  test('word spacing is taken from the line, and syllables stay joined', () => {
    expect(spaceWords('Hello world', [{ text: 'Hel', start: 1 }, { text: 'lo', start: 1.2 }, { text: 'world', start: 2 }]).map((w) => w.text)).toEqual(['Hel', 'lo ', 'world']);
    // words that don't match the line are used as written, spaced when none carry their own
    expect(spaceWords('Something else', [{ text: 'Hi', start: 1 }, { text: 'there', start: 2 }]).map((w) => w.text)).toEqual(['Hi ', 'there']);
  });

  test('a line without its own text is put together from its words', () => {
    const lines = linesFromLyricsfile({ lines: [{ start_ms: 0, words: [{ text: 'Oh', start_ms: 0 }, { text: 'no', start_ms: 300 }] }] })!;
    expect(lines[0].text).toBe('Oh no');
    expect(lines[0].words!.map((w) => w.text)).toEqual(['Oh ', 'no']);
  });
});
