export type GameStatus = 'playing' | 'policeEncounter' | 'jailed' | 'court';

export type Facing = 'up' | 'down' | 'left' | 'right';

/** Serializable PRNG state for mulberry32 (unsigned 32-bit integer). */
export interface RngState {
  s: number;
}

export interface GameClock {
  day: number;
  minutes: number;
}

export const GAME_STATUSES: readonly GameStatus[] = ['playing', 'policeEncounter', 'jailed', 'court'];
export const FACINGS: readonly Facing[] = ['up', 'down', 'left', 'right'];
export const MINUTES_PER_DAY = 1440;
