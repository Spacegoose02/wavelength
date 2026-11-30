/** The songs "What's this song?" named on this device (lib/songId.ts), kept in local storage. No player imports, for tests. */
import type { SongIdMatch } from '../../hub/src/api/songId';

export type ListenFrom = 'mic' | 'playing';

export interface Named extends SongIdMatch {
  at: number;
  from: ListenFrom;
}

const KEY = 'wavelength.songId.history';
export const KEEP = 30;

export function load(): Named[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? (v as Named[]).filter((n) => n && typeof n.title === 'string' && typeof n.artist === 'string').sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, KEEP) : [];
  } catch {
    return [];
  }
}

export function save(list: Named[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* no storage */
  }
}

/** Newest first; the same song named again moves to the top instead of showing twice. */
export function remember(list: Named[], n: Named): Named[] {
  const same = (a: Named) => a.title.toLowerCase() === n.title.toLowerCase() && a.artist.toLowerCase() === n.artist.toLowerCase();
  return [n, ...list.filter((a) => !same(a))].slice(0, KEEP);
}
