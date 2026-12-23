import { ask } from '../lib/dialogs';
import { useEffect, useMemo, useState } from 'react';
import { folderNames, groupPlaylists, type PlaylistSort } from '../lib/playlistFolders';
import { matchAll } from '../lib/match';
import { sourceFor } from '../sources/registry';
import { SOURCE_COLORS, type ServerPlaylist, type SourceConfig, type Track } from '../sources/types';
import { copySummary, syncPlaylists } from '../lib/copyPlaylists';
import { newSmartPlaylist } from '../lib/smartPlaylists';
import { smartFromPlex } from '../lib/plexSmart';
import { useLibrary, type Playlist } from '../store/library';
import { usePlayer } from '../store/player';
import { useServerPlaylists } from '../store/serverPlaylists';
import { useSettings } from '../store/settings';
import { useUi } from '../store/ui';
import { useHub } from '../store/hub';
import { Empty, Grid, PickMarks, SourceDots, Spinner, TrackList, cardClass, fmtTime } from '../components/common';
import { PlaylistArt, PlaylistCoverButton } from '../components/PlaylistCoverButton';
import { forgetPlaylistCover, playlistCoverOf, serverCoverKey, usePlaylistCover, wavelengthCoverKey } from '../lib/playlistCovers';
import { IconPlay, IconRefresh, IconShuffle } from '../components/Icons';
import { ErrorList } from './Library';
import { QueueAllOnSubwave } from '../components/TrackButtons';
import { DownloadButton } from '../components/DownloadButton';
import { ShareButton } from '../components/ShareButton';
import { shareOfTracks, useCanShare } from '../lib/inbox';
import { SelectBar, useSelection, type Selection } from '../components/Selection';
import { SmartPlaylists } from './SmartPlaylists';
import { AddToHousehold, HouseholdPlaylists } from './Household';

/** A Wavelength playlist's picture: the one picked for it, else a mosaic of its first four albums. */
export function PlaylistCover({ p }: { p: Playlist }) {
  return <PlaylistArt coverKey={wavelengthCoverKey(p.id)} name={p.name} tracks={p.tracks} />;
}

/**
 * Does a playlist match the search? Names always count; for Wavelength playlists (whose songs are on this
 * device) a song title, artist or album counts too, and the first matching song is returned for the card.
 */
export function playlistMatch(name: string, tracks: Track[] | undefined, q: string): { song?: Track } | null {
  const f = q.trim().toLowerCase();
  if (!f || name.toLowerCase().includes(f)) return {};
  const song = tracks?.find((t) => t.title.toLowerCase().includes(f) || t.artist.toLowerCase().includes(f) || t.album?.toLowerCase().includes(f));
  return song ? { song } : null;
}

/** A picked cover others can open too: one on the Hub, not one kept on this device. */
const shareable = (cover?: string) => (cover?.startsWith('http') ? cover : undefined);

function shuffleAndPlay(tracks: Track[]) {
  if (!usePlayer.getState().shuffle) usePlayer.getState().toggleShuffle();
  usePlayer.getState().playTracks(tracks, Math.floor(Math.random() * tracks.length));
}

const SORT_KEY = 'tonearm.playlistSort';

/** Pin a Wavelength playlist to the top of the sidebar and the Playlists page. */
function PinButton({ id }: { id: string }) {
  const on = useSettings((s) => s.pinnedPlaylists.includes(id));
  const toggle = useSettings((s) => s.togglePinnedPlaylist);
  return <button className={`btn ${on ? 'on' : ''}`} onClick={() => toggle(id)}>{on ? 'Unpin' : 'Pin'}</button>;
}

/** Put a Wavelength playlist in a folder (an existing one or a new name), or take it out. */
function FolderButton({ id }: { id: string }) {
  const folder = useSettings((s) => s.playlistFolders[id]);
  const all = useSettings((s) => s.playlistFolders);
  const setFolder = useSettings((s) => s.setPlaylistFolder);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const names = folderNames(all).filter((n) => n !== folder);
  const pick = (f: string | undefined) => {
    setFolder(id, f);
    setOpen(false);
    setName('');
  };
  return (
    <div className="menu-wrap">
      <button className="btn" onClick={() => setOpen(!open)}>{folder ? `Folder: ${folder}` : 'Move to folder'}</button>
      {open && (
        <div className="menu" style={{ left: 0, right: 'auto' }}>
          <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) pick(name); }}>
            <input autoFocus placeholder="New folder…" value={name} onChange={(e) => setName(e.target.value)} />
          </form>
          {names.map((n) => <button type="button" key={n} className="menu-item" onClick={() => pick(n)}>{n}</button>)}
          {folder && <button type="button" className="menu-item" onClick={() => pick(undefined)}>Take out of “{folder}”</button>}
        </div>
      )}
    </div>
  );
}

/**
 * On a Navidrome / Plex section: copy every playlist there to Wavelength in one go, and hide that server's own
 * playlists (all of Wavelength stops listing them; Show brings them back, nothing on the server is deleted).
 */
function ServerSectionActions({ cfg }: { cfg: SourceConfig }) {
  const list = useServerPlaylists((s) => s.bySource[cfg.id] ?? []);
  const hide = useSettings((s) => s.setPlaylistSourceHidden);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>();
  const [details, setDetails] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const copyAll = async () => {
    const src = sourceFor(cfg);
    if (!src.getPlaylistTracks || !list.length) return;
    setBusy(true);
    setDone(false);
    setDetails([]);
    try {
      const lib = useLibrary.getState();
      const r = await syncPlaylists(
        list,
        lib.playlists,
        useSettings.getState().smartPlaylists.map((p) => p.name),
        {
          tracksOf: (id) => src.getPlaylistTracks!(id),
          smartOf: src.getSmartRules ? (id) => src.getSmartRules!(id) : undefined,
          create: (name, tracks) => useLibrary.getState().createPlaylist(name, tracks),
          add: (id, tracks) => useLibrary.getState().addToPlaylist(id, tracks),
          saveSmart: (name, rules) => useSettings.getState().saveSmartPlaylist(smartFromPlex(name, rules, newSmartPlaylist())),
          progress: (n, total, name) => setStatus(name ? `Syncing ${n + 1} of ${total}: ${name}…` : undefined),
        },
      );
      const sum = copySummary(r);
      setStatus(sum.headline);
      setDetails(sum.details);
      setDone(!r.failed.length);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="row gap wrap">
      <button className="btn small" disabled={busy || !list.length} onClick={copyAll}
        title={`Copy ${cfg.name} playlists Wavelength doesn't have, add missing songs to the ones it does${cfg.kind === 'plex' ? ', and make Plex smart playlists smart playlists here too' : ''}. Safe to run again.`}>{busy ? 'Syncing…' : 'Sync to Wavelength'}</button>
      <button className={`btn small ${done ? 'primary' : 'ghost'}`} disabled={busy} title={`Stop showing ${cfg.name}’s own playlists in Wavelength. Nothing is deleted from ${cfg.name}.`}
        onClick={async () => {
          if (!done && !(await ask(`Hide ${cfg.name}’s playlists? Sync them to Wavelength first if you want to keep using them. Nothing is deleted, and you can show them again.`))) return;
          hide(cfg.id, true);
          useServerPlaylists.getState().load();
        }}>Hide {cfg.name} playlists</button>
      {status && <span className="muted small">{status}</span>}
      {details.length > 0 && (
        <details className="muted small sync-details">
          <summary>Details ({details.length})</summary>
          <ul>{details.map((d) => <li key={d}>{d}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

/** A playlist card on the Playlists page, for Select: a Wavelength one, or one on Navidrome / Plex. */
type PlaylistPick = { key: string; local?: Playlist; server?: ServerPlaylist };

/** A ticked playlist's songs: a Wavelength one has them, a server one is asked for them. */
async function tracksOfPick(x: PlaylistPick): Promise<Track[]> {
  if (x.local) return x.local.tracks;
  const p = x.server!;
  const cfg = useSettings.getState().sources.find((s) => s.id === p.sourceId);
  const src = cfg && sourceFor(cfg);
  if (!src?.getPlaylistTracks) throw new Error(`${p.name}: its server isn't set up here`);
  return src.getPlaylistTracks(p.id);
}

/** What Share sends for a ticked playlist, the same as its own page's Share. */
async function shareOfPick(x: PlaylistPick) {
  const tracks = await tracksOfPick(x);
  if (x.local) return shareOfTracks('playlist', x.local.name, tracks, undefined, shareable(playlistCoverOf(wavelengthCoverKey(x.local.id))));
  const p = x.server!;
  return shareOfTracks('playlist', p.name, tracks, undefined, shareable(playlistCoverOf(serverCoverKey(p))) ?? p.coverUrl);
}

/** The bar's actions on Playlists → Select: play or shuffle the ticked playlists' songs together, or share them all. */
function PlaylistSelectActions({ sel, setBusy }: { sel: Selection<PlaylistPick>; setBusy: (s?: string) => void }) {
  const can = useCanShare();
  const n = sel.chosen.length;
  // songs of every ticked playlist, in the order they were ticked
  const all = async () => {
    setBusy(n > 1 ? 'Getting the songs…' : undefined);
    try {
      return (await Promise.all(sel.chosen.map(tracksOfPick))).flat();
    } finally {
      setBusy(undefined);
    }
  };
  const play = (shuffle: boolean) => async () => {
    try {
      const tracks = await all();
      if (tracks.length) (shuffle ? shuffleAndPlay : usePlayer.getState().playTracks)(tracks);
    } catch (e) {
      setBusy(`Couldn't play: ${(e as Error).message ?? e}`);
    }
  };
  return (
    <>
      <button className="btn small primary" disabled={!n} onClick={play(false)}><IconPlay /> Play</button>
      <button className="btn small" disabled={!n} onClick={play(true)}><IconShuffle /> Shuffle</button>
      {can && n > 0 && <ShareButton className="btn small" kind="playlist" label={n > 1 ? `Share ${n}` : 'Share'}
        what={() => Promise.all(sel.chosen.map(shareOfPick))} />}
    </>
  );
}

export function Playlists() {
  const { playlists, createPlaylist } = useLibrary();
  const server = useServerPlaylists();
  const sources = useSettings((s) => s.sources);
  const go = useUi((s) => s.go);
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const signedIn = useHub((s) => !!s.token);
  const hiddenSources = useSettings((s) => s.hiddenPlaylistSources);
  const showSource = useSettings((s) => s.setPlaylistSourceHidden);
  const folders = useSettings((s) => s.playlistFolders);
  const pinned = useSettings((s) => s.pinnedPlaylists);
  const [sort, setSort] = useState<PlaylistSort>(() => {
    try {
      return (localStorage.getItem(SORT_KEY) as PlaylistSort) || 'recent';
    } catch {
      return 'recent';
    }
  });
  const pickSort = (v: PlaylistSort) => {
    setSort(v);
    try {
      localStorage.setItem(SORT_KEY, v);
    } catch {
      /* private mode */
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `server.load` changes
  useEffect(() => {
    server.load();
  }, []);

  const serverSections = sources.filter((s) => s.enabled && server.bySource[s.id]);
  const searching = q.trim().length > 0;
  const local = useMemo(
    () => playlists.flatMap((p) => { const m = playlistMatch(p.name, p.tracks, q); return m ? [{ p, song: m.song }] : []; }),
    [playlists, q],
  );
  const remote = (id: string) => server.bySource[id].filter((p) => playlistMatch(p.name, undefined, q));
  const total = playlists.length + serverSections.reduce((n, s) => n + server.bySource[s.id].length, 0);
  const found = local.length + serverSections.reduce((n, s) => n + remote(s.id).length, 0);
  const songOf = useMemo(() => new Map(local.map((x) => [x.p.id, x.song])), [local]);
  const g = useMemo(() => groupPlaylists(local.map((x) => x.p), folders, pinned, sort), [local, folders, pinned, sort]);

  // Select: every card on screen, in the order they're shown (so Shift-click ticks the run between two)
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `remote`, `serverSections.flatMap` change; `server.bySource`, `sources`, `q` listed so it runs again when they change
  const picks = useMemo<PlaylistPick[]>(() => [
    ...[...g.pinned, ...g.loose, ...g.folders.flatMap((f) => f.playlists)].map((p) => ({ key: `wavelength:${p.id}`, local: p })),
    ...serverSections.flatMap((cfg) => remote(cfg.id).map((p) => ({ key: `${p.sourceId}:${p.id}`, server: p }))),
  ], [g, server.bySource, sources, q]);
  const pickOf = useMemo(() => new Map(picks.map((x) => [x.key, x])), [picks]);
  const sel = useSelection(picks, (x) => x.key);
  const [busy, setBusy] = useState<string>();
  /** Open a card, or tick it while selecting (or on Ctrl/⌘- or Shift-click). */
  const open = (key: string, e: React.MouseEvent, go: () => void) => {
    const x = pickOf.get(key);
    if (!(x && sel.click(x, e))) go();
  };
  const marks = (key: string) => {
    const x = pickOf.get(key);
    return x ? <PickMarks x={x} selected={sel.isPicked(x)} onPick={sel.pick} /> : null;
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>Playlists</h1>
        {server.loading && <Spinner />}
        <button className="btn small" onClick={() => server.load()}><IconRefresh /> Sync</button>
        <button className="btn small" onClick={() => go({ view: 'import' })}>Import</button>
        <button className="btn small" onClick={() => go({ view: 'spotify' })}>Move from Spotify</button>
        {total > 0 && <button className={`btn small ${sel.selecting ? 'primary' : ''}`} title="Tick several playlists to play or share together"
          onClick={sel.selecting ? sel.stop : sel.start}>{sel.selecting ? 'Done' : 'Select'}</button>}
        <form className="inline-form push" onSubmit={(e) => {
          e.preventDefault();
          const id = createPlaylist(name || 'New playlist');
          setName('');
          go({ view: 'playlist', id });
        }}>
          <input placeholder="New Wavelength playlist…" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary">Create</button>
        </form>
      </header>
      <ErrorList errors={server.errors} />
      {total > 0 && (
        <input className="filter wide" type="search" placeholder="Search playlists by name, or by a song or artist in them…"
          value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQ('')} />
      )}
      {searching && !found && <p className="muted">No playlists match “{q.trim()}”.</p>}
      {sel.selecting && (
        <SelectBar sel={sel} all={picks} filtered={searching} status={busy}>
          <PlaylistSelectActions sel={sel} setBusy={setBusy} />
        </SelectBar>
      )}

      {(!searching || local.length > 0) && <section>
        <h2>Wavelength <small className="muted">mix any source · {signedIn ? 'yours on every device' : 'stored on this device'}</small></h2>
        {!playlists.length ? (
          <p className="muted">Use <b>+ Playlist</b> on any track, album, episode or station.</p>
        ) : (
          <>
            <div className="chips playlist-sort">
              {([['recent', 'Recently changed'], ['name', 'Name'], ['size', 'Most songs']] as const).map(([v, label]) => (
                <button key={v} className={`chip ${sort === v ? 'on' : ''}`} onClick={() => pickSort(v)}>{label}</button>
              ))}
            </div>
            {(() => {
              const card = (p: (typeof playlists)[number]) => {
                const song = songOf.get(p.id);
                const key = `wavelength:${p.id}`;
                const picked = pickOf.has(key) ? sel.isPicked(pickOf.get(key)!) : undefined;
                return (
                  <button key={p.id} className={cardClass(picked, true)} aria-pressed={picked} onClick={(e) => open(key, e, () => go({ view: 'playlist', id: p.id }))}>
                    {marks(key)}
                    <PlaylistCover p={p} />
                    <div className="card-title">{pinned.includes(p.id) ? '● ' : ''}{p.name}</div>
                    <div className="card-sub"><SourceDots sourceIds={p.tracks.map((t) => t.sourceId)} /><span>{song ? `Has ${song.title} · ${song.artist}` : `${p.tracks.length} items`}</span></div>
                  </button>
                );
              };
              return (
                <>
                  {(g.pinned.length > 0 || g.loose.length > 0) && <Grid>{[...g.pinned, ...g.loose].map(card)}</Grid>}
                  {g.folders.map((f) => (
                    <div key={f.name} className="playlist-folder">
                      <h3 className="dz-section">{f.name} <small className="muted">{f.playlists.length}</small></h3>
                      <Grid>{f.playlists.map(card)}</Grid>
                    </div>
                  ))}
                </>
              );
            })()}
          </>
        )}
      </section>}

      {!searching && <HouseholdPlaylists />}
      {!searching && <SmartPlaylists />}

      {serverSections.filter((cfg) => !searching || remote(cfg.id).length > 0).map((cfg) => (
        <section key={cfg.id}>
          <h2><i className="dot big" style={{ background: SOURCE_COLORS[cfg.kind] }} /> {cfg.name} <small className="muted">{cfg.kind === 'plex' ? 'synced with Plexamp' : cfg.hubServed ? 'your music server' : 'synced with Navidrome'}</small></h2>
          {!searching && server.bySource[cfg.id].length > 0 && <ServerSectionActions cfg={cfg} />}
          {!server.bySource[cfg.id].length ? <p className="muted">No playlists on this server.</p> : (
            <Grid>
              {remote(cfg.id).map((p) => {
                const key = `${p.sourceId}:${p.id}`;
                const picked = pickOf.has(key) ? sel.isPicked(pickOf.get(key)!) : undefined;
                return (
                <button key={p.id} className={cardClass(picked, true)} aria-pressed={picked} onClick={(e) => open(key, e, () => go({ view: 'serverPlaylist', playlist: p }))}>
                  {marks(key)}
                  <PlaylistArt coverKey={serverCoverKey(p)} name={p.name} fallback={p.coverUrl} />
                  <div className="card-title">{p.name}</div>
                  <div className="card-sub"><SourceDots sourceIds={[p.sourceId]} /><span>{p.trackCount ?? 0} tracks{p.readOnly ? ' · read-only' : ''}</span></div>
                </button>
                );
              })}
            </Grid>
          )}
        </section>
      ))}
      {!searching && sources.filter((s) => s.enabled && hiddenSources.includes(s.id)).map((cfg) => (
        <p key={cfg.id} className="muted small">
          {cfg.name}’s own playlists are hidden.{' '}
          <button className="btn small ghost" onClick={() => { showSource(cfg.id, false); server.load(); }}>Show them</button>
        </p>
      ))}
    </div>
  );
}

/** Push a Wavelength playlist to Navidrome or Plex, matching each track onto that server. */
function ExportMenu({ p }: { p: Playlist }) {
  const sources = useSettings((s) => s.sources).filter((s) => s.enabled && (s.kind === 'navidrome' || s.kind === 'plex'));
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (!sources.length) return null;
  return (
    <div className="export">
      {sources.map((cfg) => (
        <button key={cfg.id} className="btn small" disabled={busy || !p.tracks.length} onClick={async () => {
          setBusy(true);
          try {
            const src = sourceFor(cfg);
            const songs = p.tracks.filter((t) => t.kind === 'track');
            const { ids, missing } = await matchAll(src, songs, (n) => setStatus(`Matching ${n}/${songs.length} on ${cfg.name}…`));
            if (!ids.length) throw new Error(`none of these tracks were found on ${cfg.name}`);
            const existing = useServerPlaylists.getState().bySource[cfg.id]?.find((x) => x.name === p.name && !x.readOnly);
            if (existing) {
              if (!(await ask(`"${p.name}" already exists on ${cfg.name}. Replace its contents with this playlist?`))) {
                setStatus(undefined);
                return;
              }
              // replace contents: delete + recreate with the same name
              await src.deletePlaylist!(existing.id);
            }
            await src.createPlaylist!(p.name, ids);
            setStatus(`Saved "${p.name}" to ${cfg.name}: ${ids.length} tracks${missing.length ? `, ${missing.length} not in that library` : ''}.`);
            useServerPlaylists.getState().load();
          } catch (e) {
            setStatus(`Export failed: ${(e as Error).message ?? e}`);
          } finally {
            setBusy(false);
          }
        }}>
          <i className="dot" style={{ background: SOURCE_COLORS[cfg.kind] }} /> Save to {cfg.name}
        </button>
      ))}
      {status && <span className="muted small">{status}</span>}
    </div>
  );
}

export function PlaylistView({ id }: { id: string }) {
  const p = useLibrary((s) => s.playlists.find((x) => x.id === id));
  const { removeFromPlaylist, moveInPlaylist, renamePlaylist, deletePlaylist } = useLibrary();
  const playTracks = usePlayer((s) => s.playTracks);
  const [editing, setEditing] = useState(false);
  const picked = usePlaylistCover(wavelengthCoverKey(id));
  if (!p) return <Empty title="Playlist not found" />;
  const total = p.tracks.reduce((s, t) => s + (t.duration ?? 0), 0);

  return (
    <div className="page">
      <header className="hero">
        <div className="hero-art"><PlaylistCover p={p} /></div>
        <div>
          <div className="kicker">Wavelength playlist</div>
          {editing ? (
            <form onSubmit={(e) => { e.preventDefault(); setEditing(false); }}>
              <input autoFocus className="title-input" value={p.name} onChange={(e) => renamePlaylist(p.id, e.target.value)} onBlur={() => setEditing(false)} />
            </form>
          ) : (
            <h1 onClick={() => setEditing(true)} title="Click to rename" className="editable">{p.name}</h1>
          )}
          <div className="muted row gap">
            <SourceDots sourceIds={p.tracks.map((t) => t.sourceId)} />
            {p.tracks.length} items{total ? ` · ${fmtTime(total)}` : ''}
          </div>
          <div className="hero-actions">
            <button className="btn primary" disabled={!p.tracks.length} onClick={() => playTracks(p.tracks)}><IconPlay /> Play</button>
            <button className="btn" disabled={!p.tracks.length} onClick={() => shuffleAndPlay(p.tracks)}><IconShuffle /> Shuffle</button>
            {p.tracks.length > 0 && <QueueAllOnSubwave tracks={p.tracks} />}
            <ShareButton what={() => shareOfTracks('playlist', p.name, p.tracks, undefined, shareable(picked))} />
            <AddToHousehold tracks={p.tracks} />
            <DownloadButton id={`playlist:local:${p.id}`} kind="playlist" name={p.name} cover={picked ?? p.tracks.find((t) => t.coverUrl)?.coverUrl} tracks={p.tracks} />
            <PlaylistCoverButton coverKey={wavelengthCoverKey(p.id)} name={p.name} tracks={p.tracks} auto="mosaic" />
            <PinButton id={p.id} />
            <FolderButton id={p.id} />
            <button className="btn ghost" onClick={async () => {
              if ((await ask(`Delete "${p.name}"?`))) {
                deletePlaylist(p.id);
                forgetPlaylistCover(wavelengthCoverKey(p.id));
                useUi.getState().go({ view: 'playlists' });
              }
            }}>Delete</button>
          </div>
          <ExportMenu p={p} />
        </div>
      </header>
      {p.tracks.length ? (
        <TrackList tracks={p.tracks} showAlbum showCover
          onRemove={(i) => removeFromPlaylist(p.id, i)} onMove={(i, to) => moveInPlaylist(p.id, i, to)} />
      ) : (
        <Empty title="Empty playlist">Add tracks from albums, search, podcasts or radio with <b>+ Playlist</b>.</Empty>
      )}
    </div>
  );
}

/** A playlist living on Navidrome/Plex — every edit is written straight back to the server. */
export function ServerPlaylistView({ playlist }: { playlist: ServerPlaylist }) {
  const cfg = useSettings((s) => s.sources.find((x) => x.id === playlist.sourceId));
  const playTracks = usePlayer((s) => s.playTracks);
  const createLocal = useLibrary((s) => s.createPlaylist);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [name, setName] = useState(playlist.name);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const src = cfg ? sourceFor(cfg) : undefined;
  const coverKey = serverCoverKey(playlist);
  const picked = usePlaylistCover(coverKey);
  const cover = picked ?? playlist.coverUrl;

  const reload = () =>
    src?.getPlaylistTracks!(playlist.id).then(setTracks).catch((e) => setError(String(e.message ?? e)));
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `reload` changes; `playlist.id` listed so it runs again when they change
  useEffect(() => {
    reload();
  }, [playlist.id]);

  const guard = async (fn: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };

  if (!cfg || !src) return <Empty title="Source not configured" />;
  const total = tracks?.reduce((s, t) => s + (t.duration ?? 0), 0) ?? 0;
  const editable = !playlist.readOnly;

  return (
    <div className="page">
      <header className="hero">
        <PlaylistArt coverKey={coverKey} name={playlist.name} fallback={playlist.coverUrl} className="hero-art" />
        <div>
          <div className="kicker"><i className="dot" style={{ background: SOURCE_COLORS[cfg.kind] }} /> {cfg.name} playlist{playlist.readOnly ? ' · read-only' : ''}</div>
          {editing && editable ? (
            <form onSubmit={async (e) => {
              e.preventDefault();
              setEditing(false);
              await guard(() => src.renamePlaylist!(playlist.id, name));
              useServerPlaylists.getState().load();
            }}>
              <input autoFocus className="title-input" value={name} onChange={(e) => setName(e.target.value)} />
            </form>
          ) : (
            <h1 className={editable ? 'editable' : ''} onClick={() => editable && setEditing(true)} title={editable ? 'Click to rename' : undefined}>{name}</h1>
          )}
          <div className="muted">{tracks ? `${tracks.length} tracks · ${fmtTime(total)}` : ''}</div>
          {tracks && playlist.trackCount !== undefined && playlist.trackCount > tracks.length && (
            <div className="muted small">{playlist.trackCount - tracks.length} of its {playlist.trackCount} songs couldn't be found in the music folder and are left out.</div>
          )}
          <div className="hero-actions">
            <button className="btn primary" disabled={!tracks?.length} onClick={() => tracks && playTracks(tracks)}><IconPlay /> Play</button>
            <button className="btn" disabled={!tracks?.length} onClick={() => tracks && shuffleAndPlay(tracks)}><IconShuffle /> Shuffle</button>
            {tracks?.length ? <QueueAllOnSubwave tracks={tracks} /> : null}
            {tracks?.length ? (
              <DownloadButton id={`playlist:${playlist.sourceId}:${playlist.id}`} kind="playlist" name={name} subtitle={cfg.name}
                cover={cover ?? tracks.find((t) => t.coverUrl)?.coverUrl} tracks={tracks} />
            ) : null}
            {tracks?.length ? <ShareButton what={() => shareOfTracks('playlist', name, tracks, undefined, shareable(picked) ?? playlist.coverUrl)} /> : null}
            <button className="btn" disabled={!tracks?.length} onClick={() => {
              if (!tracks) return;
              const id = createLocal(name, tracks);
              setNote('Copied — you can now mix in other sources.');
              window.setTimeout(() => useUi.getState().go({ view: 'playlist', id }), 700);
            }}>Copy to Wavelength</button>
            {editable && <PlaylistCoverButton coverKey={coverKey} name={name} tracks={tracks ?? []} auto="server" />}
            {editable && (
              <button className="btn ghost" onClick={() => guard(async () => {
                if (!(await ask(`Delete "${name}" from ${cfg.name}? This removes it for every app using that server.`))) return;
                await src.deletePlaylist!(playlist.id);
                if (coverKey) forgetPlaylistCover(coverKey);
                useServerPlaylists.getState().load();
                useUi.getState().go({ view: 'playlists' });
              })}>Delete</button>
            )}
          </div>
          {note && <div className="ok small">{note}</div>}
        </div>
      </header>
      {error && <div className="errors">{error}</div>}
      {!tracks ? <Spinner /> : !tracks.length ? <Empty title="Empty playlist" /> : (
        <TrackList tracks={tracks} showAlbum showCover
          onRemove={editable ? (i) => guard(async () => {
            await src.removeFromPlaylist!(playlist.id, i, tracks);
            await reload();
            useServerPlaylists.getState().load();
          }) : undefined} />
      )}
    </div>
  );
}
