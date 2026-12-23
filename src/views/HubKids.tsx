import { ask, askText, tell } from '../lib/dialogs';
import { useEffect, useState } from 'react';
import { recheckLibrary, runExplicitCheck, stopExplicitCheck, useExplicitCheck } from '../lib/explicitCheck';
import { flagVersionLabel, loadFlags, removeFlag, useFlags, useRatings } from '../lib/kids';
import { today } from '../lib/kidTime';
import type { KidRules } from '../sources/hub';
import { hubClient, useHub } from '../store/hub';
import { useUi } from '../store/ui';
import { errText } from './hubShared';

/** Kid rules (time limits, explicit songs), the kid-safe list and the library's explicit check. */

/**
 * Kid profiles: the grown-up PIN, and each kid's bedtime and daily listening limit. `family`: a family manager's
 * view (Settings → My family), which the Hub keeps to their family's kids and their family's own PIN.
 */
export function KidRulesSection({ family }: { family?: string } = {}) {
  const admin = useHub((s) => s.permissions.includes('users.manage'));
  const can = admin || !!family;
  const [data, setData] = useState<{ pinSet: boolean; kids: { userId: number; displayName: string; rules: KidRules; usedSeconds: number }[] }>();
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const c = hubClient();
  const load = () => c?.adminKids(today()).then(setData).catch((e) => setErr(errText(e)));
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `load` changes
  useEffect(() => {
    if (can) load();
  }, [can]);
  if (!can || !c) return null;

  const save = async (userId: number, rules: Partial<KidRules>) => {
    setErr('');
    try {
      await c.setKidRules(userId, rules);
      setMsg('Saved');
      window.setTimeout(() => setMsg(''), 1500);
      load();
    } catch (e) {
      setErr(errText(e));
    }
  };

  return (
    <section>
      <h2>{family ? `${family}'s kids` : 'Kid profiles'}</h2>
      <p className="muted small">
        Kids get a simpler menu and only kid-safe music. Music stops at bedtime and when today's time is up, on all their
        devices. The <b>grown-up PIN</b> unlocks 30 more minutes, and is needed to sign out of a kid profile.
      </p>
      {err && <div className="errors">{err}</div>}
      <div className="source-row">
        <div className="track-main">
          <div className="track-title">Grown-up PIN{family ? ` for ${family}` : ''}</div>
          <div className="track-sub">{data?.pinSet ? 'Set' : 'Not set: kids can\'t be unlocked or signed out until you set one'}</div>
        </div>
        <button className="btn small" onClick={async () => {
          const pin = (await askText('New grown-up PIN (4 to 8 digits):', { password: true, ok: 'Set PIN' }));
          if (!pin) return;
          try {
            await c.setKidPin(pin.trim());
            load();
          } catch (e) {
            setErr(errText(e));
          }
        }}>{data?.pinSet ? 'Change' : 'Set PIN'}</button>
        {data?.pinSet && <button className="btn small ghost" onClick={() => void ask('Remove the grown-up PIN?').then((ok) => { if (ok) void (c.setKidPin(null).then(load).catch((e) => setErr(errText(e)))); })}>Remove</button>}
      </div>
      {data && !data.kids.length && <p className="muted">No kid profiles yet. Add someone with the <b>Kid</b> role{family ? ' above' : ' below'}.</p>}
      {data?.kids.map((k) => (
        <form key={k.userId} className="source-row kid-rules" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const minutes = Number(f.get('minutes'));
          save(k.userId, {
            bedtimeFrom: String(f.get('from') || '') || null,
            bedtimeTo: String(f.get('to') || '') || null,
            dailyMinutes: minutes > 0 ? minutes : null,
          });
        }}>
          <div className="track-main">
            <div className="track-title">{k.displayName}</div>
            <div className="track-sub">{Math.round(k.usedSeconds / 60)} min today{k.rules.dailyMinutes ? ` of ${k.rules.dailyMinutes}` : ''}</div>
          </div>
          <label className="small">Bedtime <input type="time" name="from" defaultValue={k.rules.bedtimeFrom ?? ''} /></label>
          <label className="small">until <input type="time" name="to" defaultValue={k.rules.bedtimeTo ?? ''} /></label>
          <label className="small">Minutes a day <input type="number" name="minutes" min={0} max={1440} placeholder="no limit" defaultValue={k.rules.dailyMinutes ?? ''} style={{ width: 90 }} /></label>
          <button className="btn small">{msg || 'Save'}</button>
        </form>
      ))}
    </section>
  );
}

/** Kid-safe flags: what admins hid from kids, or let through although it's explicit. */
export function KidSafeList() {
  const can = useHub((s) => s.permissions.includes('library.edit'));
  const flags = useFlags((s) => s.flags);
  useEffect(() => {
    if (can) loadFlags();
  }, [can]);
  if (!can) return null;
  const KIND = { track: 'Song', album: 'Album', artist: 'Artist' } as const;
  return (
    <section>
      <h2>Kid-safe music</h2>
      <p className="muted small">
        Kid profiles never see music marked explicit (from your files' tags or Deezer), or anything listed here as
        <b> Hidden</b>. <b>OK for kids</b> lets something explicit through. Use the <b>Kids</b> button on any song,
        album or artist to add to this list. A song or album is marked for the version you were looking at: the
        clean version and the explicit one are separate.
      </p>
      <LibraryCheck />
      {!flags.length && <p className="muted">Nothing flagged yet.</p>}
      {flags.map((f) => (
        <div key={f.id} className="source-row">
          <div className="track-main">
            <div className="track-title">{f.title || f.artist}</div>
            <div className="track-sub">{KIND[f.kind]}{f.title ? ` · ${f.artist}` : ''}{flagVersionLabel(f) ? ` · ${flagVersionLabel(f)}` : ''}{f.setBy ? ` · by ${f.setBy}` : ''}</div>
          </div>
          <span className={`small ${f.verdict === 'block' ? 'kid-blocked' : 'ok'}`}>{f.verdict === 'block' ? 'Hidden from kids' : 'OK for kids'}</span>
          <button className="btn small ghost" onClick={() => removeFlag(f.id).catch((e) => void tell(errText(e)))}>Remove</button>
        </div>
      ))}
    </section>
  );
}

/**
 * Library check: look every album up on Deezer and keep on the Hub which albums and songs are explicit (for
 * files without the tag, and Plex). The files aren't changed.
 */
function LibraryCheck() {
  const check = useExplicitCheck();
  const ratings = useRatings((s) => s.ratings);
  const albums = ratings.filter((r) => r.kind === 'album');
  const explicit = albums.filter((r) => r.rating === 'explicit');
  const withClean = explicit.filter((r) => r.cleanLink).length;
  const unknown = albums.filter((r) => r.rating === 'unknown').length;
  const go = (f: () => Promise<void>) => f().catch((e) => useExplicitCheck.setState({ error: errText(e) }));
  return (
    <div className="editor">
      <h3>Library check</h3>
      <p className="muted small">
        Looks each album up on Deezer to find which albums and songs are explicit, and whether Deezer has a clean
        version. Your files aren't changed. Albums already checked are skipped, so you can stop and carry on later.
      </p>
      {albums.length > 0 && (
        <p className="small">
          Checked {albums.length} album{albums.length === 1 ? '' : 's'}: {explicit.length} explicit
          {withClean ? ` (${withClean} with a clean version on Deezer)` : ''}{unknown ? `, ${unknown} not found on Deezer` : ''}.
        </p>
      )}
      {withClean > 0 && (
        <p className="small">
          <button className="link small" onClick={() => useUi.getState().go({ view: 'inbox', tab: 'clean' })}>See the clean versions →</button>{' '}
          <span className="muted">Preview and download them from Inbox → Clean versions.</span>
        </p>
      )}
      {check.running && (
        <>
          <div className="progress"><i style={{ width: `${check.total ? Math.round((check.done / check.total) * 100) : 0}%` }} /></div>
          <p className="small">Checking {check.done} of {check.total} · {check.explicit} explicit so far</p>
        </>
      )}
      {!check.running && check.total > 0 && check.done < check.total && !check.error && <p className="small">Stopped after {check.done} of {check.total}.</p>}
      {check.error && <div className="errors">{check.error}</div>}
      <div className="row">
        {check.running
          ? <button className="btn" onClick={stopExplicitCheck}>Stop</button>
          : <button className="btn primary" onClick={() => go(runExplicitCheck)}>{albums.length ? 'Check new albums' : 'Check my library'}</button>}
        {!check.running && albums.length > 0 && (
          <button className="btn ghost" onClick={() => void ask('Forget the results and check every album again?').then((ok) => { if (ok) void (go(recheckLibrary)); })}>Check everything again</button>
        )}
      </div>
    </div>
  );
}
