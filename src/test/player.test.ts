import { describe, expect, test } from 'vitest';
import { currentLine, currentWord, maskForKids, parseLrc, wordEnd } from '../lib/lyrics';
import { sungLines } from '../lib/singAlong';
import { replayGainFactor, UNTAGGED_DB } from '../player/replayGain';

describe('lyrics', () => {
  test('LRC lines are timed, sorted and shifted by [offset]', () => {
    const lines = parseLrc('[ar:Band]\n[offset:+500]\n[00:12.50]Second\n[00:01.00][00:20]Twice\n[01:02:30]Late');
    expect(lines.map((l) => [l.time, l.text])).toEqual([[0.5, 'Twice'], [12, 'Second'], [19.5, 'Twice'], [61.8, 'Late']]);
  });

  test('enhanced LRC word times come out of the words and are kept per line', () => {
    const [a, b, c] = parseLrc('[offset:+500]\n[00:10.00]<00:10.00>Hel<00:10.40>lo <00:11.00>world\n[00:12.00]Plain line\n[00:14.00]Two [00:15.00]parts');
    expect(a.text).toBe('Hello world');
    expect(a.words).toEqual([{ time: 9.5, text: 'Hel' }, { time: 9.9, text: 'lo ' }, { time: 10.5, text: 'world' }]);
    expect(b.words).toBeUndefined();
    // a word time written as a line stamp inside the line; the words before it start with the line
    expect(c.text).toBe('Two parts');
    expect(c.words).toEqual([{ time: 13.5, text: 'Two ' }, { time: 14.5, text: 'parts' }]);
    expect(currentWord(a, 9.4)).toBe(-1);
    expect(currentWord(a, 10)).toBe(1);
    expect(currentWord(a, 30)).toBe(2);
    expect(currentWord(b, 13)).toBe(-1);
  });

  test('a closing word stamp is when the last word ends, and each word runs to the next', () => {
    const [a, b] = parseLrc('[00:10.00]<00:10.00>Hold <00:10.50>on<00:13.00>\n[00:20.00]<00:20.00>Next <00:20.40>one');
    expect(a.words).toEqual([{ time: 10, text: 'Hold ' }, { time: 10.5, text: 'on', end: 13 }]);
    expect(wordEnd(a, 0, 20)).toBe(10.5);
    expect(wordEnd(a, 1, 20)).toBe(13);
    // no end given: the last word fills for at most a moment, and never past the next line
    expect(wordEnd(b, 1, 30)).toBeCloseTo(21.9);
    expect(wordEnd(b, 1, 20.6)).toBe(20.6);
    expect(sungLines([a, b])[0].end).toBe(13);
  });

  test('word times end a sung line with its last word and split it at long pauses', () => {
    const [line] = parseLrc('[00:10.00]<00:10.00>Oh <00:10.30>yeah <00:15.00>baby');
    const sung = sungLines([line, { time: 30, text: 'next' }]);
    expect(sung.length).toBe(3);
    expect(sung[0].start).toBe(10);
    expect(sung[0].end).toBeLessThan(12);
    expect(sung[1].start).toBe(15);
    expect(sung[1].end).toBeLessThan(16.5);
  });

  test('the line being sung', () => {
    const lines = parseLrc('[00:05]a\n[00:10]b\n[00:15]c');
    expect(currentLine(lines, 2)).toBe(-1);
    expect(currentLine(lines, 10)).toBe(1);
    expect(currentLine(lines, 99)).toBe(2);
  });

  test('kid profiles see strong words hidden, not names that contain them', () => {
    expect(maskForKids('what the fuck')).toBe('what the f•••');
    expect(maskForKids('Charles Dickens, hell and damn')).toBe('Charles Dickens, hell and damn');
  });
});

describe('ReplayGain', () => {
  test('off leaves the level alone', () => {
    expect(replayGainFactor({ trackGain: -10 }, 'off')).toBe(1);
  });

  test('track and album gain, with the other as a fallback', () => {
    const rg = { trackGain: -6, albumGain: -3 };
    expect(replayGainFactor(rg, 'track')).toBeCloseTo(10 ** (-6 / 20));
    expect(replayGainFactor(rg, 'album')).toBeCloseTo(10 ** (-3 / 20));
    expect(replayGainFactor({ trackGain: -6 }, 'album')).toBeCloseTo(10 ** (-6 / 20));
  });

  test('untagged songs are turned down, and peaks never clip', () => {
    expect(replayGainFactor(undefined, 'track')).toBeCloseTo(10 ** (UNTAGGED_DB / 20));
    expect(replayGainFactor({ trackGain: 6, trackPeak: 0.9 }, 'track')).toBeCloseTo(1 / 0.9);
  });
});
