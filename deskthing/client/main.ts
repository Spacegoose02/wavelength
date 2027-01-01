import { DeskThing } from '@deskthing/client';
import qrcode from 'qrcode-generator';
import type { Action, Cover, Player, Screen } from '../shared/types.ts';

/**
 * The Car Thing's screen. It only draws what server/bridge.ts sends and passes the buttons back: the dial is the
 * volume, pressing it plays and pauses, and the four buttons on top are previous, play/pause, next and "which
 * player?". The back and settings buttons stay DeskThing's, to leave the app. Plain DOM, no framework: the Car Thing
 * is slow, and its browser is Chrome 69 (esbuild handles the syntax; newer browser features have to be avoided).
 */

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const show = (id: string, on: boolean) => $<HTMLElement>(id).toggleAttribute('hidden', !on);
const text = (id: string, t: string) => {
  if ($(id).textContent !== t) $(id).textContent = t;
};
const time = (s: number) => {
  const n = Math.max(0, Math.floor(s)), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(n % 60).padStart(2, '0')}`;
};

const PLAY = 'M7 4.500v15l12.500-7.500z', PAUSE = 'M6 5h4v14H6zM14 5h4v14h-4z';
/** A tap shows at once; what the Hub says is ignored this long, since it's still catching up. */
const TRUST_MS = 2500;
const VOLUME_STEP = 0.03;

let state: Extract<Screen, { screen: 'player' }> | undefined;
let cover: Cover = { key: '', image: null };
let qrFor = '';
/** When `state.player.position` was right. */
let asOf = 0;
let mine: { id: number; until: number; playing?: boolean; volume?: number; position?: number } = { id: 0, until: 0 };

const send = (type: string, payload?: unknown) => DeskThing.send({ type, payload } as never);
const position = (p: Player) => {
  const at = p.position + (p.state === 'playing' ? (Date.now() - asOf) / 1000 : 0);
  return p.duration ? Math.min(at, p.duration) : at;
};

/** Do something to the player, and show it before the Hub has heard of it. */
function act(action: Action, value?: number) {
  const p = state?.player;
  if (!p || p.state === 'idle') return;
  if (mine.id !== p.id || Date.now() > mine.until) mine = { id: p.id, until: 0 };
  mine.until = Date.now() + TRUST_MS;
  const at = position(p);
  p.position = at;
  asOf = Date.now();
  if (action === 'toggle') {
    mine.playing = p.state !== 'playing';
    p.state = mine.playing ? 'playing' : 'paused';
    // say which, so a second tap before the first has landed can't undo it
    action = mine.playing ? 'play' : 'pause';
  } else if (action === 'volume') p.volume = mine.volume = value!;
  else if (action === 'seek') p.position = mine.position = value!;
  else mine.position = undefined;
  send('wl-command', { action, value });
  draw();
}

let volumeTimer: number | undefined, volumeShown: number | undefined;
function turn(steps: number) {
  const p = state?.player;
  if (!p || p.state === 'idle') return;
  p.volume = Math.min(1, Math.max(0, p.volume + steps * VOLUME_STEP));
  mine = { ...(mine.id === p.id && Date.now() < mine.until ? mine : { id: p.id }), until: Date.now() + TRUST_MS, volume: p.volume };
  // a quick turn is one command, not twenty
  if (volumeTimer === undefined) {
    volumeTimer = window.setTimeout(() => {
      volumeTimer = undefined;
      if (state?.player && mine.volume !== undefined) act('volume', Math.round(mine.volume * 100) / 100);
    }, 150);
  }
  $('level').style.transform = `scaleX(${p.volume})`;
  text('percent', `${Math.round(p.volume * 100)}%`);
  $('volume').classList.add('on');
  clearTimeout(volumeShown);
  volumeShown = window.setTimeout(() => $('volume').classList.remove('on'), 1500);
}

function message(heading: string, words: string, pair?: { code: string; link: string; note?: string }) {
  show('player', false);
  show('picker', false);
  show('message', true);
  text('heading', heading);
  text('text', words);
  show('code', !!pair);
  show('qr', !!pair);
  show('note', !!pair?.note);
  text('note', pair?.note ?? '');
  if (!pair) return;
  text('code', pair.code);
  if (qrFor === pair.link) return;
  qrFor = pair.link;
  const qr = qrcode(0, 'M');
  qr.addData(pair.link);
  qr.make();
  $('qr').innerHTML = qr.createSvgTag({ margin: 0, scalable: true });
}

function draw() {
  if (!state) return;
  show('message', false);
  show('player', true);
  const p = state.player;
  const idle = !p?.title;
  $('player').classList.toggle('idle', idle);
  text('device', p ? p.name : 'No players open');
  text('title', idle ? (p ? 'Nothing playing' : 'Open Wavelength') : p!.live ?? p!.title!);
  text('artist', idle ? (p ? 'Play something in Wavelength' : 'on your PC, phone or TV') : (p!.live ? p!.title : p!.artist) ?? '');
  text('album', idle ? '' : p!.album ?? '');
  $('toggleicon').setAttribute('d', p?.state === 'playing' ? PAUSE : PLAY);
  const image = !idle && cover.key === state.coverKey ? cover.image : null;
  const img = $<HTMLImageElement>('cover');
  if (image && img.getAttribute('src') !== image) img.src = image;
  show('cover', !!image);
  show('nocover', !image);
  progress();
}

function progress() {
  const p = state?.player;
  if (!p?.title) return;
  const live = !p.duration;
  const at = position(p);
  $('fill').style.transform = `scaleX(${live ? 0 : at / p.duration})`;
  text('at', live ? 'LIVE' : time(at));
  text('of', live ? '' : time(p.duration));
}

function drawPicker() {
  if (!state) return;
  const box = $('choices');
  box.textContent = '';
  const add = (name: string, small: string, on: boolean, value: string | null) => {
    const b = document.createElement('button'), s = document.createElement('small');
    b.type = 'button';
    b.textContent = name;
    s.textContent = small;
    b.appendChild(s);
    b.classList.toggle('on', on);
    b.onclick = () => {
      send('wl-pick', value);
      show('picker', false);
    };
    box.appendChild(b);
  };
  const open = state.players.some((p) => p.name === state!.picked);
  add('Whatever is playing', '', !open, null);
  for (const p of state.players) add(p.name, p.state, p.name === state.picked, p.name);
}
/** In the list, the dial moves between players and pressing it picks one. */
const picking = () => !$('picker').hasAttribute('hidden');
function movePick(way: number) {
  const all = Array.from($('choices').children) as HTMLElement[];
  const to = all[Math.min(all.length - 1, Math.max(0, all.findIndex((b) => b.classList.contains('on')) + way))];
  for (const b of all) b.classList.toggle('on', b === to);
  to?.scrollIntoView({ block: 'nearest' });
}
const togglePicker = () => {
  if (!state) return;
  const open = !picking();
  if (open) drawPicker();
  show('picker', open);
};

DeskThing.on('wl-screen' as never, ((m: { payload: Screen }) => {
  heard = true;
  const s = m.payload;
  if (s.screen !== 'player') {
    state = undefined;
    if (s.screen === 'setup') message('Almost there', "On your computer, open DeskThing's settings for Wavelength and enter your Hub address.");
    else if (s.screen === 'pair') message('Sign in', `Scan this with your phone, or open ${s.url.replace(/^https?:\/\//, '')} and enter:`, s);
    else message("Can't show your music", s.message);
    return;
  }
  const p = s.player;
  const before = state?.player;
  const seeking = mine.position !== undefined && before && s.coverKey === state?.coverKey ? position(before) : undefined;
  state = s;
  asOf = Date.now();
  if (p && p.id === mine.id && Date.now() < mine.until) {
    if (mine.volume !== undefined) p.volume = mine.volume;
    if (seeking !== undefined) p.position = seeking;
    if (mine.playing !== undefined && p.state !== 'idle') p.state = mine.playing ? 'playing' : 'paused';
  }
  draw();
}) as never);

DeskThing.on('wl-cover' as never, ((m: { payload: Cover }) => {
  cover = m.payload;
  draw();
}) as never);

$('prev').onclick = () => act('prev');
$('toggle').onclick = () => act('toggle');
$('next').onclick = () => act('next');
$('device').onclick = togglePicker;
$('seek').onclick = (e) => {
  const d = state?.player?.duration;
  const box = $('seek').getBoundingClientRect();
  if (d) act('seek', Math.round(d * Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))));
};

const KEYS: Record<string, () => void> = {
  Digit1: () => act('prev'),
  Digit2: () => act('toggle'),
  Digit3: () => act('next'),
  Digit4: togglePicker,
  Enter: () => (picking() ? $('choices').querySelector<HTMLElement>('.on')?.click() : act('toggle')),
};
DeskThing.overrideKeys([...Object.keys(KEYS), 'wheel']);
window.addEventListener('keydown', (e) => {
  const run = KEYS[e.code];
  if (!run) return;
  // Enter would also press whichever button was touched last
  e.preventDefault();
  if (!e.repeat) run();
});
// the dial turns sideways; a mouse wheel in a browser turns up and down
window.addEventListener('wheel', (e) => {
  e.preventDefault();
  const way = Math.sign(e.deltaX || -e.deltaY);
  if (!way) return;
  if (picking()) movePick(e.deltaX ? way : -way);
  else turn(way);
}, { passive: false });
// buttons only reach this page while it has the focus
window.addEventListener('pointerdown', () => window.focus());
window.focus();

setInterval(() => state?.player?.state === 'playing' && progress(), 500);

// DeskThing may still be starting the other half, so ask until it answers
let heard = false;
const hello = () => {
  if (heard) return;
  send('wl-hello');
  setTimeout(hello, 2000);
};
hello();
