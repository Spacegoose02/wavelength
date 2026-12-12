import { askText } from '../lib/dialogs';
import { useEffect, useRef, useState } from 'react';
import { shareEach, sharedSummary, useCanShare, type ShareWhat } from '../lib/inbox';
import type { HubPerson, ShareKind } from '../sources/hub';
import { useFeature } from '../lib/features';
import { useIsKid } from '../lib/kids';
import { hubClient } from '../store/hub';
import { IconShare } from './Icons';

type Whats = ShareWhat | ShareWhat[];

/**
 * "Share" button: send a playlist, album, song, artist, station or favorites list to someone on the Hub
 * (or everyone). Hidden when not signed in to a Hub.
 *
 * `what` can be a list (Playlists → Select → Share): each goes as its own share, with the same note, and the
 * public-link items copy one link per line. When `what` is async (it has to fetch songs first), pass `kind`
 * so the menu knows whether to offer public links without calling it.
 */
export function ShareButton({ what, kind, label = 'Share', className = 'btn' }: {
  what: Whats | (() => Whats | Promise<Whats>);
  kind?: ShareKind;
  label?: string;
  className?: string;
}) {
  const can = useCanShare();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<HubPerson[]>();
  const [note, setNote] = useState('');
  const [flash, setFlash] = useState<string>();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    hubClient()?.people().then((r) => setPeople(r.people)).catch(() => setPeople([]));
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const publicShares = useFeature('publicShares');
  const kid = useIsKid();
  const publicOn = publicShares && !kid;
  if (!can) return null;

  const list = async (): Promise<ShareWhat[]> => {
    const w = typeof what === 'function' ? await what() : what;
    return Array.isArray(w) ? w : [w];
  };

  /** A link anyone can open in a browser (hub/src/publicLinks.ts), copied to the clipboard. Several: one per line. */
  const makePublic = async (days?: number) => {
    setOpen(false);
    setFlash('Making a link…');
    try {
      const ws = await list();
      const n = note.trim() || undefined;
      const lines: string[] = [];
      const r = await shareEach(ws, async (w) => {
        const { url } = await hubClient()!.makePublicLink({ ...w, note: n, days });
        lines.push(ws.length > 1 ? `${w.title}: ${url}` : url);
      }, (i) => ws.length > 1 && setFlash(`Making link ${i + 1} of ${ws.length}…`));
      if (!lines.length) throw new Error(r.failed[0] ?? 'nothing to share');
      setNote('');
      const text = lines.join('\n');
      const failed = r.failed.length ? `, ${r.failed.length} failed` : '';
      try {
        await navigator.clipboard.writeText(text);
        setFlash(lines.length > 1 ? `${lines.length} links copied${failed}` : 'Link copied');
      } catch {
        // no clipboard (an old WebView): show the link to copy by hand
        void askText(lines.length > 1 ? 'Your links' : 'Your link', { initial: text, ok: 'Done', cancel: 'Close' });
        setFlash(undefined);
      }
    } catch (e) {
      setFlash(`Failed: ${(e as Error).message ?? e}`);
    }
    window.setTimeout(() => setFlash(undefined), 2800);
  };
  const kindOf = (): ShareKind | undefined => {
    if (kind) return kind;
    const w = typeof what === 'function' ? what() : what;
    if (w instanceof Promise) return undefined;
    return Array.isArray(w) ? w[0]?.kind : w.kind;
  };

  const send = async (to: HubPerson | null) => {
    setOpen(false);
    setFlash('Sharing…');
    const who = to ? to.displayName : 'everyone';
    try {
      const ws = await list();
      const n = note.trim() || undefined;
      const r = await shareEach(ws, (w) => hubClient()!.share({ ...w, to: to?.id ?? null, note: n }),
        (i) => ws.length > 1 && setFlash(`Sharing ${i + 1} of ${ws.length}…`));
      if (r.sent) setNote('');
      if (ws.length === 1 && r.failed.length) throw new Error(r.failed[0]);
      setFlash(ws.length === 1 ? `Shared with ${who}` : sharedSummary(ws[0].kind, r, who));
    } catch (e) {
      setFlash(`Failed: ${(e as Error).message ?? e}`);
    }
    window.setTimeout(() => setFlash(undefined), 2800);
  };
  const k = open ? kindOf() : undefined;

  return (
    <div className={`menu-wrap ${open ? 'open' : ''}`} ref={ref} onDoubleClick={(e) => e.stopPropagation()}>
      <button className={className} onClick={(e) => { e.stopPropagation(); setOpen(!open); }} title="Share with someone on your Hub">
        <IconShare /> {flash ?? label}
      </button>
      {open && (
        <div className="menu" onClick={(e) => e.stopPropagation()}>
          <input placeholder="Add a note (optional)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          <button className="menu-item" onClick={() => send(null)}>Everyone</button>
          {people && people.length > 0 && <div className="menu-group">Just one person</div>}
          {people?.map((p) => (
            <button key={p.id} className="menu-item" onClick={() => send(p)}>
              {p.displayName} {p.kid && <small>kid</small>}
            </button>
          ))}
          {!people && <div className="menu-hint">Loading…</div>}
          {publicOn && k && ['playlist', 'album', 'track', 'artist'].includes(k) && <>
            <div className="menu-group">Anyone with the link</div>
            <button className="menu-item" onClick={() => makePublic(7)}>Copy a link for a week</button>
            <button className="menu-item" onClick={() => makePublic()}>Copy a link that lasts</button>
          </>}
        </div>
      )}
    </div>
  );
}
