import type { HubRole } from '../sources/hub';

/** Small helpers shared by the Hub settings pages (HubSettings.tsx and the files split from it). */

export const ROLE_LABELS: Record<HubRole, string> = { admin: 'Admin', member: 'Member', kid: 'Kid' };

export const errText = (e: unknown) => String((e as Error)?.message ?? e);

export const when = (t?: number | null) => (t ? new Date(t).toLocaleString() : 'never');
