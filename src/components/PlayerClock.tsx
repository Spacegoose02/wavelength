import { useShallow } from 'zustand/react/shallow';
import { usePlayer, type PlayerState } from '../store/player';
import { fmtTime } from './common';

/**
 * The player store without `position`. Position changes about four times a second while a song plays
 * (store/player.ts, timeupdate), so a component that reads the whole store re-renders that often, and
 * so does everything inside it (in Now Playing that's the critter's whole SVG, the lyrics and every
 * button). Read this instead, and show the time with the small components below, which are the only
 * parts that need to follow the clock.
 */
export function usePlayerControls(): Omit<PlayerState, 'position'> {
  return usePlayer(useShallow(({ position: _position, ...rest }: PlayerState) => rest));
}

/** Time into the song, m:ss. */
export function Elapsed() {
  const position = usePlayer((s) => s.position);
  return <>{fmtTime(position)}</>;
}

interface SeekProps {
  className?: string;
  /** live radio: the bar sits full and can't be dragged */
  live?: boolean;
  disabled?: boolean;
  /** show the time left (-m:ss) instead of the song's length on the right */
  remaining?: boolean;
}

/** The seek bar with the time on each side. */
export function Seek({ className = 'seek', live = false, disabled = false, remaining = false }: SeekProps) {
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const seek = usePlayer((s) => s.seek);
  if (live) return <LiveSeek className={className} disabled={disabled} />;
  return (
    <div className={className}>
      <span>{fmtTime(position)}</span>
      <input type="range" min={0} max={duration || 1} step={0.5} value={position} disabled={disabled}
        aria-label="Seek" aria-valuetext={`${fmtTime(position)} of ${fmtTime(duration)}`}
        onChange={(e) => seek(Number(e.target.value))}
        style={{ ['--pct' as string]: `${(position / (duration || 1)) * 100}%` }} />
      <span>{remaining ? `-${fmtTime(Math.max(0, duration - position))}` : fmtTime(duration)}</span>
    </div>
  );
}

/**
 * Live radio's bar: the station's rewind buffer (store/player.ts `live`), from the oldest audio kept on the left to
 * what the station is playing now on the right. A station playing as a plain stream has none: the bar sits full.
 */
function LiveSeek({ className, disabled }: { className: string; disabled: boolean }) {
  const live = usePlayer((s) => s.live);
  const position = usePlayer((s) => s.position);
  const skipBy = usePlayer((s) => s.skipBy);
  const span = live ? live.back + live.behind : 0;
  const at = live ? live.back : 1;
  return (
    <div className={className}>
      <span>{fmtTime(position)}</span>
      <input type="range" min={0} max={span || 1} step={1} value={span ? at : 1} disabled={!span || disabled}
        aria-label="Seek" aria-valuetext={live?.behind ? `${fmtTime(live.behind)} behind live` : 'Live'}
        onChange={(e) => skipBy(Number(e.target.value) - at)}
        style={{ ['--pct' as string]: `${span ? (at / span) * 100 : 100}%` }} />
      <LiveBadge />
    </div>
  );
}

/** Less than this behind a station still counts as live (the buffer runs a second or two behind anyway). */
const BEHIND_S = 3;

/** LIVE, or once you've rewound or paused a station, how far behind it you are, as a button back to live. */
export function LiveBadge({ lcd = false }: { lcd?: boolean }) {
  const behind = usePlayer((s) => s.live?.behind ?? 0);
  const goLive = usePlayer((s) => s.goLive);
  if (behind < BEHIND_S) return <span>LIVE</span>;
  return (
    <button type="button" className="go-live" onClick={(e) => { e.stopPropagation(); goLive(); }}
      title={`${fmtTime(behind)} behind the station. Back to live`} aria-label={`${fmtTime(behind)} behind. Go live`}>
      {lcd ? `-${fmtTime(behind)}` : 'GO LIVE'}
    </button>
  );
}

/** The thin progress line on the phone's mini player. */
export function MiniProgress({ live = false }: { live?: boolean }) {
  const pct = usePlayer((s) => (live ? 100 : (s.position / (s.duration || 1)) * 100));
  return <div className="mini-progress"><i style={{ width: `${pct}%` }} /></div>;
}
