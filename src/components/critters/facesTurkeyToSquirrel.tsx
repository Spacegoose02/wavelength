import { Mouth } from './parts';
import { scale } from './scale';
import { Eye, HeadShape, INK, Lashes, Pair, Placed, Shade } from './faceParts';

/**
 * Critter faces, part 3: turkey, opossum, capybara, crocodile, dolphin, goat, peacock, pangolin, bat, polar bear and
 * squirrel.
 */

/**
 * The Hobird's face (replacing the generic turkey, keeping `id="turkey"` for saved settings): maroon
 * head with a single swept crown tuft, twin rounded brow ridges, sculpted white eyes with dark pupils, a broad
 * smiling burnt-orange beak with nostrils and the singing mouth underneath, and the signature orange snood
 * draped over the left side of the beak. No ears, so hats sit on the crown; the maroon-and-white tail fan,
 * wing arms and splayed clawed orange feet are on the figure (`FIGURES.turkey`).
 */
export function TurkeyFace() {
  return (
    <Placed cx={206} cy={176} s={0.86}>
      <defs>
        <Shade id="tk-skin" hi="#a8184e" mid="#861f41" lo="#560d26" />
        <Shade id="tk-beak" hi="#ffaa44" mid="#e87722" lo="#cf4420" />
      </defs>
      <HeadShape
        id="turkey"
        fill="url(#tk-skin)"
        d="M206 94 C 202 74, 212 58, 224 54 C 218 64, 218 76, 226 88 C 254 90, 272 104, 274 126 C 292 140, 298 164, 288 190 C 278 214, 252 246, 206 248 C 160 246, 134 214, 124 190 C 114 164, 120 140, 138 126 C 140 104, 158 90, 186 88 C 192 84, 198 88, 206 94 Z"
      >
        <ellipse cx="174" cy="112" rx="28" ry="9" fill="rgb(255 255 255 / 0.16)" transform="rotate(-14 174 112)" />
      </HeadShape>
      <g data-part="eyes">
        <path d="M158 154 C 154 128, 186 124, 198 148 C 201 158, 193 166, 177 166 C 164 166, 159 161, 158 154 Z" fill="#fff" className="ol-thin" />
        <path d="M254 154 C 258 128, 226 124, 214 148 C 211 158, 219 166, 235 166 C 248 166, 253 161, 254 154 Z" fill="#fff" className="ol-thin" />
        <ellipse cx={182} cy={150} rx={10} ry={13} fill="#14080d" />
        <ellipse cx={230} cy={150} rx={10} ry={13} fill="#14080d" />
        <circle data-shine="" cx={185} cy={144} r={3.8} fill="#fff" />
        <circle data-shine="" cx={233} cy={144} r={3.8} fill="#fff" />
        <Lashes l={[158, 140]} r={[254, 140]} />
      </g>
      <Pair l="M150 128 Q 174 118 194 134" mid={206} stroke="#360618" width={4.5} />
      {/* broad smiling orange beak */}
      <path
        d="M164 174 Q 206 156 248 174 C 266 183, 264 207, 243 211 Q 222 215 206 220 Q 190 215 169 211 C 148 207, 146 183, 164 174 Z"
        fill="url(#tk-beak)"
        className="ol-thin"
      />
      <ellipse cx="195" cy="178" rx="2.8" ry="4.2" transform="rotate(-12 195 178)" fill="#14080d" />
      <ellipse cx="217" cy="178" rx="2.8" ry="4.2" transform="rotate(12 217 178)" fill="#14080d" />
      <ellipse cx="198" cy="169" rx="7" ry="1.8" fill="rgb(255 255 255 / 0.55)" />
      <path data-part="smile" d="M166 197 Q 186 205 206 192 Q 226 205 246 197" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <Mouth id="turkey" x={206} y={198} w={15} h={26} fill="#4a081e" line={INK} teeth="none" />
      {/* signature orange snood draping over the left side of the beak */}
      <path
        d="M196 160 C 193 153, 212 153, 210 161 C 201 164, 194 172, 192 187 C 190 204, 193 222, 189 233 C 185 240, 175 240, 173 231 C 172 218, 174 196, 179 178 C 183 168, 190 162, 196 160 Z"
        fill="url(#tk-beak)"
        className="ol-thin"
      />
    </Placed>
  );
}

/** The opossum's left ear (the right is its mirror): a round, thin black ear with a pale rim along the top. */
function OpossumEar() {
  return (
    <g transform="rotate(-16 128 112)">
      <ellipse cx="128" cy="112" rx="30" ry="32" fill="#f4e8ec" className="ol" />
      <ellipse cx="129" cy="115" rx="27" ry="29" fill="#26212a" />
      <ellipse cx="132" cy="120" rx="15" ry="17" fill="#4a3a46" />
    </g>
  );
}

/**
 * An opossum's face, an original cute take: a pale head with a soft grey crown and a grey stripe down the
 * forehead, round thin black ears with pale rims (`ear-l` / `ear-r`), big dark shiny eyes in soft grey rings, a
 * long white snout tapering to a big pink nose, and whiskers. It sings with a mouthful of little teeth (opossums
 * have fifty). On a flourish it plays dead for a moment (`play-dead`, rig.ts): crossed-out eyes and its tongue
 * lolling out. The pink-tipped hands and feet and the long bare pink tail are on the figure (`FIGURES.opossum`).
 */
export function OpossumFace() {
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="op-fur" hi="#ffffff" mid="#f3eff0" lo="#d6cfd2" />
        <Shade id="op-grey" hi="#a49ca4" mid="#857c86" lo="#5c545e" />
      </defs>
      <g data-part="ear-l">
        <OpossumEar />
      </g>
      <g data-part="ear-r">
        <g transform="translate(412 0) scale(-1 1)">
          <OpossumEar />
        </g>
      </g>
      <HeadShape
        id="opossum"
        fill="url(#op-fur)"
        d="M206 96 C 262 96, 298 126, 300 166 Q 314 178 308 194 Q 298 200 292 206 C 276 232, 246 252, 206 262 C 166 252, 136 232, 120 206 Q 114 200 104 194 Q 98 178 112 166 C 114 126, 150 96, 206 96 Z"
      >
        {/* a grey crown between the ears, running down the forehead in a stripe to the snout */}
        <path d="M90 60 H 322 V 136 Q 286 122 254 128 Q 226 134 216 156 Q 210 172 206 182 Q 202 172 196 156 Q 186 134 158 128 Q 126 122 90 136 Z" fill="url(#op-grey)" />
        <path d="M120 140 Q 160 124 190 140" fill="none" stroke="#5c545e" strokeWidth="2" opacity="0.5" />
        {/* soft grey rings round the eyes */}
        <ellipse cx="164" cy="172" rx="26" ry="24" fill="#8a8088" opacity="0.38" />
        <ellipse cx="248" cy="172" rx="25" ry="24" fill="#8a8088" opacity="0.38" />
        {/* the snout: a whiter wedge narrowing down to the nose */}
        <path d="M206 186 C 190 194, 178 210, 180 226 Q 206 246 232 226 C 234 210, 222 194, 206 186 Z" fill="#ffffff" opacity="0.85" />
        <ellipse cx="172" cy="110" rx="30" ry="9" fill="rgb(255 255 255 / 0.22)" transform="rotate(-14 172 110)" />
      </HeadShape>
      <g data-part="eyes">
        <Eye cx={164} cy={170} r={17} iris="#2a1c26" />
        <Eye cx={248} cy={170} r={17} iris="#2a1c26" k={0.9} />
        <Lashes l={[150, 159]} r={[262, 159]} />
      </g>
      <Pair l="M146 140 Q 160 133 178 138" mid={206} stroke="#4a424c" width={4.5} />
      <g data-part="whisker-l" className="whiskers opossum-whiskers">
        <path d="M184 216 L 132 206 M184 222 L 130 226" />
      </g>
      <g data-part="whisker-r" className="whiskers opossum-whiskers">
        <path d="M228 216 L 280 206 M228 222 L 282 226" />
      </g>
      {/* the big pink nose at the tip of the snout */}
      <path d="M190 208 Q 206 196 222 208 Q 220 222 206 224 Q 192 222 190 208 Z" fill="#f28ca4" className="ol-thin" />
      <ellipse cx="201" cy="205" rx="5" ry="2" fill="rgb(255 255 255 / 0.7)" />
      <path d="M200 214 q 2 2 0 4 M212 214 q -2 2 0 4" fill="none" stroke="#a84a64" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M206 224 V230" stroke="#8a5a6a" strokeWidth="2.2" strokeLinecap="round" />
      <path data-part="smile" d="M192 232 Q 199 239 206 232 Q 213 239 220 232" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <Mouth id="opossum" x={206} y={231} w={13} h={24} fill="#5a1a24" line={INK} teeth="rows" />
      {/* playing dead, on a flourish: fur over the eyes, crossed out, and the tongue lolling from the corner */}
      <g data-part="play-dead" opacity="0">
        <ellipse cx="164" cy="170" rx="21" ry="20" fill="#e6e0e3" />
        <ellipse cx="248" cy="170" rx="19" ry="20" fill="#e6e0e3" />
        <path d="M152 158 L 176 182 M176 158 L 152 182 M237 158 L 259 182 M259 158 L 237 182" stroke={INK} strokeWidth="5" strokeLinecap="round" />
        <path d="M214 232 C 216 246, 222 256, 230 254 C 236 252, 234 242, 226 232 Z" fill="#f07a92" className="ol-thin" />
        <path d="M220 236 Q 224 244 228 248" fill="none" stroke="#b84a64" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </Placed>
  );
}

/**
 * A capybara's face, the chill one: a tall, boxy brown head, its eyes high up under a flat crown, little round
 * ears on the corners (`ear-l` / `ear-r`), sleepy half-lidded eyes (the lids are in the `eyes` group, so they blink
 * with them), a long blunt muzzle with a broad dark nose on top, a small easy smile, and a little orange balanced
 * on its head (hats sit over it; the hazmat hood hides it, `.capybara-orange`).
 */
export function CapybaraFace() {
  const lid = (cx: number, k: number) => `M${cx - 14 * k} 148 C ${cx - 14 * k} 130, ${cx + 14 * k} 130, ${cx + 14 * k} 148 Q ${cx} 142 ${cx - 14 * k} 148 Z`;
  return (
    <Placed cx={206} cy={178} s={0.84}>
      <defs>
        <Shade id="cy-fur" hi="#c99466" mid="#a8754a" lo="#6e4626" />
        <Shade id="cy-muzzle" hi="#b4845a" lo="#7a5032" />
        <Shade id="cy-orange" hi="#ffc46a" lo="#f07a12" />
      </defs>
      <g data-part="ear-l">
        <ellipse cx="146" cy="98" rx="15" ry="13" fill="url(#cy-fur)" className="ol" />
        <ellipse cx="148" cy="101" rx="7" ry="6" fill="#5a3820" />
      </g>
      <g data-part="ear-r">
        <ellipse cx="266" cy="98" rx="15" ry="13" fill="url(#cy-fur)" className="ol" />
        <ellipse cx="264" cy="101" rx="7" ry="6" fill="#5a3820" />
      </g>
      <HeadShape id="capybara" fill="url(#cy-fur)" d="M206 92 C 258 92, 288 102, 290 136 C 292 178, 302 222, 284 250 C 266 270, 146 270, 128 250 C 110 222, 120 178, 122 136 C 124 102, 154 92, 206 92 Z">
        <path d="M128 206 C 128 178, 164 168, 206 168 C 248 168, 284 178, 284 206 C 284 250, 262 272, 206 272 C 150 272, 128 250, 128 206 Z" fill="url(#cy-muzzle)" />
        <path d="M170 108 q 4 8 2 14 M206 104 q 2 8 2 14 M242 108 q -2 8 -2 14" fill="none" stroke="rgb(0 0 0 / 0.18)" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="178" cy="108" rx="32" ry="9" fill="rgb(255 255 255 / 0.2)" transform="rotate(-10 178 108)" />
      </HeadShape>
      {/* the orange on its head */}
      <g className="capybara-orange">
        <circle cx="206" cy="84" r="17" fill="url(#cy-orange)" className="ol" />
        <path d="M206 68 q 2 -6 8 -8 q 6 4 4 10 q -6 2 -12 -2 Z" fill="#4caf4a" className="ol-thin" />
        <circle cx="200" cy="78" r="4" fill="rgb(255 255 255 / 0.5)" />
      </g>
      <g data-part="eyes">
        <Eye cx={168} cy={146} r={13} iris="#3a2414" />
        <Eye cx={244} cy={146} r={13} iris="#3a2414" k={0.9} />
        {/* heavy, sleepy lids */}
        <path d={lid(168, 1)} fill="#9a6a40" className="ol-thin" />
        <path d={lid(244, 0.9)} fill="#9a6a40" className="ol-thin" />
        <Lashes l={[155, 138]} r={[256, 138]} />
      </g>
      <Pair l="M154 124 Q 166 120 180 123" mid={206} stroke="#5a3820" width={4} />
      {/* the broad blunt nose on top of the muzzle */}
      <path d="M170 190 Q 206 176 242 190 Q 244 206 206 210 Q 168 206 170 190 Z" fill="#3a2416" className="ol-thin" />
      <path d="M184 194 q 6 -4 11 1 M217 195 q 5 -5 11 -1" fill="none" stroke="#120804" strokeWidth="2.8" strokeLinecap="round" />
      <ellipse cx="190" cy="186" rx="8" ry="2.4" fill="rgb(255 255 255 / 0.35)" />
      <path d="M206 210 V226" stroke="#3a2416" strokeWidth="2.4" strokeLinecap="round" />
      <path data-part="smile" d="M190 228 Q 198 236 206 228 Q 214 236 222 228" fill="none" stroke="#3a2416" strokeWidth="2.6" strokeLinecap="round" />
      <Mouth id="capybara" x={206} y={228} w={14} h={22} fill="#5a1a24" line="#3a2416" />
    </Placed>
  );
}

/** A crocodile's eye: up in its bump on the head, a golden iris with a slit pupil. */
function CrocEye({ cx, cy, r, k = 1 }: { cx: number; cy: number; r: number; k?: number }) {
  return (
    <>
      <ellipse cx={cx} cy={cy} rx={r * k} ry={r} fill="#fff" className="ol-thin" />
      <ellipse cx={cx + 2 * k} cy={cy + 1} rx={r * 0.76 * k} ry={r * 0.76} fill="#e8b81c" />
      <ellipse cx={cx + 2 * k} cy={cy + 1} rx={r * 0.18 * k} ry={r * 0.66} fill="#0b0b10" />
      <circle data-shine="" cx={cx + 7 * k} cy={cy - 5} r={r * 0.24} fill="#fff" />
      <circle cx={cx - 3 * k} cy={cy + 6} r={r * 0.1} fill="#fff" />
    </>
  );
}

/**
 * A crocodile's face, the big-jawed one, drawn cute (no famous cartoon crocs: no clock, no top hat): a green head
 * with two bumps on top for its eyes, golden slit-pupil eyes, a wide pale snout with two nostril knobs, a long
 * toothy grin with little teeth poking up and down, and a few bumpy scutes on the crown. The singing mouth has
 * rows of teeth.
 */
export function CrocodileFace() {
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="cr-skin" hi="#86c860" mid="#5a9e3e" lo="#2e6a24" />
        <Shade id="cr-snout" hi="#a8dc84" lo="#6eae50" />
      </defs>
      <HeadShape
        id="crocodile"
        fill="url(#cr-skin)"
        d="M206 112 C 228 112, 238 98, 250 90 C 276 76, 300 98, 296 128 C 306 150, 308 180, 302 206 C 296 238, 258 260, 206 260 C 154 260, 116 238, 110 206 C 104 180, 106 150, 116 128 C 112 98, 136 76, 162 90 C 174 98, 184 112, 206 112 Z"
      >
        <path d="M132 198 C 132 172, 168 160, 206 160 C 244 160, 280 172, 280 198 C 280 236, 248 260, 206 260 C 164 260, 132 236, 132 198 Z" fill="url(#cr-snout)" />
        <path d="M150 238 C 170 256, 242 256, 262 238 L 270 262 L 142 262 Z" fill="#f2eab8" />
        {[[186, 128], [206, 124], [226, 128]].map(([x, y]) => (
          <ellipse key={x} cx={x} cy={y} rx="7" ry="5" fill="rgb(0 0 0 / 0.16)" />
        ))}
        {[[132, 168], [140, 186], [272, 168], [280, 186]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3.4" fill="rgb(0 0 0 / 0.14)" />
        ))}
      </HeadShape>
      <g data-part="eyes">
        <CrocEye cx={160} cy={118} r={17} />
        <CrocEye cx={252} cy={118} r={17} k={0.9} />
        <Lashes l={[146, 106]} r={[265, 106]} />
      </g>
      <Pair l="M140 94 Q 156 84 176 92" mid={206} stroke="#24501c" width={5} />
      {/* nostril knobs at the front of the snout */}
      <ellipse cx="192" cy="176" rx="9" ry="7" fill="url(#cr-skin)" className="ol-thin" />
      <ellipse cx="220" cy="176" rx="9" ry="7" fill="url(#cr-skin)" className="ol-thin" />
      <ellipse cx="192" cy="177" rx="3" ry="2.4" fill="#1a2a12" />
      <ellipse cx="220" cy="177" rx="3" ry="2.4" fill="#1a2a12" />
      <g data-part="smile">
        {[0.12, 0.26, 0.4, 0.6, 0.74, 0.88].map((t, i) => {
          // along the grin (a quadratic from 146,210 through 206,240 to 266,210): teeth poke up and down in turn
          const x = 146 + 120 * t;
          const y = 210 + 60 * t * (1 - t);
          const dy = i % 2 ? -9 : 9;
          return <path key={t} d={`M${(x - 5).toFixed(1)} ${y.toFixed(1)} L ${x.toFixed(1)} ${(y + dy).toFixed(1)} L ${(x + 5).toFixed(1)} ${y.toFixed(1)} Z`} fill="#fff" className="ol-thin" />;
        })}
        <path d="M146 210 Q 206 240 266 210" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      </g>
      <Mouth id="crocodile" x={206} y={218} w={20} h={28} fill="#5a1a24" line={INK} teeth="rows" />
    </Placed>
  );
}

/**
 * A dolphin's face: a smooth blue-grey dome with a blowhole on top, a pale rounded beak out at the front with
 * the dolphin's built-in smile curving up either side of it, a pale chin, big friendly eyes and pink cheeks.
 * No ears or fins on the head, so every hat fits; the flippers, flukes and the little fin are on the figure.
 */
export function DolphinFace() {
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="dl-skin" hi="#9cc4ea" mid="#6a9ac8" lo="#3a6494" />
        <Shade id="dl-beak" hi="#c4dcf2" lo="#88aed4" />
      </defs>
      <HeadShape id="dolphin" fill="url(#dl-skin)" d="M206 90 C 266 90, 300 130, 300 176 C 300 224, 262 252, 206 252 C 150 252, 112 224, 112 176 C 112 130, 146 90, 206 90 Z">
        <path d="M120 214 Q 160 236 206 234 Q 252 236 292 214 C 284 240, 250 256, 206 256 C 162 256, 128 240, 120 214 Z" fill="#e4f0f8" />
        <ellipse cx="176" cy="114" rx="36" ry="12" fill="rgb(255 255 255 / 0.35)" transform="rotate(-14 176 114)" />
      </HeadShape>
      {/* the blowhole */}
      <path d="M196 104 Q 206 98 216 104" fill="none" stroke="#2a4a6e" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="136" cy="206" rx="13" ry="7" fill="#ff8fa6" opacity="0.5" />
      <ellipse cx="276" cy="206" rx="13" ry="7" fill="#ff8fa6" opacity="0.5" />
      <g data-part="eyes">
        <Eye cx={164} cy={166} r={17} iris="#24344a" />
        <Eye cx={248} cy={166} r={17} iris="#24344a" k={0.9} />
        <Lashes l={[149, 156]} r={[262, 156]} />
      </g>
      <Pair l="M148 136 Q 162 128 180 134" mid={206} stroke="#3a6494" width={4} />
      {/* the beak, and the smile curling up either side of it */}
      <path d="M176 206 C 176 190, 236 190, 236 206 C 236 222, 224 230, 206 230 C 188 230, 176 222, 176 206 Z" fill="url(#dl-beak)" className="ol-thin" />
      <ellipse cx="196" cy="198" rx="10" ry="3" fill="rgb(255 255 255 / 0.55)" />
      <path d="M160 208 Q 168 216 178 214 M252 208 Q 244 216 234 214" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <path data-part="smile" d="M184 232 Q 206 244 228 232" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <Mouth id="dolphin" x={206} y={232} w={14} h={22} fill="#5a1a24" line={INK} teeth="none" />
    </Placed>
  );
}

/** The goat's left horn (the right is its mirror): ridged, curving up and back from the crown. */
const GOAT_HORN = 'M176 112 C 168 86, 150 62, 124 52 C 112 48, 104 56, 112 62 C 132 72, 146 92, 156 118 Z';

/** The goat's left ear, sticking out flat to the side. */
const GOAT_EAR = 'M128 152 C 110 138, 84 138, 66 150 C 78 168, 104 174, 128 168 Z';

/**
 * A goat's face, the metal screamer: a cream head with ridged horns curving back from the crown (behind the
 * head, so hats sit between them; the hazmat hood hides them, `.goat-horns`), floppy ears out flat at the sides
 * (`ear-l` / `ear-r`, kept out under the cowboy hat like the elephant's), amber eyes with the goat's
 * sideways-bar pupils, a pink nose and a little beard under the chin.
 */
export function GoatFace() {
  const eye = (cx: number, k: number) => (
    <>
      <ellipse cx={cx} cy={166} rx={17 * k} ry={17} fill="#fff" className="ol-thin" />
      <ellipse cx={cx + 2 * k} cy={167} rx={13 * k} ry={13} fill="#e0a030" />
      <rect x={cx + 2 * k - 9 * k} y={164} width={18 * k} height={6} rx={3} fill="#0b0b10" />
      <circle data-shine="" cx={cx + 7 * k} cy={160} r={4} fill="#fff" />
      <circle cx={cx - 3 * k} cy={174} r={1.8} fill="#fff" />
    </>
  );
  return (
    <Placed cx={206} cy={178} s={0.84}>
      <defs>
        <Shade id="gt-fur" hi="#ffffff" mid="#f0e8da" lo="#c4b8a4" />
        <Shade id="gt-horn" hi="#d8c8a8" lo="#8a7656" />
      </defs>
      <g className="goat-horns">
        <path d={GOAT_HORN} fill="url(#gt-horn)" className="ol" />
        <path d="M150 70 l 8 8 M140 62 l 6 9 M162 84 l 6 8" stroke="rgb(0 0 0 / 0.25)" strokeWidth="2" strokeLinecap="round" />
        <g transform="translate(412 0) scale(-1 1)">
          <path d={GOAT_HORN} fill="url(#gt-horn)" className="ol" />
          <path d="M150 70 l 8 8 M140 62 l 6 9 M162 84 l 6 8" stroke="rgb(0 0 0 / 0.25)" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
      <g className="goat-ears">
        <g data-part="ear-l">
          <path d={GOAT_EAR} fill="url(#gt-fur)" className="ol" />
          <path d="M122 156 C 108 148, 90 148, 78 154 C 90 164, 106 166, 122 162 Z" fill="#ffc4cf" />
        </g>
        <g data-part="ear-r">
          <g transform="translate(412 0) scale(-1 1)">
            <path d={GOAT_EAR} fill="url(#gt-fur)" className="ol" />
            <path d="M122 156 C 108 148, 90 148, 78 154 C 90 164, 106 166, 122 162 Z" fill="#ffc4cf" />
          </g>
        </g>
      </g>
      {/* a little beard under the chin */}
      <path className="goat-beard ol-thin" d="M190 246 C 192 268, 200 284, 206 290 C 212 284, 220 268, 222 246 Z" fill="#e4dac8" />
      <HeadShape id="goat" fill="url(#gt-fur)" d="M206 98 C 262 98, 294 132, 294 172 C 294 212, 270 252, 206 258 C 142 252, 118 212, 118 172 C 118 132, 150 98, 206 98 Z">
        <path d="M206 98 C 196 112, 196 126, 206 136 C 216 126, 216 112, 206 98 Z" fill="#c8a880" opacity="0.6" />
        <ellipse cx="176" cy="118" rx="32" ry="10" fill="rgb(255 255 255 / 0.6)" transform="rotate(-14 176 118)" />
      </HeadShape>
      <g data-part="eyes">
        {eye(164, 1)}
        {eye(248, 0.9)}
        <Lashes l={[149, 155]} r={[262, 155]} />
      </g>
      <Pair l="M146 136 Q 162 128 180 134" mid={206} stroke="#8a7656" width={4.5} />
      <path d="M194 204 Q 206 198 218 204 Q 216 214 206 216 Q 196 214 194 204 Z" fill="#f08aa0" className="ol-thin" />
      <path d="M198 206 q 3 2 5 0 M209 206 q 3 2 5 0" fill="none" stroke="#7a3a48" strokeWidth="2" strokeLinecap="round" />
      <path d="M206 216 V224" stroke="#6a5a48" strokeWidth="2.4" strokeLinecap="round" />
      <path data-part="smile" d="M192 226 Q 199 232 206 226 Q 213 232 220 226" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <Mouth id="goat" x={206} y={226} w={14} h={24} fill="#5a1a24" line={INK} />
    </Placed>
  );
}

/**
 * A peacock's face, the diva: a royal blue head with a crest of thin feather stalks with teal tips (behind the
 * head, so hats cover their roots; `.peacock-crest`), white streaks above and below the eyes, big dark eyes, and
 * a small ivory beak with the singing mouth just under it. The great tail fan is on the figure, and fans open on
 * the beat (`fan`, rig.ts).
 */
export function PeacockFace() {
  return (
    <Placed cx={206} cy={178} s={0.84}>
      <defs>
        <Shade id="pc-skin" hi="#4a92e8" mid="#1f5fbf" lo="#123a80" />
        <Shade id="pc-beak" hi="#fff4dc" lo="#c8b48c" />
      </defs>
      <g className="peacock-crest">
        {[-26, -13, 0, 13, 26].map((r) => (
          <g key={r} transform={`rotate(${r} 206 110)`}>
            <path d="M206 110 V 52" stroke="#1a3a6a" strokeWidth="2.6" strokeLinecap="round" />
            <ellipse cx="206" cy="48" rx="7" ry="9" fill="#18b0a0" className="ol-thin" />
            <ellipse cx="206" cy="47" rx="3" ry="4" fill="#123a80" />
          </g>
        ))}
      </g>
      <HeadShape id="peacock" fill="url(#pc-skin)" d="M206 98 C 264 98, 298 132, 298 176 C 298 222, 262 254, 206 254 C 150 254, 114 222, 114 176 C 114 132, 148 98, 206 98 Z">
        <path d="M114 196 Q 160 190 206 210 Q 252 190 298 196 C 290 236, 256 256, 206 256 C 156 256, 122 236, 114 196 Z" fill="#1aa08e" opacity="0.55" />
        <ellipse cx="176" cy="118" rx="34" ry="11" fill="rgb(255 255 255 / 0.25)" transform="rotate(-14 176 118)" />
      </HeadShape>
      {/* white face streaks */}
      <path d="M134 150 Q 162 134 192 146 Q 164 144 134 150 Z M220 146 Q 250 134 278 150 Q 248 144 220 146 Z" fill="#fff" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
      <path d="M138 188 Q 162 200 188 190 M224 190 Q 250 200 274 188" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <g data-part="eyes">
        <Eye cx={164} cy={170} r={17} iris="#2a1a10" />
        <Eye cx={248} cy={170} r={17} iris="#2a1a10" k={0.9} />
        <Lashes l={[149, 160]} r={[262, 160]} />
      </g>
      <Pair l="M148 130 Q 162 122 180 128" mid={206} stroke="#0c2450" width={4} />
      <path data-part="smile" d="M190 230 Q 206 240 222 230" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <Mouth id="peacock" x={206} y={228} w={13} h={22} fill="#5a1a24" line={INK} teeth="none" />
      {/* the little beak */}
      <path d="M192 200 Q 206 192 220 200 Q 220 212 212 218 Q 208 224 206 228 Q 204 224 200 218 Q 192 212 192 200 Z" fill="url(#pc-beak)" className="ol-thin" />
      <path d="M196 208 Q 206 212 216 208" fill="none" stroke="rgb(0 0 0 / 0.2)" strokeWidth="1.6" />
    </Placed>
  );
}

/**
 * The pangolin's scale cap: staggered rows of small plates over the crown, the lower rows drawn first so each row
 * overlaps the one below.
 */
const PANGOLIN_HEAD_SCALES = [166, 150, 134, 118, 102, 86, 72].flatMap((y, row) =>
  Array.from({ length: 10 }, (_, i) => scale(98 + i * 24 + (row % 2) * 12, y, 26, 22)),
);

/**
 * The lower edge of the scale cap: down over the cheeks at the sides, up over the eyes, with a little point between
 * them.
 */
const PANGOLIN_CAP_EDGE = 'M100 200 C 108 170, 122 142, 150 134 C 170 128, 190 132, 206 148 C 222 132, 242 128, 262 134 C 290 142, 304 170, 312 200';

/**
 * A pangolin's face, the armoured one, drawn cute (redrawn November 2026; the first one tapered to a long pointed
 * snout and read as odd): a big round chibi head under a neat cap of small bronze scales that comes down over the
 * cheeks and dips to a point between the eyes, a pale face, big warm brown eyes, rosy cheeks and a short soft
 * muzzle with a button nose and the mouth under it. Little round ears at the sides (`ear-l` / `ear-r`). Each scale,
 * here and on the figure's armour and tail, is shaded by `pgl-scale` (lighter at its top). Its armour carries on
 * down the figure's back and tail.
 */
export function PangolinFace() {
  return (
    <Placed cx={206} cy={178} s={0.84}>
      <defs>
        <Shade id="pgl-skin" hi="#fbeadb" mid="#ecd0b6" lo="#b88e70" />
        <Shade id="pgl-muzzle" hi="#fffaf4" lo="#efd8c2" />
        <linearGradient id="pgl-scale" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#e2b276" />
          <stop offset="0.55" stopColor="#bb8648" />
          <stop offset="1" stopColor="#8a5a28" />
        </linearGradient>
        <clipPath id="pgl-cap">
          <path d={`${PANGOLIN_CAP_EDGE} V 40 H 100 Z`} />
        </clipPath>
      </defs>
      <g data-part="ear-l">
        <circle cx="116" cy="188" r="14" fill="url(#pgl-skin)" className="ol" />
        <circle cx="118" cy="189" r="6.5" fill="#c7967a" />
      </g>
      <g data-part="ear-r">
        <circle cx="296" cy="188" r="14" fill="url(#pgl-skin)" className="ol" />
        <circle cx="294" cy="189" r="6.5" fill="#c7967a" />
      </g>
      <HeadShape id="pangolin" fill="url(#pgl-skin)" d="M206 90 C 268 90, 304 128, 304 176 C 304 224, 264 258, 206 258 C 148 258, 108 224, 108 176 C 108 128, 144 90, 206 90 Z">
        <g clipPath="url(#pgl-cap)">
          {PANGOLIN_HEAD_SCALES.map((d, i) => (
            <path key={i} d={d} fill="url(#pgl-scale)" stroke="#5a3a18" strokeWidth="2" strokeLinejoin="round" />
          ))}
        </g>
        <path d={PANGOLIN_CAP_EDGE} fill="none" stroke="#5a3a18" strokeWidth="3.4" strokeLinecap="round" />
        <ellipse cx="172" cy="106" rx="32" ry="9" fill="rgb(255 255 255 / 0.28)" transform="rotate(-14 172 106)" />
      </HeadShape>
      <ellipse cx="150" cy="214" rx="13" ry="8" fill="#ff8f9c" opacity="0.5" />
      <ellipse cx="262" cy="214" rx="13" ry="8" fill="#ff8f9c" opacity="0.5" />
      <g data-part="eyes">
        <Eye cx={170} cy={184} r={19} iris="#7a4a22" />
        <Eye cx={244} cy={184} r={19} iris="#7a4a22" k={0.9} />
        <Lashes l={[154, 171]} r={[259, 171]} />
      </g>
      <Pair l="M154 158 Q 166 152 182 157" mid={207} stroke="#6e4a24" width={3.8} />
      {/* the muzzle: a short soft snout with a button nose */}
      <ellipse cx="207" cy="222" rx="30" ry="21" fill="url(#pgl-muzzle)" className="ol-thin" />
      <path d="M196 208 Q 207 202 218 208 Q 216 217 207 220 Q 198 217 196 208 Z" fill="#4a2a24" className="ol-thin" />
      <ellipse cx="203" cy="207" rx="3.6" ry="1.5" fill="rgb(255 255 255 / 0.65)" />
      <path d="M207 220 V226" stroke="#6a4434" strokeWidth="2.2" strokeLinecap="round" />
      <path data-part="smile" d="M195 228 Q 201 234 207 228 Q 213 234 219 228" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <Mouth id="pangolin" x={207} y={228} w={11} h={18} fill="#5a1a24" line={INK} teeth="none" />
    </Placed>
  );
}

/** The bat's left ear (the right is its mirror): tall and pointed, out to the side. */
const BAT_EAR = 'M150 120 C 134 96, 116 64, 104 34 C 136 44, 172 74, 188 108 Z';

const BAT_EAR_IN = 'M152 112 C 140 94, 126 70, 118 52 C 140 62, 164 84, 176 106 Z';

/**
 * A bat's face, the goth: a dusky purple head with a little widow's peak of fur, two huge pointed ears with pink
 * insides (`ear-l` / `ear-r`), big violet eyes, a pale snub nose that tips up, and two tiny fangs under the smile.
 * Its wings are on the figure, behind the top, and flap on the beat (`wing-l` / `wing-r`, rig.ts).
 */
export function BatFace() {
  return (
    <Placed cx={206} cy={180} s={0.84}>
      <defs>
        <Shade id="bt-fur" hi="#8a78a0" mid="#5e4c70" lo="#33283f" />
        <Shade id="bt-face" hi="#c8b4c8" lo="#8e7690" />
      </defs>
      <g data-part="ear-l">
        <path d={BAT_EAR} fill="url(#bt-fur)" className="ol" />
        <path d={BAT_EAR_IN} fill="#e8a0b4" />
      </g>
      <g data-part="ear-r">
        <g transform="translate(412 0) scale(-1 1)">
          <path d={BAT_EAR} fill="url(#bt-fur)" className="ol" />
          <path d={BAT_EAR_IN} fill="#e8a0b4" />
        </g>
      </g>
      <HeadShape id="bat" fill="url(#bt-fur)" d="M206 100 C 264 100, 298 134, 298 178 C 298 224, 262 256, 206 256 C 150 256, 114 224, 114 178 C 114 134, 148 100, 206 100 Z">
        {/* the face mask, with a widow's peak */}
        <path d="M206 136 C 196 148, 170 140, 146 150 C 124 160, 124 210, 146 234 C 166 254, 246 254, 266 234 C 288 210, 288 160, 266 150 C 242 140, 216 148, 206 136 Z" fill="url(#bt-face)" />
        <ellipse cx="176" cy="118" rx="32" ry="10" fill="rgb(255 255 255 / 0.2)" transform="rotate(-14 176 118)" />
      </HeadShape>
      <g data-part="eyes">
        <Eye cx={166} cy={180} r={18} iris="#7a3ab0" />
        <Eye cx={246} cy={180} r={18} iris="#7a3ab0" k={0.9} />
        <Lashes l={[151, 169]} r={[260, 169]} />
      </g>
      <Pair l="M146 152 Q 160 144 178 150" mid={206} stroke="#33283f" width={4.5} />
      {/* the snub nose, tipped up */}
      <path d="M196 208 Q 206 200 216 208 Q 216 216 206 218 Q 196 216 196 208 Z" fill="#e8a0b4" className="ol-thin" />
      <ellipse cx="201" cy="211" rx="2.4" ry="2" fill="#5a2a3a" />
      <ellipse cx="211" cy="211" rx="2.4" ry="2" fill="#5a2a3a" />
      <g data-part="smile">
        <path d="M190 226 Q 206 238 222 226" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M195 229 L 198 238 L 201 231 Z M211 231 L 214 238 L 217 229 Z" fill="#fff" className="ol-thin" />
      </g>
      <Mouth id="bat" x={206} y={226} w={14} h={24} fill="#4a1424" line={INK} />
    </Placed>
  );
}

/**
 * A polar bear's face, its own bear rather than a white copy of the others: a longer head in white fur with cool
 * blue-grey shading, small round ears set wide (`ear-l` / `ear-r`), a long cream muzzle that comes forward, a big
 * black nose at the tip, smaller dark eyes set higher, and a black lip line.
 */
export function PolarBearFace() {
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="pb-fur" hi="#ffffff" mid="#f2f0ea" lo="#b8c2d0" />
        <Shade id="pb-muzzle" hi="#fffdf6" lo="#e2dccc" />
      </defs>
      <g data-part="ear-l">
        <circle cx="130" cy="118" r="20" fill="url(#pb-fur)" className="ol" />
        <circle cx="133" cy="121" r="10" fill="#c8ccd6" />
      </g>
      <g data-part="ear-r">
        <circle cx="282" cy="118" r="20" fill="url(#pb-fur)" className="ol" />
        <circle cx="279" cy="121" r="10" fill="#c8ccd6" />
      </g>
      <HeadShape id="polar-bear" fill="url(#pb-fur)" d="M206 96 C 262 96, 296 128, 298 166 C 300 200, 284 228, 258 244 C 240 256, 172 256, 154 244 C 128 228, 112 200, 114 166 C 116 128, 150 96, 206 96 Z">
        <ellipse cx="176" cy="116" rx="34" ry="11" fill="rgb(255 255 255 / 0.7)" transform="rotate(-14 176 116)" />
      </HeadShape>
      {/* the long muzzle, coming forward over the chin */}
      <path d="M160 206 C 160 180, 252 180, 252 206 C 252 240, 236 262, 206 262 C 176 262, 160 240, 160 206 Z" fill="url(#pb-muzzle)" className="ol" />
      <g data-part="eyes">
        <Eye cx={166} cy={156} r={14.5} iris="#1a1a22" />
        <Eye cx={246} cy={156} r={14.5} iris="#1a1a22" k={0.9} />
        <Lashes l={[154, 147]} r={[258, 147]} />
      </g>
      <Pair l="M150 132 Q 162 126 178 130" mid={206} stroke="#a8b2c2" width={4.5} />
      <path d="M184 196 Q 206 182 228 196 Q 228 212 206 218 Q 184 212 184 196 Z" fill="#141418" className="ol-thin" />
      <ellipse cx="198" cy="194" rx="7" ry="3" fill="rgb(255 255 255 / 0.55)" />
      <path d="M206 218 V230" stroke="#141418" strokeWidth="2.6" strokeLinecap="round" />
      <path data-part="smile" d="M190 232 Q 198 240 206 232 Q 214 240 222 232" fill="none" stroke="#141418" strokeWidth="2.8" strokeLinecap="round" />
      <Mouth id="polar-bear" x={206} y={232} w={14} h={24} fill="#3a1a2a" line="#141418" />
    </Placed>
  );
}

/** The squirrel's left ear (the right is its mirror): tall and rounded. */
const SQUIRREL_EAR = 'M136 146 C 122 116, 122 86, 138 68 C 158 74, 176 102, 180 132 Z';

const SQUIRREL_EAR_IN = 'M144 136 C 134 114, 134 94, 142 82 C 156 90, 168 108, 170 128 Z';

/**
 * A squirrel, drawn cute and kept clear of famous cartoon squirrels (no acorn-obsessed sabre-tooth, no diving
 * helmet, no flying cap and goggles): a round chestnut head with chubby cream cheeks (as if stuffed with nuts), tall
 * rounded ears (`ear-l` / `ear-r`, so the rig flicks them and the cowboy hat hides them), pale rings round big dark
 * eyes, a little pink nose, whiskers, and two buck teeth under the smile. Its big bushy tail curls up behind it
 * (`FIGURES.squirrel`).
 */
export function SquirrelFace() {
  const ear = (
    <>
      <path d={SQUIRREL_EAR} fill="url(#sq-fur)" className="ol" />
      <path d={SQUIRREL_EAR_IN} fill="#f0b8a8" />
    </>
  );
  return (
    <Placed cx={206} cy={178} s={0.84}>
      <defs>
        <Shade id="sq-fur" hi="#d89a62" mid="#b06a36" lo="#6e3a18" />
        <Shade id="sq-cream" hi="#fffaf0" lo="#f0dcc0" />
      </defs>
      <g data-part="ear-l">{ear}</g>
      <g data-part="ear-r">
        <g transform="translate(412 0) scale(-1 1)">{ear}</g>
      </g>
      <HeadShape
        id="squirrel"
        fill="url(#sq-fur)"
        d="M206 96 C 262 96, 298 128, 300 170 C 316 186, 314 214, 294 226 C 278 250, 246 260, 206 260 C 166 260, 134 250, 118 226 C 98 214, 96 186, 112 170 C 114 128, 150 96, 206 96 Z"
      >
        {/* chubby cream cheeks and muzzle, a pale stripe down the nose, and rings round the eyes */}
        <path d="M98 196 C 116 182, 150 186, 172 198 Q 206 188 240 198 C 262 186, 296 182, 314 196 C 314 212, 308 222, 294 226 C 278 250, 246 260, 206 260 C 166 260, 134 250, 118 226 C 104 222, 98 212, 98 196 Z" fill="url(#sq-cream)" />
        <path d="M206 140 C 198 160, 194 178, 194 196 L 218 196 C 218 178, 214 160, 206 140 Z" fill="url(#sq-cream)" opacity="0.8" />
        <ellipse cx="166" cy="174" rx="27" ry="25" fill="url(#sq-cream)" />
        <ellipse cx="246" cy="174" rx="25" ry="25" fill="url(#sq-cream)" />
        <ellipse cx="174" cy="114" rx="34" ry="11" fill="rgb(255 255 255 / 0.22)" transform="rotate(-14 174 114)" />
      </HeadShape>
      <ellipse cx="138" cy="214" rx="14" ry="8" fill="#ff8f9c" opacity="0.5" />
      <ellipse cx="274" cy="214" rx="14" ry="8" fill="#ff8f9c" opacity="0.5" />
      <g data-part="eyes">
        <Eye cx={166} cy={174} r={19} iris="#3a2010" />
        <Eye cx={246} cy={174} r={19} iris="#3a2010" k={0.9} />
        <Lashes l={[150, 162]} r={[261, 162]} />
      </g>
      <Pair l="M148 140 Q 162 132 180 138" mid={206} stroke="#5a2e12" width={4.5} />
      <g data-part="whisker-l" className="whiskers">
        <path d="M178 214 L 132 206 M178 220 L 130 224" />
      </g>
      <g data-part="whisker-r" className="whiskers">
        <path d="M234 214 L 280 206 M234 220 L 282 224" />
      </g>
      <path d="M197 200 Q 206 194 215 200 Q 213 208 206 210 Q 199 208 197 200 Z" fill="#c8606a" className="ol-thin" />
      <ellipse cx="202" cy="199" rx="3.4" ry="1.4" fill="rgb(255 255 255 / 0.7)" />
      <path d="M206 210 V216" stroke="#7a4a3a" strokeWidth="2.2" strokeLinecap="round" />
      <g data-part="smile">
        <path d="M200 219 h 12 v 9 q 0 3 -3 3 h -6 q -3 0 -3 -3 Z" fill="#fffdf6" className="ol-thin" />
        <path d="M206 219 V230" stroke="rgb(0 0 0 / 0.3)" strokeWidth="1.2" />
        <path d="M190 216 Q 198 224 206 218 Q 214 224 222 216" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      </g>
      <Mouth id="squirrel" x={206} y={218} w={13} h={24} fill="#5a1a24" line={INK} />
    </Placed>
  );
}
