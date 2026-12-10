import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { findInLibrary } from '../lib/match';
import { songFromTitle } from '../lib/radioPicks';
import { sourceFor } from '../sources/registry';
import type { SubWaveSource } from '../sources/subwave';
import type { Track } from '../sources/types';
import { useSettings } from '../store/settings';
import { IconHeart } from './Icons';

/** Heart = Navidrome star (SubWave mirrors its likes into these too). */
export function FavButton({ track }: { track: Track }) {
  const cfg = useSettings((s) => s.sources.find((x) => x.id === track.sourceId));
  const [on, setOn] = useState(!!track.starred);
  const [busy, setBusy] = useState(false);
  const src = cfg ? sourceFor(cfg) : undefined;
  if (!src?.setFavorite || track.kind !== 'track') return null;
  return (
    <button className={`icon-btn fav ${on ? 'on' : ''}`} title={on ? 'Remove from favorites' : 'Add to favorites'} disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        setOn(!on);
        try {
          await src.setFavorite!(track, !on);
          track.starred = !on;
        } catch {
          setOn(on);
        } finally {
          setBusy(false);
        }
      }}>
      <IconHeart />
    </button>
  );
}

/**
 * The heart in Now Playing and the player bar: stars the song that's playing. On live radio it stars your library's copy of the
 * song the station names, and hides when the song isn't in your library (Get this song is there for that).
 */
export function NowPlayingHeart({ track, liveTitle, className = 'chip np-heart' }: { track: Track; liveTitle?: string; className?: string }) {
  const live = track.kind === 'radio';
  const song = live ? songFromTitle(liveTitle) : undefined;
  const artist = song?.artist;
  const title = song?.title;
  const [match, setMatch] = useState<Track | null>();
  useEffect(() => {
    setMatch(undefined);
    if (!artist || !title) return;
    let alive = true;
    void lookUp(artist, title).then((t) => alive && setMatch(t ?? null), () => alive && setMatch(null));
    return () => {
      alive = false;
    };
  }, [artist, title]);
  const target = live ? match : track;
  if (!target) return null;
  return <NpHeart key={`${target.sourceId}:${target.id}`} track={target} fromRadio={live} className={className} />;
}

/** One library lookup per radio song, shared by the hearts in Now Playing and the player bar. */
let lastLookup: { key: string; hit: Promise<Track | undefined> } | undefined;
function lookUp(artist: string, title: string): Promise<Track | undefined> {
  const key = `${artist}\n${title}`;
  if (lastLookup?.key !== key) lastLookup = { key, hit: findInLibrary()({ artist, title }) };
  return lastLookup.hit;
}

/** Hearts set from the player this session, so Now Playing and the player bar agree on the same song. */
const useHearts = create<{ on: Record<string, boolean>; set(key: string, on: boolean): void }>((set) => ({
  on: {},
  set: (key, on) => set((s) => ({ on: { ...s.on, [key]: on } })),
}));

function NpHeart({ track, fromRadio, className }: { track: Track; fromRadio: boolean; className: string }) {
  const cfg = useSettings((s) => s.sources.find((x) => x.id === track.sourceId));
  const key = `${track.sourceId}:${track.id}`;
  const on = useHearts((s) => s.on[key]) ?? !!track.starred;
  const setOn = (v: boolean) => useHearts.getState().set(key, v);
  const [busy, setBusy] = useState(false);
  const src = cfg ? sourceFor(cfg) : undefined;
  if (!src?.setFavorite || track.kind !== 'track') return null;
  const where = fromRadio ? ` (your library's copy of ${track.title})` : '';
  const label = on ? `Remove from favorites${where}` : `Add to favorites${where}`;
  return (
    <button type="button" className={`${className} heart ${on ? 'liked' : ''}`} title={label} aria-label={label} aria-pressed={on} disabled={busy}
      onClick={async () => {
        setBusy(true);
        setOn(!on);
        try {
          await src.setFavorite!(track, !on);
          track.starred = !on;
        } catch {
          setOn(on);
        } finally {
          setBusy(false);
        }
      }}>
      <IconHeart />
    </button>
  );
}

/** SubWave sources we can push to (admin creds set). */
export function useSubwaveAdmins() {
  const sources = useSettings((s) => s.sources);
  return sources.filter((s) => s.kind === 'subwave' && s.enabled && s.username && s.password);
}

/**
 * Queue a whole list (album, playlist, chart…) onto SUB/WAVE in order. Navidrome tracks go
 * straight in; anything else is matched onto the Navidrome library SubWave plays from.
 */
export function QueueAllOnSubwave({ tracks, albumBlock, className = 'btn' }: { tracks: Track[] | (() => Track[]); albumBlock?: boolean; className?: string }) {
  const stations = useSubwaveAdmins();
  const sources = useSettings((s) => s.sources);
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (!stations.length) return null;

  const run = async (stationId: string) => {
    const cfg = stations.find((s) => s.id === stationId)!;
    const sw = sourceFor(cfg) as SubWaveSource;
    const list = (typeof tracks === 'function' ? tracks() : tracks).filter((t) => t.kind === 'track');
    const nav = sources.find((s) => s.kind === 'navidrome' && s.enabled);
    if (!list.length) return;
    setBusy(true);
    try {
      // a whole Navidrome album: one block request keeps it together on air
      if (albumBlock && sources.find((s) => s.id === list[0].sourceId)?.kind === 'navidrome') {
        const r = await sw.queueBlock('album', list[0].id);
        setMsg(`Queued album${Array.isArray(r?.queued) ? ` (${r.queued.length})` : ''}`);
        return;
      }
      const { findTrackOnSource } = await import('../lib/match');
      let ok = 0;
      let missing = 0;
      for (const [i, t] of list.entries()) {
        setMsg(`Queueing ${i + 1}/${list.length}…`);
        let id = sources.find((s) => s.id === t.sourceId)?.kind === 'navidrome' ? t.id : undefined;
        if (!id && nav) id = (await findTrackOnSource(sourceFor(nav), t).catch(() => undefined))?.id;
        if (!id) {
          missing++;
          continue;
        }
        await sw.queueTrack({ id, title: t.title, artist: t.artist, album: t.album });
        ok++;
      }
      setMsg(`Queued ${ok}${missing ? `, ${missing} not in the station's library` : ''}`);
    } catch (e) {
      setMsg(`Failed: ${(e as Error).message ?? e}`);
    } finally {
      setBusy(false);
      window.setTimeout(() => setMsg(undefined), 5000);
    }
  };

  return (
    <>
      {stations.map((cfg) => (
        <button key={cfg.id} className={`${className} wave`} disabled={busy} onClick={(e) => { e.stopPropagation(); run(cfg.id); }}
          title={`Add these to ${cfg.name}'s queue`}>
          {msg ?? `→ Queue on ${cfg.name}`}
        </button>
      ))}
    </>
  );
}

/**
 * Queue a Navidrome track onto SUB/WAVE's air. SubWave plays from the same Navidrome
 * library, so the Subsonic id is all it needs.
 */
export function QueueOnSubwave({ track }: { track: Track }) {
  const stations = useSubwaveAdmins();
  const kind = useSettings((s) => s.sources.find((x) => x.id === track.sourceId)?.kind);
  const [msg, setMsg] = useState<string>();
  if (!stations.length || kind !== 'navidrome' || track.kind !== 'track') return null;
  return (
    <>
      {stations.map((cfg) => (
        <button key={cfg.id} className="chip wave" title={`Play this on ${cfg.name} next`}
          onClick={async (e) => {
            e.stopPropagation();
            setMsg('…');
            try {
              const r = await (sourceFor(cfg) as SubWaveSource).queueTrack({ id: track.id, title: track.title, artist: track.artist, album: track.album });
              setMsg(r?.queuePosition != null ? `#${r.queuePosition}` : 'Queued');
            } catch (err) {
              setMsg('Failed');
              console.warn(err);
            }
            window.setTimeout(() => setMsg(undefined), 2500);
          }}>
          {msg ?? `→ ${cfg.name}`}
        </button>
      ))}
    </>
  );
}
