import type { ReactNode } from 'react';
import { scale } from './scale';
import { DinoFoot, Hoof, WebbedFoot } from './bodiesRaccoonToFlamingo';
import { type Figure, Foot, type P, Pivot, Shaded, tube } from './bodyParts';

/**
 * Critter bodies, part 2: the round-bodied critters built with roundFigure (penguin, fox, axolotl and the rest), and
 * octopus, dolphin and polar bear.
 */

/** The usual round top, shared by most of the later critters. */
const ROUND_TOP = 'M174 256 Q 200 248 226 256 Q 248 264 250 290 Q 252 312 246 324 Q 200 334 154 324 Q 148 312 150 290 Q 152 264 174 256 Z';

/**
 * A figure on the usual round top: legs `leg` wide (top, ankle), the species' own bare feet (`Foot`, or the act's
 * shoes), and optionally a tail (drawn about its root `tailAt`, swaying with the rig) and things behind the top
 * (`Back`: wings).
 */
const roundFigure = ({
  Bare,
  Tail,
  tailAt = [236, 320],
  Back,
  leg = [26, 22],
  socks,
  ...f
}: Partial<Figure> & { Bare: (p: { at: P; right?: boolean }) => ReactNode; socks?: boolean; Tail?: () => ReactNode; tailAt?: P; Back?: () => ReactNode; leg?: [number, number] }): Figure => ({
  head: [190, 0.86],
  torso: ROUND_TOP,
  shoulders: [[158, 274], [242, 274]],
  arm: 21,
  paw: 12,
  reach: 64,
  waist: [312, 48, 28],
  chin: [252, 46],
  ...f,
  Under: ({ legs, shoe }) => (
    <>
      {Back?.()}
      {Tail ? (
        <Pivot from={[268, 292]} to={tailAt} part="tail">
          <Tail />
        </Pivot>
      ) : (
        <g data-part="tail" />
      )}
      <Shaded d={tube([180, 314], [177, 336], [176, 356], leg[0], leg[1])} className={legs} />
      <Shaded d={tube([220, 314], [223, 336], [224, 356], leg[0], leg[1])} className={legs} />
      {socks && legs === 'bare' && <LegMarks />}
      {shoe ? (
        <>
          <Foot at={[174, 364]} rx={20} ry={10} shoe={shoe} />
          <Foot at={[226, 364]} rx={20} ry={10} shoe={shoe} right />
        </>
      ) : (
        <>
          <Bare at={[175, 362]} />
          <Bare at={[225, 362]} right />
        </>
      )}
    </>
  ),
});

/** Dark stockings on bare legs, for species that have them (`.leg-sock`, coloured per species in styles.css). */
function LegMarks() {
  return (
    <>
      <path d={tube([177, 340], [176, 348], [176, 356], 23, 22)} className="leg-sock" />
      <path d={tube([223, 340], [224, 348], [224, 356], 23, 22)} className="leg-sock" />
    </>
  );
}

/** A round bare paw in a class colour, with two toe creases. */
const softPaw =
  (className: string) =>
  ({ at, right }: { at: P; right?: boolean }) => {
    const [x, y] = at;
    const paw = (
      <g>
        <ellipse cx={x} cy={y} rx={19} ry={10} className={`${className} ol-thin`} />
        <path d={`M${x - 6} ${y + 2} v 7 M${x + 6} ${y + 2} v 7`} stroke="rgb(0 0 0 / 0.3)" strokeWidth="2" strokeLinecap="round" />
      </g>
    );
    return right ? <Pivot from={[236, 362]} to={at} part="boot">{paw}</Pivot> : paw;
  };

/**
 * Penguin: a plump round top, short black legs, orange webbed feet and a little black tail. Its arms are flippers:
 * no hands, the arm runs on into a long flat paddle with a pale underside (`hand: 'flipper'`).
 */
export const penguin = roundFigure({
  head: [188, 0.88],
  torso: 'M174 254 Q 200 246 226 254 Q 254 266 256 296 Q 256 322 246 332 Q 200 342 154 332 Q 144 322 144 296 Q 146 266 174 254 Z',
  shoulders: [[156, 276], [244, 276]],
  arm: 22,
  fore: 20,
  paw: 10,
  hand: 'flipper',
  leg: [22, 18],
  waist: [316, 54, 26],
  chin: [252, 48],
  Bare: (p) => <WebbedFoot {...p} className="penguin-foot" s={1.15} />,
  tailAt: [200, 330],
  Tail: () => <path d="M190 326 L 200 350 L 210 326 Z" className="bare ol-thin" />,
});

const FOX_TAIL = 'M232 320 C 290 340, 334 310, 330 262 C 328 236, 306 226, 296 240 C 308 268, 290 300, 236 306 Z';

/** Fox: the round top, dark stockings and paws, and a big bushy orange tail with a white tip curling up behind. */
export const fox = roundFigure({
  leg: [24, 20],
  socks: true,
  Bare: softPaw('fox-paw'),
  Tail: () => (
    <>
      <defs>
        <clipPath id="critter-fox-tail">
          <path d={FOX_TAIL} />
        </clipPath>
      </defs>
      <path d={FOX_TAIL} className="bare ol" />
      <g clipPath="url(#critter-fox-tail)">
        <ellipse cx="316" cy="240" rx="22" ry="20" className="fox-tip" />
      </g>
      <path d={FOX_TAIL} fill="url(#critter-vinyl)" />
    </>
  ),
});

/** Axolotl: a chubby round top on short pink legs, little four-toed feet and a long tail with a soft fin. */
export const axolotl = roundFigure({
  head: [190, 0.86],
  leg: [24, 22],
  Bare: ({ at, right }) => {
    const [x, y] = at;
    const foot = (
      <g>
        {[-12, -4, 4, 12].map((dx) => (
          <ellipse key={dx} cx={x + dx} cy={y + 2} rx={5} ry={7} transform={`rotate(${dx * 2} ${x + dx} ${y + 2})`} className="bare ol-thin" />
        ))}
        <ellipse cx={x} cy={y - 2} rx={15} ry={7} className="bare" />
      </g>
    );
    return right ? <Pivot from={[236, 362]} to={at} part="boot">{foot}</Pivot> : foot;
  },
  tailAt: [232, 330],
  Tail: () => (
    <>
      <path d="M226 326 C 262 318, 300 330, 338 352 C 312 352, 290 350, 268 346 C 252 344, 238 342, 226 344 Z" className="axolotl-fin ol-thin" />
      <path d={tube([226, 336], [282, 334], [334, 350], 18, 4)} className="bare ol-thin" />
    </>
  ),
});

/** Sloth: a shaggy round top, long arms with three-clawed hands, short legs, clawed feet and no tail to speak of. */
export const sloth = roundFigure({
  arm: 19,
  paw: 11,
  reach: 68,
  hand: 'claws',
  leg: [24, 20],
  Bare: DinoFoot,
  move: 'late',
});

/** One octopus tentacle from under the top out along the floor, curling at the tip, with suckers. */
function Tentacle({ to, curl }: { to: P; curl: number }) {
  const [x, y] = to;
  const d = tube([200 + (x - 200) * 0.25, 318], [200 + (x - 200) * 0.75, 350], [x, y], 18, 7);
  return (
    <g>
      <path d={d} className="bare ol-thin" />
      <path d={`M${x} ${y} q ${curl * 10} -4 ${curl * 8} -12 q -2 -6 ${-curl * 6} -2`} fill="none" className="tentacle-tip" strokeWidth="7" strokeLinecap="round" />
      <circle cx={200 + (x - 200) * 0.6} cy={y - 2} r="2.4" className="sucker" />
      <circle cx={200 + (x - 200) * 0.82} cy={y - 1} r="2" className="sucker" />
    </g>
  );
}

/**
 * Two more tentacles reaching out and up from behind the top's sides, curling at the tips (`tentacle-l` /
 * `tentacle-r`, which the rig waves with the music). Acts that give the octopus more to hold (the Drummer's
 * extra sticks) hide these (`.octo-arms`) and draw their own.
 */
function OctoArms() {
  return (
    <g className="octo-arms">
      {[false, true].map((r) => (
        <g key={String(r)} transform={r ? 'translate(400 0) scale(-1 1)' : undefined}>
          <g data-part={r ? 'tentacle-r' : 'tentacle-l'}>
            <path d={tube([160, 300], [118, 304], [100, 262], 16, 7)} className="bare ol-thin" />
            <path d="M100 262 q -2 -12 8 -14 q 6 0 4 6" fill="none" className="tentacle-tip" strokeWidth="7" strokeLinecap="round" />
            <circle cx="122" cy="300" r="2.2" className="sucker" />
            <circle cx="108" cy="286" r="2" className="sucker" />
          </g>
        </g>
      ))}
    </g>
  );
}

/**
 * Octopus: a round top on four tentacles fanning out along the floor and curling at the tips, no legs or shoes. Its
 * arms are two more tentacles, tapering to a soft tip, and two more reach out from behind its sides (`OctoArms`),
 * so it plays with four and has eight in all.
 */
export const octopus: Figure = {
  head: [182, 0.86],
  torso: 'M176 258 Q 200 250 224 258 Q 246 268 248 292 Q 250 314 242 326 Q 200 334 158 326 Q 150 314 152 292 Q 154 268 176 258 Z',
  shoulders: [[160, 276], [240, 276]],
  arm: 18,
  fore: 11,
  paw: 8,
  reach: 66,
  waist: [312, 46, 26],
  chin: [252, 44],
  Under: () => (
    <>
      <OctoArms />
      <g data-part="tail">
        {([[136, 362, -1], [172, 374, -1], [228, 374, 1], [264, 362, 1]] as const).map(([x, y, c]) => (
          <Tentacle key={x} to={[x, y]} curl={c} />
        ))}
      </g>
      <g data-part="boot" />
    </>
  ),
};

/** The dragon's left wing (the right is its mirror): a little bat wing behind the shoulder, three scalloped ribs. */
const DRAGON_WING = 'M178 270 C 150 236, 118 222, 96 228 C 106 238, 108 248, 104 258 C 116 254, 124 260, 124 270 C 136 264, 146 270, 148 280 Z';

/**
 * Dragon: the round top with little wings behind it, sturdy legs, clawed feet and a spiky tail with an arrowhead tip.
 */
export const dragon = roundFigure({
  leg: [28, 24],
  hand: 'claws',
  Bare: DinoFoot,
  Back: () => (
    <g className="dragon-wings">
      {[false, true].map((r) => (
        <g key={String(r)} transform={r ? 'translate(400 0) scale(-1 1)' : undefined}>
          <path d={DRAGON_WING} className="dragon-wing ol" />
          <path d="M178 270 L 104 232 M176 274 L 112 258 M170 278 L 128 270" stroke="rgb(0 0 0 / 0.25)" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
      ))}
    </g>
  ),
  Tail: () => (
    <>
      {[[258, 322], [282, 316], [304, 302]].map(([x, y]) => (
        <path key={x} d={`M${x - 7} ${y} L ${x} ${y - 14} L ${x + 7} ${y} Z`} className="dragon-spine ol-thin" />
      ))}
      <path d={tube([230, 322], [300, 332], [316, 282], 18, 9)} className="bare ol" />
      <path d="M316 284 L 304 274 L 318 256 L 330 276 Z" className="dragon-spine ol-thin" />
    </>
  ),
});

/** Frog: a round top on short bent green legs and big webbed feet; no tail. It hops on the beat. */
export const frog = roundFigure({
  head: [188, 0.88],
  leg: [28, 22],
  Bare: (p) => <WebbedFoot {...p} s={1.35} />,
  move: 'hop',
});

/** Bunny: a round top on short legs, long flat feet with pink pads, and a fluffy white puff of a tail. */
export const bunny = roundFigure({
  leg: [24, 22],
  Bare: ({ at, right }) => {
    const [x, y] = at;
    const foot = (
      <g>
        <ellipse cx={x} cy={y} rx={24} ry={9} className="bare ol-thin" />
        <ellipse cx={x} cy={y + 2} rx={8} ry={4} className="bunny-pad" />
      </g>
    );
    return right ? <Pivot from={[236, 362]} to={at} part="boot">{foot}</Pivot> : foot;
  },
  tailAt: [240, 318],
  Tail: () => <circle cx="254" cy="318" r="15" className="bunny-tail ol-thin" />,
});

const RED_PANDA_TAIL = 'M234 340 C 314 344, 348 300, 342 250 C 338 214, 310 200, 296 218 C 316 240, 314 284, 260 304 Z';

/** Red panda: the round top on short dark legs, dark paws and a big bushy tail with pale rings. */
export const redPanda = roundFigure({
  Bare: softPaw('bare'),
  tailAt: [234, 330],
  Tail: () => (
    <>
      <defs>
        <clipPath id="critter-red-panda-tail">
          <path d={RED_PANDA_TAIL} />
        </clipPath>
      </defs>
      <path d={RED_PANDA_TAIL} className="red-panda-tail ol" />
      <g clipPath="url(#critter-red-panda-tail)">
        <path d="M248 336 C 306 336, 336 296, 332 254 C 330 230, 316 214, 304 218" fill="none" className="red-panda-ring" strokeWidth="40" strokeDasharray="12 18" />
      </g>
      <path d={RED_PANDA_TAIL} fill="url(#critter-vinyl)" />
    </>
  ),
});

/** Splayed three-toed clawed Hobird foot at `at` (right foot wrapped in `boot` pivot for tapping). */
function HobirdFoot({ at, right }: { at: P; right?: boolean }) {
  const [x, y] = at;
  const foot = (
    <g transform={`translate(${x} ${y}) scale(${right ? -1.2 : 1.2} 1.2) translate(${-x} ${-y})`}>
      <path
        d={`M${x} ${y - 6} C ${x - 8} ${y - 3}, ${x - 20} ${y}, ${x - 26} ${y + 5} C ${x - 23} ${y + 9}, ${x - 15} ${y + 7}, ${x - 9} ${y + 4} C ${x - 12} ${y + 10}, ${x - 12} ${y + 16}, ${x - 7} ${y + 18} C ${x - 2} ${y + 17}, ${x - 1} ${y + 10}, ${x} ${y + 7} C ${x + 1} ${y + 10}, ${x + 3} ${y + 17}, ${x + 8} ${y + 18} C ${x + 13} ${y + 16}, ${x + 12} ${y + 9}, ${x + 8} ${y + 4} C ${x + 13} ${y + 6}, ${x + 19} ${y + 7}, ${x + 22} ${y + 3} C ${x + 18} ${y - 2}, ${x + 8} ${y - 3}, ${x} ${y - 6} Z`}
        className="turkey-foot ol-thin"
      />
      <path
        d={`M${x - 26} ${y + 5} l-4 2 4 1 Z M${x - 7} ${y + 18} l-1 4 4 -4 Z M${x + 8} ${y + 18} l2 4 1 -5 Z`}
        fill="#fff"
        className="ol-thin"
      />
    </g>
  );
  return right ? <Pivot from={[236, 362]} to={at} part="boot">{foot}</Pivot> : foot;
}

/** Seven-feather squared maroon-and-white tail fan behind the Hobird (`turkey` id kept for saved picks). */
const HOBIRD_FAN = [-76, -51, -25, 0, 25, 51, 76].map((r) => ({
  r,
  tip: 152 + Math.round(Math.abs(r) * 0.16),
  band: 194 + Math.round(Math.abs(r) * 0.13),
}));

/**
 * Hobird (id `turkey`): the round top with a seven-feather squared maroon-and-white tail fan spread behind
 * it, orange legs and splayed three-toed clawed orange feet. Its arms are wings, with feathered tips
 * (`hand: 'wing'`).
 */
export const turkey = roundFigure({
  hand: 'wing',
  leg: [16, 12],
  Bare: (p) => <HobirdFoot {...p} />,
  Back: () => (
    <g className="turkey-fan">
      {HOBIRD_FAN.map(({ r, tip, band }) => (
        <g key={r} transform={`rotate(${r} 200 296)`}>
          <path d={`M200 296 L 177 ${tip} Q 200 ${tip - 8} 223 ${tip} Z`} className="turkey-feather ol" />
          <path
            d={`M184 ${band} L 177 ${tip} Q 200 ${tip - 8} 223 ${tip} L 216 ${band} Q 200 ${band - 7} 184 ${band} Z`}
            className="turkey-tip ol-thin"
          />
        </g>
      ))}
    </g>
  ),
});

/** The opossum's bare tail beyond its dark furry base: out to the right, up, and hooked round at the tip. */
const OPOSSUM_TAIL = 'M282 318 C 314 310, 330 288, 324 262 C 318 240, 292 238, 290 256 C 288 270, 304 276, 310 264';

/**
 * Opossum: the round top on short dark legs, pink paws, and a long bare pink tail (dark and furry at the base,
 * faintly scaled) reaching out behind and hooking round at the tip.
 */
export const opossum = roundFigure({
  Bare: softPaw('opossum-paw'),
  tailAt: [232, 322],
  Tail: () => (
    <>
      <path d={OPOSSUM_TAIL} fill="none" className="limb-outline" strokeWidth="15" strokeLinecap="round" />
      <path d={OPOSSUM_TAIL} fill="none" className="opossum-tail" strokeWidth="10" strokeLinecap="round" />
      <path d={OPOSSUM_TAIL} fill="none" className="opossum-scales" strokeWidth="10" strokeDasharray="1.6 7" />
      <Shaded d={tube([226, 320], [256, 328], [286, 317], 22, 13)} className="opossum-tail-base" />
    </>
  ),
});

/** Capybara: a chunky round top on short sturdy legs, dark round paws and no tail to speak of. */
export const capybara = roundFigure({
  head: [190, 0.88],
  arm: 22,
  leg: [28, 24],
  Bare: softPaw('capybara-paw'),
});

const CROC_TAIL = 'M214 316 C 252 314, 292 326, 320 344 C 338 354, 356 352, 364 336 C 368 350, 356 370, 330 370 C 292 370, 252 360, 214 350 Z';

/**
 * Crocodile: the round top on sturdy legs, broad clawed feet and two-clawed hands, and a long thick tail sweeping
 * out along the ground to the right, with a row of pointed scutes down it.
 */
export const crocodile = roundFigure({
  hand: 'claws',
  leg: [28, 24],
  Bare: DinoFoot,
  tailAt: [226, 330],
  Tail: () => (
    <>
      <defs>
        <clipPath id="critter-croc-tail">
          <path d={CROC_TAIL} />
        </clipPath>
      </defs>
      {[[244, 318], [270, 324], [296, 334], [320, 346], [342, 352]].map(([x, y], i) => (
        <path key={x} d={`M${x - 8 + i} ${y + 2} L ${x} ${y - 12 + i * 2} L ${x + 8 - i} ${y + 2} Z`} className="croc-scute ol-thin" />
      ))}
      <path d={CROC_TAIL} className="bare ol" />
      <g clipPath="url(#critter-croc-tail)">
        <path d="M214 352 C 252 360, 292 368, 334 364 L 340 380 L 214 380 Z" className="croc-belly" />
      </g>
      <path d={CROC_TAIL} fill="url(#critter-vinyl)" />
    </>
  ),
});

const DOLPHIN_BODY = 'M152 234 C 144 264 154 294 170 316 C 182 332 190 348 193 364 L 207 364 C 210 348 218 332 230 316 C 246 294 256 264 248 234 Z';

const DOLPHIN_FLUKES = 'M200 360 C 186 352 164 352 140 362 C 156 374 180 378 200 372 C 220 378 244 374 260 362 C 236 352 214 352 200 360 Z';

/**
 * Dolphin: like the shark, one smooth body from the head down to the tail with no legs, but plumper, with a
 * pale belly, a and broad flukes out flat. Its arms are flippers
 * (`hand: 'flipper'`); clothes are an open vest.
 */
export const dolphin: Figure = {
  head: [204, 0.74],
  torso: DOLPHIN_BODY,
  shoulders: [[156, 262], [244, 262]],
  arm: 18,
  fore: 16,
  paw: 9,
  reach: 60,
  hand: 'flipper',
  waist: [294, 34, 30],
  chin: [244, 38],
  Under: () => (
    <>
      <Pivot from={[268, 292]} to={[200, 362]} part="tail">
        <Shaded d={DOLPHIN_FLUKES} className="dolphin-skin" />
      </Pivot>
      <g data-part="boot" />
    </>
  ),
  Top: () => <Shaded d={DOLPHIN_BODY} className="dolphin-skin" />,
  Skin: () => (
    <>
      <path className="dolphin-belly" d="M174 240 Q 200 262 226 240 Q 226 292 214 326 Q 206 348 200 364 Q 194 348 186 326 Q 174 292 174 240 Z" />
      <path className="top ol" d="M159 240 C 157 268 162 292 171 306 L 186 296 L 182 254 Z" />
      <path className="top ol" d="M241 240 C 243 268 238 292 229 306 L 214 296 L 218 254 Z" />
    </>
  ),
};

/** Goat: the round top on slim legs, cloven hooves and a short tuft of a tail that sticks up. */
export const goat = roundFigure({
  leg: [22, 18],
  Bare: Hoof,
  tailAt: [236, 312],
  Tail: () => <path d="M230 316 C 234 302, 246 294, 256 296 C 254 306, 246 314, 236 320 Z" className="bare ol-thin" />,
});

/**
 * One of the peacock's long train feathers (pointing straight up from its root at 200,300; the rest are turned
 * copies).
 */
const PEACOCK_FEATHER = 'M200 300 C 190 250, 180 170, 184 128 C 186 104, 214 104, 216 128 C 220 170, 210 250, 200 300 Z';

/**
 * Peacock: the round top on thin grey legs and three-toed feet, wings for arms (`hand: 'wing'`), and a great fan
 * of train feathers behind it, each with an eye at the tip, over a shorter fan of green ones. The fan is the `fan`
 * part, which opens wider on the beat and spreads right out on a flourish (rig.ts).
 */
export const peacock = roundFigure({
  hand: 'wing',
  leg: [14, 10],
  Bare: (p) => <WebbedFoot {...p} className="peacock-foot" s={1.1} />,
  Back: () => (
    <g className="peacock-fan" data-part="fan">
      {Array.from({ length: 11 }, (_, i) => -70 + i * 14).map((r) => (
        <g key={r} transform={`rotate(${r} 200 300) translate(0 -8)`}>
          <path d={PEACOCK_FEATHER} className="peacock-feather ol-thin" />
          <ellipse cx="200" cy="124" rx="13" ry="16" className="peacock-eye-gold" />
          <ellipse cx="200" cy="126" rx="9" ry="11" className="peacock-eye-teal" />
          <ellipse cx="200" cy="128" rx="5" ry="6" className="peacock-eye-navy" />
          <path d="M200 296 V140" stroke="rgb(0 0 0 / 0.18)" strokeWidth="1.6" />
        </g>
      ))}
      {Array.from({ length: 9 }, (_, i) => -64 + i * 16).map((r) => (
        <g key={r} transform={`rotate(${r} 200 300) translate(0 40)`}>
          <path d={PEACOCK_FEATHER} className="peacock-feather-short ol-thin" />
        </g>
      ))}
    </g>
  ),
});

/**
 * The pangolin's armour seen from the front: rows of big bronze scales behind the top, wider than it, so they show
 * round its sides.
 */
const PANGOLIN_ARMOUR = [334, 312, 290, 268, 250].flatMap((y, row) => {
  const n = [7, 8, 7, 6, 5][row];
  const half = [50, 60, 60, 54, 40][row];
  return Array.from({ length: n }, (_, i) => scale(200 - half + (i * 2 * half) / (n - 1), y, 28, 28));
});

/**
 * The pangolin's tail: overlapping scales along a curve out to the right, from the tip back to the root, each turned
 * to point down the tail.
 */
const PANGOLIN_TAIL = Array.from({ length: 10 }, (_, k) => {
  const t = 1 - k / 9;
  const x = (1 - t) ** 2 * 222 + 2 * (1 - t) * t * 296 + t * t * 344;
  const y = (1 - t) ** 2 * 330 + 2 * (1 - t) * t * 330 + t * t * 362;
  const dx = 2 * (1 - t) * (296 - 222) + 2 * t * (344 - 296);
  const dy = 2 * (1 - t) * (330 - 330) + 2 * t * (362 - 330);
  const turn = (Math.atan2(dy, dx) * 180) / Math.PI - 90;
  const w = 34 - t * 20;
  return { d: scale(x, y - w * 0.5, w, w), turn: `rotate(${turn.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})` };
});

/**
 * Pangolin: the round top in front of rows of big bronze scales that show round its sides (like the turtle's
 * shell), short legs, broad clawed feet, two-clawed hands for digging, and a long, thick tail of overlapping
 * scales lying out to the right.
 */
export const pangolin = roundFigure({
  hand: 'claws',
  leg: [26, 22],
  Bare: DinoFoot,
  Back: () => (
    <g className="pangolin-armour">
      {PANGOLIN_ARMOUR.map((d, i) => (
        <path key={i} d={d} className="pangolin-scale ol-thin" />
      ))}
    </g>
  ),
  tailAt: [226, 330],
  Tail: () => (
    <>
      {PANGOLIN_TAIL.map(({ d, turn }, i) => (
        <path key={i} d={d} transform={turn} className="pangolin-scale ol-thin" />
      ))}
    </>
  ),
});

/** The squirrel's tail: big and bushy, rising up behind the back on the right and curling over at the top. */
const SQUIRREL_TAIL = 'M232 324 C 286 334, 326 300, 324 250 C 322 214, 300 192, 302 166 C 304 140, 330 130, 344 146 C 362 128, 344 100, 314 100 C 276 102, 258 134, 264 172 C 268 204, 290 226, 284 260 C 278 290, 258 302, 234 302 Z';

/** Its paler core, the fur parting down the middle. */
const SQUIRREL_TAIL_IN = 'M246 314 C 284 316, 306 290, 304 254 C 302 222, 284 198, 286 170 C 288 146, 304 126, 322 120';

/** Squirrel: the round top on short legs with dark little paws, and a big bushy tail curling up behind. */
export const squirrel = roundFigure({
  leg: [24, 20],
  Bare: softPaw('squirrel-paw'),
  tailAt: [232, 318],
  Tail: () => (
    <>
      <path d={SQUIRREL_TAIL} className="bare ol" />
      <path d={SQUIRREL_TAIL_IN} fill="none" className="squirrel-tail-in" strokeWidth="14" strokeLinecap="round" />
      <path d="M300 112 q 8 -6 16 -2 M330 112 q 8 2 10 10 M322 232 q 8 4 10 12 M268 290 q 6 8 4 16" fill="none" stroke="rgb(0 0 0 / 0.22)" strokeWidth="2.4" strokeLinecap="round" />
      <path d={SQUIRREL_TAIL} fill="url(#critter-vinyl)" />
    </>
  ),
});

/**
 * The bat's left wing (the right is its mirror): a wide membrane from the shoulder, scalloped between three finger
 * bones.
 */
const BAT_WING = 'M170 272 C 140 236, 98 214, 54 216 C 60 232, 58 248, 50 262 C 70 258, 86 266, 90 282 C 104 274, 120 278, 126 292 C 140 286, 156 290, 166 300 Z';

/**
 * Bat: the round top with big membrane wings spread behind it (`wing-l` / `wing-r`, flapping on the beat, rig.ts;
 * hidden under the hazmat suit, `.bat-wings`), short legs, little clawed feet and no tail.
 */
export const bat = roundFigure({
  leg: [20, 16],
  Bare: softPaw('bat-foot'),
  Back: () => (
    <g className="bat-wings">
      {[false, true].map((r) => (
        <g key={String(r)} transform={r ? 'translate(400 0) scale(-1 1)' : undefined}>
          <g data-part={r ? 'wing-r' : 'wing-l'}>
            <path d={BAT_WING} className="bat-wing ol" />
            <path d="M168 274 L 56 218 M164 280 L 90 280 M162 286 L 126 290" stroke="rgb(0 0 0 / 0.3)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
            <path d="M56 218 l -6 -8" className="bat-thumb" strokeWidth="3" strokeLinecap="round" />
          </g>
        </g>
      ))}
    </g>
  ),
});

/** A polar bear's bare foot: a big furry white paw with a black pad and four toe beans. */
function PolarPaw({ at, right }: { at: P; right?: boolean }) {
  const [x, y] = at;
  const paw = (
    <g>
      <ellipse cx={x} cy={y} rx={24} ry={11} className="bare ol-thin" />
      <ellipse cx={x} cy={y + 3} rx={9} ry={4.5} className="polar-pad" />
      {[-13, -5, 5, 13].map((dx) => (
        <circle key={dx} cx={x + dx} cy={y - 4} r={2.6} className="polar-pad" />
      ))}
    </g>
  );
  return right ? <Pivot from={[236, 362]} to={at} part="boot">{paw}</Pivot> : paw;
}

/**
 * Polar bear: bigger than the other bears, a broad top with the shoulders set wide, long sturdy legs, huge furry
 * paws with black pads (or the act's shoes) and a stubby round tail.
 */
export const polarBear: Figure = {
  head: [188, 0.86],
  torso: 'M172 254 Q 200 246 228 254 Q 254 262 258 290 Q 260 316 252 328 Q 200 340 148 328 Q 140 316 142 290 Q 146 262 172 254 Z',
  shoulders: [[154, 276], [246, 276]],
  arm: 26,
  paw: 14,
  reach: 66,
  waist: [316, 54, 30],
  chin: [252, 50],
  Under: ({ legs, shoe }) => (
    <>
      <Pivot from={[268, 292]} to={[240, 322]} part="tail">
        <circle cx="248" cy="322" r="11" className="bare ol-thin" />
      </Pivot>
      <Shaded d={tube([180, 316], [176, 338], [176, 356], 32, 28)} className={legs} />
      <Shaded d={tube([220, 316], [224, 338], [224, 356], 32, 28)} className={legs} />
      {shoe ? (
        <>
          <Foot at={[174, 364]} rx={22} ry={10} shoe={shoe} />
          <Foot at={[226, 364]} rx={22} ry={10} shoe={shoe} right />
        </>
      ) : (
        <>
          <PolarPaw at={[174, 362]} />
          <PolarPaw at={[226, 362]} right />
        </>
      )}
    </>
  ),
};
