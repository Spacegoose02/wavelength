import { ask } from '../lib/dialogs';
import { useEffect, useRef, useState } from 'react';
import { findInLibrary } from '../lib/match';
import { CLIP_SECONDS, canHearPlaying, identify, listen, useNamed, useSongIdAvailable, type Clip, type ListenFrom, type Named } from '../lib/songId';
import type { Track } from '../sources/types';
import { usePlayer } from '../store/player';
import { Cover, Spinner } from './common';
import { IconMic, IconPlay, IconPlus, IconSongId, IconX } from './Icons';
import { RadioGetButton } from './RadioGetButton';

/**
 * "What's this song?" (lib/songId.ts): a button that opens a sheet which listens for 10 seconds and shows the song,
 * with Play when it's in your library, else Get / Request. `from`: where it listens first (the radio station in Now
 * Playing, the room everywhere else); the sheet can switch.
 */
export function SongIdButton({ from = 'mic', className = 'chip', label = 'What\'s this song?' }: { from?: ListenFrom; className?: string; label?: string }) {
  const available = useSongIdAvailable();
  const [open, setOpen] = useState(false);
  if (!available) return null;
  return (
    <>
      <button type="button" className={`${className} songid-btn`} onClick={() => setOpen(true)} title="Name the song from 10 seconds of sound" aria-label={label}>
        <IconSongId /> <span className="songid-label">{label}</span>
      </button>
      {open && <SongIdSheet from={from} onClose={() => setOpen(false)} />}
    </>
  );
}

type Phase =
  | { at: 'listening'; from: ListenFrom; started: number }
  | { at: 'naming'; from: ListenFrom }
  | { at: 'found'; song: Named }
  | { at: 'none'; from: ListenFrom; hidden?: boolean }
  | { at: 'error'; from: ListenFrom; message: string }
  | { at: 'list' };

export function SongIdSheet({ from, onClose }: { from: ListenFrom; onClose(): void }) {
  const [phase, setPhase] = useState<Phase>({ at: 'list' });
  const clip = useRef<Clip | null>(null);
  const run = useRef(0);
  const named = useNamed((s) => s.list);
  const playingHere = canHearPlaying();
  const earlier = named.filter((n) => phase.at !== 'found' || n.at !== phase.song.at).slice(0, 10);

  const start = async (where: ListenFrom) => {
    const id = ++run.current;
    clip.current?.cancel();
    setPhase({ at: 'listening', from: where, started: Date.now() });
    try {
      const c = await listen(where);
      if (id !== run.current) return c.cancel();
      clip.current = c;
      const blob = await c.done;
      clip.current = null;
      if (id !== run.current || !blob) return;
      setPhase({ at: 'naming', from: where });
      const r = await identify(blob);
      if (id !== run.current) return;
      if (!r.match) return setPhase({ at: 'none', from: where, hidden: r.hidden });
      const song: Named = { ...r.match, at: Date.now(), from: where };
      useNamed.getState().add(song);
      setPhase({ at: 'found', song });
    } catch (e) {
      if (id === run.current) setPhase({ at: 'error', from: where, message: String((e as Error)?.message ?? e) });
    }
  };

  // start listening straight away; stop when the sheet closes
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `from`, `playingHere`, `start` change
  useEffect(() => {
    void start(from === 'playing' && !playingHere ? 'mic' : from);
    return () => {
      run.current++;
      clip.current?.cancel();
    };
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const other: ListenFrom | undefined = phase.at === 'list' || phase.at === 'found' ? undefined : phase.from === 'mic' ? (playingHere ? 'playing' : undefined) : 'mic';
  const again = (where: ListenFrom) => (
    <button type="button" className="btn" onClick={() => void start(where)}>
      {where === 'mic' ? <IconMic /> : <IconSongId />} {where === 'mic' ? 'Listen to the room' : 'Listen to what\'s playing'}
    </button>
  );

  return (
    <div className="pin-backdrop" onClick={onClose}>
      <div className="songid-sheet" role="dialog" aria-label="What's this song?" onClick={(e) => e.stopPropagation()}>
        <header className="songid-head">
          <h3>What's this song?</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><IconX /></button>
        </header>

        {phase.at === 'listening' && (
          <div className="songid-listening" role="status">
            <ListeningRing started={phase.started} />
            <p>{phase.from === 'mic' ? 'Listening… keep the microphone close to the music' : 'Listening to what\'s playing…'}</p>
            <button type="button" className="link small" onClick={() => clip.current?.stop()}>Stop and look it up now</button>
          </div>
        )}
        {phase.at === 'naming' && (
          <div className="songid-listening" role="status"><Spinner /><p>Looking it up…</p></div>
        )}
        {phase.at === 'found' && <Found song={phase.song} onClose={onClose} />}
        {phase.at === 'none' && (
          <div className="songid-none" role="status">
            <p>{phase.hidden ? 'That song isn\'t available on your profile.' : 'Couldn\'t name that one. Try again a little closer to the music, ideally where the singing is.'}</p>
            <div className="row gap wrap">{again(phase.from)}{other && again(other)}</div>
          </div>
        )}
        {phase.at === 'error' && (
          <div className="songid-none" role="alert">
            <p className="errors">{phase.message}</p>
            <div className="row gap wrap">{again(phase.from)}{other && again(other)}</div>
          </div>
        )}
        {phase.at === 'list' && <div className="row gap wrap">{again('mic')}{playingHere && again('playing')}</div>}

        {earlier.length > 0 && phase.at !== 'listening' && phase.at !== 'naming' && (
          <section className="songid-history">
            <div className="row between">
              <span className="small muted">Named on this device</span>
              <button type="button" className="link small" onClick={() => void ask('Forget every song named on this device?').then((ok) => { if (ok) void (useNamed.getState().clear()); })}>Clear</button>
            </div>
            <ul>
              {earlier.map((n) => (
                <li key={n.at}>
                  <button type="button" className="songid-row" onClick={() => setPhase({ at: 'found', song: n })}>
                    <Cover src={n.cover} alt="" className="songid-row-art" />
                    <span><b>{n.title}</b><br /><small className="muted">{n.artist} · {when(n.at)}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

/** The song, with Play from the library or Get it. */
function Found({ song, onClose }: { song: Named; onClose(): void }) {
  const [mine, setMine] = useState<Track | null>();
  const [queued, setQueued] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `song` changes; keyed on `song.at` so a new object with the same value doesn't run it again
  useEffect(() => {
    setMine(undefined);
    setQueued(false);
    let alive = true;
    void findInLibrary()(song).then((t) => alive && setMine(t ?? null), () => alive && setMine(null));
    return () => {
      alive = false;
    };
  }, [song.at]);
  const year = song.released?.slice(0, 4);
  const p = usePlayer.getState();
  return (
    <div className="songid-found">
      <Cover src={song.cover ?? mine?.coverUrl} alt={song.album ?? song.title} className="songid-art" />
      <div className="songid-meta">
        <h2>{song.title}</h2>
        <div>{song.artist}</div>
        {(song.album || year) && <div className="small muted">{[song.album, year].filter(Boolean).join(' · ')}</div>}
        <div className="songid-actions row gap wrap">
          {mine === undefined && <span className="small muted"><Spinner /> Checking your library…</span>}
          {mine && <>
            <button type="button" className="btn primary" onClick={() => { p.playTracks([mine]); onClose(); }}><IconPlay /> Play</button>
            <button type="button" className="btn" disabled={queued} onClick={() => { p.playNext([mine]); setQueued(true); }}><IconPlus /> {queued ? 'Plays next' : 'Play next'}</button>
          </>}
          {mine === null && <RadioGetButton className="btn" song={{ title: song.title, artist: song.artist, ...(song.cover && { cover: song.cover }), ...(song.deezerLink && { deezerLink: song.deezerLink }) }} />}
          {song.songLink && <a className="btn" href={song.songLink} target="_blank" rel="noreferrer">Open in other apps</a>}
        </div>
        {mine === null && <p className="small muted">Not in your library yet.</p>}
      </div>
    </div>
  );
}

/** A ring that fills over the 10 seconds. */
function ListeningRing({ started }: { started: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 200);
    return () => window.clearInterval(id);
  }, []);
  const pct = Math.min(1, (Date.now() - started) / (CLIP_SECONDS * 1000));
  const r = 34, c = 2 * Math.PI * r;
  return (
    <svg className="songid-ring" viewBox="0 0 80 80" width="96" height="96" aria-hidden>
      <circle cx="40" cy="40" r={r} className="songid-ring-track" />
      <circle cx="40" cy="40" r={r} className="songid-ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 40 40)" />
      <g transform="translate(28 28)"><IconSongId width={24} height={24} /></g>
    </svg>
  );
}

function when(at: number): string {
  const mins = Math.round((Date.now() - at) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const d = new Date(at);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
