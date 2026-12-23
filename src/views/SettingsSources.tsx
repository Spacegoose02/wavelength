import { ask } from '../lib/dialogs';
import { useState } from 'react';
import { isAndroid } from '../lib/platform';
import { browserFetchHint, gatewayHint, isTauri } from '../lib/http';
import { sourceFor } from '../sources/registry';
import { SOURCE_COLORS, SOURCE_LABELS, type SourceConfig, type SourceKind } from '../sources/types';
import { useCatalog } from '../store/catalog';
import { isLastMusicSource, lastMusicSourceWarning } from '../lib/musicSources';
import { useSettings } from '../store/settings';
import { hubClient, useHub } from '../store/hub';
import { hubKeeps, loadHubServices, saveSourceToHub } from '../lib/hubServices';
import { HubAccess } from './HubSettings';
import { hubServesLibrary } from '../lib/serverName';

/** Settings → Sources: the music servers this device uses, and adding or editing one. */

const HINTS: Record<SourceKind, { url: string; fields: (keyof SourceConfig)[]; help: string; labels?: Partial<Record<keyof SourceConfig, string>> }> = {
  navidrome: { url: 'http://192.168.1.10:4533', fields: ['username', 'password'], help: 'Only if you run your own Navidrome or another Subsonic server: with a Hub you don\'t need one, because the Hub is your music server. Enter that server\'s login.' },
  plex: { url: 'http://192.168.1.10:32400', fields: ['token'], help: 'Your X-Plex-Token: in Plex Web, open any item, choose "Get Info", then "View XML", and copy the X-Plex-Token from the URL.' },
  audiobookshelf: { url: 'http://192.168.1.10:13378', fields: ['token'], help: 'Create an API key in Audiobookshelf under Settings → Users → your user (or API Keys).' },
  subwave: {
    url: 'http://192.168.1.10:7700',
    fields: ['username', 'password', 'token', 'streamUrl', 'apiUrl'],
    labels: {
      username: 'Admin user (ADMIN_USER)',
      password: 'Admin password (ADMIN_PASS)',
      token: 'Station password (only if private)',
      streamUrl: 'Stream URL (optional)',
      apiUrl: 'API URL (optional)',
    },
    help: 'Use the address you open SubWave at (port 7700 by default). Admin login unlocks DJ controls, the schedule and shows. Now-playing, stream (/stream.mp3) and API (/api) are found automatically — only fill the optional fields if yours differ, e.g. API on http://server:7701.',
  },
};

const LABELS: Partial<Record<keyof SourceConfig, string>> = {
  username: 'Username',
  password: 'Password',
  token: 'Token / API key',
};

function SourceEditor({ initial, isNew, onDone }: { initial: SourceConfig; isNew: boolean; onDone(): void }) {
  const upsert = useSettings((s) => s.upsertSource);
  const canKeys = useHub((s) => !!s.token && s.permissions.includes('keys.manage'));
  const [cfg, setCfg] = useState(initial);
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const hint = HINTS[cfg.kind];
  const set = (k: keyof SourceConfig, v: string) => setCfg({ ...cfg, [k]: v });
  // a Hub admin adds Plex, Audiobookshelf and SUB/WAVE to the Hub, so everyone signed in gets them
  const toHub = canKeys && hubKeeps(cfg.kind) && (cfg.hubId !== undefined || isNew);
  // the Hub hands each person their Navidrome login (or, through its relay, one made for this device): typing
  // another one here only breaks it, and the next sync puts the Hub's back anyway
  const hubLogin = cfg.kind === 'navidrome' && cfg.hubId !== undefined;

  return (
    <form className="editor" onSubmit={async (e) => {
      e.preventDefault();
      if (toHub) {
        try {
          setTest({ ok: true, msg: 'Saving to your Hub…' });
          await saveSourceToHub(cfg);
        } catch (err) {
          setTest({ ok: false, msg: String((err as Error).message ?? err) });
          return;
        }
      } else upsert(cfg);
      onDone();
      useCatalog.getState().load();
    }}>
      <div className="editor-grid">
        <label>Type
          <select value={cfg.kind} disabled={cfg.hubId !== undefined} onChange={(e) => setCfg({ ...cfg, kind: e.target.value as SourceKind, name: cfg.name || SOURCE_LABELS[e.target.value as SourceKind] })}>
            {(Object.keys(SOURCE_LABELS) as SourceKind[]).map((k) => <option key={k} value={k}>{SOURCE_LABELS[k]}</option>)}
          </select>
        </label>
        <label>Name<input value={cfg.name} onChange={(e) => set('name', e.target.value)} placeholder={SOURCE_LABELS[cfg.kind]} /></label>
        <label className="span2">Server URL<input value={cfg.url} onChange={(e) => set('url', e.target.value)} placeholder={hint.url} required readOnly={hubLogin} /></label>
        {!hubLogin && hint.fields.map((f) => (
          <label key={f}>{hint.labels?.[f] ?? LABELS[f]}
            <input type={f === 'password' || f === 'token' ? 'password' : 'text'} value={(cfg[f] as string) ?? ''} onChange={(e) => set(f, e.target.value)}
              placeholder={cfg.hubId !== undefined && ['username', 'password', 'token'].includes(f) ? 'Kept on the Hub; type to replace' : undefined} />
          </label>
        ))}
      </div>
      <p className="muted small">{!hubLogin ? hint.help
        : cfg.hubServed ? 'Your Hub is your music server (Navidrome is off on the Hub). This device has a login of its own for the Hub.'
        : cfg.hubRelay ? 'Signed in through your Hub. This device has a login of its own for the Hub, and your Navidrome password stays on the Hub. An admin sets your Navidrome login under Settings → Server.'
        : 'Your Navidrome login comes from your Hub. An admin sets it under Settings → Server.'}</p>
      {toHub && <p className="muted small">Saved on your Hub, not this device. Devices signed in to the Hub get this server{cfg.kind === 'subwave' ? ', but only admins get the SUB/WAVE admin login' : ''}.</p>}
      {test && <div className={test.ok ? 'ok' : 'errors'}>{test.msg}</div>}
      <div className="row gap">
        <button type="button" className="btn" onClick={async () => {
          setTest({ ok: true, msg: 'Testing…' });
          try {
            setTest({ ok: true, msg: await sourceFor(cfg).test() });
          } catch (e) {
            const msg = String((e as Error).message ?? e);
            setTest({
              ok: false,
              msg: isAndroid && /error sending request/i.test(msg)
                ? `${msg} — couldn't reach the server. On Android 17+ allow Wavelength to access your local network (Settings → Apps → Wavelength → Permissions → Nearby devices / Local network), and make sure this device is on the same Wi-Fi (or VPN) as the server.`
                : browserFetchHint(gatewayHint(msg), cfg.kind, isTauri ? undefined : window.location.origin),
            });
          }
        }}>Test connection</button>
        <button className="btn primary">{toHub ? 'Save to Hub' : 'Save'}</button>
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

export function SourcesTab() {
  const { sources, removeSource, moveSource, upsertSource } = useSettings();
  const signedIn = useHub((s) => !!s.token);
  const canKeys = useHub((s) => !!s.token && s.permissions.includes('keys.manage'));
  const [editing, setEditing] = useState<SourceConfig | null>(null);
  const [err, setErr] = useState('');
  const hubDo = async (f: () => Promise<unknown>) => {
    try {
      setErr('');
      await f();
      await loadHubServices();
      useCatalog.getState().load();
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    }
  };
  return (
    <>
      <section>
        <h2>Sources</h2>
        <p className="muted small">When the same album is on several servers, the source listed first wins. Use the arrows to reorder.</p>
        {signedIn && <p className="muted small">Your Hub is your music library, so you don't need another server. If you also run Plex, Audiobookshelf or SUB/WAVE, their logins can be kept on your Hub, so signed-in devices get them without typing them in.{hubServesLibrary(sources) ? '' : ' Admins give people their own Navidrome login under Settings → Server.'}{canKeys ? ' Use Move to Hub on a server that is only on this device.' : ''}</p>}
        {err && <div className="errors">{err}</div>}
        {sources.map((s, i) => (
          <div key={s.id}>
            <div className={`source-row ${s.enabled ? '' : 'off'}`}>
              <i className="dot big" style={{ background: SOURCE_COLORS[s.kind] }} />
              <div className="track-main">
                <div className="track-title">{s.name}</div>
                <div className="track-sub">
                  {s.hubServed ? 'Wavelength Hub' : SOURCE_LABELS[s.kind]} · {s.url}
                  {s.hubId !== undefined ? ' · from your Hub' : signedIn && hubKeeps(s.kind) ? ' · this device only' : ''}
                </div>
              </div>
              <button className="icon-btn" disabled={i === 0} onClick={() => moveSource(s.id, -1)}>▲</button>
              <button className="icon-btn" disabled={i === sources.length - 1} onClick={() => moveSource(s.id, 1)}>▼</button>
              <label className="switch"><input type="checkbox" checked={s.enabled} onChange={async (e) => {
                // read before asking: the switch snaps back to its old state while the question is open
                const on = e.target.checked;
                if (!on && isLastMusicSource(sources, s) && !(await ask(lastMusicSourceWarning(s), { ok: 'Turn off' }))) return;
                upsertSource({ ...s, enabled: on });
                useCatalog.getState().load();
              }} /><span /></label>
              {canKeys && s.hubId === undefined && hubKeeps(s.kind) && (
                <button className="btn small" onClick={() => void ask(`Move ${s.name} to your Hub? Everyone signed in to the Hub gets it${s.kind === 'subwave' ? ' (the SUB/WAVE admin login goes to admins only)' : ''}.`).then((ok) => { if (ok) void (hubDo(() => saveSourceToHub(s))); })}>Move to Hub</button>
              )}
              {(s.hubId === undefined || canKeys) && <button className="btn small" onClick={() => setEditing(s)}>Edit</button>}
              {s.hubId === undefined ? (
                <button className="btn small ghost" onClick={() => void ask(`Remove ${s.name}?`).then((ok) => { if (ok) void (removeSource(s.id)); })}>Remove</button>
              ) : canKeys && (
                <button className="btn small ghost" onClick={() => void ask(`Remove ${s.name} from your Hub? It goes from every signed-in device.`).then((ok) => { if (ok) void (hubDo(() => hubClient()!.deleteService(s.hubId!))); })}>Remove</button>
              )}
            </div>
            {canKeys && s.hubId !== undefined && editing?.id === s.id && <HubAccess serviceId={s.hubId} kind={s.kind} />}
          </div>
        ))}
        {editing ? (
          <SourceEditor key={editing.id} initial={editing} isNew={!sources.some((x) => x.id === editing.id)} onDone={() => setEditing(null)} />
        ) : (
          <div className="row gap wrap">
            {(Object.keys(SOURCE_LABELS) as SourceKind[]).map((k) => (
              <button key={k} className="btn" onClick={() => setEditing({ id: crypto.randomUUID(), kind: k, name: SOURCE_LABELS[k], url: '', enabled: true })}>
                <i className="dot" style={{ background: SOURCE_COLORS[k] }} /> Add {SOURCE_LABELS[k]}
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
