import { ask, tell, toast } from '../lib/dialogs';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ArtistAbout } from '../components/ArtistAbout';
import { ArtistMembers } from '../components/ArtistMembers';
import { useCatalog } from '../store/catalog';
import { checkAliases, setApart, useArtistAliases } from '../lib/artistAliases';
import { useCan, useHub } from '../store/hub';
import { useSettings } from '../store/settings';
import { useUi } from '../store/ui';
import { usePlayer } from '../store/player';
import { sourceFor, mergeAlbums, norm } from '../sources/registry';
import { stationToTrack } from '../sources/radio';
import type { Album, Artist, SourceConfig, Track } from '../sources/types';
import { browserFetchHint, gatewayHint, isTauri } from '../lib/http';
import { SOURCE_COLORS } from '../sources/types';
import { AlbumCard, ArtistCard, ArtistCredit, Cover, Rating, Empty, Grid, SourceDots, Spinner, TrackList, fmtTime, useGrowing, useSteady } from '../components/common';
import { IconDownload, IconPlay, IconShuffle } from '../components/Icons';
import { AddToPlaylist } from '../components/AddToPlaylist';
import { ShareButton } from '../components/ShareButton';
import { shareOfArtist, shareOfTracks } from '../lib/inbox';
import { albumVersion, explicitOfAlbum, explicitOfTrack, useHidden, useIsKid, useRatings } from '../lib/kids';
import { cleanSide, hasBoth, preferredRef, useVersionHidden, useVersionPref, versionOf, versionsOf } from '../lib/versions';
import { CleanVersionButton, KidFlagButton } from '../components/KidFlag';
import { deleteAlbum, deleteAlbums } from '../lib/deleteAlbums';
import { navidromeRefs, planAlbums, planArtists } from '../lib/merge';
import { useArtistMeta } from '../lib/artistMeta';
import { shelves } from '../lib/releaseKind';
import { AlbumTagChips, ArtistTagChips } from '../components/TagChips';
import { AiBadge, AiMarkButton, AiNote } from '../components/AiBadge';
import { useItemTags } from '../lib/itemTags';
import { BulkEditAlbumsButton, EditAlbumButton, EditAlbumTagsButton, EditArtistButton } from './EditButtons';
import { confirmMerge, forgetAlbums, forgetArtists, MergeIntoButton } from '../components/MergeInto';
import { SelectBar, useSelection, type Selection } from '../components/Selection';
import { QueueAllOnSubwave } from '../components/TrackButtons';
import { DownloadButton } from '../components/DownloadButton';
import { ArtworkButton } from '../components/ArtworkButton';
import { albumArt, artistArt, useArtworkList } from '../lib/artwork';
import { loadParts } from '../lib/albumParts';
import { artistOfAlbum } from '../lib/trackLinks';
import { FollowButton } from '../components/FollowButton';
import { SongRadioButton } from '../components/SongRadioButton';
import { ArtistNews, notOneArtist, useCanGet } from '../components/ArtistNews';
import { PopularSongs } from '../components/PopularSongs';
import { MadeForYou } from './Mix';
import { JumpBackIn } from '../components/JumpBackIn';
import { ALBUM_SORTS, ARTIST_SORTS, BrowseFilters } from '../components/BrowseFilters';
import { isFiltered, queryAlbums, queryArtists } from '../lib/browse';
import { useBrowseFilters } from '../store/browse';
import { isMusicSource } from '../lib/musicSources';
import { libraryServer } from '../lib/serverName';

const openAlbum = (album: Album) => useUi.getState().go({ view: 'album', album });

export function Home() {
  const { recent, albums, loading, loaded, errors } = useCatalog();
  const sources = useSettings((s) => s.sources);
  const stations = useSettings((s) => s.stations);
  const go = useUi((s) => s.go);
  const playTracks = usePlayer((s) => s.playTracks);
  const subwave = sources.filter((s) => s.kind === 'subwave' && s.enabled);
  // stable pick: the same 12 all day (no reshuffling on every render/visit), new set tomorrow
  const [shuffleSeed, setShuffleSeed] = useState(rediscoverSeed);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `albums` changes; keyed on `albums.length` so a new object with the same value doesn't run it again
  const rediscover = useMemo(() => pickDaily(albums, 12, shuffleSeed), [albums.length, shuffleSeed]);
  // a music server that fails empties Home, so it gets the red box; the rest (Audiobookshelf, SUB/WAVE) only a line
  const musicNames = new Set(sources.filter(isMusicSource).map((s) => s.name));
  const musicErrors = Object.fromEntries(Object.entries(errors).filter(([name]) => musicNames.has(name)));
  const otherErrors = Object.fromEntries(Object.entries(errors).filter(([name]) => !musicNames.has(name)));

  if (!sources.length) {
    return (
      <Empty title="Welcome to Wavelength">
        <p>Connect to your Wavelength Hub: it's your music server, so that's all you need. Already run Navidrome, Plex, Audiobookshelf or SUB/WAVE? You can add those too, and they join the same catalog.</p>
        <div className="row gap" style={{ justifyContent: 'center' }}>
          <button className="btn primary" onClick={() => go({ view: 'settings', tab: 'account' })}>Connect to your Hub</button>
          <button className="btn" onClick={() => go({ view: 'settings', tab: 'sources' })}>Add another server</button>
        </div>
      </Empty>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Good {greeting()}</h1>
        {loading && <Spinner />}
      </header>
      <ErrorList errors={musicErrors} />
      <QuietNotice errors={otherErrors} />

      <JumpBackIn />
      <MadeForYou />

      {(subwave.length > 0 || stations.length > 0) && (
        <section>
          <h2>On air</h2>
          <div className="shelf">
            {subwave.map((cfg) => (
              <button key={cfg.id} className="station-hero" onClick={async () => {
                const [st] = await sourceFor(cfg).getStations!();
                playTracks([stationToTrack(st)]);
              }}>
                <span className="live-dot" /> <b>{cfg.name}</b><small>Agentic radio</small>
              </button>
            ))}
            {stations.slice(0, 8).map((st) => (
              <button key={st.id} className="station-pill" onClick={() => playTracks([stationToTrack(st)])}>
                <Cover src={st.favicon} alt={st.name} className="tiny" /> {st.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section>
          <h2>Recently added <button className="link small" onClick={() => go({ view: 'recent' })}>See all →</button></h2>
          <div className="row-scroll">{recent.map((a) => <AlbumCard key={`${a.sourceId}:${a.id}`} album={a} onOpen={openAlbum} />)}</div>
        </section>
      )}
      {rediscover.length > 0 && (
        <section>
          <h2>Rediscover <button className="link small" onClick={() => setShuffleSeed((rediscoverSeed += 1))}>Shuffle ↻</button></h2>
          <div className="row-scroll">{rediscover.map((a) => <AlbumCard key={`${a.sourceId}:${a.id}`} album={a} onOpen={openAlbum} />)}</div>
        </section>
      )}
      {loaded && !albums.length && !loading && <Empty title="No albums yet">Check your sources in Settings.</Empty>}
    </div>
  );
}

let rediscoverSeed = 0;

/** Deterministic shuffle keyed on today's date (+ a reshuffle counter). */
function pickDaily<T extends { id: string; sourceId: string }>(items: T[], n: number, extra: number): T[] {
  const day = new Date().toISOString().slice(0, 10);
  const hash = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  return [...items]
    .map((a) => ({ a, k: hash(`${day}:${extra}:${a.sourceId}:${a.id}`) }))
    .sort((x, y) => x.k - y.k)
    .slice(0, n)
    .map((x) => x.a);
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}

/** A server Home can do without: one quiet line with the reason on hover, and a retry. */
function QuietNotice({ errors }: { errors: Record<string, string> }) {
  const load = useCatalog((s) => s.load);
  const loading = useCatalog((s) => s.loading);
  const go = useUi((s) => s.go);
  const names = Object.keys(errors);
  if (!names.length) return null;
  return (
    <p className="quiet-notice" title={Object.entries(errors).map(([n, m]) => `${n}: ${m}`).join('\n')}>
      {names.join(' and ')} didn't answer, so some books, podcasts or stations may be missing.{' '}
      <button className="link small" disabled={loading} onClick={() => load()}>Try again</button>{' · '}
      <button className="link small" onClick={() => go({ view: 'settings' })}>Check Sources</button>
    </p>
  );
}

/** The catalog's errors for one kind of server, on the pages that show what it serves (Books, Podcasts). */
export function KindErrors({ kind }: { kind: SourceConfig['kind'] }) {
  const errors = useCatalog((s) => s.errors);
  const sources = useSettings((s) => s.sources);
  const mine = sources.filter((s) => s.kind === kind && s.enabled && errors[s.name]);
  if (!mine.length) return null;
  return (
    <div className="errors">
      {mine.map((s) => (
        <div key={s.id}><b>{s.name}:</b> {s.hubRelayKey && !isTauri ? errors[s.name] : browserFetchHint(gatewayHint(errors[s.name]), s.kind, isTauri ? undefined : window.location.origin)}</div>
      ))}
    </div>
  );
}

export function ErrorList({ errors }: { errors: Record<string, string> }) {
  const entries = Object.entries(errors);
  if (!entries.length) return null;
  return (
    <div className="errors">
      {entries.map(([name, msg]) => <div key={name}><b>{name}:</b> {msg}</div>)}
    </div>
  );
}

export function Albums() {
  const { albums, loading } = useCatalog();
  const sources = useSettings((s) => s.sources);
  const [filter, setFilter] = useState('');
  const [only, setOnly] = useState<string | null>(null);
  const hidden = useHidden();
  const kid = useIsKid();
  const [busy, setBusy] = useState<string>();
  const q = useBrowseFilters((s) => s.albums);
  const setQ = useBrowseFilters((s) => s.setAlbums);
  // the Hub's styles, moods and collections, which the filters read
  const tagsAt = useItemTags().albums;
  // typing stays quick: the grid catches up a moment later
  const typed = useDeferredValue(filter);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tagsAt` listed so it runs again when they change
  const shown = useMemo(() => {
    const f = typed.toLowerCase();
    return queryAlbums(albums.filter(
      (a) => (!f || a.title.toLowerCase().includes(f) || a.artist.toLowerCase().includes(f)) &&
        (!only || (a.refs ?? [a]).some((r) => r.sourceId === only)) && !hidden.album(a),
    ), q, q.sort);
  }, [albums, typed, only, hidden, q, tagsAt]);
  const musicSources = sources.filter((s) => s.enabled && (s.kind === 'navidrome' || s.kind === 'plex'));
  const cardKey = (a: Album) => `${a.sourceId}:${a.id}`;
  // what can be ticked: the cards on screen (a version hidden by Settings → Playback isn't)
  const otherVersion = useVersionHidden();
  const selectable = useMemo(() => shown.filter((a) => !otherVersion(a)), [shown, otherVersion]);
  const sel = useSelection(selectable, cardKey);
  // the whole library scrolls; cards are drawn as they come near the screen
  // starts over on a new filter or sort, not when a card's heart or tags change
  const grow = useGrowing(shown.length, `${typed}|${only}|${JSON.stringify(q)}`);
  const open = useSteady((x: Album, e?: React.MouseEvent) => sel.click(x, e) || openAlbum(x));
  const pick = useSteady(sel.pick);
  return (
    <div className="page">
      <header className="page-head">
        <h1>Albums <small>{shown.length}</small></h1>
        {loading && <Spinner />}
        {!kid && <button className="btn small" title="Duplicates and missing albums" onClick={() => useUi.getState().go({ view: 'libraryCare' })}>Library care</button>}
        <button className={`btn small ${sel.selecting ? 'primary' : ''}`} onClick={sel.selecting ? sel.stop : sel.start}>{sel.selecting ? 'Done' : 'Select'}</button>
        <input className="filter" placeholder="Filter albums…" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </header>
      {sel.selecting && (
        <SelectBar sel={sel} all={selectable} filtered={!!filter || !!only || isFiltered(q)} name={(a) => a.title} status={busy}>
          <AlbumSelectActions sel={sel} busy={busy} setBusy={setBusy} />
        </SelectBar>
      )}
      {musicSources.length > 1 && (
        <div className="chips">
          <button className={`chip ${!only ? 'on' : ''}`} onClick={() => setOnly(null)}>All sources</button>
          {musicSources.map((s) => (
            <button key={s.id} className={`chip ${only === s.id ? 'on' : ''}`} onClick={() => setOnly(s.id)}>
              <i className="dot" style={{ background: SOURCE_COLORS[s.kind] }} /> {s.name}
            </button>
          ))}
        </div>
      )}
      <BrowseFilters albums={albums} q={q} set={setQ} sorts={ALBUM_SORTS} />
      {!filter && !isFiltered(q) && <NoLibrary count={albums.length} />}
      <Grid>{shown.slice(0, grow.count).map((a) => (
        <AlbumCard key={cardKey(a)} album={a} onOpen={open} onPick={pick}
          selected={sel.isPicked(a)} badge={sel.badge(a)} />
      ))}</Grid>
      <div ref={grow.end} aria-hidden />
    </div>
  );
}

export function Artists() {
  const { artists, albums } = useCatalog();
  const go = useUi((s) => s.go);
  const q = useBrowseFilters((s) => s.artists);
  const setQ = useBrowseFilters((s) => s.setArtists);
  const tagsAt = useItemTags().artists;
  const [filter, setFilter] = useState('');
  const hidden = useHidden();
  const kid = useIsKid();
  const canEdit = useCan('library.edit');
  const [busy, setBusy] = useState<string>();
  const typed = useDeferredValue(filter);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tagsAt` listed so it runs again when they change
  const shown = useMemo(
    () => queryArtists(artists.filter((a) => [a.name, ...(a.aliases ?? [])].some((n) => n.toLowerCase().includes(typed.toLowerCase())) && !hidden.artist(a)), albums, q, q.sort),
    [artists, albums, typed, hidden, q, tagsAt],
  );
  const selectable = shown;
  const sel = useSelection(selectable, (a: Artist) => `${a.sourceId}:${a.id}`);
  const grow = useGrowing(shown.length, `${typed}|${JSON.stringify(q)}`);
  const open = useSteady((x: Artist, e?: React.MouseEvent) => sel.click(x, e) || go({ view: 'artist', artist: x }));
  const pick = useSteady(sel.pick);
  const chosen = sel.chosen;
  const play = (how: PlayHow) => withBusy(setBusy, 'Loading songs…', async () => playAll(await tracksOfArtists(chosen), how));
  const merge = () => withBusy(setBusy, 'Reading tags…', async () => {
    const plan = await planArtists(chosen);
    if (await confirmMerge(plan, chosen.slice(1).map((a) => a.name), setBusy)) {
      forgetArtists(chosen.slice(1));
      sel.clear();
    }
  });
  return (
    <div className="page">
      <header className="page-head">
        <h1>Artists <small>{shown.length}</small></h1>
        <button className={`btn small ${sel.selecting ? 'primary' : ''}`} onClick={sel.selecting ? sel.stop : sel.start}>{sel.selecting ? 'Done' : 'Select'}</button>
        <input className="filter" placeholder="Filter artists…" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </header>
      {sel.selecting && (
        <SelectBar sel={sel} all={selectable} filtered={!!filter || isFiltered(q)} name={(a) => a.name} status={busy}>
          <SelectionPlayButtons disabled={!chosen.length || !!busy} play={play} />
          {canEdit && !kid && <button className="btn" disabled={chosen.length < 2 || !!busy} title="Merge the others into the first one you ticked" onClick={merge}>Merge{chosen.length > 1 ? ` (${chosen.length})` : ''}</button>}
        </SelectBar>
      )}
      <BrowseFilters albums={albums} q={q} set={setQ} sorts={ARTIST_SORTS} />
      {!filter && !isFiltered(q) && <NoLibrary count={artists.length} />}
      <Grid>
        {shown.slice(0, grow.count).map((a) => (
          <ArtistCard key={`${a.sourceId}:${a.id}`} artist={a} onOpen={open} onPick={pick}
            selected={sel.isPicked(a)} badge={sel.badge(a)} />
        ))}
      </Grid>
      <div ref={grow.end} aria-hidden />
    </div>
  );
}

/**
 * Why Albums or Artists is empty when nothing is filtered: every music source is switched off in Settings → Sources
 * (with the Hub as the music server, its "Navidrome" row is the whole library), or the sources failed to answer.
 */
function NoLibrary({ count }: { count: number }) {
  const { loaded, loading, errors } = useCatalog();
  const sources = useSettings((s) => s.sources);
  const go = useUi((s) => s.go);
  if (count || !loaded || loading) return null;
  const music = sources.filter(isMusicSource);
  const off = music.filter((s) => !s.enabled);
  const failed = Object.entries(errors);
  if (music.length && off.length === music.length) {
    return (
      <Empty title="Your music source is switched off">
        <p>{off.map((s) => s.name).join(' and ')} {off.length === 1 ? 'is' : 'are'} off in Settings → Sources, so there is no music to list. Switch {off.length === 1 ? 'it' : 'one'} back on.</p>
        <button className="btn primary" onClick={() => go({ view: 'settings' })}>Open Settings</button>
      </Empty>
    );
  }
  if (failed.length) {
    return (
      <Empty title="Couldn't load your music">
        {failed.map(([name, e]) => <p key={name}>{name}: {e}</p>)}
      </Empty>
    );
  }
  return null;
}

// ---- what the select bar does (components/Selection.tsx) ----

/** Play, Edit, Merge and Delete for ticked albums (Albums, and an artist's page). */
function AlbumSelectActions({ sel, busy, setBusy }: { sel: Selection<Album>; busy?: string; setBusy(s?: string): void }) {
  const kid = useIsKid();
  const canEdit = useCan('library.edit') && !kid;
  const pref = useVersionPref();
  const chosen = sel.chosen;
  const removeChosen = async () => {
    const copies = chosen.flatMap((a) => navidromeRefs(a));
    if (!copies.length) return void tell(`None of these are on ${libraryServer() === 'the Hub' ? 'the Hub\'s library' : 'a Navidrome server the Hub can delete from'}.`);
    const names = chosen.slice(0, 8).map((a) => `• ${a.title} – ${a.artist}`).join('\n') + (chosen.length > 8 ? `\n…and ${chosen.length - 8} more` : '');
    if (!(await ask(`Delete ${chosen.length} album${chosen.length === 1 ? '' : 's'} (${copies.length} cop${copies.length === 1 ? 'y' : 'ies'}) from your server?\n\n${names}\n\nTheir files go to the Hub's trash. You can put them back under Settings → Server → Deleted albums for 30 days.`))) return;
    const failed: string[] = [];
    let n = 0;
    await deleteAlbums(copies, (a, r) => {
      setBusy(`Deleting… ${++n} of ${copies.length}`);
      if ('error' in r) failed.push(`${a.title}: ${r.error}`);
    });
    setBusy(undefined);
    sel.clear();
    if (failed.length) void tell(`Deleted ${copies.length - failed.length} of ${copies.length}. These couldn't be deleted:\n${failed.slice(0, 10).join('\n')}`);
    else toast(`Deleted ${copies.length} album${copies.length === 1 ? '' : 's'}. They're in the Hub's trash for 30 days.`, { ms: 5000 });
  };
  const play = (how: PlayHow) => withBusy(setBusy, 'Loading songs…', async () => playAll(await tracksOfAlbums(chosen, pref), how));
  const merge = () => withBusy(setBusy, 'Reading tags…', async () => {
    const plan = await planAlbums(chosen);
    if (await confirmMerge(plan, chosen.slice(1).map((a) => `${a.title} – ${a.artist}`), setBusy)) {
      forgetAlbums(chosen.slice(1));
      sel.clear();
    }
  });
  return (
    <>
      <SelectionPlayButtons disabled={!chosen.length || !!busy} play={play} />
      {canEdit && <BulkEditAlbumsButton albums={chosen} disabled={!chosen.length || !!busy} />}
      {canEdit && <button className="btn" disabled={chosen.length < 2 || !!busy} title="Merge the others into the first one you ticked" onClick={merge}>Merge{chosen.length > 1 ? ` (${chosen.length})` : ''}</button>}
      {canEdit && <button className="btn danger" disabled={!chosen.length || !!busy} onClick={() => void removeChosen()}>Delete selected{chosen.length ? ` (${chosen.length})` : ''}</button>}
    </>
  );
}

type PlayHow = 'play' | 'shuffle' | 'next' | 'queue';

function SelectionPlayButtons({ disabled, play }: { disabled: boolean; play(how: PlayHow): void }) {
  return (
    <>
      <button className="btn primary" disabled={disabled} onClick={() => play('play')}><IconPlay /> Play</button>
      <button className="btn" disabled={disabled} onClick={() => play('shuffle')}><IconShuffle /> Shuffle</button>
      <button className="btn" disabled={disabled} onClick={() => play('next')}>Play next</button>
      <button className="btn" disabled={disabled} onClick={() => play('queue')}>Add to queue</button>
    </>
  );
}

async function withBusy(setBusy: (s?: string) => void, label: string, fn: () => Promise<void>) {
  setBusy(label);
  try {
    await fn();
  } catch (e) {
    void tell(String((e as Error).message ?? e));
  } finally {
    setBusy(undefined);
  }
}

function playAll(tracks: Track[], how: PlayHow) {
  if (!tracks.length) return void tell('No songs found on those.');
  const p = usePlayer.getState();
  const songs = `${tracks.length} song${tracks.length === 1 ? '' : 's'}`;
  if (how === 'next') {
    p.playNext(tracks);
    toast(`Playing ${songs} next`);
    return;
  }
  if (how === 'queue') {
    p.enqueue(tracks);
    toast(`Added ${songs} to the queue`);
    return;
  }
  if (how === 'shuffle' && !p.shuffle) p.toggleShuffle();
  if (how === 'play' && p.shuffle) p.toggleShuffle();
  p.playTracks(tracks, how === 'shuffle' ? Math.floor(Math.random() * tracks.length) : 0);
}

/** The ticked albums' songs, in the order ticked, each from the copy its page would open on. */
async function tracksOfAlbums(albums: Album[], pref: ReturnType<typeof useVersionPref>) {
  const sources = useSettings.getState().sources;
  const out: Track[] = [];
  for (const a of albums.slice(0, 100)) {
    const ref = preferredRef(a, pref) ?? (a.refs ?? [a])[0];
    const cfg = sources.find((s) => s.id === ref.sourceId);
    if (cfg) out.push(...await sourceFor(cfg).getAlbumTracks!(ref.id).catch(() => []));
  }
  return out;
}

/** The ticked artists' songs: all their albums, newest first, artist by artist. */
async function tracksOfArtists(artists: Artist[]) {
  const sources = useSettings.getState().sources;
  const out: Track[] = [];
  for (const artist of artists.slice(0, 30)) {
    const lists = await Promise.all((artist.refs ?? [artist]).map(async (r) => {
      const cfg = sources.find((s) => s.id === r.sourceId);
      return cfg ? (await sourceFor(cfg).getArtistAlbums?.(r.id).catch(() => [])) ?? [] : [];
    }));
    const albums = mergeAlbums(lists).sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, 40);
    for (const a of albums) {
      const cfg = sources.find((s) => s.id === a.sourceId);
      if (cfg) out.push(...await sourceFor(cfg).getAlbumTracks!(a.id).catch(() => []));
    }
  }
  return out;
}

function useSourceCfg() {
  const sources = useSettings((s) => s.sources);
  return (id: string) => sources.find((s) => s.id === id);
}

/**
 * The artist as the catalog has them now: a page opened before two names were found to be one artist
 * (lib/artistAliases.ts) shows both names' albums once they are, and one set apart shows just its own.
 */
function useLiveArtist(opened: Artist): Artist {
  const artists = useCatalog((s) => s.artists);
  return useMemo(() => {
    const first = (opened.refs ?? [opened])[0];
    const holds = (a: Artist) => (a.refs ?? [a]).some((r) => r.sourceId === first.sourceId && r.id === first.id);
    return artists.find(holds) ?? opened;
  }, [artists, opened]);
}

/** "Also in your library as Young Jeezy", with a way to undo a wrong join, or to join again. */
function ArtistAliases({ artist }: { artist: Artist }) {
  const apart = useArtistAliases((s) => !!s.apart[norm(artist.name)]);
  if (apart && !artist.aliases?.length) {
    return (
      <div className="muted small">
        Shown on its own, not with its other names. <button className="link small" onClick={() => setApart(artist.name, false)}>Show them together again</button>
      </div>
    );
  }
  if (!artist.aliases?.length) return null;
  return (
    <div className="muted small artist-aliases">
      Also in your library as{' '}
      {artist.aliases.map((n, i) => (
        <span key={n}>
          {i > 0 && ', '}<b>{n}</b> <button className="link small" title={`Show ${n} as its own artist again (on this device)`} onClick={() => setApart(n)}>Not the same artist</button>
        </span>
      ))}
    </div>
  );
}

export function ArtistView({ artist: opened }: { artist: Artist }) {
  const artist = useLiveArtist(opened);
  // other names MusicBrainz has for this artist that are library artists too join this page (lib/artistAliases.ts)
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `artist` changes; keyed on `artist.name` so a new object with the same value doesn't run it again
  useEffect(() => {
    void checkAliases(artist, useCatalog.getState().artistNames).catch(() => undefined);
  }, [artist.name]);
  const cfgOf = useSourceCfg();
  const canEditTags = useCan('library.edit');
  const kid = useIsKid();
  const { canGet } = useCanGet();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  // a server that couldn't list this artist's albums says so, instead of leaving the page empty
  const [errors, setErrors] = useState<Record<string, string>>({});
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `cfgOf` changes
  useEffect(() => {
    let alive = true;
    setErrors({});
    const failed: Record<string, string> = {};
    Promise.all(
      (artist.refs ?? [artist]).map(async (ref) => {
        const cfg = cfgOf(ref.sourceId);
        try {
          return cfg ? (await sourceFor(cfg).getArtistAlbums?.(ref.id)) ?? [] : [];
        } catch (e) {
          if (cfg) failed[cfg.name] = String((e as Error)?.message ?? e);
          return [];
        }
      }),
    ).then((lists) => {
      if (!alive) return;
      setErrors(failed);
      setAlbums(mergeAlbums(lists).sort((a, b) => (b.year ?? 0) - (a.year ?? 0)));
    });
    return () => {
      alive = false;
    };
  }, [artist]);
  const appearsOn = useAppearsOn(artist, albums);
  // Albums / Singles & EPs / Compilations, in the order Edit artist → Advanced sets (lib/releaseKind.ts)
  const albumSort = useArtistMeta(artist.name)?.albumSort ?? '';
  const albumShelves = useMemo(() => shelves(albums ?? [], albumSort), [albums, albumSort]);
  const hidden = useHidden();
  useArtworkList();
  const [busy, setBusy] = useState<string>();
  const otherVersion = useVersionHidden();
  const selectable = useMemo(() => (albums ?? []).filter((a) => !otherVersion(a)), [albums, otherVersion]);
  // kid-safe and Explicit / Clean filtering, as on the cards, so the heading doesn't sit over nothing
  const featured = useMemo(() => appearsOn.filter((a) => !hidden.album(cleanSide(a)) && !otherVersion(a)), [appearsOn, hidden, otherVersion]);
  const sel = useSelection(selectable, (a: Album) => `${a.sourceId}:${a.id}`);
  if (hidden.artist(artist)) return <div className="page"><Empty title="Not available">Ask a grown-up about this one.</Empty></div>;

  return (
    <div className="page">
      <header className="hero">
        <Cover src={artistArt(artist)} alt={artist.name} round className="hero-art" />
        <div>
          <div className="kicker">Artist</div>
          <h1>{artist.name}<AiBadge artist={artist.name} /></h1>
          <AiNote artist={artist.name} />
          <ArtistAliases artist={artist} />
          <SourceDots sourceIds={(artist.refs ?? [artist]).map((r) => r.sourceId)} />
          <div className="hero-actions">
            <FollowButton name={artist.name} />
            {canGet && !notOneArtist(artist.name) && (
              <button className="btn" title={`${artist.name}'s whole discography on Deezer, to get what you don't have yet`} onClick={() => useUi.getState().go({ view: 'artistReleases', artist })}>
                <IconDownload /> Browse releases
              </button>
            )}
            <SongRadioButton artist={artist.name} />
            <ShareButton what={() => shareOfArtist(artist.name, artistArt(artist))} />
            <KidFlagButton kind="artist" artist={artist.name} />
            <ArtworkButton kind="artist" artist={artist.name} current={artistArt(artist)} />
            {canEditTags && (artist.refs ?? [artist]).some((r) => cfgOf(r.sourceId)?.kind === 'navidrome') ? (
              <EditArtistButton artist={artist} picture={artistArt(artist)} />
            ) : !notOneArtist(artist.name) && <AiMarkButton artist={artist.name} />}
            {canEditTags && !kid && navidromeRefs(artist).length > 0 && <MergeIntoButton kind="artist" item={artist} />}
          </div>
          <ArtistTagChips name={artist.name} />
          <ArtistNews artist={artist} />
        </div>
      </header>
      {!notOneArtist(artist.name) && <PopularSongs artist={artist.name} />}
      {albums && albums.length > 1 && (
        <div className="row">
          <button className={`btn small ${sel.selecting ? 'primary' : ''}`} onClick={sel.selecting ? sel.stop : sel.start}>{sel.selecting ? 'Done' : 'Select'}</button>
        </div>
      )}
      {sel.selecting && (
        <SelectBar sel={sel} all={selectable} filtered={false} name={(a) => a.title} status={busy}>
          <AlbumSelectActions sel={sel} busy={busy} setBusy={setBusy} />
        </SelectBar>
      )}
      <ErrorList errors={errors} />
      {!albums ? <Spinner /> : albumShelves.map((shelf) => (
        <section key={shelf.title} className="artist-shelf">
          {albumShelves.length > 1 && <h2>{shelf.title}</h2>}
          <Grid>{shelf.albums.map((a) => (
            <AlbumCard key={`${a.sourceId}:${a.id}`} album={a} onOpen={(x, e) => sel.click(x, e) || openAlbum(x)} onPick={sel.pick}
              selected={sel.isPicked(a)} badge={sel.badge(a)} />
          ))}</Grid>
        </section>
      ))}
      {featured.length > 0 && (
        <section className="appears-on">
          <h2>Appears On</h2>
          <Grid>{featured.map((a) => <AlbumCard key={`${a.sourceId}:${a.id}`} album={a} onOpen={openAlbum} />)}</Grid>
        </section>
      )}
      {!notOneArtist(artist.name) && <ArtistMembers name={artist.name} />}
      {!notOneArtist(artist.name) && <ArtistAbout name={artist.name} />}
    </div>
  );
}

/**
 * "Appears On": albums by other artists in the library where this artist is featured on a song (lib/appearsOn.ts).
 * Asked of each server that can (Navidrome) once the artist's own albums are in, so those are left out. Albums the
 * catalog knows come back as the catalog's copy, so versions and copies on other servers work as everywhere else.
 */
function useAppearsOn(artist: Artist, own: Album[] | null): Album[] {
  const cfgOf = useSourceCfg();
  const [found, setFound] = useState<Album[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `cfgOf` changes
  useEffect(() => {
    setFound([]);
    if (!own) return;
    let alive = true;
    const ownKeys = new Set(own.flatMap((a) => (a.refs ?? [a]).map((r) => `${r.sourceId}:${r.id}`)));
    Promise.all(
      (artist.refs ?? [artist]).map(async (ref) => {
        const cfg = cfgOf(ref.sourceId);
        const src = cfg && sourceFor(cfg);
        if (!src?.getAppearsOn) return [];
        const ownIds = [...ownKeys].filter((k) => k.startsWith(`${ref.sourceId}:`)).map((k) => k.slice(ref.sourceId.length + 1));
        return src.getAppearsOn({ id: ref.id, name: artist.name }, ownIds).catch(() => [] as Album[]);
      }),
    ).then((lists) => {
      if (!alive) return;
      const catalog = useCatalog.getState().albums;
      const byKey = new Map<string, Album>();
      for (const a of catalog) for (const r of a.refs ?? [a]) byKey.set(`${r.sourceId}:${r.id}`, a);
      const out = new Map<string, Album>();
      for (const a of lists.flat()) {
        const full = byKey.get(`${a.sourceId}:${a.id}`) ?? a;
        if ((full.refs ?? [full]).some((r) => ownKeys.has(`${r.sourceId}:${r.id}`))) continue;
        out.set(`${full.sourceId}:${full.id}`, full);
      }
      setFound([...out.values()].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)));
    });
    return () => {
      alive = false;
    };
  }, [artist, own]);
  return found;
}

export function AlbumView({ album, focus }: { album: Album; focus?: { id: string; sourceId: string; title?: string } }) {
  const cfgOf = useSourceCfg();
  const refs = album.refs ?? [album];
  const [refIdx, setRefIdx] = useState(0);
  const pref = useVersionPref();
  // a version picked on the Explicit / Clean switch (or the preferred one), which can be another album's copy
  const [pick, setPick] = useState<Album | undefined>(() => preferredRef(album, pref));
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [error, setError] = useState<string>();
  const playTracks = usePlayer((s) => s.playTracks);
  const ref = pick ?? refs[refIdx];
  const hidden = useHidden();
  useRatings((s) => s.ratings);
  useRatings((s) => s.overrides);
  useArtworkList();
  const art = albumArt(album, ref.coverUrl ?? album.coverUrl);
  useCatalog((s) => s.albums);
  const catalogArtists = useCatalog((s) => s.artists);
  const versions = versionsOf(album);
  const both = hasBoth(versions);
  const shown = versionOf(ref);
  const canEditTags = useCan('library.edit');
  const editRef = cfgOf(ref.sourceId)?.kind === 'navidrome' ? ref : navidromeRefs(album).find((r) => versionOf(r) === shown) ?? navidromeRefs(album)[0];
  const hubOn = useHub((s) => !!s.token);
  const kid = useIsKid();

  // Navidrome can list one album as two, e.g. when a song was downloaded on its own into another folder: the
  // parts on this server (of the same version) are shown, played and counted together
  const parts = splitParts(ref, both ? [ref, ...versions.map((v) => v.ref)] : refs);
  const partsKey = parts.map((p) => `${p.sourceId}:${p.id}`).join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `cfgOf`, `parts.map` change; `partsKey` listed so it runs again when they change
  useEffect(() => {
    let alive = true;
    setTracks(null);
    setError(undefined);
    const cfg = cfgOf(ref.sourceId);
    if (!cfg) {
      // opened from History, a share or an old link after its server was removed from this device
      setError("This album's server isn't set up on this device any more.");
      return;
    }
    const src = sourceFor(cfg);
    loadParts(parts.map((p) => p.id), (id) => src.getAlbumTracks!(id))
      .then(({ tracks, failed }) => {
        if (!alive) return;
        setTracks(tracks);
        if (failed) setError(`Some songs on this album couldn't be loaded (${failed}). Showing the rest.`);
      })
      .catch((e) => alive && setError(String(e.message ?? e)));
    return () => {
      alive = false;
    };
  }, [ref, partsKey]);

  const total = tracks?.reduce((s, t) => s + (t.duration ?? 0), 0) ?? 0;
  // the copy on screen: the version picked on the switch, or the album opened
  const shownAlbum = both ? ref : album;
  if (hidden.album(shownAlbum)) return <div className="page"><Empty title="Not available">Ask a grown-up about this one.</Empty></div>;
  return (
    <div className="page">
      <header className="hero">
        <Cover src={art} alt={album.title} className="hero-art" />
        <div>
          <div className="kicker">Album{album.year ? ` · ${album.year}` : ''}</div>
          <h1>{both ? ref.title : album.title} <Rating explicit={both ? shown : explicitOfAlbum(album)} /></h1>
          {/* the library artist, else their Deezer releases, so the link always goes somewhere (lib/trackLinks.ts) */}
          {/* each artist in "A feat. B" links on its own; one the library lacks opens their Deezer releases */}
          <div className="hero-artists">
            <ArtistCredit credit={album.artist} fallback={artistOfAlbum({ ...album, refs: [ref, ...refs] }, catalogArtists)} linkClass="link" discography="all" />
          </div>
          <div className="muted">{tracks ? `${tracks.length} tracks · ${fmtTime(total)}` : ''}</div>
          <AlbumTagChips album={album} />
          <div className="hero-actions">
            <button className="btn primary" disabled={!tracks?.length} onClick={() => tracks && playTracks(tracks)}><IconPlay /> Play</button>
            <button className="btn" disabled={!tracks?.length} onClick={() => {
              if (!tracks) return;
              if (!usePlayer.getState().shuffle) usePlayer.getState().toggleShuffle();
              playTracks(tracks, Math.floor(Math.random() * tracks.length));
            }}><IconShuffle /> Shuffle</button>
            {tracks?.length ? <AddToPlaylist tracks={tracks} label="Add to playlist" className="btn" /> : null}
            {tracks?.length ? <QueueAllOnSubwave tracks={tracks} albumBlock /> : null}
            {tracks?.length ? <ShareButton what={() => shareOfTracks('album', album.title, tracks, album.artist, art)} /> : null}
            {/* the version on screen: with the Explicit / Clean switch that can be another album's copy */}
            <KidFlagButton kind="album" artist={album.artist} title={shownAlbum.title} version={albumVersion(shownAlbum)}
              explicit={explicitOfAlbum(shownAlbum) === 'explicit' || tracks?.some((t) => explicitOfTrack(t) === 'explicit')} />
            {!both && albumVersion(album) !== 'clean' && <CleanVersionButton artist={album.artist} album={album.title} />}
            {both && !kid && (
              <div className="chips inline" role="group" aria-label="Version">
                {(['explicit', 'clean'] as const).map((v) => (
                  <button key={v} className={`chip ${shown === v ? 'on' : ''}`} onClick={() => setPick(versions.find((x) => x.version === v)?.ref)}>
                    {v === 'explicit' ? 'Explicit' : 'Clean'}
                  </button>
                ))}
              </div>
            )}
            <ArtworkButton kind="album" artist={album.artist} album={album.title} current={art} />
            {/* the copy shown can be Plex's; the editor works on the Navidrome copy, which is the files */}
            {canEditTags && editRef && <EditAlbumButton album={{ ...editRef, refs: [editRef] }} cover={art} />}
            {canEditTags && !editRef && hubOn && <EditAlbumTagsButton album={album} />}
            {canEditTags && !kid && navidromeRefs(album).length > 0 && <MergeIntoButton kind="album" item={album} />}
            {canEditTags && cfgOf(ref.sourceId)?.kind === 'navidrome' && <DeleteAlbumButton album={ref} />}
            {tracks?.length ? (
              <DownloadButton id={`album:${ref.sourceId}:${ref.id}`} kind="album" name={album.title} subtitle={album.artist}
                cover={art} tracks={tracks} />
            ) : null}
            {new Set(refs.map((r) => r.sourceId)).size > 1 && (
              <div className="chips inline">
                {refs.map((r, i) => refs.findIndex((x) => x.sourceId === r.sourceId) !== i ? null : (
                  <button key={`${r.sourceId}:${r.id}`} className={`chip ${!pick && i === refIdx ? 'on' : ''}`} onClick={() => { setPick(undefined); setRefIdx(i); }}>
                    <i className="dot" style={{ background: SOURCE_COLORS[cfgOf(r.sourceId)?.kind ?? 'radio'] }} />
                    {cfgOf(r.sourceId)?.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>
      {error && <div className="errors">{error}</div>}
      {!tracks && !error ? <Spinner /> : tracks && <TrackList tracks={tracks} focus={focus} discs />}
    </div>
  );
}

/** The copies of `ref`'s album on its server with the same version: Navidrome's parts of one album. */
function splitParts(ref: Album, copies: Album[]): Album[] {
  const clean = versionOf(ref) === 'clean';
  const seen = new Set<string>();
  return [ref, ...copies].filter((r) => {
    const id = `${r.sourceId}:${r.id}`;
    if (seen.has(id) || r.sourceId !== ref.sourceId || (versionOf(r) === 'clean') !== clean) return false;
    seen.add(id);
    return true;
  });
}

/**
 * Admins: delete an album from the server (hub/src/routes/trash.ts). Its files go to the Hub's trash and can be
 * put back under Settings → Server → Deleted albums for 30 days.
 */
function DeleteAlbumButton({ album }: { album: Album }) {
  const [busy, setBusy] = useState(false);
  const del = async () => {
    if (!(await ask(`Delete ${album.title} by ${album.artist} from your server?\n\nIts files go to the Hub's trash. You can put it back under Settings → Server → Deleted albums for 30 days.`))) return;
    setBusy(true);
    try {
      const r = await deleteAlbum(album);
      if (r.failed.length) void tell(`Deleted ${r.label} (${r.files} song${r.files === 1 ? '' : 's'}). ${r.failed.length} couldn't be moved: ${r.failed[0]}`);
      else toast(`Deleted ${r.label} (${r.files} song${r.files === 1 ? '' : 's'})`);
      window.history.back(); // pops the album page's history entry too (App.tsx onPop goes back)
    } catch (e) {
      void tell(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };
  return <button className="btn ghost danger" disabled={busy} onClick={del}>{busy ? 'Deleting…' : 'Delete album'}</button>;
}
