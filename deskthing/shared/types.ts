/** What the computer's half (server/) and the Car Thing's half (client/) say to each other, through DeskThing. */

/** A player from the Hub's GET /api/ha/players (hub/src/routes/remote.ts). */
export interface Player {
  id: number;
  name: string;
  state: 'playing' | 'paused' | 'idle';
  title?: string;
  artist?: string;
  album?: string;
  kind?: string;
  /** A picture link, for everything but library songs (those come from /api/ha/players/:id/cover). */
  cover?: string;
  /** Radio: the song the station says it's playing. */
  live?: string;
  position: number;
  duration: number;
  /** 0 to 1 */
  volume: number;
  queued: number;
}

export type Screen =
  | { screen: 'setup' }
  | { screen: 'pair'; code: string; url: string; link: string; note?: string }
  | { screen: 'error'; message: string }
  | {
      screen: 'player';
      /** null: nothing has Wavelength open */
      player: Player | null;
      players: { id: number; name: string; state: Player['state'] }[];
      /** The player picked by hand, or null to follow whatever is playing. */
      picked: string | null;
      /** Which picture belongs to this song; it's sent on its own (`wl-cover`), since it's big. */
      coverKey: string;
    };

export type Action = 'toggle' | 'play' | 'pause' | 'next' | 'prev' | 'seek' | 'volume';
export interface Command { action: Action; value?: number }
export interface Cover { key: string; /** a data: link, or null when there's no picture */ image: string | null }
