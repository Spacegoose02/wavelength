import { useState } from 'react';
import type { HubRatingOverride } from '../sources/hub';
import { explicitOfAlbum, explicitOfTrack, loadFlags, overrideOf, useRatings } from '../lib/kids';
import { hubClient, useHub } from '../store/hub';

/**
 * Explicit or clean by hand (docs/USERS-AND-ADMIN.md §6.5, "Setting explicit or clean by hand"). The file's tag and
 * the library check get it wrong sometimes: a mixtape Deezer never rated, a song whose file says clean. An admin can
 * set an album or a song to Explicit or Clean, kept on the Hub (PUT /api/admin/rating-overrides) and used on every
 * device: for the E / C badge, the Explicit / Clean switch and the kid-profile filter. "Automatic" takes it off.
 *
 * An override is matched by artist, album and (for a song) title, with the album's version: the explicit album and
 * its "(Clean)" copy each have their own. A song's own override wins over its album's, and an album set to clean
 * doesn't clear a song whose file is tagged explicit (set that song by hand if the tag is wrong).
 */

export type Choice = HubRatingOverride['rating'] | '';
type Target = { kind: 'album' | 'track'; artist: string; album: string; title?: string };

/** Whether this person can set explicit or clean: an admin with `library.edit`, signed in to a Hub. */
export const useCanSetExplicit = () => useHub((s) => !!s.token && s.permissions.includes('library.edit'));

/** Save one override on the Hub ('' = automatic) and refresh this device's copy. */
export async function setExplicit(t: Target, rating: Choice) {
  const c = hubClient();
  if (!c) throw new Error('Sign in to your Hub first');
  await c.setRatingOverride({ ...t, rating });
  // show it right away, then take the Hub's list
  useRatings.setState((s) => {
    const same = (o: HubRatingOverride) => o.kind === t.kind && o.artist === t.artist && o.album === t.album && o.title === (t.title ?? '');
    const rest = (s.overrides ?? []).filter((o) => !same(o));
    return { overrides: rating ? [...rest, { kind: t.kind, artist: t.artist, album: t.album, title: t.title ?? '', rating, setBy: null, setAt: Date.now() }] : rest };
  });
  await loadFlags();
}

const LABEL = { explicit: 'Explicit', clean: 'Clean' } as const;
const autoLabel = (r?: 'explicit' | 'clean') => (r ? `Automatic (${LABEL[r].toLowerCase()})` : 'Automatic (not known)');

/**
 * Three chips, Automatic / Explicit / Clean, saved on the Hub as soon as one is picked. For Edit album and Edit song;
 * `explicit` is the item's own tag from its server, so "Automatic" can say what it would be.
 */
export function ExplicitPicker({ kind, artist, album, title, explicit }: Target & { explicit?: 'explicit' | 'clean' }) {
  useRatings((s) => s.overrides);
  useRatings((s) => s.ratings);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>();
  const current: Choice = overrideOf(artist, album, kind === 'track' ? title : '') ?? '';
  const auto = kind === 'track'
    ? explicitOfTrack({ artist, album, title: title ?? '', explicit }, false)
    : explicitOfAlbum({ artist, title: album, explicit }, false);
  const pick = async (r: Choice) => {
    if (r === current) return;
    setBusy(true);
    setMsg('Saving…');
    try {
      await setExplicit({ kind, artist, album, title }, r);
      setMsg(r ? `Saved: ${LABEL[r].toLowerCase()} on every device` : 'Saved: back to automatic');
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="span2 edit-field explicit-picker">
      <span className="edit-field-label">Explicit or clean</span>
      <div className="chips inline" role="radiogroup" aria-label="Explicit or clean">
        {(['', 'explicit', 'clean'] as const).map((r) => (
          <button key={r || 'auto'} type="button" role="radio" aria-checked={current === r} className={`chip ${current === r ? 'on' : ''}`} disabled={busy} onClick={() => void pick(r)}>
            {r ? LABEL[r] : autoLabel(auto)}
          </button>
        ))}
      </div>
      <span className="muted small">
        {msg ?? (
          <>
            Shows as the E or C badge, and kid profiles never get explicit music. Automatic goes by the file's tag and the
            library check{kind === 'album' ? '; Explicit or Clean here covers every song on the album unless a song is set on its own' : ''}.
            Saved on your Hub right away, nothing is written to the files.
          </>
        )}
      </span>
    </div>
  );
}

/** Song menu items for admins: mark the song explicit or clean, or back to automatic. */
export function ExplicitMenuItems({ artist, album, title, explicit, onDone, onMsg }: { artist: string; album: string; title: string; explicit?: 'explicit' | 'clean'; onDone(): void; onMsg(m: string): void }) {
  useRatings((s) => s.overrides);
  const current = overrideOf(artist, album, title);
  const shown = explicitOfTrack({ artist, album, title, explicit });
  const run = (r: Choice) => async () => {
    onMsg('Saving…');
    try {
      await setExplicit({ kind: 'track', artist, album, title }, r);
      onDone();
    } catch (e) {
      onMsg(String((e as Error).message ?? e));
    }
  };
  if (!album) return null;
  return (
    <>
      {shown !== 'explicit' && <button type="button" className="menu-item" title="For everyone on your Hub: an E badge, and kid profiles won't get it" onClick={() => void run('explicit')()}>Mark as explicit</button>}
      {shown !== 'clean' && <button type="button" className="menu-item" title="For everyone on your Hub: a C badge, and kid profiles can play it" onClick={() => void run('clean')()}>Mark as clean</button>}
      {current && <button type="button" className="menu-item" title="Let the file's tag and the library check decide again" onClick={() => void run('')()}>Explicit or clean: automatic</button>}
    </>
  );
}
