import type { BuildingId, ChannelId, DistrictId, ItemId, NpcId, SkillId } from '@core/types/ids';
import type { Facing, GameClock, GameStatus, RngState } from '@core/types/common';

export interface PlayerStats {
  charisma: number;
  streetwise: number;
  haggling: number;
}

export interface PlayerState {
  districtId: DistrictId;
  /** Present iff the player is inside an enterable building; districtId stays the exterior district. */
  interiorId?: BuildingId;
  /** World pixels in map coordinates; anchor is bottom-center (feet). */
  x: number;
  y: number;
  facing: Facing;
  level: number;
  xp: number;
  skillPoints: number;
  stats: PlayerStats;
  skills: Partial<Record<SkillId, number>>;
}

export interface DistrictRuntimeState {
  visited: boolean;
}

export interface NpcRuntimeState {
  relationship: number;
  interactions: number;
}

export interface ChannelRuntimeState {
  unlocked: boolean;
  salesCompleted: number;
}

export interface PoliceState {
  encounterId?: string;
  nextEncounterSeq: number;
}

export interface JailRuntimeState {
  /** Integer day at which the sentence ends; always >= clock.day while jailed. */
  releaseDay: number;
  /** Nonnegative integer bail amount set at booking (defaults to jail.bailCost). */
  bailAmount: number;
  /** Whether the one-time trial for this booking has already been resolved. */
  trialUsed: boolean;
}

export interface TrialRuntimeState {
  /** Current argument round, starting at 1 and at most court.rounds. */
  round: number;
  /** Persuasion accumulated from successful arguments. */
  persuasion: number;
  /** Trial approach IDs already presented in this trial. */
  usedApproachIds: string[];
  /** Original jail release day carried into the trial. */
  releaseDay: number;
  /** Original bail amount carried into the trial. */
  bailAmount: number;
}

export interface GameFlags {
  firstSaleCompleted: boolean;
  metSupplier: boolean;
}

export interface GameStats {
  salesCompleted: number;
  salesRejected: number;
  totalEarned: number;
  totalDonated: number;
  bribesAttempted: number;
}

export interface GameState {
  gameId: string;
  seed: string;
  rng: RngState;
  status: GameStatus;

  clock: GameClock;

  player: PlayerState;
  money: number;
  heat: number;
  reputation: number;

  inventory: Partial<Record<ItemId, number>>;

  districts: Record<DistrictId, DistrictRuntimeState>;
  npcs: Record<NpcId, NpcRuntimeState>;
  channels: Record<ChannelId, ChannelRuntimeState>;

  police: PoliceState;
  /** Present if and only if status is `jailed`. */
  jail?: JailRuntimeState;
  /** Present if and only if status is `court`. */
  trial?: TrialRuntimeState;
  flags: GameFlags;
  stats: GameStats;
}

export function cloneGameState(state: GameState): GameState {
  const districts: Record<DistrictId, DistrictRuntimeState> = {};
  for (const [id, value] of Object.entries(state.districts)) {
    districts[id as DistrictId] = { ...value };
  }
  const npcs: Record<NpcId, NpcRuntimeState> = {};
  for (const [id, value] of Object.entries(state.npcs)) {
    npcs[id as NpcId] = { ...value };
  }
  const channels: Record<ChannelId, ChannelRuntimeState> = {};
  for (const [id, value] of Object.entries(state.channels)) {
    channels[id as ChannelId] = { ...value };
  }

  return {
    ...state,
    rng: { ...state.rng },
    clock: { ...state.clock },
    player: {
      ...state.player,
      stats: { ...state.player.stats },
      skills: { ...state.player.skills },
    },
    inventory: { ...state.inventory },
    districts,
    npcs,
    channels,
    police: { ...state.police },
    ...(state.jail !== undefined ? { jail: { ...state.jail } } : {}),
    ...(state.trial !== undefined
      ? { trial: { ...state.trial, usedApproachIds: [...state.trial.usedApproachIds] } }
      : {}),
    flags: { ...state.flags },
    stats: { ...state.stats },
  };
}
