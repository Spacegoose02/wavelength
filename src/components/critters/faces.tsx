
/**
 * The six faces in the "vinyl toy" style (docs/CRITTERS-ROADMAP.md, phase 3): soft shading from the upper
 * left, a dark outline, a rim of stage light on the right edge (`.rim`, the skin's `--viz-high`) and big eyes
 * with a coloured iris and two highlights.
 *
 * Each face is drawn in its own art frame (the style-frame drawings in docs/critters/) and placed on the
 * shared skeleton by `Placed`: the head scaled to fit about 200,178, with the eyes on y 166–190.
 *
 * Every face has the same named parts, which the rig (rig.ts) moves: `eyes` (blinks and squints), `brow-l` /
 * `brow-r`, `smile` (the closed mouth, hidden while singing) and `yawn` (the singing mouth, `Mouth` in
 * parts.tsx). Species details are optional parts: `whisker-l` / `whisker-r` and `snarl` (raccoon), `ear-l` /
 * `ear-r` (raccoon, bears), `[data-shine]` eye shines and `[data-voice-glow]` antennae (alien). They all move
 * about their own box (styles.css), so where they sit inside the art frame doesn't matter to the rig.
 *
 * The shared pieces are in faceParts.tsx and the faces in three files, in the order they were added:
 * facesRaccoonToOwl.tsx, facesTrexToRedPanda.tsx and facesTurkeyToSquirrel.tsx.
 */

export { GirlContext, Bow } from './faceParts';
export {
  RaccoonFace, SharkFace, AlienFace, GreyFace, BlackBearFace, BrownBearFace, MooseFace, TurtleFace, TigerFace,
  LionFace, ElephantFace, PandaFace, OwlFace,
} from './facesRaccoonToOwl';
export {
  TrexFace, MonkeyFace, GorillaFace, FlamingoFace, PenguinFace, FoxFace, AxolotlFace, SlothFace, OctopusFace,
  DragonFace, FrogFace, BunnyFace, RedPandaFace,
} from './facesTrexToRedPanda';
export {
  TurkeyFace, OpossumFace, CapybaraFace, CrocodileFace, DolphinFace, GoatFace, PeacockFace, PangolinFace, BatFace,
  PolarBearFace, SquirrelFace,
} from './facesTurkeyToSquirrel';
