import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { AutoBackups } from '../src/autoBackup.ts';
import { openDb } from '../src/db.ts';
import { json, seeded } from './helpers.ts';

const at = (s: string) => new Date(s).getTime();

test('nightly backups: one around 3 AM, again after a missed night, the newest few kept', () => {
  const db = openDb(':memory:');
  const dir = join(mkdtempSync(join(tmpdir(), 'wl-ab-')), 'nested');
  let now = at('2026-11-30T14:00:00');
  const b = new AutoBackups(db, dir, false, () => now);
  // none yet: one straight away (the Hub may have been off at 3 AM)
  assert.equal(b.due(), true);
  b.tick();
  assert.equal(b.files().length, 1);
  assert.equal(b.due(), false);
  // 3 AM but only 13 hours later: not yet; the next night it is
  now = at('2026-12-01T03:10:00');
  assert.equal(b.due(), false);
  now = at('2026-12-02T03:10:00');
  assert.equal(b.due(), true);
  // copies made over many nights: only `keep` stay
  b.configure({ keep: 3 });
  for (let d = 2; d <= 8; d++) {
    now = at(`2026-12-0${d}T03:05:00`);
    b.run();
  }
  const names = b.files().map((f) => f.name);
  assert.deepEqual(names, ['wavelength-hub-2026-12-08-0305.db', 'wavelength-hub-2026-12-07-0305.db', 'wavelength-hub-2026-12-06-0305.db']);
  assert.equal(readdirSync(dir).some((n) => n.endsWith('.part')), false);
  // the copy is a real database
  const copy = openDb(join(dir, names[0]));
  assert.ok(copy.prepare("SELECT name FROM sqlite_master WHERE name = 'users'").get());
  // off: never due
  b.configure({ on: false });
  now = at('2026-12-20T03:00:00');
  assert.equal(b.due(), false);
  assert.throws(() => b.configure({ keep: 0 }));
  // other files in the folder are left alone
  writeFileSync(join(dir, 'notes.txt'), 'mine');
  b.configure({ keep: 1 });
  assert.equal(existsSync(join(dir, 'notes.txt')), true);
  assert.equal(b.files().length, 1);
});

test('admins see, change, run and download nightly backups; members can’t', async () => {
  const { app, tokens } = await seeded();
  const st = await json(app, 'GET', '/api/admin/backups', { token: tokens.admin });
  assert.equal(st.status, 200);
  assert.equal(st.body.on, true);
  assert.equal(st.body.keep, 7);
  assert.equal((await json(app, 'GET', '/api/admin/backups', { token: tokens.member })).status, 403);
  const changed = await json(app, 'PUT', '/api/admin/backups', { token: tokens.admin, body: { keep: 14, on: false } });
  assert.equal(changed.body.keep, 14);
  assert.equal(changed.body.on, false);
  assert.equal((await json(app, 'PUT', '/api/admin/backups', { token: tokens.admin, body: { keep: 999 } })).status, 400);
  const ran = await json(app, 'POST', '/api/admin/backups/run', { token: tokens.admin });
  assert.equal(ran.status, 200);
  assert.equal(ran.body.files.length, 1);
  const got = await app.inject({ method: 'GET', url: `/api/admin/backups/${ran.body.files[0].name}`, headers: { authorization: `Bearer ${tokens.admin}` } });
  assert.equal(got.statusCode, 200);
  assert.equal(got.rawPayload.subarray(0, 15).toString(), 'SQLite format 3');
  assert.equal((await json(app, 'GET', '/api/admin/backups/..%2Fhub.db', { token: tokens.admin })).status, 404);
});
