import { beforeAll, describe, expect, it } from 'vitest';
import type { Artist } from '../sources/types';

// a stand-in for the browser's history: entries with their state, and Back / Forward firing popstate
const entries: unknown[] = [null];
let at = 0;
const fakeHistory = {
  get state() {
    return entries[at];
  },
  pushState(state: unknown) {
    entries.splice(at + 1, entries.length, state);
    at++;
  },
  replaceState(state: unknown) {
    entries[at] = state;
  },
  go(n: number) {
    at = Math.max(0, Math.min(entries.length - 1, at + n));
    ui.onHistoryPop(entries[at]);
  },
  back() {
    this.go(-1);
  },
  forward() {
    this.go(1);
  },
};
(globalThis as unknown as { window: unknown }).window = { history: fakeHistory };

let ui: typeof import('../store/ui');
beforeAll(async () => {
  ui = await import('../store/ui');
});

const artist = { id: 'a1', sourceId: 's', name: 'Gorillaz' } as Artist;
const view = () => ui.useUi.getState().route.view;

describe('page history', () => {
  it('walks Back and Forward through pages, overlays and Browse releases pages', () => {
    const { go } = ui.useUi.getState();
    go({ view: 'artist', artist });
    go({ view: 'artistReleases', artist });
    const releases = ui.useUi.getState().route;
    go({ view: 'artistReleases', artist, pages: [{ type: 'album', id: 'd1', title: 'Demon Days' }] });
    expect(ui.useUi.getState().history).toHaveLength(3);

    // Back from an album goes to the releases, not past them
    fakeHistory.back();
    expect(ui.useUi.getState().route).toBe(releases);
    expect(ui.useUi.getState().nav).toBe('back');

    // Forward goes forward, not back
    fakeHistory.forward();
    expect(ui.useUi.getState().route).toMatchObject({ view: 'artistReleases', pages: [{ id: 'd1' }] });
    expect(ui.useUi.getState().nav).toBe('forward');

    // Now Playing: Back closes it and keeps the page; Forward opens it again
    ui.useUi.getState().setNowPlaying(true);
    fakeHistory.back();
    expect(ui.useUi.getState().nowPlayingOpen).toBe(false);
    expect(view()).toBe('artistReleases');
    fakeHistory.forward();
    expect(ui.useUi.getState().nowPlayingOpen).toBe(true);

    // a page opened from Now Playing takes its entry: Back goes to the page under it, Forward to the page again
    go({ view: 'albums' });
    expect(ui.useUi.getState().nowPlayingOpen).toBe(false);
    fakeHistory.back();
    expect(view()).toBe('artistReleases');
    fakeHistory.forward();
    expect(view()).toBe('albums');
    expect(ui.useUi.getState().nowPlayingOpen).toBe(false);

    // back to the start, and no further
    for (let i = 0; i < 10; i++) fakeHistory.back();
    expect(view()).toBe('home');
    // a new page drops what Forward had
    go({ view: 'radio' });
    expect(ui.useUi.getState().forward).toHaveLength(0);
  });

  it('closes a queue opened before a page with its button, without leaving the page', () => {
    ui.useUi.getState().toggleQueue();
    ui.useUi.getState().go({ view: 'books' });
    ui.useUi.getState().toggleQueue();
    expect(ui.useUi.getState().queueOpen).toBe(false);
    expect(view()).toBe('books');
  });

  it('keeps one page mounted while Browse releases pages open on top', () => {
    const a = ui.pageKey({ view: 'artistReleases', artist });
    expect(ui.pageKey({ view: 'artistReleases', artist, pages: [{ type: 'album', id: 'x', title: 'X' }] })).toBe(a);
    expect(ui.pageKey({ view: 'artistReleases', artist, base: { type: 'artist', id: 'y', title: 'Y' } })).not.toBe(a);
  });
});
