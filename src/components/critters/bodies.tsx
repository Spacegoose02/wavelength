import {
  LionTail, TigerTail, alien, bear, bigCat, elephant, flamingo, gorilla, monkey, moose, owl, panda, raccoon, shark,
  trex, turtle,
} from './bodiesRaccoonToFlamingo';
import {
  axolotl, bat, bunny, capybara, crocodile, dolphin, dragon, fox, frog, goat, octopus, opossum, pangolin, peacock,
  penguin, polarBear, redPanda, sloth, squirrel, turkey,
} from './bodiesRound';
import type { Figure } from './bodyParts';



/**
 * How far each head sits down into its top from where the figures above place it: the chin tucks over the
 * collar so the head reads as sitting on a neck, not floating over the shoulders. The chin's shadow comes down
 * with it.
 */
export const NECK_DROP = 10;

const seat = (f: Figure, drop = NECK_DROP): Figure => ({ ...f, head: [f.head[0] + drop, f.head[1]], chin: [f.chin[0] + drop, f.chin[1]] });

export const FIGURES = {
  raccoon: seat(raccoon),
  bear: seat(bear),
  shark: seat(shark),
  alien: seat(alien(202, [226, 262, 30])),
  grey: seat(alien(186, [226, 254, 12])),
  moose: seat(moose),
  turtle: seat(turtle),
  tiger: seat(bigCat(TigerTail)),
  lion: seat(bigCat(LionTail)),
  elephant: seat(elephant),
  panda: seat(panda),
  owl: seat(owl),
  trex: seat(trex),
  monkey: seat(monkey),
  gorilla: seat(gorilla),
  flamingo: seat(flamingo),
  penguin: seat(penguin),
  fox: seat(fox),
  axolotl: seat(axolotl),
  sloth: seat(sloth),
  octopus: seat(octopus),
  dragon: seat(dragon),
  frog: seat(frog),
  bunny: seat(bunny),
  redPanda: seat(redPanda),
  turkey: seat(turkey),
  opossum: seat(opossum),
  capybara: seat(capybara),
  crocodile: seat(crocodile),
  dolphin: seat(dolphin),
  goat: seat(goat),
  peacock: seat(peacock),
  pangolin: seat(pangolin),
  bat: seat(bat),
  polarBear: seat(polarBear),
  squirrel: seat(squirrel),
} satisfies Record<string, Figure>;

export type { Figure, LegsStyle } from './bodyParts';
export { SpeciesContext, useSpecies, Pivot, tube } from './bodyParts';
