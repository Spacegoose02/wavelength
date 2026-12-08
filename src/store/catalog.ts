import { create } from 'zustand';
import { mergeAlbums, mergeArtists, sourceFor } from '../sources/registry';
import type { Album, Artist, Book, MusicSource, Podcast } from '../sources/types';
import { enabledSources } from './settings';
import { isNetworkError } from '../lib/http';
import { aliasOfNow, joinAliases, sweepAliases, useArtistAliases } from '../lib/artistAliases';
import { matchesReady, useArtistMatches } from '../lib/artistMatches';

/** A server that didn't answer gets one more go after this long (a container waking up, a Wi-Fi blip). */
export const RETRY_MS = 3000;

interface CatalogState {
  albums: Album[];
  /** One entry per artist: names that are one artist are joined (lib/artistAliases.ts). */
  artists: Artist[];
  /** The artists as the servers name them, before names that are one artist are joined. */
  artistNames: Artist[];
  recent: Album[];
  books: Book[];
  podcasts: Podcast[];
  loading: boolean;
  loaded: boolean;
  errors: Record<string, string>;
  load(): Promise<void>;
}

async function gather<T>(fn: (s: MusicSource) => Promise<T[]> | undefined, errors: Record<string, string>) {
  return Promise.all(
    enabledSources().map(async (cfg) => {
      const source = sourceFor(cfg);
      try {
        return (await fn(source)) ?? [];
      } catch (first) {
        try {
          if (!isNetworkError(first)) throw first;
          await new Promise((ok) => setTimeout(ok, RETRY_MS));
          return (await fn(source)) ?? [];
        } catch (e) {
          errors[cfg.name] = String((e as Error).message ?? e);
          return [] as T[];
        }
      }
    }),
  );
}

export const useCatalog = create<CatalogState>()((set) => ({
  albums: [],
  artists: [],
  artistNames: [],
  recent: [],
  books: [],
  podcasts: [],
  loading: false,
  loaded: false,
  errors: {},
  async load() {
    set({ loading: true });
    const errors: Record<string, string> = {};
    const [albums, artists, recent, books, podcasts] = await Promise.all([
      gather((s) => s.getAlbums?.(), errors),
      gather((s) => s.getArtists?.(), errors),
      gather((s) => s.getRecentAlbums?.(), errors),
      gather((s) => s.getBooks?.(), errors),
      gather((s) => s.getPodcasts?.(), errors),
    ]);
    const byName = (a: { title?: string; name?: string }, b: { title?: string; name?: string }) =>
      (a.title ?? a.name ?? '').localeCompare(b.title ?? b.name ?? '', undefined, { sensitivity: 'base' });
    const artistNames = mergeArtists(artists).sort(byName);
    set({
      albums: mergeAlbums(albums).sort(byName),
      artistNames,
      artists: joinAliases(artistNames, aliasOfNow()),
      recent: interleave(recent),
      books: books.flat().sort(byName),
      podcasts: podcasts.flat().sort(byName),
      errors,
      loading: false,
      loaded: true,
    });
    // hand matches join names too, and they come from the Hub; then look up names that may be one artist
    void matchesReady().then(() => sweepAliases(artistNames));
  },
}));

/** Names found to be one artist, or set apart, or matched by hand: join the catalog's artists again. */
function rejoin() {
  const { artistNames, artists } = useCatalog.getState();
  if (!artistNames.length) return;
  const next = joinAliases(artistNames, aliasOfNow());
  const same = next.length === artists.length && next.every((a, i) => a.name === artists[i].name && (a.refs?.length ?? 1) === (artists[i].refs?.length ?? 1));
  if (!same) useCatalog.setState({ artists: next });
}
useArtistAliases.subscribe(rejoin);
useArtistMatches.subscribe(rejoin);

/** Round-robin so "recently added" mixes all sources instead of listing one after another. */
function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}
