import { askText } from '../lib/dialogs';
import { useEffect, useState } from 'react';
import { loadHubServices } from '../lib/hubServices';
import { ServiceFamilies } from './Families';
import type { HubAccess as Access, HubAdminService, HubAdminUser } from '../sources/hub';
import { hubClient } from '../store/hub';
import { ROLE_LABELS, errText } from './hubShared';

/**
 * Settings for a Wavelength Hub (docs/HUB.md), split by page: signing in (HubSignIn.tsx), Settings → Account
 * (HubAccount.tsx), Settings → Users (HubUsers.tsx) and kid rules (HubKids.tsx). This file keeps who may use a
 * server kept on the Hub, and re-exports the pages so importers don't need to know the split.
 */

const ACCESS_LABELS: Record<Access, string> = { everyone: 'Everyone', admins: 'Admins only', chosen: 'People I choose' };

/**
 * Who may use a server kept on the Hub, and personal logins (their own Plex token or Audiobookshelf key,
 * so their progress and history are their own). Shown under the server in Settings → Sources while an
 * admin edits it.
 */
export function HubAccess({ serviceId, kind }: { serviceId: number; kind: string }) {
  const [svc, setSvc] = useState<HubAdminService>();
  const [users, setUsers] = useState<HubAdminUser[]>([]);
  const [err, setErr] = useState('');
  const c = hubClient();
  const ownable = kind === 'plex' || kind === 'audiobookshelf';

  const run = async (f: () => Promise<{ service: HubAdminService } | void>) => {
    try {
      const r = await f();
      if (r) setSvc(r.service);
      setErr('');
      await loadHubServices();
    } catch (e) {
      setErr(errText(e));
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `c`, `c.adminServices`, `c.users` change
  useEffect(() => {
    if (!c) return;
    Promise.all([c.adminServices(), c.users()])
      .then(([s, u]) => {
        setSvc(s.services.find((x) => x.id === serviceId));
        setUsers(u.users);
      })
      .catch((e) => setErr(errText(e)));
  }, [serviceId]);
  if (!c || !svc) return err ? <div className="errors">{err}</div> : null;

  return (
    <div className="editor">
      <h3>Who can use it</h3>
      {err && <div className="errors">{err}</div>}
      {svc.unreadable && <div className="errors">The Hub can't read the saved login (its secret key changed). Enter it again and save.</div>}
      <label>Access
        <select value={svc.access} onChange={(e) => run(() => c.updateService(svc.id, { access: e.target.value as Access }))}>
          {(Object.keys(ACCESS_LABELS) as Access[]).map((a) => <option key={a} value={a}>{ACCESS_LABELS[a]}</option>)}
        </select>
      </label>
      {(svc.access !== 'admins' || ownable) && users.map((u) => {
        const entry = svc.users.find((x) => x.userId === u.id);
        const own = !!entry?.secretsSet.length;
        // a switch that's off wins over the access (hub/src/services.ts setServiceAccess); it keeps their own login
        const canUse = entry?.allowed !== false && (svc.access === 'everyone' || !!entry);
        return (
          <div key={u.id} className="source-row">
            <div className="hub-avatar">{u.displayName.slice(0, 1).toUpperCase()}</div>
            <div className="track-main">
              <div className="track-title">{u.displayName}</div>
              <div className="track-sub">{ROLE_LABELS[u.role]}{own ? ' · own login' : ''}{entry?.unreadable ? ' · login unreadable, set it again' : ''}</div>
            </div>
            {svc.access !== 'admins' && u.role !== 'admin' && (
              <label className="check">
                <span className="switch"><input type="checkbox" checked={canUse} onChange={(e) => run(() => c.setServiceAccess(svc.id, u.id, e.target.checked))} /><span /></span>
                <small>Can use</small>
              </label>
            )}
            {ownable && (
              <button className="btn small" onClick={async () => {
                const token = (await askText(`${u.displayName}'s own ${kind === 'plex' ? 'Plex token' : 'Audiobookshelf API key'} (empty to use the shared one):`, { password: true, ok: 'Save' }));
                if (token !== null) run(() => c.setServiceUser(svc.id, u.id, { token: token.trim() || null }));
              }}>Own login</button>
            )}
          </div>
        );
      })}
      <ServiceFamilies serviceId={svc.id} chosen={svc.families ?? []} onSaved={(families) => setSvc({ ...svc, families })} />
      <p className="muted small">Admins can always use every server. Turning someone off keeps their own login for when you turn them back on. With an own login, that person gets it instead of the shared one{svc.access === 'chosen' ? ', and setting one also lets them use the server' : ''}.</p>
    </div>
  );
}

export { AccountTab } from './HubAccount';
export { KidRulesSection } from './HubKids';
export { SignedOut } from './HubSignIn';
export { UsersTab } from './HubUsers';
