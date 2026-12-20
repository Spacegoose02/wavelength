import { create } from 'zustand';
import type { Album, Artist, Book, Podcast, ServerPlaylist } from '../sources/types';
import type { Skin } from './settings';
import type { Browse } from '../views/DeezerBrowse';

export type Route =
  | { view: 'home' }
  | { view: 'albums' }
  | { view: 'artists' }
  /** Browse by genre, decade, style, mood and collection (views/Browse.tsx): none = the tiles. */
  | { view: 'browse'; genre?: string; decade?: number; style?: string; mood?: string; collection?: string }
  | { view: 'artist'; artist: Artist }
  /**
   * Browse releases: the artist's Deezer discography (views/ArtistReleases.tsx). `pages`: albums and other artists
   * opened on top of it, one history entry each, so Back / the mouse's back button walk back through them.
   * `base`: another Deezer artist picked in place of the one found by name.
   */
  | { view: 'artistReleases'; artist: Artist; pages?: Browse[]; base?: Browse }
  /** `track`: the song to scroll to and flash (Now Playing's song title link). */
  | { view: 'album'; album: Album; track?: { id: string; sourceId: string; title?: string } }
  | { view: 'search'; q?: string }
  | { view: 'radio' }
  | { view: 'books' }
  | { view: 'book'; book: Book }
  | { view: 'podcasts' }
  | { view: 'podcast'; podcast: Podcast }
  | { view: 'history' }
  | { view: 'rewind' }
  | { view: 'playlists' }
  | { view: 'playlist'; id: string }
  | { view: 'household'; id: number }
  | { view: 'serverPlaylist'; playlist: ServerPlaylist }
  | { view: 'subwave'; sourceId?: string }
  | { view: 'discover'; genre?: 'new' }
  | { view: 'import'; link?: string }
  | { view: 'spotify' }
  | { view: 'tags'; album: Album }
  | { view: 'artistTags'; artist: Artist }
  | { view: 'favorites' }
  | { view: 'recent' }
  | { view: 'library' }
  | { view: 'libraryCare' }
  | { view: 'offline' }
  | { view: 'offlineCollection'; id: string }
  | { view: 'downloads'; soulseek?: { q: string; requestId?: number } }
  | { view: 'inbox'; tab?: 'clean' }
  | { view: 'dj' }
  /** A Made for you mix (views/Mix.tsx), by its id in lib/mixes.ts. */
  | { view: 'mix'; id: string }
  | { view: 'blend' }
  /** Browse → AI artists (views/AiArtists.tsx). */
  | { view: 'aiArtists' }
  | { view: 'settings'; tab?: SettingsTab };

/** The tabs of the Settings page (views/Settings.tsx). */
export type SettingsTab = 'account' | 'family' | 'users' | 'server' | 'dj' | 'features' | 'sources' | 'playback' | 'downloads' | 'themes' | 'discover' | 'updates';

interface UiState {
  route: Route;
  /** The pages behind this one, oldest first (Back). */
  history: Route[];
  /** The pages Back left, nearest last (Forward). Cleared by going to a new page. */
  forward: Route[];
  /** How the route last changed: a new page opens at the top, Back / Forward put the page back where it was. */
  nav: 'push' | 'back' | 'forward';
  /** Which browser history entry is the current one (its state's `wl`), to tell Back from Forward in popstate. */
  pos: number;
  /** The overlay the current history entry opened, if it's one of theirs: Back closes it rather than a page. */
  top?: EntryState['overlay'];
  nowPlayingOpen: boolean;
  queueOpen: boolean;
  /** Settings → Themes: the skin under the pointer / D-pad focus, shown until it leaves. Not saved. */
  previewSkin?: Skin;
  setPreviewSkin(s?: Skin): void;
  go(r: Route): void;
  back(): void;
  forwardPage(): void;
  setNowPlaying(open: boolean): void;
  toggleQueue(): void;
}

/** The state of each browser history entry the app pushes: its position, and the overlay it opened, if any. */
export interface EntryState {
  wl: number;
  overlay?: 'nowPlaying' | 'queue';
}

/** Where each page was scrolled to when it was left, so Back and Forward put it back there. */
const scrolls = new WeakMap<Route, number>();
export const savedScroll = (r: Route) => scrolls.get(r);
const mainEl = () => (typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('main.main'));
const keepScroll = (r: Route) => {
  const el = mainEl();
  if (el) scrolls.set(r, el.scrollTop);
};
/** Scroll the page area back to the top (a page opened inside a page, like Downloads → Deezer's album pages). */
export const scrollMainTop = () => {
  const el = mainEl();
  if (el) el.scrollTop = 0;
};

const startPos = (() => {
  if (typeof window === 'undefined') return 0;
  const st = window.history.state as EntryState | null;
  if (typeof st?.wl === 'number') return st.wl;
  window.history.replaceState({ wl: 0 } satisfies EntryState, '');
  return 0;
})();

const push = (state: EntryState) => window.history.pushState(state, '');

/**
 * The key a page's component is mounted under: a new key is a fresh page. Browse releases keeps one page while
 * albums open on top of it, so what's been sent and Clean only stay put.
 */
export function pageKey(r: Route): string {
  if (r.view === 'artistReleases') return `artistReleases:${r.artist.id}:${r.artist.name}:${r.base?.id ?? ''}`;
  return JSON.stringify(r).slice(0, 200);
}

export const useUi = create<UiState>()((set, get) => ({
  route: { view: 'home' },
  history: [],
  forward: [],
  nav: 'push',
  pos: startPos,
  nowPlayingOpen: false,
  queueOpen: false,
  previewSkin: undefined,
  setPreviewSkin: (previewSkin) => set({ previewSkin }),
  go: (route) => {
    // a history entry per page so the Android back button / mouse back walk back through pages. Leaving Now
    // Playing for a page (its album / artist links) reuses the entry opening it pushed, so Back goes to the
    // page under Now Playing in one step; that entry is a page's now, so Forward later doesn't reopen Now Playing
    const s = get();
    if (!s.nowPlayingOpen) push({ wl: s.pos + 1 });
    else window.history.replaceState({ wl: s.pos } satisfies EntryState, '');
    keepScroll(s.route);
    // kept long enough that it doesn't run out before the WebView's own history does (Back would do nothing)
    set({ route, history: [...s.history.slice(-500), s.route], forward: [], nav: 'push', pos: s.nowPlayingOpen ? s.pos : s.pos + 1, top: undefined, nowPlayingOpen: false });
  },
  back: () => {
    const s = get();
    if (!s.history.length) return;
    keepScroll(s.route);
    set({ route: s.history[s.history.length - 1], history: s.history.slice(0, -1), forward: [...s.forward, s.route], nav: 'back' });
  },
  forwardPage: () => {
    const s = get();
    if (!s.forward.length) return;
    keepScroll(s.route);
    set({ route: s.forward[s.forward.length - 1], forward: s.forward.slice(0, -1), history: [...s.history, s.route], nav: 'forward' });
  },
  setNowPlaying: (nowPlayingOpen) => {
    const s = get();
    if (nowPlayingOpen && !s.nowPlayingOpen) {
      push({ wl: s.pos + 1, overlay: 'nowPlaying' });
      set({ nowPlayingOpen, pos: s.pos + 1, top: 'nowPlaying' });
    } else set({ nowPlayingOpen });
  },
  // like Now Playing, the open queue has its own history entry, so Back closes it without using up a page's
  // entry (onHistoryPop closes it); closing it with its button pops that entry
  toggleQueue: () => {
    const s = get();
    // a page opened since the queue did: its entry's long gone under the page's, so just close it
    if (s.queueOpen) {
      if (s.top === 'queue') window.history.back();
      else set({ queueOpen: false });
    } else {
      push({ wl: s.pos + 1, overlay: 'queue' });
      set({ queueOpen: true, pos: s.pos + 1, top: 'queue' });
    }
  },
}));

/**
 * The browser / WebView moved through its history (the Back / Forward buttons, mouse buttons 4 and 5, Alt+←, the
 * Android back button). Each entry the app pushed says where it sits, so Back and Forward can be told apart:
 * Back closes Now Playing or the queue if one is open, else goes back a page; Forward reopens the overlay or
 * page that Back left.
 */
export function onHistoryPop(state: unknown) {
  const s = useUi.getState();
  const st = state as EntryState | null;
  const to = typeof st?.wl === 'number' ? st.wl : 0;
  let steps = to - s.pos;
  useUi.setState({ pos: to, top: st?.overlay });
  if (steps < 0) {
    if (s.nowPlayingOpen) {
      useUi.setState({ nowPlayingOpen: false });
      steps++;
    } else if (s.queueOpen && s.top === 'queue') {
      useUi.setState({ queueOpen: false });
      steps++;
    }
    for (; steps < 0; steps++) useUi.getState().back();
  } else if (steps > 0) {
    // the entry landed on is an overlay's: the pages before it are walked, then the overlay reopens
    const overlay = st?.overlay;
    for (let i = overlay ? 1 : 0; i < steps; i++) useUi.getState().forwardPage();
    if (overlay === 'nowPlaying') useUi.setState({ nowPlayingOpen: true });
    else if (overlay === 'queue') useUi.setState({ queueOpen: true });
  }
}
