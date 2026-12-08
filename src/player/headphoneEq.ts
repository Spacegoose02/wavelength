/**
 * Headphone correction: a parametric EQ that flattens one headphone model's frequency response, from the free
 * AutoEq project (github.com/jaakkopasanen/AutoEq). It runs after the 10-band EQ, as its own chain of filters
 * in `engine.ts`, so the user's EQ (and its presets) still shape the sound on top of a neutral headphone.
 *
 * The list of models (`results/INDEX.md`, ~8,800 entries) is fetched when the picker opens; the chosen
 * profile's filters are saved in the settings, so it keeps working offline. Saved per device, not synced:
 * a phone and a desktop are usually used with different headphones.
 */
import { http } from '../lib/http';

export type HpFilterType = 'peaking' | 'lowshelf' | 'highshelf' | 'lowpass' | 'highpass';

export interface HpFilter {
  type: HpFilterType;
  /** centre or corner frequency, Hz */
  freq: number;
  q: number;
  /** dB; ignored by lowpass and highpass */
  gain: number;
}

export interface HeadphoneEq {
  enabled: boolean;
  /** model name as AutoEq lists it, or the imported file's name */
  name: string;
  /** who measured it ("oratory1990", "crinacle on GRAS 43AG-7"), or 'Imported file' */
  source: string;
  /** dB, usually negative: AutoEq's headroom so the boosts don't clip */
  preamp: number;
  filters: HpFilter[];
}

export const DEFAULT_HEADPHONE_EQ: HeadphoneEq = { enabled: false, name: '', source: '', preamp: 0, filters: [] };

/** How many filters the engine builds; AutoEq's profiles use 10. Extra filters in a file are ignored. */
export const HP_MAX_FILTERS = 16;

const RAW = 'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/';
export const AUTOEQ_INDEX_URL = `${RAW}INDEX.md`;

export interface HeadphoneEntry {
  name: string;
  /** measurer, plus the rig when AutoEq names one */
  source: string;
  /** folder under results/, URL-encoded as in INDEX.md */
  path: string;
}

/** One INDEX.md line: `- [Sennheiser HD 600](./oratory1990/over-ear/Sennheiser%20HD%20600) by oratory1990` */
const INDEX_LINE = /^- \[(.+)\]\(\.\/(.+)\) by (.+)$/;

export function parseIndex(md: string): HeadphoneEntry[] {
  const out: HeadphoneEntry[] = [];
  for (const line of md.split('\n')) {
    const m = INDEX_LINE.exec(line.trim());
    if (!m || m[2].split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) continue;
    out.push({ name: m[1], path: m[2], source: m[3] });
  }
  return out;
}

/** The profile's ParametricEQ.txt: `<folder>/<model> ParametricEQ.txt`, the model being the folder's last part. */
export function parametricUrl(e: HeadphoneEntry): string {
  const folder = e.path.split('/').pop()!;
  let model: string;
  try {
    model = decodeURIComponent(folder);
  } catch {
    model = folder;
  }
  return `${RAW}${e.path}/${encodeURIComponent(`${model} ParametricEQ.txt`)}`;
}

const TYPES: Record<string, HpFilterType> = { PK: 'peaking', PEQ: 'peaking', LSC: 'lowshelf', LS: 'lowshelf', HSC: 'highshelf', HS: 'highshelf', LP: 'lowpass', LPQ: 'lowpass', HP: 'highpass', HPQ: 'highpass' };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Parse an Equalizer APO parametric file (what AutoEq writes as ParametricEQ.txt):
 *   Preamp: -6.4 dB
 *   Filter 1: ON LSC Fc 105 Hz Gain 6.6 dB Q 0.70
 * Filters that are OFF, of an unknown type or out of range are skipped; values are clamped. Returns null when
 * the text has no usable filter.
 */
export function parseParametric(text: string): { preamp: number; filters: HpFilter[] } | null {
  let preamp = 0;
  const filters: HpFilter[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const pre = /^Preamp:\s*(-?\d+(?:\.\d+)?)\s*dB/i.exec(line);
    if (pre) {
      preamp = clamp(Number(pre[1]), -30, 6);
      continue;
    }
    const f = /^Filter(?:\s*\d+)?:\s*ON\s+([A-Z]+)\s+Fc\s+(\d+(?:\.\d+)?)\s*Hz(?:\s+Gain\s+(-?\d+(?:\.\d+)?)\s*dB)?(?:\s+Q\s+(\d+(?:\.\d+)?))?/i.exec(line);
    if (!f) continue;
    const type = TYPES[f[1].toUpperCase()];
    const freq = Number(f[2]);
    if (!type || !(freq >= 10 && freq <= 22000)) continue;
    const q = f[4] ? clamp(Number(f[4]), 0.1, 20) : type === 'peaking' ? 1.41 : 0.71;
    filters.push({ type, freq, q, gain: clamp(Number(f[3] ?? 0), -30, 30) });
    if (filters.length === HP_MAX_FILTERS) break;
  }
  return filters.length ? { preamp, filters } : null;
}

let index: Promise<HeadphoneEntry[]> | null = null;

/** AutoEq's list of models, fetched once per session. */
export function loadHeadphoneIndex(): Promise<HeadphoneEntry[]> {
  index ??= http(AUTOEQ_INDEX_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`AutoEq list: HTTP ${r.status}`);
      return r.text();
    })
    .then(parseIndex)
    .catch((e) => {
      index = null; // try again next time
      throw e;
    });
  return index;
}

/** Fetch one model's correction, ready to save as the `headphones` setting. */
export async function loadHeadphoneProfile(e: HeadphoneEntry): Promise<HeadphoneEq> {
  const r = await http(parametricUrl(e));
  if (!r.ok) throw new Error(`AutoEq profile: HTTP ${r.status}`);
  const p = parseParametric(await r.text());
  if (!p) throw new Error("That profile has no filters Wavelength can use.");
  return { enabled: true, name: e.name, source: e.source, ...p };
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Models matching every word of `query` (in any order), names starting with the query first, then shorter
 * names; `limit` results. Measurers are searched too ("hd 600 oratory").
 */
export function searchHeadphones(list: HeadphoneEntry[], query: string, limit = 40): HeadphoneEntry[] {
  const q = norm(query);
  if (!q) return [];
  const words = q.split(' ');
  const hits: { e: HeadphoneEntry; score: number }[] = [];
  for (const e of list) {
    const name = norm(e.name);
    const hay = `${name} ${norm(e.source)}`;
    if (!words.every((w) => hay.includes(w))) continue;
    // the most trusted measurements first for the same model
    const pref = /^oratory1990/.test(e.source) ? 0 : /^crinacle/.test(e.source) ? 1 : /^Rtings/.test(e.source) ? 2 : 3;
    hits.push({ e, score: (name === q ? 0 : name.startsWith(q) ? 1000 : 2000) + name.length * 4 + pref });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((h) => h.e);
}
