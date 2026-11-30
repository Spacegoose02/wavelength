import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './db.ts';

/**
 * Nightly copies of the Hub's database (docs/HUB.md "Backups"). With Navidrome off, hearts, plays, playlists, play
 * queues and the catalog live only here, so the Hub copies its database to a folder once a night (about 3 AM,
 * the Hub's time zone; on the next start if it was off then) and keeps the newest few. Each copy is the same file
 * as Settings → Server → Download backup, so it restores the same way.
 *
 * The folder is `WAVELENGTH_BACKUP_DIR`, else `backups` in the data folder. Point it at another disk (a second
 * mount in Docker) so a failed disk doesn't take the copies with it. Admins can turn it off and choose how many
 * to keep in the app; the folder can only be set on the server.
 */

const TICK_MS = 15 * 60_000;
const HOUR = 3;
const DAY_MS = 24 * 60 * 60_000;
const NAME = /^wavelength-hub-(\d{4}-\d{2}-\d{2}-\d{4})\.db$/;
const ON_KEY = 'backups.auto';
const KEEP_KEY = 'backups.keep';
export const DEFAULT_KEEP = 7;

export interface BackupFile {
  name: string;
  bytes: number;
  at: number;
}

export interface BackupStatus {
  on: boolean;
  keep: number;
  /** the folder, as the Hub sees it */
  dir: string;
  /** the folder came from WAVELENGTH_BACKUP_DIR */
  dirFromEnv: boolean;
  files: BackupFile[];
  lastAt: number | null;
  lastError: string | null;
  running: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;

export class AutoBackups {
  private timer?: NodeJS.Timeout;
  private lastError: string | null = null;
  private running = false;

  private db: Db;
  readonly dir: string;
  readonly dirFromEnv: boolean;
  private now: () => number;

  constructor(db: Db, dir: string, dirFromEnv: boolean, now: () => number = Date.now) {
    this.db = db;
    this.dir = dir;
    this.dirFromEnv = dirFromEnv;
    this.now = now;
  }

  private setting(key: string): string | undefined {
    return (this.db.prepare('SELECT value FROM hub_settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;
  }
  private save(key: string, value: string) {
    this.db.prepare('INSERT INTO hub_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  on(): boolean {
    return this.setting(ON_KEY) !== 'false';
  }
  keep(): number {
    const n = Number(this.setting(KEEP_KEY));
    return Number.isInteger(n) && n >= 1 && n <= 60 ? n : DEFAULT_KEEP;
  }
  configure(v: { on?: boolean; keep?: number }) {
    if (v.on !== undefined) this.save(ON_KEY, String(!!v.on));
    if (v.keep !== undefined) {
      if (!Number.isInteger(v.keep) || v.keep < 1 || v.keep > 60) throw new Error('Keep between 1 and 60 backups');
      this.save(KEEP_KEY, String(v.keep));
      this.prune();
    }
  }

  /** The copies in the folder, newest first. */
  files(): BackupFile[] {
    let names: string[];
    try {
      names = readdirSync(this.dir);
    } catch {
      return [];
    }
    const out: BackupFile[] = [];
    for (const name of names) {
      if (!NAME.test(name)) continue;
      try {
        const s = statSync(join(this.dir, name));
        // when it was made, from its name (the Hub's local time); copied files keep that, unlike their mtime
        const [, y, mo, d, h, mi] = /(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})/.exec(name)!.map(Number);
        out.push({ name, bytes: s.size, at: new Date(y, mo - 1, d, h, mi).getTime() });
      } catch {
        // gone while looking
      }
    }
    return out.sort((a, b) => b.name.localeCompare(a.name));
  }

  /** A copy's full path, for downloading it; null for a name that isn't one of them. */
  pathOf(name: string): string | null {
    return NAME.test(name) && this.files().some((f) => f.name === name) ? join(this.dir, name) : null;
  }

  status(): BackupStatus {
    const files = this.files();
    return { on: this.on(), keep: this.keep(), dir: this.dir, dirFromEnv: this.dirFromEnv, files, lastAt: files[0]?.at ?? null, lastError: this.lastError, running: this.running };
  }

  /** Make a copy now, then drop the oldest past `keep`. */
  run(): BackupFile {
    if (this.running) throw new Error('A backup is being made already');
    this.running = true;
    const name = `wavelength-hub-${stamp(new Date(this.now()))}.db`;
    const file = join(this.dir, name);
    const tmp = join(this.dir, `.${name}.part`);
    try {
      mkdirSync(this.dir, { recursive: true });
      rmSync(tmp, { force: true });
      this.db.prepare('VACUUM INTO ?').run(tmp);
      rmSync(file, { force: true });
      renameSync(tmp, file);
      this.lastError = null;
      this.prune();
      return { name, bytes: statSync(file).size, at: this.now() };
    } catch (e) {
      rmSync(tmp, { force: true });
      this.lastError = (e as Error).message;
      throw e;
    } finally {
      this.running = false;
    }
  }

  private prune() {
    for (const f of this.files().slice(this.keep())) rmSync(join(this.dir, f.name), { force: true });
  }

  /** Is one due: it's about 3 AM and there's none from the last 20 hours, or there's none from the last day at all. */
  due(): boolean {
    if (!this.on()) return false;
    const last = this.files()[0]?.at ?? 0;
    const since = this.now() - last;
    return since > DAY_MS + 2 * 60 * 60_000 || (new Date(this.now()).getHours() === HOUR && since > 20 * 60 * 60_000);
  }

  tick() {
    if (!this.due() || this.running) return;
    try {
      this.run();
    } catch {
      // kept in lastError, shown on Settings → Server; tried again next tick
    }
  }

  start() {
    this.timer ??= setInterval(() => this.tick(), TICK_MS);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
