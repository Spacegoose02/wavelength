import { describe, expect, it } from 'vitest';
import { remember, type Named } from '../lib/songIdHistory';

const n = (title: string, at: number, artist = 'Daft Punk'): Named => ({ title, artist, at, from: 'mic' });

describe('songs named on this device', () => {
  it('puts the newest first and moves a song named again to the top', () => {
    let list: Named[] = [];
    list = remember(list, n('One More Time', 1));
    list = remember(list, n('Get Lucky', 2));
    list = remember(list, n('one more time', 3, 'DAFT PUNK'));
    expect(list.map((x) => [x.title, x.at])).toEqual([['one more time', 3], ['Get Lucky', 2]]);
  });

  it('keeps the last 30', () => {
    let list: Named[] = [];
    for (let i = 0; i < 40; i++) list = remember(list, n(`Song ${i}`, i));
    expect(list).toHaveLength(30);
    expect(list[0].title).toBe('Song 39');
  });
});
