import type { ComponentType } from 'react';
import { RETIRED_ACTS, useSettings, type Act, type Species } from '../../store/settings';
import { Accordion } from './Accordion';
import { Acoustic } from './Acoustic';
import { Bongo } from './Bongo';
import { Christmas } from './Christmas';
import { Country } from './Country';
import { Disco } from './Disco';
import { DJ } from './DJ';
import { CoastDrive, Drive, NightDrive } from './Drive';
import { Drums } from './Drums';
import { GirlContext } from './faces';
import { Marimba } from './Marimba';
import { Meltdown } from './Meltdown';
import { Piano } from './Piano';
import { Rapper } from './Rapper';
import { Reactor } from './Reactor';
import { Rocker } from './Rocker';
import { Singer } from './Singer';
import { Spooky } from './Spooky';
import { SPECIES, type ActProps, type SpeciesInfo } from './species';
import { Surf } from './Surf';
import { Synth } from './Synth';
import { Taiko } from './Taiko';
import { Theremin } from './Theremin';
import { Violin } from './Violin';
import { Volcano } from './Volcano';
import { ACT_NAMES, critterLabel, nextAct, nextSpecies, type ActName } from './names';

export { SPECIES, type SpeciesInfo };

export interface ActInfo extends ActName {
  /** the scene: background, clothes, instrument and hands, with the species' face and tail */
  Scene: ComponentType<ActProps>;
}

/**
 * What the critter does, in picker order ("Switch act" steps through this list). Any species can play any
 * act (species.tsx). To add an act: a component in this folder (see CONTRIBUTING.md, "Add a critter, an
 * act or an outfit"), its id in `Act` in store/settings.ts, its name in names.ts and its scene here.
 */
const SCENES: Record<Act, ComponentType<ActProps>> = {
  dj: DJ,
  country: Country,
  rapper: Rapper,
  rocker: Rocker,
  drums: Drums,
  theremin: Theremin,
  synth: Synth,
  accordion: Accordion,
  drive: Drive,
  reactor: Reactor,
  bongo: Bongo,
  piano: Piano,
  marimba: Marimba,
  violin: Violin,
  acoustic: Acoustic,
  surf: Surf,
  singer: Singer,
  coast: CoastDrive,
  night: NightDrive,
  taiko: Taiko,
  disco: Disco,
  volcano: Volcano,
  meltdown: Meltdown,
  spooky: Spooky,
  christmas: Christmas,
};
export const ACTS: ActInfo[] = ACT_NAMES.map((a) => ({ ...a, Scene: SCENES[a.id] }));

/** Unknown ids (e.g. synced from a newer app) fall back to the first entry. */
export const findSpecies = (id: Species) => SPECIES.find((s) => s.id === id) ?? SPECIES[0];
export const findAct = (id: Act) => ACTS.find((a) => a.id === (RETIRED_ACTS[id] ?? id)) ?? ACTS[0];
export { critterLabel, nextAct, nextSpecies };

/**
 * Now Playing critter scene: `species` playing `act`. Every act shares one rig (`rig.ts`: bob to the beat,
 * blink, sing along, yawn when paused) and one head (`parts.tsx`: holiday hats and skin-group outfits over
 * the species' face). `still` draws one paused frame, for the Settings cards. The boy or girl look comes
 * from settings (`critterLook`) unless `girl` is given.
 */
export function Critter({ species, act, still, girl }: { species: Species; act: Act; still?: boolean; girl?: boolean }) {
  const { Scene } = findAct(act);
  const look = useSettings((s) => s.critterLook);
  const isGirl = girl ?? look === 'girl';
  // keyed by species and look so the rig picks up the new face's parts (lashes live in the eyes group)
  return (
    <GirlContext.Provider value={isGirl}>
      <Scene key={`${species}-${isGirl}`} species={findSpecies(species)} still={still} />
    </GirlContext.Provider>
  );
}
