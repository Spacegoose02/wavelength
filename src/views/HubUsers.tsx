import { ask, askText, copyText } from '../lib/dialogs';
import { Qr } from '../components/Qr';
import { useEffect, useState, type FormEvent } from 'react';
import { loadHubServices } from '../lib/hubServices';
import { FamiliesAdmin } from './Families';
import { SsoAdmin } from './SsoAdmin';
import type {
  HubClient, HubAdminService, HubAdminUser, HubNewPeople, HubPersonService, HubAuditEntry,
  HubDevice, HubInvite, HubRole,
} from '../sources/hub';
import { hubClient, useHub } from '../store/hub';
import { KidRulesSection, KidSafeList } from './HubKids';
import { ROLE_LABELS, errText, when } from './hubShared';

/** Settings → Users (Hub admins): people, their roles and servers, invites and new-people settings. */

const EMPTY_USER = { username: '', displayName: '', role: 'member' as HubRole, password: '', ssoSubject: '' };

/**
 * What each kind of server gives someone, in words, shown under the server's own name (two SUB/WAVE stations are
 * told apart by their names). New people get also notes who serves the music (musicNote).
 */
const SERVICE_WHAT: Record<string, string> = {
  navidrome: 'Music',
  plex: 'Music from Plex',
  audiobookshelf: 'Podcasts and audiobooks',
  subwave: 'SUB/WAVE radio',
};

/** A server's switch label: its own name, then what it gives. */
function ServiceLabel({ name, what, note }: { name: string; what: string; note?: string }) {
  return (
    <span className="service-label">
      <span>{name}</span>
      <small className="muted">{what}{note ? ` · ${note}` : ''}</small>
    </span>
  );
}

/** Why a switched-on server still isn't theirs: it's kept to some families (Families, further down) they aren't in. */
const familyNote = (user: HubAdminUser) =>
  user.familyId != null
    ? 'only for other families, so they don\'t get it yet'
    : user.role === 'kid'
      ? 'only for some families: put them or a parent in one under Families below'
      : 'only for some families: put them in one under Families below';

/**
 * One person's servers, each with a switch (hub/src/services.ts setServiceAccess): Music, Podcasts and audiobooks,
 * Plex, SUB/WAVE. Off keeps their own login. Navidrome also needs an account of theirs, made here with one press.
 */
function PersonServices({ user }: { user: HubAdminUser }) {
  const c = hubClient();
  const [list, setList] = useState<HubPersonService[]>();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<number>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `c?.personServices` changes
  useEffect(() => {
    c?.personServices(user.id).then((r) => setList(r.services), (e) => setErr(errText(e)));
  }, [user.id]);
  const run = async (id: number, f: () => Promise<unknown>) => {
    setBusy(id);
    setErr('');
    try {
      await f();
      setList((await c!.personServices(user.id)).services);
      await loadHubServices();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(undefined);
    }
  };
  if (!c) return null;
  if (!list) return err ? <div className="errors">{err}</div> : <small className="muted">Loading…</small>;
  return (
    <div className="hub-guardians-list person-services">
      {err && <div className="errors">{err}</div>}
      {!list.length && <small className="muted">No servers on the Hub yet. Add them under Settings → Sources and press Move to Hub.</small>}
      {user.role === 'admin' && list.length > 0 && <small className="muted">Admins can always use every server.</small>}
      {list.map((s) => (
        <div key={s.id} className="person-service">
          <label className="check">
            <span className="switch">
              <input type="checkbox" checked={s.on} disabled={s.locked || busy === s.id} onChange={(e) => run(s.id, () => c.setServiceAccess(s.id, user.id, e.target.checked))} /><span />
            </span>
            <ServiceLabel name={s.name} what={SERVICE_WHAT[s.kind] ?? s.kind} note={s.on && s.otherFamilies ? familyNote(user) : undefined} />
          </label>
          {s.on && s.needsAccount && (
            <button className="btn small" disabled={busy === s.id} onClick={() => run(s.id, () => c.createNavidromeAccount(s.id, user.id))} title="Navidrome gives music only to people with an account there">
              Make their Navidrome account
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * What someone new gets the moment their profile is made (hub/src/newPeople.ts): an invite, an admin adding them, a
 * family manager, or tinyauth making a profile. A server left alone follows its access.
 */
function NewPeopleSettings() {
  const c = hubClient();
  const [np, setNp] = useState<HubNewPeople>();
  const [hubServesMusic, setHubServesMusic] = useState(false);
  const [servers, setServers] = useState<HubAdminService[]>([]);
  const [err, setErr] = useState('');
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `c.newPeople`, `c`, `c.adminServices` change
  useEffect(() => {
    if (!c) return;
    Promise.all([c.newPeople(), c.adminServices()])
      .then(([n, s]) => {
        setNp(n.newPeople);
        setHubServesMusic(!!n.navidromeOff);
        setServers(s.services.filter((x) => x.kind in SERVICE_WHAT));
      })
      .catch((e) => setErr(errText(e)));
  }, []);
  const save = async (b: Parameters<HubClient['setNewPeople']>[0]) => {
    try {
      setNp((await c!.setNewPeople(b)).newPeople);
      setErr('');
    } catch (e) {
      setErr(errText(e));
    }
  };
  if (!c || (!np && !err)) return null;
  // with Navidrome on, Music on also makes them a Navidrome account (hub/src/newPeople.ts); with it off the Hub serves it
  const musicNote = hubServesMusic ? 'served by the Hub' : np?.navidromeAccount === false ? undefined : 'makes them a Navidrome account';
  return (
    <section>
      <h2>New people get</h2>
      <p className="muted small">
        Set once, and everyone you add, invite, or who signs in with single sign-on for the first time gets these straight away. Change
        someone later with <b>Services</b> on their row above.
      </p>
      {err && <div className="errors">{err}</div>}
      {np && (
        <div className="editor">
          {servers.map((s) => {
            const on = np.services[String(s.id)] ?? s.access === 'everyone';
            return (
              <label key={s.id} className="check">
                <span className="switch"><input type="checkbox" checked={on} onChange={(e) => save({ services: { [s.id]: e.target.checked } })} /><span /></span>
                <ServiceLabel name={s.name} what={SERVICE_WHAT[s.kind]} note={s.kind === 'navidrome' ? musicNote : undefined} />
              </label>
            );
          })}
          {!servers.length && <small className="muted">No servers on the Hub yet. Add them under Settings → Sources and press Move to Hub.</small>}
        </div>
      )}
    </section>
  );
}

/** A row's Services button: loads the person's switches only when opened. */
function ServicesButton({ user }: { user: HubAdminUser }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="hub-guardians" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="btn small" title="Which servers they can use: music, podcasts and audiobooks, Plex, SUB/WAVE">Services</summary>
      {open && <PersonServices user={user} />}
    </details>
  );
}

/** Settings → Users: only shown to Hub admins, and the Hub refuses every call here from anyone else. */
export function UsersTab() {
  const me = useHub((s) => s.user);
  const canAudit = useHub((s) => s.permissions.includes('audit.view'));
  const [users, setUsers] = useState<HubAdminUser[]>([]);
  const [devices, setDevices] = useState<(HubDevice & { displayName?: string })[]>([]);
  const [audit, setAudit] = useState<HubAuditEntry[]>([]);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(EMPTY_USER);
  const c = hubClient();

  const load = async () => {
    if (!c) return;
    try {
      const [u, d] = await Promise.all([c.users(), c.devices()]);
      setUsers(u.users);
      setDevices(d.devices);
      if (canAudit) setAudit((await c.audit(50)).entries);
      setErr('');
    } catch (e) {
      setErr(errText(e));
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `load` changes
  useEffect(() => {
    load();
  }, []);

  const run = async (f: () => Promise<unknown>) => {
    try {
      await f();
      await load();
    } catch (e) {
      setErr(errText(e));
    }
  };
  if (!c) return null;

  return (
    <>
      <section>
        <h2>People</h2>
        <p className="muted small">Roles: <b>Admin</b> can do everything. <b>Member</b> listens and requests music; turn on <b>Autodownload</b> to let them download without your approval. <b>Kid</b> gets the kid-safe view and can never autodownload. Give a kid <b>Parents</b> and their requests and weekly listening report go to those grown-ups too, who can approve them from their Inbox.</p>
        {err && <div className="errors">{err}</div>}
        {users.map((u) => (
          <div key={u.id} className={`source-row hub-user-row ${u.disabled ? 'off' : ''}`}>
            <div className="hub-avatar">{u.displayName.slice(0, 1).toUpperCase()}</div>
            <div className="track-main">
              <div className="track-title">{u.displayName}{u.id === me?.id ? <span className="muted small"> · you</span> : null}</div>
              <div className="track-sub">
                @{u.username}{u.ssoSubject ? ` · SSO ${u.ssoSubject}` : ''}{u.hasPassword ? '' : ' · no password'}{u.twoFactor ? ' · 2-step' : u.role === 'admin' && u.hasPassword && u.twoFactor === false ? ' · no 2-step sign-in' : ''} · {u.devices} device{u.devices === 1 ? '' : 's'} · last seen {when(u.lastSeenAt)}
              </div>
            </div>
            <select value={u.role} onChange={(e) => run(() => c.updateUser(u.id, { role: e.target.value as HubRole }))} aria-label="Role">
              {(Object.keys(ROLE_LABELS) as HubRole[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
            {u.role === 'member' && (
              <label className="check" title="Download without approval">
                <span className="switch"><input type="checkbox" checked={u.autodownload} onChange={(e) => run(() => c.updateUser(u.id, { autodownload: e.target.checked }))} /><span /></span>
                <small>Autodownload</small>
              </label>
            )}
            <ServicesButton user={u} />
            <button className="btn small" onClick={async () => {
              const password = (await askText(`New Hub password for ${u.displayName} (at least 10 characters):`, { password: true, ok: 'Set password' }));
              if (password) run(() => c.updateUser(u.id, { password }));
            }}>Set password</button>
            <button className="btn small" onClick={async () => {
              const ssoSubject = (await askText(`tinyauth username for ${u.displayName} (empty to unlink):`, { initial: u.ssoSubject ?? '' }));
              if (ssoSubject !== null) run(() => c.updateUser(u.id, { ssoSubject: ssoSubject.trim() || null }));
            }}>SSO</button>
            {u.twoFactor && <button className="btn small" title={`${u.displayName} uses two-step sign-in. Turn it off if they lost their phone`} onClick={async () => {
              if ((await ask(`Turn off two-step sign-in for ${u.displayName}? They'll sign in with just their password until they turn it on again.`))) run(() => c.resetTwoFactor(u.id));
            }}>Reset 2-step</button>}
            {u.role === 'kid' && u.guardians && (
              <details className="hub-guardians">
                <summary className="btn small" title="Their requests go to these grown-ups too, and their weekly report. Parents can switch to them on a shared device without a PIN, and their own PIN gets them back">Parents{u.guardians.length ? ` (${u.guardians.length})` : ''}</summary>
                <div className="hub-guardians-list">
                  {users.filter((g) => g.role !== 'kid').map((g) => (
                    <label key={g.id} className="check">
                      <input type="checkbox" checked={u.guardians!.includes(g.id)}
                        onChange={(e) => run(() => c.setGuardians(u.id, e.target.checked ? [...u.guardians!, g.id] : u.guardians!.filter((x) => x !== g.id)))} />
                      <small>{g.displayName}</small>
                    </label>
                  ))}
                </div>
              </details>
            )}
            {u.id !== me?.id && users.length > 1 && (
              <details className="hub-guardians">
                <summary className="btn small" title="Fold this profile into another: a duplicate made by single sign-on, or someone with two accounts">Merge</summary>
                <div className="hub-guardians-list">
                  <small className="muted">Move {u.displayName}'s sign-ins, devices, playlists and history into:</small>
                  {users.filter((o) => o.id !== u.id).map((o) => (
                    <button key={o.id} type="button" className="btn small ghost" onClick={async () => {
                      if ((await ask(`Merge ${u.displayName} (@${u.username}) into ${o.displayName} (@${o.username})?\n\nEverything ${u.displayName} has moves to ${o.displayName}, then @${u.username} is deleted. ${o.displayName} keeps their own name, role and password; ${u.displayName}'s single sign-on (and password, if ${o.displayName} has none) carries over. This can't be undone.`))) {
                        run(() => c.mergeUser(u.id, o.id));
                      }
                    }}>{o.displayName} <span className="muted">@{o.username}</span></button>
                  ))}
                </div>
              </details>
            )}
            <button className="btn small ghost" onClick={() => run(() => c.updateUser(u.id, { disabled: !u.disabled }))}>{u.disabled ? 'Turn on' : 'Turn off'}</button>
            {u.id !== me?.id && <button className="btn small ghost" onClick={() => void ask(`Delete ${u.displayName}? Their synced settings go too.`).then((ok) => { if (ok) void (run(() => c.deleteUser(u.id))); })}>Delete</button>}
          </div>
        ))}

        <form className="editor" onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await c.createUser({ username: adding.username, displayName: adding.displayName || undefined, role: adding.role, password: adding.password || undefined, ssoSubject: adding.ssoSubject || undefined });
            setAdding(EMPTY_USER);
          });
        }}>
          <h3>Add someone</h3>
          <div className="editor-grid">
            <label>Username<input value={adding.username} onChange={(e) => setAdding({ ...adding, username: e.target.value })} required /></label>
            <label>Display name<input value={adding.displayName} onChange={(e) => setAdding({ ...adding, displayName: e.target.value })} /></label>
            <label>Role
              <select value={adding.role} onChange={(e) => setAdding({ ...adding, role: e.target.value as HubRole })}>
                {(Object.keys(ROLE_LABELS) as HubRole[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </label>
            <label>tinyauth username (optional)<input value={adding.ssoSubject} onChange={(e) => setAdding({ ...adding, ssoSubject: e.target.value })} /></label>
            <label className="span2">Hub password (optional if they use single sign-on; at least 10 characters)<input type="password" value={adding.password} onChange={(e) => setAdding({ ...adding, password: e.target.value })} autoComplete="new-password" /></label>
          </div>
          <div className="row gap"><button className="btn primary">Add</button></div>
        </form>
      </section>

      <NewPeopleSettings />

      <SsoAdmin />

      <FamiliesAdmin users={users} onChange={load} />

      <Invites onUsed={load} />

      <section>
        <h2>Signed-in devices</h2>
        {devices.map((d) => (
          <div key={d.id} className="source-row">
            <div className="track-main">
              <div className="track-title">{d.name} <span className="muted small">· {d.displayName}</span></div>
              <div className="track-sub">{d.platform} · signed in {when(d.createdAt)} · last seen {when(d.lastSeenAt)}</div>
            </div>
            <button className="btn small ghost" onClick={() => void ask(`Sign out ${d.name} (${d.displayName})?`).then((ok) => { if (ok) void (run(() => c.signOutDevice(d.id))); })}>Sign out</button>
          </div>
        ))}
      </section>

      <KidRulesSection />

      <KidSafeList />

      {canAudit && (
        <section>
          <h2>Activity</h2>
          <div className="hub-audit">
            {audit.map((a) => (
              <div key={a.id}><span className="muted">{when(a.at)}</span> <b>{a.actor ?? '—'}</b> {a.action.replace(/[._]/g, ' ')} {a.target ?? ''}</div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** Invite links: pick a role, send the link, and they choose their own username and password. */
function Invites({ onUsed }: { onUsed(): void }) {
  const c = hubClient();
  const [list, setList] = useState<HubInvite[]>([]);
  const [made, setMade] = useState<string>();
  const [form, setForm] = useState({ role: 'member' as HubRole, displayName: '', autodownload: false, days: 7 });
  const [err, setErr] = useState('');
  const load = () => c?.invites().then((r) => setList(r.invites)).catch((e) => setErr(errText(e)));
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `load` changes
  useEffect(() => {
    load();
  }, []);
  if (!c) return null;

  const make = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await c.createInvite({ ...form, displayName: form.displayName || undefined });
      setMade(r.url);
      setErr('');
      load();
    } catch (e) {
      setErr(errText(e));
    }
  };
  const open = list.filter((i) => !i.usedAt);
  const used = list.filter((i) => i.usedAt);

  return (
    <section>
      <h2>Invite someone</h2>
      <p className="muted small">
        Make a link and send it however you like. They open it, pick their own username and password, and get the role you chose.
        Each link works once. In the app they can paste it under Settings → Account → I have an invite.
      </p>
      {err && <div className="errors">{err}</div>}
      <form className="editor" onSubmit={make}>
        <div className="editor-grid">
          <label>Role
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as HubRole })}>
              {(Object.keys(ROLE_LABELS) as HubRole[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </label>
          <label>Their name (optional)<input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></label>
          <label>Link works for
            <select value={form.days} onChange={(e) => setForm({ ...form, days: Number(e.target.value) })}>
              {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'}</option>)}
            </select>
          </label>
          {form.role === 'member' && (
            <label className="check">
              <span className="switch"><input type="checkbox" checked={form.autodownload} onChange={(e) => setForm({ ...form, autodownload: e.target.checked })} /><span /></span>
              <small>Autodownload</small>
            </label>
          )}
        </div>
        <div className="row gap"><button className="btn primary">Make invite link</button></div>
      </form>
      {made && (
        <div className="editor invite-made">
          <p className="small">Send this link. It's only shown now.</p>
          <div className="row gap wrap">
            <input style={{ flex: 1, minWidth: 240 }} readOnly value={made} onFocus={(e) => e.target.select()} aria-label="Invite link" />
            <button className="btn small" onClick={() => void copyText(made)}>Copy</button>
            <button className="btn small ghost" onClick={() => setMade(undefined)}>Done</button>
          </div>
          <Qr text={made} />
        </div>
      )}
      {open.map((i) => (
        <div key={i.id} className="source-row">
          <div className="track-main">
            <div className="track-title">{i.displayName || 'Invite'} <span className="muted small">· {ROLE_LABELS[i.role]}{i.autodownload ? ', Autodownload' : ''}</span></div>
            <div className="track-sub">made by {i.createdBy ?? '—'} {when(i.createdAt)} · works until {when(i.expiresAt)}</div>
          </div>
          <button className="btn small ghost" onClick={() => c.cancelInvite(i.id).then(load, (e) => setErr(errText(e)))}>Cancel</button>
        </div>
      ))}
      {used.length > 0 && (
        <p className="muted small">
          Joined: {used.map((i) => `${i.usedBy ?? 'someone'} (${ROLE_LABELS[i.role]}, ${new Date(i.usedAt!).toLocaleDateString()})`).join(', ')}
          {' '}<button className="btn small ghost" onClick={() => { load(); onUsed(); }}>Refresh</button>
        </p>
      )}
    </section>
  );
}
