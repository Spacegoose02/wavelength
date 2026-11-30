import { describe, expect, test } from 'vitest';
import { lbSimilar, lbTopSongs } from '../lib/listenBrainz';

// shapes as the live APIs answer (checked 30 Nov 2026)
describe("ListenBrainz, discovery's backup when Deezer can't answer", () => {
  test('similar artists come most similar first, with their MusicBrainz ids', () => {
    const raw = [
      { artist_mbid: 'n', name: 'Nirvana', score: 6787 },
      { artist_mbid: 'r', name: 'Radiohead', score: 6913 },
      { name: 'No id', score: 9999 },
      null,
    ];
    expect(lbSimilar(raw, 5)).toEqual([{ name: 'Radiohead', mbid: 'r' }, { name: 'Nirvana', mbid: 'n' }]);
    expect(lbSimilar(raw, 1)).toHaveLength(1);
    expect(lbSimilar({ error: 'nope' }, 5)).toEqual([]);
  });

  test('top songs: one per song, most listened first', () => {
    const raw = [
      { artist_name: 'Nine Inch Nails', recording_name: 'Closer', release_name: 'The Downward Spiral' },
      { artist_name: 'Nine Inch Nails', recording_name: 'Closer (live)', release_name: 'And All That Could Have Been' },
      { recording_name: 'Hurt' },
      { recording_name: '' },
    ];
    expect(lbTopSongs(raw, 'NIN', 10)).toEqual([
      { title: 'Closer', artist: 'Nine Inch Nails', album: 'The Downward Spiral' },
      { title: 'Hurt', artist: 'NIN' },
    ]);
    expect(lbTopSongs(raw, 'NIN', 1)).toHaveLength(1);
    expect(lbTopSongs(undefined, 'NIN', 5)).toEqual([]);
  });
});
