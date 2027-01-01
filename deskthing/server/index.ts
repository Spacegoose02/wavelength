import { DeskThing } from '@deskthing/server';
import { type AppSettings, DESKTHING_EVENTS, SETTING_TYPES, SongAbilities, type SongData11 } from '@deskthing/types';
import type { Action, Command, Cover, Screen } from '../shared/types.ts';
import { Bridge, type Saved } from './bridge.ts';

/**
 * The half that runs on the computer, inside DeskThing (docs/CAR-THING.md): gives the Bridge its settings and saved
 * sign-in, and passes messages to and from the Car Thing. It's also an audio source, so DeskThing's own music
 * buttons and other DeskThing apps work with Wavelength once it's picked as the source.
 */

interface Message { type?: string; request?: string; payload?: unknown }

const bridge = new Bridge({
  screen: (s) => {
    DeskThing.send({ type: 'wl-screen', payload: s });
    sendSong(s);
  },
  cover: (c) => {
    image = c;
    DeskThing.send({ type: 'wl-cover', payload: c });
  },
  // DeskThing merges what it's given into what it has, so a token that's gone has to be sent as empty
  save: (s) => DeskThing.saveData({ hub: s.hub ?? '', token: s.token ?? '', picked: s.picked ?? '' }),
  log: (m) => console.warn(`Wavelength: ${m}`),
});

/** Settings that arrive before the saved sign-in is read would look like a new Hub, and lose it. */
let ready = false;
let image: Cover = { key: '', image: null };
let position = 0;
let songSent = '';

/** DeskThing's own "now playing": milliseconds, and volume out of 100. */
function sendSong(s: Screen) {
  if (s.screen !== 'player' || !s.player?.title) return;
  const p = s.player;
  position = p.position;
  const thumbnail = image.key === s.coverKey ? image.image : null;
  const key = JSON.stringify([s.coverKey, !!thumbnail, p.state, p.volume, Math.round(p.position / 10)]);
  if (key === songSent) return;
  songSent = key;
  const song: SongData11 = {
    version: 2,
    track_name: p.live ?? p.title!,
    artist: (p.live ? p.title : p.artist) ?? null,
    album: p.album ?? null,
    playlist: null,
    playlist_id: null,
    shuffle_state: null,
    repeat_state: 'off',
    is_playing: p.state === 'playing',
    source: 'wavelength',
    abilities: [SongAbilities.PLAY, SongAbilities.PAUSE, SongAbilities.NEXT, SongAbilities.PREVIOUS, SongAbilities.REWIND, SongAbilities.FAST_FORWARD, SongAbilities.CHANGE_VOLUME],
    track_duration: p.duration * 1000,
    track_progress: p.position * 1000,
    volume: Math.round(p.volume * 100),
    thumbnail,
    device: p.name,
    device_id: String(p.id),
    id: s.coverKey,
  };
  DeskThing.sendSong(song);
}

/** DeskThing answers within half a second or not at all, and asks for patience while it starts. */
async function patiently<T>(ask: () => Promise<T | null | undefined>): Promise<T | null> {
  for (let i = 0; i < 6; i++) {
    const got = await ask();
    if (got) return got;
  }
  return null;
}

const addressIn = (s: unknown) => {
  const v = (s as AppSettings | null)?.hubUrl?.value;
  return typeof v === 'string' ? v : undefined;
};

DeskThing.on(DESKTHING_EVENTS.START, async () => {
  await DeskThing.initSettings({
    hubUrl: {
      id: 'hubUrl',
      type: SETTING_TYPES.STRING,
      label: 'Hub address',
      description: "Your Wavelength Hub's address, such as https://hub.example.com or 192.168.1.10:7780. The Car Thing then shows a code to sign in with.",
      value: '',
    },
  });
  const settings = await patiently(() => DeskThing.getSettings());
  const data = (await patiently(() => DeskThing.getData())) as Record<string, unknown> | null;
  const text = (k: string) => (typeof data?.[k] === 'string' && data[k] ? (data[k] as string) : undefined);
  const saved: Saved = { hub: text('hub'), token: text('token'), picked: text('picked') ?? null };
  ready = true;
  bridge.start(addressIn(settings) ?? '', saved);
});

DeskThing.on(DESKTHING_EVENTS.STOP, () => {
  ready = false;
  bridge.stop();
});

DeskThing.on(DESKTHING_EVENTS.SETTINGS, (m: Message) => {
  const url = addressIn(m.payload);
  if (ready && url !== undefined) bridge.setHub(url);
});

// from the Car Thing's screen (client/main.ts)
DeskThing.on('wl-hello', () => bridge.hello());
DeskThing.on('wl-command', (m: Message) => {
  const c = m.payload as Command;
  void bridge.command(c.action, c.value);
});
DeskThing.on('wl-pick', (m: Message) => bridge.pick(typeof m.payload === 'string' ? m.payload : null));

// from DeskThing's own music controls, when Wavelength is its audio source
const SIMPLE: Record<string, Action> = { next: 'next', previous: 'prev', play: 'play', pause: 'pause', stop: 'pause' };
DeskThing.on('set', (m: Message) => {
  const n = Number(m.payload);
  const req = m.request ?? '';
  if (SIMPLE[req]) void bridge.command(SIMPLE[req]);
  else if (req === 'seek' && Number.isFinite(n)) void bridge.command('seek', n / 1000);
  else if (req === 'volume' && Number.isFinite(n)) void bridge.command('volume', n / 100);
  else if (req === 'fast_forward') void bridge.command('seek', position + 15);
  else if (req === 'rewind') void bridge.command('seek', Math.max(0, position - 15));
});
DeskThing.on('get', () => {
  songSent = '';
  bridge.hello();
});
