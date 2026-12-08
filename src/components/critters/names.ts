import type { Act, Species } from '../../store/settings';
import { RETIRED_ACTS } from '../../store/settings';

/**
 * The critters' names and the acts' labels, without any drawing code. Now Playing, the scene menu and its hints
 * read these at startup; the drawings (Critter.tsx, species.tsx and every act) load only when a critter is shown.
 * species.tsx and Critter.tsx take their names from here, so add a new species or act here too.
 */
export interface SpeciesName {
  id: Species;
  /** "raccoon", "grey alien": the act's label goes in front ("Rocker raccoon") */
  noun: string;
  /** Settings card label */
  label: string;
}

export interface ActName {
  id: Act;
  /** goes in front of the species ("Rocker shark") and on the Settings card */
  label: string;
  /** one line under the label on the Settings card */
  blurb: string;
}

/** In picker order. */
export const SPECIES_NAMES: SpeciesName[] = [
  { id: 'raccoon', noun: 'raccoon', label: 'Raccoon' },
  { id: 'shark', noun: 'shark', label: 'Shark' },
  { id: 'alien', noun: 'alien', label: 'Alien' },
  { id: 'grey', noun: 'gray alien', label: 'Gray alien' },
  { id: 'bear-black', noun: 'black bear', label: 'Black bear' },
  { id: 'bear-brown', noun: 'brown bear', label: 'Brown bear' },
  { id: 'moose', noun: 'moose', label: 'Moose' },
  { id: 'turtle', noun: 'turtle', label: 'Turtle' },
  { id: 'elephant', noun: 'elephant', label: 'Elephant' },
  { id: 'tiger', noun: 'tiger', label: 'Tiger' },
  { id: 'lion', noun: 'lion', label: 'Lion' },
  { id: 'panda', noun: 'panda', label: 'Panda' },
  { id: 'owl', noun: 'owl', label: 'Owl' },
  { id: 'trex', noun: 'T. rex', label: 'T. rex' },
  { id: 'monkey', noun: 'monkey', label: 'Monkey' },
  { id: 'flamingo', noun: 'flamingo', label: 'Flamingo' },
  { id: 'gorilla', noun: 'gorilla', label: 'Gorilla' },
  { id: 'penguin', noun: 'penguin', label: 'Penguin' },
  { id: 'fox', noun: 'fox', label: 'Fox' },
  { id: 'axolotl', noun: 'axolotl', label: 'Axolotl' },
  { id: 'sloth', noun: 'sloth', label: 'Sloth' },
  { id: 'octopus', noun: 'octopus', label: 'Octopus' },
  { id: 'dragon', noun: 'dragon', label: 'Dragon' },
  { id: 'frog', noun: 'frog', label: 'Frog' },
  { id: 'bunny', noun: 'bunny', label: 'Bunny' },
  { id: 'red-panda', noun: 'red panda', label: 'Red panda' },
  { id: 'turkey', noun: 'hobird', label: 'Hobird' },
  { id: 'opossum', noun: 'opossum', label: 'Opossum' },
  { id: 'capybara', noun: 'capybara', label: 'Capybara' },
  { id: 'crocodile', noun: 'crocodile', label: 'Crocodile' },
  { id: 'dolphin', noun: 'dolphin', label: 'Dolphin' },
  { id: 'goat', noun: 'goat', label: 'Goat' },
  { id: 'peacock', noun: 'peacock', label: 'Peacock' },
  { id: 'pangolin', noun: 'pangolin', label: 'Pangolin' },
  { id: 'bat', noun: 'bat', label: 'Bat' },
  { id: 'polar-bear', noun: 'polar bear', label: 'Polar bear' },
  { id: 'squirrel', noun: 'squirrel', label: 'Squirrel' },
];

/** In picker order ("Switch act" steps through this list). */
export const ACT_NAMES: ActName[] = [
  { id: 'dj', label: 'DJ', blurb: 'Scratches records behind two decks' },
  { id: 'country', label: 'Country', blurb: 'Cowboy hat, banjo, taps a boot on the porch' },
  { id: 'rapper', label: 'Rapper', blurb: 'Gold chain and a mic, raps between the speakers' },
  { id: 'rocker', label: 'Rocker', blurb: 'Leather jacket, flying-V, headbangs in front of the amps' },
  { id: 'drums', label: 'Drummer', blurb: 'Sailor tee, drum kit and bubbles, under the sea' },
  { id: 'theremin', label: 'Theremin', blurb: 'Space-age tunic, plays a theremin on the moon under a UFO' },
  { id: 'synth', label: 'Synth', blurb: 'Plays a synth in a crop circle under a tractor beam' },
  { id: 'accordion', label: 'Accordion', blurb: 'Beanie and sweater, squeezes an accordion by the campfire' },
  { id: 'drive', label: 'Driver', blurb: 'Cap and scarf, swerves an open-top car down the road at sunset, singing' },
  { id: 'reactor', label: 'Reactor', blurb: 'Hard hat and lab coat, rocks a keytar in front of a glowing reactor core' },
  { id: 'bongo', label: 'Bongo', blurb: 'Hawaiian shirt, lei and straw hat, slaps bongos on the beach by the tiki torches' },
  { id: 'piano', label: 'Pianist', blurb: 'Tuxedo and bow tie, plays stride piano on a grand in a jazz lounge' },
  { id: 'marimba', label: 'Marimba', blurb: 'Pith helmet and khaki, plays a marimba in the jungle by a waterfall' },
  { id: 'violin', label: 'Violinist', blurb: 'Long coat and flat cap, busks on the violin under a street lamp in the rain' },
  { id: 'acoustic', label: 'Acoustic', blurb: 'Cardigan and tee, strums an acoustic guitar on the rug in a cosy room under fairy lights' },
  { id: 'surf', label: 'Surf rock', blurb: 'Tank top and shades, twangs a surf guitar barefoot on the beach by the boards' },
  { id: 'singer', label: 'Singer', blurb: 'Sequined jacket, sings at a vintage mic on stage under the spotlights' },
  { id: 'coast', label: 'Coast driver', blurb: 'Bucket hat and shades, cruises the coast road past the palms at sunset, surfboard in the back' },
  { id: 'night', label: 'Night driver', blurb: 'Aviators and a leather jacket, drives through the city at night under the street lamps' },
  { id: 'taiko', label: 'Taiko', blurb: 'Happi coat and headband, beats a big taiko drum under the cherry blossom' },
  { id: 'disco', label: 'Disco', blurb: 'Big collar and tinted glasses, sings and points on a light-up floor under the mirror ball' },
  { id: 'volcano', label: 'Volcano', blurb: 'Bandana and a flame tank top, shreds a flame guitar at the foot of an erupting volcano' },
  { id: 'meltdown', label: 'Meltdown', blurb: 'Hi-vis coveralls and goggles, sings as the cracked reactor core pulses radiation on the beat' },
  { id: 'spooky', label: 'Spooky', blurb: 'Vampire cape, plays a haunted pipe organ in a graveyard under the full moon' },
  { id: 'christmas', label: 'Christmas', blurb: 'Christmas jumper and Santa hat, plays a candy-cane guitar in the snow by the tree' },
];

export function speciesName(id: Species): SpeciesName {
  const n = SPECIES_NAMES.find((x) => x.id === id);
  if (!n) throw new Error(`No name for species ${id} in critters/names.ts`);
  return n;
}

/** Unknown ids (e.g. synced from a newer app) fall back to the first entry. */
export const findSpeciesName = (id: Species) => SPECIES_NAMES.find((s) => s.id === id) ?? SPECIES_NAMES[0];
export const findActName = (id: Act) => ACT_NAMES.find((a) => a.id === (RETIRED_ACTS[id] ?? id)) ?? ACT_NAMES[0];

/** "Rocker shark", "DJ raccoon", "Synth grey alien" */
export const critterLabel = (species: Species, act: Act) => `${findActName(act).label} ${findSpeciesName(species).noun}`;

const after = <T,>(list: T[], item: T) => list[(list.indexOf(item) + 1) % list.length];
export const nextSpecies = (id: Species) => after(SPECIES_NAMES, findSpeciesName(id));
export const nextAct = (id: Act) => after(ACT_NAMES, findActName(id));
