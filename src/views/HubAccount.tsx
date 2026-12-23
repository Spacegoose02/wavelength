import { ask, copyText } from '../lib/dialogs';
import { Qr } from '../components/Qr';
import { useEffect, useState } from 'react';
import { syncNow } from '../lib/hubSync';
import { isTauri } from '../lib/http';
import { notifyAllowed, notifySupported } from '../lib/notify';
import { isAndroid } from '../lib/platform';
import { ProfileSwitcher } from '../components/ProfileSwitcher';
import { SwitchPinSetting } from '../components/WhosListening';
import {
  HubError, type HubPush, type HubPublicLink, type HubAppLogin, type HubDevice, type HubScrobbleAccount,
} from '../sources/hub';
import { hubClient, useHub } from '../store/hub';
import { useFeature } from '../lib/features';
import { useSettings } from '../store/settings';
import { SignedOut } from './HubSignIn';
import { ROLE_LABELS, errText, when } from './hubShared';

/**
 * Settings → Account while signed in to a Hub: devices, sharing, notifications, scrobbling, two-step sign-in, app
 * logins and public links.
 */

/** Whether this device shows up under Devices on the person's others (lib/remote.ts). */
function RemoteSetting() {
  const on = useSettings((s) => s.remoteControl);
  return (
    <div className="editor">
      <h3>Devices</h3>
      <p className="muted small">
        The Devices button by the volume shows your other devices that are open: see what they're playing, control them, or move
        playback between them ("Continue there", "Play here"). Only your own devices can see each other.
      </p>
      <label className="check">
        <span className="switch"><input type="checkbox" checked={on} onChange={(e) => useSettings.getState().setRemoteControl(e.target.checked)} /><span /></span>
        Let my other devices see and control this one
      </label>
      <ShareListeningSetting />
    </div>
  );
}

/** House activity (lib/houseActivity.ts): the sidebar's "Listening now" for the others. */
function ShareListeningSetting() {
  const v = useSettings((s) => s.shareListening);
  const kid = useHub((s) => s.user?.role === 'kid');
  const on = v ?? !kid;
  return (
    <>
      <label className="check">
        <span className="switch"><input type="checkbox" checked={on} onChange={(e) => useSettings.getState().setShareListening(e.target.checked)} /><span /></span>
        Show the house what I'm playing
      </label>
      <p className="muted small">
        {kid
          ? 'Your grown-ups see the song you\'re playing under “Listening now” in their sidebar. Nobody else does.'
          : 'People in the house see the song you\'re playing under “Listening now” in their sidebar (the song\'s name, never what you played before).'}
      </p>
    </>
  );
}

/** Home Assistant (docs/HOME-ASSISTANT.md): a token of its own, shown once, revoked from the devices list. */
function HomeAssistantSetting() {
  const [made, setMade] = useState<{ token: string; url: string }>();
  const [err, setErr] = useState('');
  const connect = async () => {
    setErr('');
    try {
      setMade(await hubClient()!.connectHomeAssistant());
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <div className="editor">
      <h3>Home Assistant</h3>
      <p className="muted small">
        Show what your devices are playing in Home Assistant and control them from it: pause the music when the doorbell rings, turn it down at
        bedtime, or put play/pause on a dashboard. Make a token, then paste it into Home Assistant (the guide in docs/HOME-ASSISTANT.md has the
        setup to copy). Remove it any time under your devices, where it shows as "Home Assistant".
      </p>
      {made ? (
        <>
          <p className="small">Hub address: <code>{made.url}</code></p>
          <p className="small">Token (shown only now):</p>
          <code className="ha-token">{made.token}</code>
          <div className="row gap">
            <button type="button" className="btn small" onClick={() => void copyText(made.token, 'Token copied')}>Copy token</button>
          </div>
        </>
      ) : (
        <button type="button" className="btn small" onClick={() => void connect()}>Make a Home Assistant token</button>
      )}
      {err && <div className="errors">{err}</div>}
    </div>
  );
}

/**
 * AI assistants (hub/src/routes/mcp.ts): a token of their own for the Hub's MCP server, shown once, removed from the
 * devices list.
 */
function AssistantSetting() {
  const [made, setMade] = useState<{ token: string; url: string }>();
  const [name, setName] = useState('Claude');
  const [err, setErr] = useState('');
  const connect = async () => {
    setErr('');
    try {
      setMade(await hubClient()!.connectAssistant(name.trim() || 'AI assistant'));
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <div className="editor">
      <h3>AI assistants</h3>
      <p className="muted small">
        Let Claude (or another assistant that speaks MCP) search your library, play songs, albums and playlists on your devices, and look at
        what you listen to, as you. Make a token and add the Hub to the assistant as a connector (the setup is in docs/HUB.md, "MCP server").
        Remove it any time under your devices, where it shows by the name you give it.
      </p>
      {made ? (
        <>
          <p className="small">Server address: <code>{made.url}</code></p>
          <p className="small">Token (shown only now; send it as <code>Authorization: Bearer …</code>):</p>
          <code className="ha-token">{made.token}</code>
          <div className="row gap">
            <button type="button" className="btn small" onClick={() => void copyText(made.token, 'Token copied')}>Copy token</button>
            <button type="button" className="btn small" onClick={() => void copyText(made.url, 'Address copied')}>Copy address</button>
          </div>
        </>
      ) : (
        <div className="row gap">
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Assistant name" maxLength={60} />
          <button type="button" className="btn small" onClick={() => void connect()}>Make an assistant token</button>
        </div>
      )}
      {err && <div className="errors">{err}</div>}
    </div>
  );
}

/** System notifications for Inbox news (lib/notify.ts). */
function NotifySetting() {
  const on = useSettings((s) => s.notifications);
  const approver = useHub((s) => s.permissions.includes('requests.approve'));
  const [msg, setMsg] = useState('');
  if (!notifySupported()) return null;
  const toggle = async (v: boolean) => {
    setMsg('');
    useSettings.getState().setNotifications(v);
    if (v && !(await notifyAllowed(true).catch(() => false))) {
      setMsg(isTauri ? 'Notifications are turned off for Wavelength in your system settings.' : 'Your browser blocks notifications from this page. Allow them in the site settings.');
    }
  };
  return (
    <div className="editor">
      <h3>Notifications</h3>
      <p className="muted small">
        When Wavelength isn't in front: a request that's ready or was turned down, something shared with you
        {approver ? ', and new requests waiting for you' : ''}.
        {isTauri && isAndroid ? ' On Android they come while the app is open or playing in the background.' : ''}
      </p>
      <label className="check">
        <span className="switch"><input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} /><span /></span>
        Notify me on this device
      </label>
      {msg && <p className="small">{msg}</p>}
      <PushSetting />
    </div>
  );
}

/** Push through ntfy (hub/src/push.ts): news on the phone while Wavelength is closed. */
function PushSetting() {
  const [p, setP] = useState<HubPush | null>();
  const [msg, setMsg] = useState('');
  const c = hubClient()!;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `c.push` changes
  useEffect(() => {
    c.push().then(setP, () => setP(null)); // an older Hub has no push
  }, []);
  if (!p) return null;
  const run = async (f: () => Promise<unknown>, done = '') => {
    setMsg('…');
    try {
      await f();
      setMsg(done);
    } catch (e) {
      setMsg(errText(e));
    }
  };
  return (
    <>
      <h4>When Wavelength is closed</h4>
      {!p.available ? (
        <p className="muted small">Your Hub can send these through the free ntfy app, so they arrive while Wavelength is closed. An admin turns it on under Settings → Server → Push notifications.</p>
      ) : !p.topic ? (
        <>
          <p className="muted small">Get them through the free <b>ntfy</b> app (Android, iPhone, desktop), even while Wavelength is closed. Your Hub sends them to {new URL(p.server!).host}.</p>
          <button className="btn small" onClick={() => run(async () => setP(await c.pushOn()))}>Turn on</button>
        </>
      ) : (
        <>
          <p className="muted small">
            Install <b>ntfy</b>, then scan this or tap <b>Subscribe in ntfy</b> on the phone. Keep the topic to yourself: whoever
            knows it can read your notifications{p.server?.includes('ntfy.sh') ? ' on ntfy.sh' : ''}.
          </p>
          <div className="hub-pair">
            <Qr text={p.subscribeUrl!} />
            <div>
              <p className="small">Server <b className="selectable">{p.server}</b><br />Topic <b className="selectable">{p.topic}</b></p>
              <div className="row gap wrap">
                <a className="btn small primary" href={p.subscribeUrl!} onClick={(e) => {
                  // the Android app's WebView doesn't follow ntfy:// links itself
                  const native = window.WavelengthNative;
                  if (!native?.openNtfy) return;
                  e.preventDefault();
                  if (!native.openNtfy(p.subscribeUrl!)) setMsg('Install ntfy from Google Play or F-Droid first, then tap this again.');
                }}>Subscribe in ntfy</a>
                <button className="btn small" onClick={() => run(() => c.pushTest(), '✓ Sent. It should be on your phone now.')}>Send a test</button>
                <button className="btn small ghost" title="A new topic: anyone subscribed to the old one stops getting them" onClick={() => run(async () => setP(await c.pushOn()), '✓ New topic. Subscribe to it again in ntfy.')}>New topic</button>
                <button className="btn small ghost" onClick={() => run(async () => setP(await c.pushOff()))}>Turn off</button>
              </div>
            </div>
          </div>
        </>
      )}
      {msg && <p className="small">{msg}</p>}
    </>
  );
}

/** Link a tinyauth identity to this account: a one-time link opened in a browser where tinyauth signs you in. */
function SsoLink() {
  const { user, refresh } = useHub();
  const [link, setLink] = useState<string>();
  const [msg, setMsg] = useState('');
  if (!user) return null;
  const c = hubClient()!;
  return (
    <div className="editor">
      <h3>Single sign-on</h3>
      {user.ssoSubject ? (
        <div className="row gap wrap">
          <span>Linked to tinyauth user <b>{user.ssoSubject}</b>.</span>
          {user.hasPassword && (
            <button className="btn small ghost" onClick={async () => {
              if (!(await ask('Unlink single sign-on? You will sign in with your Hub password only.'))) return;
              try {
                await c.unlinkSso();
                await refresh();
              } catch (e) {
                setMsg(errText(e));
              }
            }}>Unlink</button>
          )}
        </div>
      ) : link ? (
        <div className="hub-pair">
          <Qr text={link} />
          <div>
            <p>Open this link in a browser where you can sign in to tinyauth (scan it with your phone, or copy it):</p>
            <input readOnly value={link} onFocus={(e) => e.target.select()} style={{ width: '100%' }} />
            <p className="muted small">After you press Link there, come back and press Done. The link works once, for 10 minutes.</p>
            <div className="row gap">
              <button className="btn" onClick={() => void copyText(link, 'Link copied')}>Copy link</button>
              <button className="btn primary" onClick={async () => {
                await refresh();
                setLink(undefined);
              }}>Done</button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <p className="muted small">Link your tinyauth account so you can sign in to Wavelength with single sign-on instead of your Hub password.</p>
          <div className="row gap">
            <button className="btn" onClick={async () => {
              setMsg('');
              try {
                setLink((await c.ssoLink()).url);
              } catch (e) {
                setMsg(errText(e));
              }
            }}>Link single sign-on</button>
          </div>
        </>
      )}
      {msg && <div className="errors">{msg}</div>}
    </div>
  );
}

/**
 * Scrobbling (hub/src/scrobble.ts): the Hub sends every song you play to ListenBrainz and, when the Hub has a
 * Last.fm API account, Last.fm. Older Hubs have no such route, so this hides itself there.
 */
function ScrobbleSetting() {
  const [state, setState] = useState<{ accounts: HubScrobbleAccount[]; lastfmAvailable: boolean } | null>();
  const [lb, setLb] = useState('');
  const [fm, setFm] = useState({ username: '', password: '' });
  const [msg, setMsg] = useState('');
  const c = hubClient()!;
  const load = () => c.scrobbleAccounts().then(setState, (e) => setState(e instanceof HubError && e.status === 404 ? null : undefined));
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `load` changes
  useEffect(() => {
    load();
  }, []);
  if (!state) return null;

  const run = async (f: () => Promise<unknown>, done: string) => {
    setMsg('…');
    try {
      await f();
      await load();
      setMsg(done);
    } catch (e) {
      setMsg(errText(e));
    }
  };
  const account = (service: HubScrobbleAccount['service']) => state.accounts.find((a) => a.service === service);
  const row = (a: HubScrobbleAccount, label: string) => (
    <div className="source-row">
      <div className="track-main">
        <div className="track-title">{label} · {a.username}</div>
        <div className="track-sub">{a.error ? <span className="error-text">{a.error}</span> : `Sending your plays since ${new Date(a.connectedAt).toLocaleDateString()}`}</div>
      </div>
      <button className="btn small ghost" onClick={() => run(() => c.disconnectScrobble(a.service), `✓ ${label} disconnected`)}>Disconnect</button>
    </div>
  );
  const listenbrainz = account('listenbrainz');
  const lastfm = account('lastfm');

  return (
    <div className="editor">
      <h3>Scrobbling</h3>
      <p className="muted small">Your Hub sends each song you play (not radio, podcasts or books) to these, about once a minute. Plays made offline are sent when this device next reaches the Hub.</p>
      {listenbrainz ? row(listenbrainz, 'ListenBrainz') : (
        <form className="row gap" onSubmit={(e) => { e.preventDefault(); void run(() => c.connectListenBrainz(lb.trim()).then(() => setLb('')), '✓ ListenBrainz connected'); }}>
          <input type="password" placeholder="ListenBrainz user token" value={lb} onChange={(e) => setLb(e.target.value)} autoComplete="off" />
          <button className="btn small" disabled={!lb.trim()}>Connect ListenBrainz</button>
          <a className="link small" href="https://listenbrainz.org/settings/" target="_blank" rel="noreferrer">Get your token</a>
        </form>
      )}
      {lastfm ? row(lastfm, 'Last.fm') : state.lastfmAvailable ? (
        <form className="row gap" onSubmit={(e) => { e.preventDefault(); void run(() => c.connectLastfm(fm.username.trim(), fm.password).then(() => setFm({ username: '', password: '' })), '✓ Last.fm connected'); }}>
          <input placeholder="Last.fm username" value={fm.username} onChange={(e) => setFm({ ...fm, username: e.target.value })} autoComplete="off" />
          <input type="password" placeholder="Password" value={fm.password} onChange={(e) => setFm({ ...fm, password: e.target.value })} autoComplete="off" />
          <button className="btn small" disabled={!fm.username.trim() || !fm.password}>Connect Last.fm</button>
        </form>
      ) : <p className="muted small">Last.fm: your Hub admin needs to add a Last.fm API account first (docs/HUB.md).</p>}
      {lastfm || state.lastfmAvailable ? <p className="muted small">The Hub logs in to Last.fm once and keeps only the session it gets back, never your password.</p> : null}
      {msg && <span className="muted small">{msg}</span>}
    </div>
  );
}

/**
 * Two-step sign-in (hub/src/totp.ts): a 6-digit code from an authenticator app after the password, for
 * password sign-ins. Recommended for admins, whose account can change everything.
 */
function TwoFactorSetting({ admin }: { admin: boolean }) {
  const c = hubClient()!;
  const [state, setState] = useState<{ enabled: boolean; recoveryLeft: number } | null>();
  const [step, setStep] = useState<'idle' | 'password' | 'scan' | 'codes' | 'off'>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ secret: string; uri: string }>();
  const [codes, setCodes] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const load = () => c.twoFactor().then(setState, (e) => setState(e instanceof HubError && e.status === 404 ? null : undefined));
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `load` changes
  useEffect(() => {
    load();
  }, []);
  if (!state) return null;

  const run = async (f: () => Promise<void>) => {
    setMsg('');
    try {
      await f();
    } catch (e) {
      setMsg(errText(e));
    }
  };
  const reset = () => {
    setStep('idle');
    setPassword('');
    setCode('');
    setSetup(undefined);
  };

  return (
    <div className="editor">
      <h3>Two-step sign-in</h3>
      {state.enabled ? (
        <p className="muted small">On. Signing in with your password also needs a code from your authenticator app. {state.recoveryLeft} recovery code{state.recoveryLeft === 1 ? '' : 's'} left.</p>
      ) : (
        <p className="muted small">After your password, also ask for a 6-digit code from an app on your phone (Google Authenticator, 1Password, Aegis…), so a leaked password alone can't get in.{admin ? ' Recommended for admins.' : ''} Signing in with single sign-on isn't affected.</p>
      )}
      {msg && <div className="errors">{msg}</div>}

      {step === 'idle' && (
        <div className="row gap">
          {state.enabled ? <button className="btn ghost" onClick={() => setStep('off')}>Turn off</button> : <button className="btn" onClick={() => setStep('password')}>Turn on</button>}
        </div>
      )}

      {step === 'password' && (
        <form className="row gap" onSubmit={(e) => { e.preventDefault(); void run(async () => { setSetup(await c.twoFactorSetup(password)); setPassword(''); setStep('scan'); }); }}>
          <input type="password" placeholder="Your Hub password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          <button className="btn">Continue</button>
          <button type="button" className="btn ghost" onClick={reset}>Cancel</button>
        </form>
      )}

      {step === 'scan' && setup && (
        <form onSubmit={(e) => { e.preventDefault(); void run(async () => { setCodes((await c.twoFactorEnable(code)).recoveryCodes); setStep('codes'); await load(); }); }}>
          <p className="small">Scan this with your authenticator app, or type the key into it. Then enter the code it shows.</p>
          <Qr text={setup.uri} />
          <p className="small"><code className="selectable">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code></p>
          <div className="row gap">
            <input placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required />
            <button className="btn primary">Turn on</button>
            <button type="button" className="btn ghost" onClick={reset}>Cancel</button>
          </div>
        </form>
      )}

      {step === 'codes' && (
        <div>
          <p className="small"><b>Two-step sign-in is on.</b> Keep these recovery codes somewhere safe (a password manager or on paper). Each one works once instead of a code, if you lose your phone. They won't be shown again.</p>
          <pre className="recovery-codes selectable">{codes.join('\n')}</pre>
          <div className="row gap">
            <button className="btn" onClick={() => void copyText(codes.join('\n'), 'Codes copied')}>Copy</button>
            <button className="btn primary" onClick={() => { setCodes([]); reset(); }}>I've saved them</button>
          </div>
        </div>
      )}

      {step === 'off' && (
        <form className="row gap wrap" onSubmit={(e) => { e.preventDefault(); void run(async () => { await c.twoFactorOff(password, code); reset(); await load(); }); }}>
          <input type="password" placeholder="Your Hub password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          <input placeholder="Code or recovery code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" required />
          <button className="btn">Turn off</button>
          <button type="button" className="btn ghost" onClick={reset}>Cancel</button>
        </form>
      )}
    </div>
  );
}

function SignedIn() {
  const { url, user, permissions, offline, lastSeen, signOut, refresh } = useHub();
  const [adding, setAdding] = useState(false);
  const [devices, setDevices] = useState<(HubDevice & { current: boolean })[]>([]);
  const [msg, setMsg] = useState('');
  const [pw, setPw] = useState({ current: '', next: '' });
  const c = hubClient()!;
  const loadDevices = () => c.myDevices().then((r) => setDevices(r.devices), () => undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `refresh`, `loadDevices` change
  useEffect(() => {
    refresh();
    loadDevices();
  }, []);
  if (!user) return null;
  if (adding) return <SignedOut adding onCancel={() => setAdding(false)} />;

  return (
    <section>
      <h2>Wavelength Hub</h2>
      <div className="source-row">
        <div className="hub-avatar">{user.displayName.slice(0, 1).toUpperCase()}</div>
        <div className="track-main">
          <div className="track-title">{user.displayName} <span className="chip">{ROLE_LABELS[user.role]}</span></div>
          <div className="track-sub">@{user.username} · {url} · {offline ? `can't reach the Hub (last contact ${when(lastSeen)})` : 'connected'}</div>
        </div>
        <button className="btn small ghost" onClick={() => void ask('Sign out of the Hub on this device?').then((ok) => { if (ok) void (signOut()); })}>Sign out</button>
      </div>

      <SwitchPinSetting />
      <ProfileSwitcher onAdd={() => setAdding(true)} />

      <div className="editor">
        <h3>Settings sync</h3>
        <p className="muted small">Your theme, equalizer, Now Playing scene, radio stations and Discover chart picks follow you to every device you sign in on. Your music library, and any Plex, Audiobookshelf, SUB/WAVE, Navidrome or download logins kept on the Hub, arrive too (Settings → Sources and Downloads).</p>
        <div className="row gap">
          <button className="btn" onClick={async () => {
            setMsg('Syncing…');
            try {
              await syncNow();
              setMsg(useHub.getState().offline ? "Can't reach the Hub right now; changes will sync when it's back." : '✓ Synced');
            } catch (e) {
              setMsg(errText(e));
            }
          }}>Sync now</button>
          {msg && <span className="muted">{msg}</span>}
        </div>
      </div>

      <RemoteSetting />
      {user.role !== 'kid' && <HomeAssistantSetting />}
      {user.role !== 'kid' && <AssistantSetting />}
      <NotifySetting />
      <ScrobbleSetting />

      <PublicLinks />
      <AppLogins url={url} />

      <SsoLink />
      {user.hasPassword && <TwoFactorSetting admin={user.role === 'admin'} />}

      {user.hasPassword && (
        <form className="editor" onSubmit={async (e) => {
          e.preventDefault();
          try {
            await c.changePassword(pw.current, pw.next);
            setPw({ current: '', next: '' });
            setMsg('✓ Password changed');
          } catch (e) {
            setMsg(errText(e));
          }
        }}>
          <h3>Hub password</h3>
          <div className="editor-grid">
            <label>Current password<input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required autoComplete="current-password" /></label>
            <label>New password (at least 10 characters)<input type="password" minLength={10} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required autoComplete="new-password" /></label>
          </div>
          <div className="row gap"><button className="btn">Change password</button></div>
        </form>
      )}

      <h3>Your devices</h3>
      {devices.filter((d) => d.platform !== 'subsonic-app').map((d) => (
        <div key={d.id} className="source-row">
          <div className="track-main">
            <div className="track-title">{d.name}{d.current ? <span className="muted small"> · this device</span> : null}</div>
            <div className="track-sub">{d.platform} · last seen {when(d.lastSeenAt)}</div>
          </div>
          {!d.current && <button className="btn small ghost" onClick={async () => {
            await c.signOutMyDevice(d.id);
            loadDevices();
          }}>Sign out</button>}
        </div>
      ))}
      {permissions.includes('users.manage') && <p className="muted small">You're an admin: manage people in the Users tab.</p>}
    </section>
  );
}

/**
 * Logins for other music apps (hub/src/routes/services.ts app-logins): SUB/WAVE, Symfonium, Feishin and the like sign
 * in to the Hub's Subsonic address with these, so they keep working with Navidrome off.
 */
function AppLogins({ url }: { url: string }) {
  const c = hubClient();
  const [st, setSt] = useState<{ available: boolean; logins: HubAppLogin[] }>();
  const [name, setName] = useState('');
  const [shown, setShown] = useState<number>();
  const [msg, setMsg] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const load = () => c?.appLogins().then((r) => { setSt(r); setLoadErr(''); }).catch((e) => setLoadErr(errText(e)));
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `load` changes
  useEffect(() => {
    load();
  }, []);
  const base = url.replace(/\/+$/, '');
  const intro = (
    <>
      <h3>Other music apps</h3>
      <p className="muted small">
        SUB/WAVE, Symfonium, Feishin and other Subsonic apps can play your library from the Hub. Make a login for each
        app, then put the address, username and password in it (for SUB/WAVE: NAVIDROME_URL, NAVIDROME_USER and
        NAVIDROME_PASSWORD). Remove one to sign that app out.
      </p>
    </>
  );
  // Shown even when logins can't be made, with the reason, so the section is easy to find.
  if (!st?.available) {
    return (
      <div className="editor">
        {intro}
        <p className="small">
          {loadErr
            ? `Couldn't ask the Hub for app logins: ${loadErr}. An older Hub doesn't have them; update it.`
            : st
              ? 'Not available yet: let the Hub serve the music (Settings → Server → Music catalog), or turn on “Send everyone through the Hub” for your Navidrome.'
              : 'Loading…'}
        </p>
      </div>
    );
  }
  return (
    <div className="editor">
      {intro}
      {st.logins.map((l) => (
        <div key={l.id} className="source-row">
          <div className="track-main">
            <div className="track-title">{l.name}</div>
            <div className="track-sub">
              Address <code>{base}</code> · Username <code>{l.username}</code> · Password{' '}
              {shown === l.id ? <code>{l.password}</code> : <button className="btn small ghost" onClick={() => setShown(l.id)}>Show</button>}
            </div>
          </div>
          <button className="btn small ghost" onClick={async () => {
            if (!(await ask(`Remove the login for ${l.name}? That app stops working until it gets a new one.`))) return;
            await c!.signOutMyDevice(l.id);
            load();
          }}>Remove</button>
        </div>
      ))}
      <form className="row gap" onSubmit={async (e) => {
        e.preventDefault();
        setMsg('');
        try {
          const r = await c!.addAppLogin(name);
          setName('');
          setShown(r.login.id);
          load();
        } catch (err) {
          setMsg(errText(err));
        }
      }}>
        <input placeholder="App name, like SUB/WAVE" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required />
        <button className="btn">Add login</button>
        {msg && <span className="errors small">{msg}</span>}
      </form>
    </div>
  );
}

/** Your public share links (ShareButton → Anyone with the link): who's opened them, and take them down. */
function PublicLinks() {
  const on = useFeature('publicShares');
  const [links, setLinks] = useState<HubPublicLink[]>();
  const c = hubClient();
  const load = () => c?.publicLinks().then((r) => setLinks(r.links)).catch(() => setLinks([]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `load` changes
  useEffect(() => {
    if (on) load();
  }, [on]);
  if (!on || !links?.length) return null;
  return (
    <div className="editor">
      <h3>Your public links</h3>
      <p className="muted small">Pages anyone with the link can open (song names only, never the music itself). They work for people who can reach this Hub's address.</p>
      {links.map((l) => {
        const gone = l.expiresAt !== null && l.expiresAt < Date.now();
        return (
          <div key={l.token} className="source-row">
            <div className="track-main">
              <div className="track-title">{l.title}</div>
              <div className="track-sub">{l.kind}{l.songs ? ` · ${l.songs} songs` : ''} · opened {l.views} time{l.views === 1 ? '' : 's'} · {gone ? 'expired' : l.expiresAt ? `until ${new Date(l.expiresAt).toLocaleDateString()}` : 'no end date'}</div>
            </div>
            {l.url && !gone && <button className="btn small" onClick={() => void copyText(l.url!, 'Link copied')}>Copy</button>}
            <button className="btn small ghost" onClick={async () => { await c?.deletePublicLink(l.token); load(); }}>Take down</button>
          </div>
        );
      })}
    </div>
  );
}

export function AccountTab() {
  const signedIn = useHub((s) => !!s.token);
  return signedIn ? <SignedIn /> : <SignedOut />;
}
