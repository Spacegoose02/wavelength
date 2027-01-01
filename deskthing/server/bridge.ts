import type { Action, Command, Cover, Player, Screen } from '../shared/types.ts';
import * as hubApi from './hub.ts';

/**
 * Keeps the Car Thing's screen up to date: signs in to the Hub with a pairing code, asks it what the person's devices
 * are playing, and passes on the buttons. Knows nothing about DeskThing itself (index.ts does), so it can be tested.
 */

export interface Saved { /** the Hub the token belongs to */ hub?: string; token?: string; picked?: string | null }
export interface Out {
  screen(s: Screen): void;
  cover(c: Cover): void;
  save(s: Saved): void;
  log(message: string): void;
}

/** Players report a change about a second after it happens, so the Hub is asked again shortly after a command. */
const AFTER_COMMAND_MS = 1000;
const POLL_MS = 2000;
const RETRY_MS = 5000;

const coverKey = (p: Player | null) => (p?.title ? [p.id, p.title, p.artist, p.album, p.cover, p.live].join('\n') : '');

export class Bridge {
  private out: Out;
  private hub = '';
  private saved: Saved = {};
  private pairing: (hubApi.Pairing & { until: number }) | null = null;
  private note: string | undefined;
  private last: Screen = { screen: 'setup' };
  private lastCover: Cover = { key: '', image: null };
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** goes up when the address changes or the app stops, so an answer that was on its way is dropped */
  private run = 0;
  private current: Player | null = null;
  private misses = 0;

  constructor(out: Out) {
    this.out = out;
  }

  start(hub: string, saved: Saved) {
    this.saved = saved;
    this.setHub(hub, true);
  }

  stop() {
    this.run++;
    clearTimeout(this.timer);
  }

  setHub(typed: string, force = false) {
    const hub = hubApi.hubAddress(typed);
    if (hub === this.hub && !force) return;
    this.hub = hub;
    this.pairing = null;
    this.note = undefined;
    this.current = null;
    // a token only ever goes to the Hub that gave it
    if (hub && this.saved.hub !== hub) this.save({ hub, token: undefined });
    this.tickSoon(0);
  }

  /** The Car Thing opened the app: send everything again. */
  hello() {
    this.out.screen(this.last);
    this.out.cover(this.lastCover);
  }

  /** Show one player by name, or (null) whichever is playing. */
  pick(name: string | null) {
    this.save({ picked: name });
    this.tickSoon(0);
  }

  async command(action: Action, value?: number) {
    const { token } = this.saved;
    const p = this.current;
    if (!token || !p) return;
    const c: Command = { action, ...(value !== undefined && Number.isFinite(value) ? { value } : {}) };
    try {
      await hubApi.command(this.hub, token, p.id, c);
    } catch (e) {
      this.out.log(`${action} failed: ${(e as Error).message}`);
    }
    this.tickSoon(AFTER_COMMAND_MS);
  }

  private save(s: Saved) {
    this.saved = { ...this.saved, ...s };
    this.out.save(this.saved);
  }

  private show(s: Screen) {
    this.last = s;
    this.out.screen(s);
  }

  private tickSoon(ms: number) {
    clearTimeout(this.timer);
    const run = ++this.run;
    this.timer = setTimeout(() => void this.tick(run), ms);
  }

  private async tick(run: number) {
    let wait = POLL_MS;
    try {
      if (!this.hub) return this.show({ screen: 'setup' });
      wait = this.saved.token ? await this.refresh(run, this.saved.token) : await this.pair(run);
      this.misses = 0;
    } catch (e) {
      if (run !== this.run) return;
      wait = RETRY_MS;
      if ((e as hubApi.HubError).status === 401 && this.saved.token) {
        // signed out on the Hub: ask for a new code
        this.save({ token: undefined });
        wait = 0;
      } else {
        this.out.log((e as Error).message);
        // one missed answer isn't worth taking the song off the screen
        if (++this.misses > 1 || this.last.screen !== 'player') this.show({ screen: 'error', message: (e as Error).message });
      }
    }
    if (run === this.run) this.timer = setTimeout(() => void this.tick(run), wait);
  }

  private async pair(run: number): Promise<number> {
    const hub = this.hub;
    if (!this.pairing || Date.now() > this.pairing.until) {
      const p = await hubApi.startPairing(hub);
      if (run !== this.run) return 0;
      this.pairing = { ...p, until: Date.now() + p.expiresIn * 1000 };
    } else {
      const r = await hubApi.pollPairing(hub, this.pairing.deviceCode);
      if (hub !== this.hub) return 0;
      // an approved code works once, so the token is kept even if something else started meanwhile
      if (r.status === 'approved') {
        this.pairing = null;
        this.note = undefined;
        this.save({ token: r.token });
        return 0;
      }
      if (run !== this.run) return 0;
      if (r.status !== 'pending') {
        this.pairing = null;
        this.note = r.status === 'family' ? "That was a family sign-in. Use your own profile's sign-in instead" : r.status === 'denied' ? 'That sign-in was turned down. Here is a new code' : undefined;
        return 0;
      }
    }
    this.show({ screen: 'pair', code: this.pairing.userCode, url: this.pairing.verificationUrl, link: this.pairing.verificationUrlComplete, note: this.note });
    return this.pairing.interval * 1000;
  }

  private async refresh(run: number, token: string): Promise<number> {
    const list = await hubApi.players(this.hub, token);
    if (run !== this.run) return 0;
    this.current = this.choose(list);
    const key = coverKey(this.current);
    this.show({
      screen: 'player',
      player: this.current,
      players: list.map(({ id, name, state }) => ({ id, name, state })),
      picked: this.saved.picked ?? null,
      coverKey: key,
    });
    if (key !== this.lastCover.key) await this.sendCover(run, token, key);
    return POLL_MS;
  }

  private async sendCover(run: number, token: string, key: string) {
    const image = this.current && key ? await hubApi.cover(this.hub, token, this.current).catch(() => null) : null;
    // the next round asks again when the song changed while this was loading
    if (run !== this.run) return;
    this.lastCover = { key, image };
    this.out.cover(this.lastCover);
  }

  /** The picked player while it's open; else the one playing, staying with the last one so a pause doesn't jump away. */
  private choose(list: Player[]): Player | null {
    const before = list.find((p) => p.id === this.current?.id);
    return (
      list.find((p) => p.name === this.saved.picked) ??
      (before?.state === 'playing' ? before : undefined) ??
      list.find((p) => p.state === 'playing') ??
      (before?.state === 'paused' ? before : undefined) ??
      list.find((p) => p.state === 'paused') ??
      before ?? list[0] ?? null
    );
  }
}
