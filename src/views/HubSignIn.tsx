import { Qr } from '../components/Qr';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { isTauri } from '../lib/http';
import {
  HubClient, HubError, isPick, type HubPickResponse, type HubSession, type HubHealth, type HubPairing,
} from '../sources/hub';
import { sameFamily, thisDevice, useHub } from '../store/hub';
import { useWebHub, wantsWebSso } from '../lib/webHub';
import { FamilyPicker } from '../components/FamilyPicker';
import { findHub, HubNotFound } from '../lib/hubAddress';
import { phoneLink, scanForHubs, shortAddress, type FoundHub } from '../lib/hubScan';
import { isTV } from '../lib/tvNav';
import { errText } from './hubShared';

/** Signing in to a Wavelength Hub: finding it, pairing with a code, passwords and single sign-on. See docs/HUB.md. */

/**
 * Shows a pairing code and waits for it to be approved in a browser. With `sso`, the link goes straight to the
 * single sign-on page (tinyauth signs you in there), so nobody types the code. A family sign-in approves with
 * its profile picker (`onPick`). A code that runs out is swapped for a new one, so a TV left on this screen still
 * has a working code when someone gets to it.
 */
function Pairing({ client, onDone, take, sso, onPick }: { client: HubClient; onDone(): void; take?: (s: HubSession) => void; sso?: string; onPick(p: HubPickResponse['pick']): void }) {
  const signedIn = useHub((s) => s.signedIn);
  const takeRef = useRef(take);
  takeRef.current = take;
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  // kept in a ref: the parent hands a new onDone every render, and a new one mustn't start a new code
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const [p, setP] = useState<HubPairing>();
  const [err, setErr] = useState('');
  /** Bumped when a code expires, for a fresh one. */
  const [round, setRound] = useState(0);
  const alive = useRef(true);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` listed so it runs again when they change
  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        const pairing = await client.startPairing(thisDevice());
        if (!alive.current) return;
        setP(pairing);
        const poll = async () => {
          try {
            const s = await client.pollPairing(pairing.deviceCode);
            if (!alive.current) return;
            if (s && isPick(s)) pickRef.current(s.pick);
            else if (s) {
              (takeRef.current ?? signedIn)(s);
              doneRef.current();
            } else timer = setTimeout(poll, pairing.interval * 1000);
          } catch (e) {
            if (!alive.current) return;
            if (e instanceof HubError && e.status === 410) setRound((r) => r + 1);
            else if (e instanceof HubError) setErr(e.message);
            else timer = setTimeout(poll, pairing.interval * 2000); // offline for a moment: keep waiting
          }
        };
        timer = setTimeout(poll, pairing.interval * 1000);
      } catch (e) {
        setErr(errText(e));
      }
    })();
    return () => {
      alive.current = false;
      clearTimeout(timer);
    };
  }, [client, signedIn, round]);

  if (err) return <div className="errors">{err}</div>;
  if (!p) return <p className="muted">Getting a code…</p>;
  if (sso) {
    const link = `${client.url}/auth/sso/link?code=${encodeURIComponent(p.userCode)}`;
    return (
      <div className="hub-pair">
        <Qr text={link} />
        <div>
          <p>Open the {sso} sign-in in your browser, sign in there and allow this device. Or scan the code with your phone.</p>
          {!isTV && <a className="btn primary" href={link} target="_blank" rel="noreferrer">Open {sso} sign-in</a>}
          <p className="muted small">The code on the page is <b>{p.userCode}</b>. It works for {Math.round(p.expiresIn / 60)} minutes.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="hub-pair">
      <Qr text={phoneLink(p.verificationUrlComplete, client.url)} />
      <div>
        <p>Scan the code with your phone, or open <b>{phoneLink(p.verificationUrl, client.url)}</b> in any browser and enter:</p>
        <div className="hub-code">{p.userCode}</div>
        <p className="muted small">Sign in there with single sign-on or your Hub password, then allow this device. The code works for {Math.round(p.expiresIn / 60)} minutes.</p>
      </div>
    </div>
  );
}

/**
 * Signing in; with `adding`, a second person on this device (ProfileSwitcher) and `onCancel` to go back. `firstRun`:
 * the welcome screen (components/FirstRun.tsx), which words it for someone who has never heard of a Hub.
 */
export function SignedOut({ adding, onCancel, firstRun }: { adding?: boolean; onCancel?: () => void; firstRun?: boolean } = {}) {
  const { url, setUrl, signedIn: first, addProfile } = useHub();
  const [err, setErr] = useState('');
  const me = useHub((s) => s.user);
  // someone added to this device has to be in the same family: switching never crosses families
  const signedIn = adding ? (s: HubSession) => {
    if (!sameFamily(me, s.user)) {
      void new HubClient(url, s.token).logout().catch(() => undefined);
      setErr(`${s.user.displayName} is in another family, so they can't be added to this device's profiles.`);
      return;
    }
    addProfile(s);
    onCancel?.();
  } : first;
  const [draft, setDraft] = useState(url);
  const [health, setHealth] = useState<HubHealth>();
  const [mode, setMode] = useState<'code' | 'sso' | 'password' | 'invite' | null>(null);
  /** "Other ways to sign in" is open. */
  const [more, setMore] = useState(false);
  const [finding, setFinding] = useState(false);
  /** Hubs this device found on the network (lib/hubScan.ts): undefined while it's still looking. */
  const [found, setFound] = useState<FoundHub[]>();
  /** A family sign-in answered: pick a profile (components/FamilyPicker.tsx). */
  const [pick, setPick] = useState<HubPickResponse['pick']>();
  const family = useHub((s) => s.family);
  const webOrigin = useWebHub((s) => s.origin);
  const onPick = (p: HubPickResponse['pick']) => {
    if (adding) setErr('That\'s a family sign-in. To add someone to this device, use their own sign-in.');
    else setPick(p);
  };
  const [form, setForm] = useState({ username: '', password: '', displayName: '' });
  const [invite, setInvite] = useState('');
  /** The Hub asked for a two-step code after the password. */
  const [needOtp, setNeedOtp] = useState(false);
  const [otp, setOtp] = useState('');
  const client = useMemo(() => new HubClient(url), [url]);

  const connect = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr('');
    setHealth(undefined);
    setMode(null);
    setMore(false);
    // an invite link pasted as the address: connect to its Hub and fill the invite in
    const inv = /^(.*?)\/invite\/([\w-]+)/.exec(draft.trim());
    setFinding(true);
    try {
      // typed the way people type it: no http://, no port, a link to one of the Hub's pages (lib/hubAddress.ts)
      const found = await findHub(inv ? inv[1] : draft);
      setUrl(found.url);
      setDraft(found.url);
      if (inv) {
        setInvite(inv[2]);
        setMode('invite');
      }
      setHealth(found.health);
    } catch (e) {
      setErr(e instanceof HubNotFound ? e.message : `Couldn't reach a Hub there: ${errText(e)}`);
    } finally {
      setFinding(false);
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `connect`, `look`, `url` change
  useEffect(() => {
    if (url) connect();
    else void look();
  }, []);

  const use = (h: FoundHub) => {
    setErr('');
    setMode(null);
    setMore(false);
    setUrl(h.url);
    setDraft(h.url);
    setHealth(h.health);
  };
  /** Looks for a Hub on the home network, so nobody has to type its address (with a TV remote, least of all). */
  const typed = useRef(false);
  const look = async () => {
    if (!isTauri) return setFound([]);
    setFound(undefined);
    const list = await scanForHubs();
    setFound(list);
    // only one Hub in the house and nothing typed yet: that's the one
    if (list.length === 1 && !typed.current && !useHub.getState().url) use(list[0]);
  };
  const signinRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // on a TV the code sits below the address box, often past the bottom of the screen: bring it up
    if (isTV && health && !health.setupNeeded) signinRef.current?.scrollIntoView({ block: 'center' });
  }, [health]);
  const foundRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // on a TV, land on the first Hub found so one press of OK picks it
    if (isTV && found?.length && !health) foundRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, [found, health]);

  /** In a browser on the Hub's own page: single sign-on straight from the proxy, or through tinyauth's login. */
  const onHubPage = !isTauri && !!webOrigin && webOrigin === url;
  const webSso = async (quiet: boolean) => {
    try {
      const r = await client.ssoSession(thisDevice());
      if (isPick(r)) onPick(r.pick);
      else signedIn(r);
    } catch (e) {
      if (e instanceof HubError && e.data.notLinked) setErr(e.message);
      // not through tinyauth yet: a visit to /auth/sso/web goes by its login and comes back signed in
      else if (!quiet) location.assign(`${url}/auth/sso/web`);
    }
  };
  const autoTried = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `adding`, `webSso` change
  useEffect(() => {
    if (!onHubPage || !health?.sso || adding || autoTried.current || !wantsWebSso()) return;
    autoTried.current = true;
    void webSso(true);
  }, [health, onHubPage]);

  if (!adding && (pick || (family && url && !health?.setupNeeded))) {
    return (
      <section>
        <h2>Wavelength Hub</h2>
        <FamilyPicker client={client} pick={pick} onCancel={() => setPick(undefined)} />
      </section>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      const r = health?.setupNeeded ? await client.setup({ ...form, ...thisDevice() })
        : mode === 'invite' ? await client.acceptInvite({ ...form, code: invite.trim(), ...thisDevice() })
        : await client.login({ ...form, ...(otp.trim() && { otp: otp.trim() }), ...thisDevice() });
      if (isPick(r)) onPick(r.pick);
      else signedIn(r);
    } catch (e) {
      if (e instanceof HubError && e.twoFactor) setNeedOtp(true);
      setErr(errText(e));
    }
  };

  // one way to sign in up front (single sign-on when it's on, otherwise a password); the rest under "Other ways".
  // On a TV it's the code: scanned with a phone, where signing in (single sign-on or a password) is easy, instead of
  // typing a password letter by letter with the remote.
  const primary = isTV ? 'code' : health?.sso ? 'sso' : 'password';
  const shown = mode ?? (primary === 'sso' ? null : primary);
  // single sign-on, when it's on, keeps its own big button above, so it's never one of the others
  const others = (['code', 'password', 'invite'] as const).filter((m) => m !== shown);
  const otherLabel = { code: 'Sign in with a code', password: 'Sign in with a password', invite: 'I have an invite' };
  const ssoLabel = `Sign in with ${health?.ssoName || 'single sign-on'}`;
  const startSso = () => (onHubPage ? void webSso(false) : setMode('sso'));

  return (
    <section>
      <h2>{adding ? 'Add someone to this device' : firstRun ? 'Connect to your server' : 'Wavelength Hub'}</h2>
      {adding && <button className="btn small ghost" onClick={onCancel}>← Back</button>}
      {firstRun ? (
        <p className="muted small">
          Type the address of your Wavelength Hub: the one you open Wavelength at in a browser, like <b>192.168.1.10:7780</b> or{' '}
          <b>music.example.com</b>. Your music, podcasts and settings come with it.
        </p>
      ) : (
        <p className="muted small">
          A Hub gives everyone in the house their own profile: their own settings on every device, and admin-only controls that
          really are admin-only. It's optional; without one Wavelength works as before. Downloaded music always plays, signed in or not.
        </p>
      )}
      <form className="editor" onSubmit={connect}>
        <div className="editor-grid">
          <label className="span2">{firstRun ? 'Server address' : 'Hub address'}
            <input value={draft} onChange={(e) => { typed.current = true; setDraft(e.target.value); }} placeholder="192.168.1.10:7780 or music.example.com" required autoFocus={firstRun && !isTV} autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" />
          </label>
        </div>
        <div className="row gap">
          <button className={`btn ${health ? '' : 'primary'}`} disabled={finding}>{finding ? 'Looking…' : 'Connect'}</button>
          {health && <span className="ok">✓ Wavelength Hub {health.version}</span>}
        </div>
      </form>
      {!health && isTauri && (
        <div className="hub-found" ref={foundRef}>
          {found === undefined ? (
            <p className="muted small">Looking for a Hub on your network…</p>
          ) : found.length ? (
            <>
              <p className="muted small">Found on your network:</p>
              <div className="row gap wrap">
                {found.map((h) => (
                  <button key={h.url} className="btn primary" onClick={() => use(h)}>
                    {shortAddress(h.url)}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="muted small">
              No Hub found on this network. Type its address above, or{' '}
              <button type="button" className="link" onClick={() => void look()}>look again</button>.
            </p>
          )}
        </div>
      )}
      {err && <div className="errors">{err}</div>}

      {health?.setupNeeded && (
        <form className="editor" onSubmit={submit}>
          <h3>Set up this Hub</h3>
          <p className="muted small">It has no accounts yet. Create the first admin account (you).</p>
          <div className="editor-grid">
            <label>Username<input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required /></label>
            <label>Display name<input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></label>
            <label className="span2">Password (at least 10 characters)<input type="password" minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required autoComplete="new-password" /></label>
          </div>
          <div className="row gap"><button className="btn primary">Create admin and sign in</button></div>
        </form>
      )}

      {health && !health.setupNeeded && (
        <div className="editor" ref={signinRef}>
          {primary === 'sso' && mode !== 'sso' && (
            <div className="row gap"><button className="btn primary" onClick={startSso}>{ssoLabel}</button></div>
          )}
          {shown === 'code' && <Pairing client={client} onDone={() => setMode(null)} take={adding ? signedIn : undefined} onPick={onPick} />}
          {shown === 'sso' && <Pairing client={client} onDone={() => setMode(null)} take={adding ? signedIn : undefined} onPick={onPick} sso={health.ssoName || 'single sign-on'} />}
          {shown === 'password' && (
            <form onSubmit={submit}>
              <div className="editor-grid">
                <label>Username<input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required autoComplete="username" /></label>
                <label>Password<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required autoComplete="current-password" /></label>
                {needOtp && <label className="span2">Code from your authenticator app (or a recovery code)<input value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" autoComplete="one-time-code" autoFocus required /></label>}
              </div>
              <div className="row gap" style={{ marginTop: 12 }}><button className="btn primary">Sign in</button></div>
            </form>
          )}
          {shown === 'invite' && (
            <form onSubmit={submit}>
              <p className="muted small">Paste the invite link you were sent, then pick your username and password.</p>
              <div className="editor-grid">
                <label className="span2">Invite link<input value={invite} onChange={(e) => setInvite(e.target.value)} required placeholder={`${url}/invite/…`} /></label>
                <label>Your name<input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></label>
                <label>Username<input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required autoComplete="username" /></label>
                <label className="span2">Password (at least 10 characters)<input type="password" minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required autoComplete="new-password" /></label>
              </div>
              <div className="row gap" style={{ marginTop: 12 }}><button className="btn primary">Make my account</button></div>
            </form>
          )}
          <div className="row gap wrap signin-others">
            {!more ? (
              <button className="btn small ghost" onClick={() => setMore(true)}>Other ways to sign in</button>
            ) : (
              others.map((m) => (
                <button key={m} className={`btn small ${mode === m ? 'primary' : ''}`} onClick={() => setMode(m)}>{otherLabel[m]}</button>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
