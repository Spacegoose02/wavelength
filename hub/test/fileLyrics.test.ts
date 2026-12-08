import assert from 'node:assert/strict';
import { test } from 'node:test';
import { structured } from '../src/fileLyrics.ts';
import { checkLyrics } from '../src/lyricsCache.ts';

test('enhanced LRC: words before the first word time, closing stamps and word times written as [mm:ss]', () => {
  const s = structured('[00:01.00]Oh <00:01.50>my <00:02.00>love<00:04.00>\n[00:05.00]Two [00:06.00]parts\n[00:07.00][00:09.00]Twice <00:07.50>over', 'lrc file')!;
  assert.deepEqual(s.line.map((l) => [l.start, l.value]), [[1000, 'Oh my love'], [5000, 'Two parts'], [7000, 'Twice over'], [9000, 'Twice over']]);
  assert.deepEqual(s.line[0].words, [{ start: 1000, value: 'Oh ' }, { start: 1500, value: 'my ' }, { start: 2000, value: 'love', end: 4000 }]);
  assert.deepEqual(s.line[1].words, [{ start: 5000, value: 'Two ' }, { start: 6000, value: 'parts' }]);
  // one set of word times can't fit a line sung twice
  assert.equal(s.line[2].words, undefined);
});

test('the shared lyrics cache keeps when words end', () => {
  const ly = checkLyrics({ synced: true, source: 'LRCLIB', lines: [{ time: 1, text: 'Hi there', words: [{ time: 1, text: 'Hi ', end: 1.4 }, { time: 1.5, text: 'there', end: 'x' }] }] });
  assert.deepEqual(ly?.lines[0].words, [{ time: 1, text: 'Hi ', end: 1.4 }, { time: 1.5, text: 'there' }]);
});
