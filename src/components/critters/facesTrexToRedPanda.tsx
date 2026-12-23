import { useContext } from 'react';
import { Mouth } from './parts';
import { Eye, GirlContext, HeadShape, INK, Lashes, Pair, Placed, Shade } from './faceParts';

/**
 * Critter faces, part 2: T. rex, monkey, gorilla, flamingo, penguin, fox, axolotl, sloth, octopus, dragon, frog, bunny
 * and red panda.
 */

/**
 * A baby T. rex's face, drawn cute and kept clear of famous cartoon dinosaurs (not purple, no spots on a long
 * neck, no roar): a round green head that widens into a big soft snout, a pale yellow chin, darker green
 * freckles on the crown, big friendly eyes under little brow ridges, two nostrils, rosy cheeks and a wide grin
 * with two tiny teeth peeking down. No ears, so hats sit on the plain round head; the short clawed arms, big
 * feet and tail are on the figure (`FIGURES.trex`).
 */
export function TrexFace() {
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="tx-skin" hi="#b6e58c" mid="#7cc25a" lo="#457f30" />
        <Shade id="tx-chin" hi="#fffbe0" lo="#ead98e" />
      </defs>
      <HeadShape id="trex" fill="url(#tx-skin)" d="M206 92 C 262 92, 296 124, 298 166 C 300 190, 314 208, 310 230 C 304 258, 260 266, 206 266 C 152 266, 108 258, 102 230 C 98 208, 112 190, 114 166 C 116 124, 150 92, 206 92 Z">
        {/* the pale chin under the grin */}
        <path d="M112 236 Q 206 222 300 236 Q 290 268 206 270 Q 122 268 112 236 Z" fill="url(#tx-chin)" />
        {/* freckles on the crown */}
        <g fill="#4f8c38" opacity="0.7">
          <circle cx="182" cy="110" r="5" />
          <circle cx="206" cy="104" r="4" />
          <circle cx="230" cy="110" r="5" />
          <circle cx="194" cy="122" r="2.8" />
          <circle cx="218" cy="122" r="2.8" />
          <circle cx="126" cy="194" r="3.4" />
          <circle cx="286" cy="194" r="3.4" />
        </g>
        <ellipse cx="174" cy="114" rx="36" ry="12" fill="rgb(255 255 255 / 0.22)" transform="rotate(-14 174 114)" />
      </HeadShape>
      {/* rosy cheeks */}
      <ellipse cx="136" cy="212" rx="15" ry="9" fill="#ff8f9c" opacity="0.5" />
      <ellipse cx="276" cy="212" rx="15" ry="9" fill="#ff8f9c" opacity="0.5" />
      <g data-part="eyes">
        <Eye cx={166} cy={162} r={20} iris="#8a5a1c" />
        <Eye cx={246} cy={162} r={20} iris="#8a5a1c" k={0.9} />
        <Lashes l={[149, 150]} r={[262, 150]} />
      </g>
      {/* little brow ridges */}
      <Pair l="M144 132 Q 160 122 180 130" mid={206} stroke="#3f7a2c" width={6} />
      {/* nostrils on the snout */}
      <ellipse cx="192" cy="198" rx="4" ry="2.6" fill="#2f5e22" transform="rotate(-18 192 198)" />
      <ellipse cx="220" cy="198" rx="4" ry="2.6" fill="#2f5e22" transform="rotate(18 220 198)" />
      {/* a wide grin with two tiny teeth peeking down at the corners */}
      <g data-part="smile">
        <path d="M150 220 Q 206 254 262 220 M146 215 Q 148 222 155 224 M266 215 Q 264 222 257 224" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
        <path d="M170 231 L 176 241 L 181 234 Z M231 234 L 236 241 L 242 231 Z" fill="#fff" className="ol-thin" />
      </g>
      <Mouth id="trex" x={206} y={224} w={24} h={32} fill="#5a1a24" line={INK} />
    </Placed>
  );
}

/**
 * A monkey's face, drawn cute and kept clear of famous cartoon monkeys (no fez or vest, no yellow-hat friend,
 * no red cap): a round brown head with a little tuft of hair on the crown, big round ears out at the sides
 * with peach insides (`ear-l` / `ear-r`; they stay out under every hat, `.species-monkey`, styles.css), a
 * peach heart of a face round big brown eyes, a soft muzzle with two nostrils, rosy cheeks and a wide grin.
 */
export function MonkeyFace() {
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="mk-fur" hi="#b07a4c" mid="#8a5530" lo="#55301a" />
        <Shade id="mk-face" hi="#fde3c4" mid="#f2c79c" lo="#d9a072" />
      </defs>
      {/* round ears out at the sides, at eye level */}
      <g className="monkey-ears">
        <g data-part="ear-l">
          <circle cx="104" cy="176" r="32" fill="url(#mk-fur)" className="ol" />
          <circle cx="106" cy="178" r="20" fill="url(#mk-face)" />
          <path d="M100 172 Q 108 176 104 188" fill="none" stroke="rgb(0 0 0 / 0.18)" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g data-part="ear-r">
          <circle cx="308" cy="176" r="32" fill="url(#mk-fur)" className="ol" />
          <circle cx="306" cy="178" r="20" fill="url(#mk-face)" />
          <path d="M312 172 Q 304 176 308 188" fill="none" stroke="rgb(0 0 0 / 0.18)" strokeWidth="3" strokeLinecap="round" />
        </g>
      </g>
      <HeadShape id="monkey" fill="url(#mk-fur)" d="M206 92 C 266 92, 300 128, 300 174 C 300 222, 262 256, 206 256 C 150 256, 112 222, 112 174 C 112 128, 146 92, 206 92 Z">
        {/* the peach face: a heart round the eyes, narrowing into the muzzle */}
        <path d="M206 142 C 194 118, 144 116, 134 148 C 126 172, 136 192, 148 204 C 140 236, 168 256, 206 256 C 244 256, 272 236, 264 204 C 276 192, 286 172, 278 148 C 268 116, 218 118, 206 142 Z" fill="url(#mk-face)" />
        <ellipse cx="206" cy="222" rx="48" ry="30" fill="#fff0dc" opacity="0.55" />
        <path d="M188 100 q 6 10 4 20 M224 100 q -6 10 -4 20" fill="none" stroke="rgb(0 0 0 / 0.2)" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="174" cy="112" rx="32" ry="10" fill="rgb(255 255 255 / 0.18)" transform="rotate(-14 174 112)" />
      </HeadShape>
      {/* a little tuft of hair on the crown */}
      <path d="M190 98 Q 186 78 200 70 Q 198 84 208 86 Q 212 72 226 72 Q 216 84 222 98 Z" fill="url(#mk-fur)" className="ol-thin" />
      <ellipse cx="146" cy="214" rx="14" ry="8" fill="#ff8f9c" opacity="0.5" />
      <ellipse cx="266" cy="214" rx="14" ry="8" fill="#ff8f9c" opacity="0.5" />
      <g data-part="eyes">
        <Eye cx={168} cy={168} r={18} iris="#5a3418" />
        <Eye cx={244} cy={168} r={18} iris="#5a3418" k={0.9} />
        <Lashes l={[153, 157]} r={[258, 157]} />
      </g>
      <Pair l="M148 140 Q 162 132 180 138" mid={206} stroke="#55301a" width={4.5} />
      {/* two nostrils on the muzzle */}
      <ellipse cx="198" cy="204" rx="4" ry="3" fill="#5a3418" transform="rotate(-15 198 204)" />
      <ellipse cx="214" cy="204" rx="4" ry="3" fill="#5a3418" transform="rotate(15 214 204)" />
      <path data-part="smile" d="M176 222 Q 206 246 236 222 M172 218 Q 173 224 179 226 M240 218 Q 239 224 233 226" fill="none" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      <Mouth id="monkey" x={206} y={224} w={16} h={28} fill="#5a1a24" line={INK} />
    </Placed>
  );
}

/**
 * A baby gorilla's face, drawn cute and kept clear of famous cartoon apes (no necktie, no initials, no
 * skyscraper): a charcoal head domed a little at the crown, small round ears, a soft grey leathery face with a
 * heavy brow (the brows, which lift and tilt with the singing), big brown eyes, a broad nose with wide nostrils,
 * a wide gentle smile and pink cheeks.
 */
export function GorillaFace() {
  return (
    <Placed cx={206} cy={172} s={0.84}>
      <defs>
        <Shade id="go-fur" hi="#6a6466" mid="#3e393b" lo="#1c191a" />
        <Shade id="go-face" hi="#a3958e" mid="#7e6f68" lo="#574a44" />
      </defs>
      <g data-part="ear-l">
        <circle cx="112" cy="182" r="17" fill="url(#go-fur)" className="ol" />
        <circle cx="114" cy="183" r="10" fill="url(#go-face)" />
      </g>
      <g data-part="ear-r">
        <circle cx="300" cy="182" r="17" fill="url(#go-fur)" className="ol" />
        <circle cx="298" cy="183" r="10" fill="url(#go-face)" />
      </g>
      <HeadShape id="gorilla" fill="url(#go-fur)" d="M206 76 C 254 76, 296 112, 300 164 Q 310 180 302 196 C 296 234, 258 258, 206 258 C 154 258, 116 234, 110 196 Q 102 180 112 164 C 116 112, 158 76, 206 76 Z">
        {/* fur on the domed crown */}
        <path d="M184 92 q 6 10 4 22 M206 86 q 2 12 2 24 M228 92 q -6 10 -4 22" fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth="2.4" strokeLinecap="round" />
        {/* the leathery face: wide over the eyes, round over the muzzle */}
        <path d="M206 132 C 168 124, 132 132, 132 164 C 132 184, 138 196, 148 204 C 142 240, 174 256, 206 256 C 238 256, 270 240, 264 204 C 274 196, 280 184, 280 164 C 280 132, 244 124, 206 132 Z" fill="url(#go-face)" />
        <ellipse cx="206" cy="226" rx="44" ry="26" fill="#c8b8ae" opacity="0.35" />
        <ellipse cx="172" cy="104" rx="34" ry="11" fill="rgb(255 255 255 / 0.14)" transform="rotate(-14 172 104)" />
      </HeadShape>
      <ellipse cx="146" cy="214" rx="13" ry="7" fill="#ff8f9c" opacity="0.4" />
      <ellipse cx="266" cy="214" rx="13" ry="7" fill="#ff8f9c" opacity="0.4" />
      <g data-part="eyes">
        <Eye cx={170} cy={170} r={17} iris="#4a2a16" />
        <Eye cx={242} cy={170} r={17} iris="#4a2a16" k={0.9} />
        <Lashes l={[156, 159]} r={[255, 159]} />
      </g>
      {/* a heavy brow ridge over each eye */}
      <Pair l="M144 146 Q 168 134 196 144" mid={206} stroke="#3e3430" width={9} />
      {/* a broad nose with wide nostrils */}
      <path d="M186 196 Q 206 184 226 196 Q 232 210 218 214 Q 206 208 194 214 Q 180 210 186 196 Z" fill="#4a3e3a" className="ol-thin" />
      <ellipse cx="196" cy="205" rx="5" ry="3.6" fill="#1f1816" />
      <ellipse cx="216" cy="205" rx="5" ry="3.6" fill="#1f1816" />
      <ellipse cx="202" cy="194" rx="7" ry="2.2" fill="rgb(255 255 255 / 0.3)" />
      <path data-part="smile" d="M176 228 Q 206 248 236 228" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <Mouth id="gorilla" x={206} y={228} w={17} h={28} fill="#5a1a24" line={INK} />
    </Placed>
  );
}

/**
 * The flamingo's upper bill: a short broad beak, pale at the base and bending down at the end into a dark,
 * slightly hooked tip. It sits over the top of the mouth, so singing, the mouth opens below it like a lower bill
 * dropping.
 */
const FLAMINGO_BILL = 'M180 198 Q 206 182 232 198 Q 244 212 232 222 Q 222 228 216 236 Q 212 252 204 248 Q 198 236 192 228 Q 168 214 180 198 Z';

/**
 * A flamingo chick's face, drawn cute: a round pink head with a soft tuft on the crown, big friendly eyes with
 * warm brown irises, rosy cheeks and a short bill, pale at the base with a dark hooked tip. The closed smile is
 * the line of the lower bill under it; singing, the mouth opens below the upper bill, never through it. No ears,
 * so hats sit on the round head; the wings are its arms and the long legs are on the figure (`FIGURES.flamingo`).
 */
export function FlamingoFace() {
  return (
    <Placed cx={206} cy={174} s={0.84}>
      <defs>
        <Shade id="fl-skin" hi="#ffc2d6" mid="#f47ea6" lo="#cf4f80" />
        <Shade id="fl-bill" hi="#fff6f4" lo="#f4cfcf" />
        <clipPath id="clip-flamingo-bill">
          <path d={FLAMINGO_BILL} />
        </clipPath>
      </defs>
      {/* a soft tuft on the crown, swept back */}
      <path d="M200 100 C 192 80, 204 64, 222 66 C 240 68, 246 84, 236 96 C 232 86, 222 82, 216 88 C 214 94, 214 98, 214 102 Z" fill="url(#fl-skin)" className="ol-thin" />
      <HeadShape id="flamingo" fill="url(#fl-skin)" d="M206 94 C 266 94, 300 130, 300 176 C 300 222, 262 252, 206 252 C 150 252, 112 222, 112 176 C 112 130, 146 94, 206 94 Z">
        <ellipse cx="176" cy="116" rx="36" ry="12" fill="rgb(255 255 255 / 0.25)" transform="rotate(-14 176 116)" />
      </HeadShape>
      <ellipse cx="138" cy="208" rx="15" ry="9" fill="#ff5f8a" opacity="0.45" />
      <ellipse cx="274" cy="208" rx="15" ry="9" fill="#ff5f8a" opacity="0.45" />
      <g data-part="eyes">
        <Eye cx={162} cy={160} r={21} iris="#8a4a1c" />
        <Eye cx={250} cy={160} r={21} iris="#8a4a1c" k={0.9} />
        <Lashes l={[144, 148]} r={[267, 148]} />
      </g>
      <Pair l="M142 128 Q 156 120 174 126" mid={206} stroke="#b84a74" width={4.5} />
      {/* the closed smile: the lower bill's line under the upper bill */}
      <path data-part="smile" d="M178 228 Q 206 252 234 228" fill="none" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      {/* singing, the mouth opens below the upper bill */}
      <Mouth id="flamingo" x={206} y={232} w={20} h={30} fill="#5a1a24" line={INK} teeth="none" />
      <path d={FLAMINGO_BILL} fill="url(#fl-bill)" />
      <path d="M160 214 Q 206 204 252 214 V260 H160 Z" fill="#4a4560" clipPath="url(#clip-flamingo-bill)" />
      <path d={FLAMINGO_BILL} fill="none" className="ol-thin" />
      <ellipse cx="194" cy="196" rx="9" ry="2.4" fill="rgb(255 255 255 / 0.85)" />
      <path d="M194 206 q 4 2 6 0 M212 206 q 4 2 6 0" fill="none" stroke="#b07a80" strokeWidth="1.8" strokeLinecap="round" />
    </Placed>
  );
}

/**
 * A penguin chick's face, drawn cute and kept clear of famous cartoon penguins (no clay look, no tap shoes, no
 * spy squad): a round black head with a little tuft of hair on top, a white face that rises in two tall ovals
 * round the eyes with a black peak between them, big blue eyes, a wide orange beak with the singing mouth under
 * it, and freckles on the cheeks. No ears, so hats sit on the round head; the flippers, white belly and orange
 * feet are on the figure (`FIGURES.penguin`).
 */
export function PenguinFace() {
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="pg-black" hi="#4c5266" mid="#262a38" lo="#10121a" />
        <Shade id="pg-white" hi="#ffffff" lo="#dde3ea" />
        <Shade id="pg-beak" hi="#ffb04a" lo="#e8700e" />
      </defs>
      {/* a little tuft of hair */}
      <path d="M204 96 C 198 80, 184 72, 170 76 C 186 80, 194 88, 196 98 Z M210 96 C 214 78, 226 68, 238 70 C 226 76, 218 86, 216 98 Z" fill="url(#pg-black)" className="ol-thin" />
      <HeadShape id="penguin" fill="url(#pg-black)" d="M206 92 C 266 92, 302 130, 302 176 C 302 224, 262 258, 206 258 C 150 258, 110 224, 110 176 C 110 130, 146 92, 206 92 Z">
        {/* the white face: two tall ovals round the eyes, a black peak between them, joining over the cheeks */}
        <path d="M206 176 C 200 146, 192 118, 168 116 C 140 116, 124 144, 126 178 C 128 218, 160 248, 206 248 C 252 248, 284 218, 286 178 C 288 144, 272 116, 244 116 C 220 118, 212 146, 206 176 Z" fill="url(#pg-white)" />
        <ellipse cx="172" cy="106" rx="34" ry="10" fill="rgb(255 255 255 / 0.24)" transform="rotate(-16 172 106)" />
        <circle cx="140" cy="128" r="5" fill="rgb(255 255 255 / 0.18)" />
      </HeadShape>
      {/* freckles */}
      <g fill="#e05a5a" opacity="0.75">
        <circle cx="154" cy="208" r="2.4" /><circle cx="162" cy="214" r="2.4" /><circle cx="152" cy="216" r="2" />
        <circle cx="258" cy="208" r="2.4" /><circle cx="250" cy="214" r="2.4" /><circle cx="260" cy="216" r="2" />
      </g>
      <g data-part="eyes">
        <Eye cx={168} cy={172} r={21} iris="#2f6a96" />
        <Eye cx={244} cy={172} r={21} iris="#2f6a96" k={0.9} />
        <Lashes l={[150, 159]} r={[260, 159]} />
      </g>
      <Pair l="M150 142 Q 162 134 180 140" mid={206} stroke="#3c4256" width={4.4} />
      <path data-part="smile" d="M192 228 Q 206 236 220 228" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <Mouth id="penguin" x={206} y={220} w={13} h={24} fill="#5a1a24" line={INK} teeth="none" />
      <path d="M182 204 Q 206 192 230 204 Q 224 216 206 226 Q 188 216 182 204 Z" fill="url(#pg-beak)" className="ol-thin" />
      <path d="M188 208 Q 206 214 224 208" fill="none" stroke="rgb(120 50 0 / 0.35)" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="200" cy="203" r="1.4" fill="rgb(120 50 0 / 0.5)" /><circle cx="212" cy="203" r="1.4" fill="rgb(120 50 0 / 0.5)" />
      <ellipse cx="196" cy="200" rx="7" ry="2" fill="rgb(255 255 255 / 0.75)" transform="rotate(-8 196 200)" />
    </Placed>
  );
}

/** The fox's left ear (the right is its mirror): tall and pointed, dark at the tip, pale inside. */
const FOX_EAR = 'M128 150 C 114 112, 116 76, 126 52 C 150 66, 174 92, 186 118 Z';

const FOX_EAR_IN = 'M136 138 C 128 112, 130 88, 134 72 C 150 86, 164 104, 172 120 Z';

/**
 * A fox cub's face, drawn cute and kept clear of famous cartoon foxes (no hat and cape, no bandit mask, no
 * waistcoat): a round orange head with tall pointed ears tipped in black (`ear-l` / `ear-r`, so the rig flicks
 * them and the cowboy hat hides them), white cheek fluff flaring out at the sides, a white muzzle tapering to a
 * little black nose, big amber eyes and whiskers.
 */
export function FoxFace() {
  const ear = (
    <>
      <path d={FOX_EAR} fill="url(#fx-fur)" className="ol" />
      <path d="M126 52 C 132 56, 138 60, 144 66 L 130 76 Z" fill="#2a1a12" />
      <path d={FOX_EAR_IN} fill="#fff1e4" />
    </>
  );
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="fx-fur" hi="#ffa860" mid="#f07a2a" lo="#b44e12" />
        <Shade id="fx-white" hi="#ffffff" lo="#eee2d6" />
      </defs>
      <g data-part="ear-l">{ear}</g>
      <g data-part="ear-r">
        <g transform="translate(412 0) scale(-1 1)">{ear}</g>
      </g>
      <HeadShape
        id="fox"
        fill="url(#fx-fur)"
        d="M206 96 C 262 96, 296 128, 298 168 Q 320 184 316 204 Q 300 202 296 212 C 282 242, 248 258, 206 258 C 164 258, 130 242, 116 212 Q 112 202 96 204 Q 92 184 114 168 C 116 128, 150 96, 206 96 Z"
      >
        {/* white cheek fluff and a muzzle tapering to the nose */}
        <path d="M96 204 Q 120 186 150 192 Q 178 196 206 194 Q 234 196 262 192 Q 292 186 316 204 Q 300 202 296 212 C 282 242, 248 258, 206 258 C 164 258, 130 242, 116 212 Q 112 202 96 204 Z" fill="url(#fx-white)" />
        <path d="M206 150 C 196 170, 188 186, 184 200 L 228 200 C 224 186, 216 170, 206 150 Z" fill="url(#fx-white)" opacity="0.85" />
        <ellipse cx="176" cy="114" rx="34" ry="11" fill="rgb(255 255 255 / 0.2)" transform="rotate(-14 176 114)" />
      </HeadShape>
      <g data-part="eyes">
        <Eye cx={166} cy={170} r={18} iris="#c07a14" />
        <Eye cx={246} cy={170} r={18} iris="#c07a14" k={0.9} />
        <Lashes l={[151, 159]} r={[260, 159]} />
      </g>
      <Pair l="M148 142 Q 162 134 180 140" mid={206} stroke="#8a3a0e" width={4.5} />
      <g data-part="whisker-l" className="whiskers">
        <path d="M176 218 L 128 210 M176 224 L 126 228" />
      </g>
      <g data-part="whisker-r" className="whiskers">
        <path d="M236 218 L 284 210 M236 224 L 286 228" />
      </g>
      <path d="M196 204 Q 206 198 216 204 Q 214 212 206 214 Q 198 212 196 204 Z" fill="#17120f" className="ol-thin" />
      <ellipse cx="202" cy="203" rx="4" ry="1.6" fill="rgb(255 255 255 / 0.6)" />
      <path d="M206 214 V220" stroke="#5a3a2a" strokeWidth="2.4" strokeLinecap="round" />
      <path data-part="smile" d="M192 222 Q 199 230 206 222 Q 213 230 220 222" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <Mouth id="fox" x={206} y={222} w={13} h={24} fill="#5a1a24" line={INK} />
    </Placed>
  );
}

/** One side's three frilly gills (the left; the right is its mirror), fanning out from the side of the head. */
const AXOLOTL_GILLS = [
  'M126 146 C 104 120, 84 108, 64 104 C 74 112, 70 118, 80 122 C 74 126, 78 132, 88 132 C 84 138, 92 142, 100 140 C 106 146, 116 150, 126 152 Z',
  'M116 174 C 92 166, 70 166, 48 172 C 58 176, 58 182, 68 184 C 62 190, 68 194, 78 192 C 76 198, 86 200, 94 196 C 102 196, 110 190, 118 186 Z',
  'M120 204 C 100 206, 82 214, 66 228 C 76 228, 78 234, 88 232 C 86 240, 94 242, 102 236 C 104 242, 114 240, 118 232 C 122 226, 126 218, 128 212 Z',
];

/**
 * An axolotl's face, drawn cute: a wide soft pink head with three frilly gills fanning out either side (they
 * glow and pulse with the bass, `[data-glow]`), big shiny dark eyes set wide, rosy cheeks, two tiny nostrils and
 * the widest happy smile of them all. The hazmat hood hides the gills (`.axolotl-gills`, styles.css).
 */
export function AxolotlFace() {
  const gills = AXOLOTL_GILLS.map((d) => <path key={d} d={d} fill="url(#ax-gill)" className="ol-thin" />);
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="ax-skin" hi="#ffe2ec" mid="#f9b6cc" lo="#e0809e" />
        <Shade id="ax-gill" hi="#ff8ab6" mid="#f0508e" lo="#b82a64" />
      </defs>
      <g className="axolotl-gills">
        <g data-glow="">{gills}</g>
        <g data-glow="" transform="translate(412 0) scale(-1 1)">{gills}</g>
      </g>
      <HeadShape id="axolotl" fill="url(#ax-skin)" d="M206 104 C 274 104, 306 138, 306 180 C 306 226, 266 254, 206 254 C 146 254, 106 226, 106 180 C 106 138, 138 104, 206 104 Z">
        <ellipse cx="206" cy="232" rx="70" ry="22" fill="#fff0f5" opacity="0.55" />
        <g fill="#e48aa8" opacity="0.6">
          <circle cx="186" cy="122" r="4" />
          <circle cx="206" cy="116" r="3.4" />
          <circle cx="226" cy="122" r="4" />
        </g>
        <ellipse cx="174" cy="122" rx="34" ry="10" fill="rgb(255 255 255 / 0.35)" transform="rotate(-12 174 122)" />
      </HeadShape>
      <ellipse cx="138" cy="210" rx="15" ry="9" fill="#ff5f8a" opacity="0.45" />
      <ellipse cx="274" cy="210" rx="15" ry="9" fill="#ff5f8a" opacity="0.45" />
      <g data-part="eyes">
        <Eye cx={156} cy={174} r={17} iris="#1c1a2a" />
        <Eye cx={256} cy={174} r={17} iris="#1c1a2a" k={0.9} />
        <Lashes l={[141, 163]} r={[270, 163]} />
      </g>
      <Pair l="M138 148 Q 152 140 168 144" mid={206} stroke="#c0607e" width={4} />
      <circle cx="198" cy="200" r="2.2" fill="#b0506e" />
      <circle cx="214" cy="200" r="2.2" fill="#b0506e" />
      <path data-part="smile" d="M150 212 Q 206 252 262 212 M146 207 Q 148 214 155 216 M266 207 Q 264 214 257 216" fill="none" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      <Mouth id="axolotl" x={206} y={220} w={22} h={28} fill="#5a1a24" line={INK} teeth="none" />
    </Placed>
  );
}

/**
 * A sloth's face, drawn cute: a round shaggy tan head with a tuft of fur on top, a big cream face, the dark
 * patches that sweep down and back from its eyes, big shiny brown eyes, a big round dark nose with a shine, and
 * a happy open smile with a pink tongue. The sloth also does everything half a beat late (`FIGURES.sloth`,
 * `move: 'late'`).
 */
export function SlothFace() {
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="sl-fur" hi="#dcbc8e" mid="#b88e5e" lo="#7e5a38" />
        <Shade id="sl-face" hi="#fffaf0" lo="#efdcb8" />
        <Shade id="sl-nose" hi="#5a6070" mid="#23252e" lo="#101116" />
      </defs>
      {/* a tuft of fur on top */}
      <path d="M190 100 C 184 86, 176 80, 166 80 C 178 86, 182 94, 184 102 Z M204 98 C 202 82, 208 70, 218 66 C 212 78, 212 88, 214 98 Z M222 100 C 228 88, 238 84, 248 86 C 236 90, 232 96, 230 104 Z" fill="url(#sl-fur)" className="ol-thin" />
      <HeadShape
        id="sloth"
        fill="url(#sl-fur)"
        d="M206 94 C 262 94, 298 126, 302 166 Q 314 176 306 186 Q 312 198 300 204 C 290 238, 254 258, 206 258 C 158 258, 122 238, 112 204 Q 100 198 106 186 Q 98 176 110 166 C 114 126, 150 94, 206 94 Z"
      >
        <path d="M150 116 q 6 6 6 14 M262 116 q -6 6 -6 14 M128 150 q 6 4 8 12 M284 150 q -6 4 -8 12" fill="none" stroke="rgb(0 0 0 / 0.16)" strokeWidth="2.4" strokeLinecap="round" />
        {/* the cream face, coming to a soft point on the brow */}
        <path d="M206 128 C 192 116, 140 118, 124 150 C 108 182, 124 236, 206 242 C 288 236, 304 182, 288 150 C 272 118, 220 116, 206 128 Z" fill="url(#sl-face)" />
        <ellipse cx="176" cy="112" rx="34" ry="10" fill="rgb(255 255 255 / 0.2)" transform="rotate(-14 176 112)" />
      </HeadShape>
      {/* the dark patches sweeping down and back from the eyes, outside the eyes group so a blink leaves them be */}
      <path d="M194 168 C 190 146, 160 140, 138 152 C 120 164, 120 194, 134 204 C 152 206, 176 194, 188 184 C 196 178, 196 174, 194 168 Z" fill="#3e2c26" />
      <path d="M218 168 C 222 146, 252 140, 274 152 C 292 164, 292 194, 278 204 C 260 206, 236 194, 224 184 C 216 178, 216 174, 218 168 Z" fill="#3e2c26" />
      <g data-part="eyes">
        <Eye cx={166} cy={172} r={17} iris="#6a3e1e" />
        <Eye cx={246} cy={172} r={17} iris="#6a3e1e" k={0.9} />
        <Lashes l={[150, 160]} r={[262, 160]} />
      </g>
      <Pair l="M146 136 Q 160 130 176 134" mid={206} stroke="#7e5a38" width={4} />
      {/* a big round shiny nose */}
      <ellipse cx="206" cy="200" rx="16" ry="12" fill="url(#sl-nose)" className="ol-thin" />
      <ellipse cx="201" cy="195" rx="6" ry="3" fill="rgb(255 255 255 / 0.7)" />
      {/* a happy open smile with a pink tongue */}
      <g data-part="smile">
        <path d="M184 222 Q 206 248 228 222 Q 206 230 184 222 Z" fill="#5a1a24" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
        <ellipse cx="206" cy="234" rx="8" ry="4.5" fill="#e07a8a" />
        <path d="M178 218 q 4 2 6 4 M234 218 q -4 2 -6 4" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <Mouth id="sloth" x={206} y={222} w={14} h={24} fill="#5a1a24" line={INK} />
    </Placed>
  );
}

/**
 * An octopus's face, drawn cute: a tall soft coral dome of a head with paler spots, big shiny eyes low on it,
 * rosy cheeks and a little round smile. Its tentacles are its arms and legs (`FIGURES.octopus`).
 */
export function OctopusFace() {
  return (
    <Placed cx={206} cy={170} s={0.84}>
      <defs>
        <Shade id="oc-skin" hi="#ffb4a4" mid="#f2786a" lo="#b8443c" />
      </defs>
      <HeadShape id="octopus" fill="url(#oc-skin)" d="M206 70 C 272 70, 306 118, 304 172 C 302 222, 264 256, 206 256 C 148 256, 110 222, 108 172 C 106 118, 140 70, 206 70 Z">
        <g fill="#ffd2c6" opacity="0.6">
          <circle cx="170" cy="104" r="9" />
          <circle cx="236" cy="96" r="7" />
          <circle cx="262" cy="128" r="10" />
          <circle cx="146" cy="138" r="6" />
          <circle cx="206" cy="122" r="5" />
        </g>
        <ellipse cx="172" cy="96" rx="34" ry="12" fill="rgb(255 255 255 / 0.25)" transform="rotate(-16 172 96)" />
      </HeadShape>
      <ellipse cx="144" cy="214" rx="15" ry="9" fill="#ff5f7a" opacity="0.45" />
      <ellipse cx="268" cy="214" rx="15" ry="9" fill="#ff5f7a" opacity="0.45" />
      <g data-part="eyes">
        <Eye cx={168} cy={180} r={20} iris="#2a2a4a" />
        <Eye cx={244} cy={180} r={20} iris="#2a2a4a" k={0.9} />
        <Lashes l={[151, 168]} r={[260, 168]} />
      </g>
      <Pair l="M148 148 Q 162 140 180 146" mid={206} stroke="#a43a34" width={4.5} />
      <path data-part="smile" d="M194 224 Q 206 234 218 224" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <Mouth id="octopus" x={206} y={222} w={12} h={22} fill="#5a1a24" line={INK} teeth="none" />
    </Placed>
  );
}

/** The dragon's left ear fin (the right is its mirror): a soft swept-back flap with a second, smaller one under it. */
const DRAGON_FIN = 'M150 122 C 132 110, 116 92, 112 70 C 132 80, 152 96, 170 110 Z M136 140 C 118 136, 104 126, 96 112 C 114 116, 130 122, 144 130 Z';

/**
 * A baby dragon's face, drawn cute and kept clear of famous cartoon dragons (not purple, no glasses, no long
 * whiskered noodle body, and its own face rather than any film dragon's): a round charcoal head with swept-back
 * ear fins (`ear-l` / `ear-r`, so they wiggle and the cowboy hat hides them), a row of little dark spines on the
 * crown, a slightly lighter snout with two nostrils, big lime-green eyes and a grin with two tiny fangs. On a
 * flourish it puffs a little cloud of smoke from its nostrils (`smoke`, rig.ts); the wings and tail are on the
 * figure (`FIGURES.dragon`).
 */
export function DragonFace() {
  // the girl dragon is pearl white with sky-blue eyes; the boy charcoal with lime eyes (own gradient ids, so a
  // page showing both keeps each its colours)
  const girl = useContext(GirlContext);
  const k = girl ? 'drw' : 'dr';
  const c = girl
    ? { skin: ['#ffffff', '#e6e8f0', '#a9adbd'], snout: ['#ffffff', '#d4d7e2'], fin: ['#f4f5fa', '#b4b8c8'], spines: '#c4c8d6', iris: '#5ab8f0', brow: '#8a8e9e', nose: '#7a7e8e', shine: 'rgb(255 255 255 / 0.5)' }
    : { skin: ['#6c707c', '#34373f', '#141519'], snout: ['#7a7e8a', '#3e414a'], fin: ['#5a5e6a', '#202228'], spines: '#202228', iris: '#a6d62a', brow: '#8a8e9a', nose: '#141519', shine: 'rgb(255 255 255 / 0.16)' };
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id={`${k}-skin`} hi={c.skin[0]} mid={c.skin[1]} lo={c.skin[2]} />
        <Shade id={`${k}-snout`} hi={c.snout[0]} lo={c.snout[1]} />
        <Shade id={`${k}-fin`} hi={c.fin[0]} lo={c.fin[1]} />
      </defs>
      <g data-part="ear-l">
        <path d={DRAGON_FIN} fill={`url(#${k}-fin)`} className="ol" />
      </g>
      <g data-part="ear-r">
        <g transform="translate(412 0) scale(-1 1)">
          <path d={DRAGON_FIN} fill={`url(#${k}-fin)`} className="ol" />
        </g>
      </g>
      <path d="M188 100 L 194 84 L 204 98 L 212 82 L 222 98 L 230 86 L 234 102 Z" fill={c.spines} className="ol-thin" />
      <HeadShape id={girl ? 'dragon-white' : 'dragon'} fill={`url(#${k}-skin)`} d="M206 94 C 264 94, 300 128, 302 172 C 304 222, 264 256, 206 256 C 148 256, 108 222, 110 172 C 112 128, 148 94, 206 94 Z">
        <ellipse cx="206" cy="222" rx="60" ry="34" fill={`url(#${k}-snout)`} />
        <ellipse cx="176" cy="114" rx="34" ry="11" fill={c.shine} transform="rotate(-14 176 114)" />
      </HeadShape>
      <g data-part="eyes">
        <ellipse cx={162} cy={164} rx={25} ry={23} fill="#fff" className="ol-thin" />
        <ellipse cx={164} cy={165} rx={20} ry={19} fill={c.iris} />
        <ellipse cx={165} cy={165} rx={7} ry={15} fill="#0b0b10" />
        <circle data-shine="" cx={172} cy={156} r={6} fill="#fff" />
        <circle cx={156} cy={174} r={2.4} fill="#fff" />
        <ellipse cx={250} cy={164} rx={22.5} ry={23} fill="#fff" className="ol-thin" />
        <ellipse cx={252} cy={165} rx={18} ry={19} fill={c.iris} />
        <ellipse cx={253} cy={165} rx={6.4} ry={15} fill="#0b0b10" />
        <circle data-shine="" cx={259} cy={156} r={5.5} fill="#fff" />
        <circle cx={245} cy={174} r={2.2} fill="#fff" />
        <Lashes l={[140, 152]} r={[270, 152]} />
      </g>
      <Pair l="M140 132 Q 154 124 174 130" mid={206} stroke={c.brow} width={5} />
      <ellipse cx="194" cy="206" rx="4.4" ry="3" fill={c.nose} />
      <ellipse cx="218" cy="206" rx="4.4" ry="3" fill={c.nose} />
      <g data-part="smile">
        <path d="M174 224 Q 206 246 238 224" fill="none" stroke="#0b0b0e" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M184 230 L 188 238 L 192 232 Z M220 232 L 224 238 L 228 230 Z" fill="#fff" className="ol-thin" />
      </g>
      <Mouth id="dragon" x={206} y={226} w={16} h={26} fill="#5a1a24" line="#0b0b0e" />
      {/* a puff of smoke from the nostrils, on a flourish */}
      <g data-part="smoke" opacity="0">
        <circle cx="168" cy="206" r="10" className="smoke" />
        <circle cx="150" cy="194" r="13" className="smoke" />
        <circle cx="244" cy="206" r="10" className="smoke" />
        <circle cx="262" cy="194" r="13" className="smoke" />
      </g>
    </Placed>
  );
}

/**
 * A frog's face, drawn cute: a wide round green head with its big eyes up on top in two bumps, a pale yellow
 * chin, two nostril dots, rosy cheeks and the wide frog grin. Hats sit up over the eye bumps (`fit.lift`). The
 * frog hops on the beat (`FIGURES.frog`, `move: 'hop'`).
 */
export function FrogFace() {
  return (
    <Placed cx={206} cy={180} s={0.84}>
      <defs>
        <Shade id="fr-skin" hi="#a8ec7a" mid="#5cc04a" lo="#2e7e2c" />
        <Shade id="fr-chin" hi="#fffbd8" lo="#ecdf8e" />
      </defs>
      {/* the eye bumps, behind the head so their outline joins it */}
      <circle cx="158" cy="134" r="38" fill="url(#fr-skin)" className="ol" />
      <circle cx="254" cy="134" r="38" fill="url(#fr-skin)" className="ol" />
      <HeadShape id="frog" fill="url(#fr-skin)" d="M206 128 C 282 128, 318 156, 316 194 C 314 234, 270 258, 206 258 C 142 258, 98 234, 96 194 C 94 156, 130 128, 206 128 Z">
        <path d="M110 220 Q 206 206 302 220 Q 290 262 206 262 Q 122 262 110 220 Z" fill="url(#fr-chin)" />
        <circle cx="158" cy="134" r="35" fill="url(#fr-skin)" />
        <circle cx="254" cy="134" r="35" fill="url(#fr-skin)" />
      </HeadShape>
      <ellipse cx="128" cy="204" rx="15" ry="9" fill="#ff8f9c" opacity="0.5" />
      <ellipse cx="284" cy="204" rx="15" ry="9" fill="#ff8f9c" opacity="0.5" />
      <g data-part="eyes">
        <Eye cx={158} cy={136} r={24} iris="#e0602a" />
        <Eye cx={254} cy={136} r={24} iris="#e0602a" k={0.92} />
        <Lashes l={[138, 122]} r={[274, 122]} />
      </g>
      <Pair l="M134 98 Q 150 90 170 96" mid={206} stroke="#2e7e2c" width={4.5} />
      <circle cx="198" cy="186" r="2.4" fill="#2e6e2a" />
      <circle cx="214" cy="186" r="2.4" fill="#2e6e2a" />
      <path data-part="smile" d="M140 206 Q 206 246 272 206 M136 201 Q 138 208 145 210 M276 201 Q 274 208 267 210" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <Mouth id="frog" x={206} y={214} w={24} h={30} fill="#5a1a24" line={INK} teeth="none" />
    </Placed>
  );
}

/** The bunny's left ear (upright); the right ear (`BunnyFace`) folds over halfway up and hangs outward. */
const BUNNY_EAR = 'M162 120 C 146 80, 144 30, 160 10 C 178 26, 186 76, 186 116 Z';

const BUNNY_EAR_IN = 'M166 112 C 156 80, 154 42, 162 26 C 172 42, 178 78, 178 110 Z';

/**
 * A bunny's face, drawn cute and kept clear of famous cartoon rabbits (no carrot, no waistcoat or pocket watch,
 * no blue jacket): a round cream head, two long pink-lined ears (`ear-l` / `ear-r`, so they bounce on the beat;
 * one stands up, the other flops over at the tip) that stand up out of most hats, a pink button nose, whiskers,
 * big brown eyes, rosy cheeks and two buck teeth under the smile.
 */
export function BunnyFace() {
  return (
    <Placed cx={206} cy={178} s={0.84}>
      <defs>
        <Shade id="bn-fur" hi="#ffffff" mid="#f4ece2" lo="#cfc2b4" />
      </defs>
      <g data-part="ear-l">
        <path d={BUNNY_EAR} fill="url(#bn-fur)" className="ol" />
        <path d={BUNNY_EAR_IN} fill="#ffc4cf" />
      </g>
      <g data-part="ear-r">
        <g transform="translate(412 0) scale(-1 1)">
          <path d="M186 116 C 184 90, 178 62, 168 44 C 150 34, 124 46, 112 72 C 110 80, 116 84, 122 80 C 132 70, 144 64, 154 64 C 150 84, 154 104, 162 120 Z" fill="url(#bn-fur)" className="ol" />
          <path d="M166 112 C 160 96, 160 82, 164 72 C 172 82, 177 96, 178 110 Z" fill="#ffc4cf" />
        </g>
      </g>
      <HeadShape id="bunny" fill="url(#bn-fur)" d="M206 98 C 264 98, 300 132, 300 176 C 300 222, 262 254, 206 254 C 150 254, 112 222, 112 176 C 112 132, 148 98, 206 98 Z">
        <ellipse cx="206" cy="222" rx="44" ry="28" fill="#ffffff" opacity="0.7" />
        <ellipse cx="176" cy="118" rx="34" ry="11" fill="rgb(255 255 255 / 0.6)" transform="rotate(-14 176 118)" />
      </HeadShape>
      <ellipse cx="140" cy="210" rx="15" ry="9" fill="#ff8f9c" opacity="0.55" />
      <ellipse cx="272" cy="210" rx="15" ry="9" fill="#ff8f9c" opacity="0.55" />
      <g data-part="eyes">
        <Eye cx={166} cy={170} r={18} iris="#6a3a1a" />
        <Eye cx={246} cy={170} r={18} iris="#6a3a1a" k={0.9} />
        <Lashes l={[151, 159]} r={[260, 159]} />
      </g>
      <Pair l="M148 142 Q 162 134 180 140" mid={206} stroke="#b8a898" width={4} />
      <g data-part="whisker-l" className="whiskers bunny-whiskers">
        <path d="M178 214 L 132 206 M178 220 L 130 224" />
      </g>
      <g data-part="whisker-r" className="whiskers bunny-whiskers">
        <path d="M234 214 L 280 206 M234 220 L 282 224" />
      </g>
      <path d="M198 200 Q 206 196 214 200 Q 212 208 206 210 Q 200 208 198 200 Z" fill="#ff8aa0" className="ol-thin" />
      <path d="M206 210 V216" stroke="#8a6a5a" strokeWidth="2.2" strokeLinecap="round" />
      <g data-part="smile">
        <path d="M192 218 Q 199 226 206 218 Q 213 226 220 218" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M199 222 H205 V232 Q 202 234 199 232 Z M207 222 H213 V232 Q 210 234 207 232 Z" fill="#fff" className="ol-thin" />
      </g>
      <Mouth id="bunny" x={206} y={220} w={13} h={24} fill="#5a1a24" line={INK} />
    </Placed>
  );
}

/**
 * A red panda's face, drawn cute and kept clear of famous cartoon red pandas: a round rusty-red head, pointed
 * ears with white rims (`ear-l` / `ear-r`), white brow spots, cheeks and muzzle, dark tear marks running down from
 * the eyes, big brown eyes and a little black nose. Its legs and arms are dark and its tail ringed
 * (`FIGURES.redPanda`).
 */
export function RedPandaFace() {
  const ear = (
    <>
      <path d="M126 140 C 112 108, 118 80, 146 78 C 170 78, 184 98, 186 118 Z" fill="#fff6ee" className="ol" />
      <path d="M134 132 C 126 110, 132 92, 148 92 C 164 92, 174 104, 176 118 Z" fill="#7a2e14" />
    </>
  );
  return (
    <Placed cx={206} cy={176} s={0.84}>
      <defs>
        <Shade id="rp-fur" hi="#f08a52" mid="#d0602c" lo="#8e3412" />
        <Shade id="rp-white" hi="#ffffff" lo="#f0e4d8" />
      </defs>
      <g data-part="ear-l">{ear}</g>
      <g data-part="ear-r">
        <g transform="translate(412 0) scale(-1 1)">{ear}</g>
      </g>
      <HeadShape
        id="red-panda"
        fill="url(#rp-fur)"
        d="M206 96 C 264 96, 298 128, 300 168 Q 318 182 312 198 Q 306 206 296 210 C 282 242, 248 258, 206 258 C 164 258, 130 242, 116 210 Q 106 206 100 198 Q 94 182 112 168 C 114 128, 148 96, 206 96 Z"
      >
        {/* white cheeks and muzzle, white spots over the eyes */}
        <path d="M100 198 Q 112 176 140 182 Q 170 190 206 190 Q 242 190 272 182 Q 300 176 312 198 Q 306 206 296 210 C 282 242, 248 258, 206 258 C 164 258, 130 242, 116 210 Q 106 206 100 198 Z" fill="url(#rp-white)" />
        <ellipse cx="160" cy="140" rx="17" ry="10" fill="url(#rp-white)" transform="rotate(-12 160 140)" />
        <ellipse cx="252" cy="140" rx="17" ry="10" fill="url(#rp-white)" transform="rotate(12 252 140)" />
        {/* tear marks from the eyes down to the jaw */}
        <path d="M150 182 C 146 204, 152 228, 170 246 C 164 224, 166 204, 172 186 Z M262 182 C 266 204, 260 228, 242 246 C 248 224, 246 204, 240 186 Z" fill="#8e3412" />
        <ellipse cx="176" cy="114" rx="34" ry="11" fill="rgb(255 255 255 / 0.2)" transform="rotate(-14 176 114)" />
      </HeadShape>
      <g data-part="eyes">
        <Eye cx={164} cy={170} r={18} iris="#4a2412" />
        <Eye cx={248} cy={170} r={18} iris="#4a2412" k={0.9} />
        <Lashes l={[149, 159]} r={[262, 159]} />
      </g>
      <Pair l="M146 124 Q 160 116 178 122" mid={206} stroke="#8e3412" width={4.5} />
      <path d="M194 202 Q 206 194 218 202 Q 216 212 206 216 Q 196 212 194 202 Z" fill="#17120f" className="ol-thin" />
      <ellipse cx="201" cy="201" rx="4" ry="1.6" fill="rgb(255 255 255 / 0.6)" />
      <path d="M206 216 V222" stroke="#5a3a2a" strokeWidth="2.4" strokeLinecap="round" />
      <path data-part="smile" d="M190 224 Q 198 232 206 224 Q 214 232 222 224" fill="none" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      <Mouth id="red-panda" x={206} y={224} w={14} h={26} fill="#5a1a24" line={INK} />
    </Placed>
  );
}
