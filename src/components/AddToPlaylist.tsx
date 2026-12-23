import { useEffect, useRef, useState } from 'react';
import { matchAll } from '../lib/match';
import { sourceFor } from '../sources/registry';
import { SOURCE_COLORS, type ServerPlaylist, type Track } from '../sources/types';
import { canSave, useLibrary } from '../store/library';
import { useServerPlaylists } from '../store/serverPlaylists';
import { useSettings } from '../store/settings';
import { IconPlus } from './Icons';

/**
 * "+ Playlist" button. Lists Wavelength playlists (any source mixed) and the playlists on
 * Navidrome / Plex — adding to a server playlist matches tracks onto that server.
 */
export function AddToPlaylist({ tracks, label = 'Playlist', className = 'chip' }: { tracks: Track[] | (() => Track[]); label?: string; className?: string }) {
  const { playlists, addToPlaylist, createPlaylist } = useLibrary();
  const server = useServerPlaylists();
  const sources = useSettings((s) => s.sources);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [flash, setFlash] = useState<string>();
  const ref = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `server.bySource`, `server.load`, `server.loading` change
  useEffect(() => {
    if (!open) return;
    if (!Object.keys(server.bySource).length && !server.loading) server.load();
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const resolve = () => (typeof tracks === 'function' ? tracks() : tracks).filter(canSave);
  const done = (msg: string, ms = 1600) => {
    setOpen(false);
    setName('');
    setFlash(msg);
    window.setTimeout(() => setFlash(undefined), ms);
  };

  const addToServer = async (p: ServerPlaylist) => {
    const cfg = sources.find((s) => s.id === p.sourceId);
    if (!cfg) return;
    const src = sourceFor(cfg);
    setOpen(false);
    setFlash('Matching…');
    try {
      const { ids, missing } = await matchAll(src, resolve());
      if (ids.length) await src.addToPlaylist!(p.id, ids);
      done(missing.length ? `Added ${ids.length}, ${missing.length} not on ${cfg.name}` : `Added ${ids.length}`, 2800);
      server.load();
    } catch (e) {
      done(`Failed: ${(e as Error).message ?? e}`, 4000);
    }
  };

  // the name box doubles as a search: typing narrows the lists, Enter still creates a new playlist
  const f = name.trim().toLowerCase();
  const named = (p: { name: string }) => !f || p.name.toLowerCase().includes(f);
  const shown = playlists.filter(named);
  const serverGroups = sources
    .filter((s) => s.enabled)
    .map((s) => ({ cfg: s, lists: (server.bySource[s.id] ?? []).filter((p) => !p.readOnly && named(p)) }))
    .filter((g) => g.lists.length);

  return (
    <div className={`menu-wrap ${open ? 'open' : ''}`} ref={ref} onDoubleClick={(e) => e.stopPropagation()}>
      <button className={className} onClick={(e) => { e.stopPropagation(); setOpen(!open); }} title="Add to playlist">
        <IconPlus /> {flash ?? label}
      </button>
      {open && (
        <div className="menu" onClick={(e) => e.stopPropagation()}>
          <form onSubmit={(e) => {
            e.preventDefault();
            const t = resolve();
            if (!t.length) return;
            createPlaylist(name || 'New playlist', t);
            done('Added');
          }}>
            <input autoFocus placeholder="Find or create a playlist…" value={name} onChange={(e) => setName(e.target.value)} />
          </form>
          {shown.length > 0 && <div className="menu-group">Wavelength · any source</div>}
          {shown.map((p) => (
            <button key={p.id} className="menu-item" onClick={() => {
              addToPlaylist(p.id, resolve());
              done('Added');
            }}>
              {p.name} <small>{p.tracks.length}</small>
            </button>
          ))}
          {serverGroups.map(({ cfg, lists }) => (
            <div key={cfg.id}>
              <div className="menu-group"><i className="dot" style={{ background: SOURCE_COLORS[cfg.kind] }} /> {cfg.name}</div>
              {lists.map((p) => (
                <button key={p.id} className="menu-item" onClick={() => addToServer(p)}>
                  {p.name} <small>{p.trackCount ?? ''}</small>
                </button>
              ))}
            </div>
          ))}
          {server.loading && <div className="menu-hint">Loading server playlists…</div>}
          {!shown.length && !serverGroups.length && !server.loading && (
            <div className="menu-hint">{f ? `No playlists match. Press Enter to create “${name.trim()}”` : 'Type a name and press Enter'}</div>
          )}
        </div>
      )}
    </div>
  );
}
