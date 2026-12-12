import { describe, expect, test } from 'vitest';
import { countOf, shareEach, sharedSummary } from '../lib/inbox';

describe('sharing several at once', () => {
  test('sends each in order and reports progress', async () => {
    const sent: string[] = [];
    const seen: number[] = [];
    const r = await shareEach(['a', 'b', 'c'], async (x) => { sent.push(x); }, (n) => seen.push(n));
    expect(sent).toEqual(['a', 'b', 'c']);
    expect(seen).toEqual([0, 1, 2]);
    expect(r).toEqual({ sent: 3, failed: [] });
  });

  test('a failure does not stop the rest', async () => {
    const sent: string[] = [];
    const r = await shareEach(['a', 'b', 'c'], async (x) => {
      if (x === 'b') throw new Error('offline');
      sent.push(x);
    });
    expect(sent).toEqual(['a', 'c']);
    expect(r).toEqual({ sent: 2, failed: ['offline'] });
  });

  test('counts and summaries', () => {
    expect(countOf('playlist', 1)).toBe('1 playlist');
    expect(countOf('playlist', 3)).toBe('3 playlists');
    expect(countOf('track', 2)).toBe('2 songs');
    expect(sharedSummary('playlist', { sent: 3, failed: [] }, 'Sam')).toBe('Shared 3 playlists with Sam');
    expect(sharedSummary('playlist', { sent: 2, failed: ['x'] }, 'everyone')).toBe('Shared 2 playlists with everyone, 1 failed');
    expect(sharedSummary('playlist', { sent: 0, failed: ['offline'] }, 'Sam')).toBe('Failed: offline');
  });
});
