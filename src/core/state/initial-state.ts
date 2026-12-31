import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  ChannelRuntimeState,
  DistrictRuntimeState,
  GameState,
  NpcRuntimeState,
} from '@core/state/GameState';
import type { ChannelId, DistrictId, ItemId, NpcId } from '@core/types/ids';
import { createRngState, gameIdFromSeed } from '@core/rng/seeded-rng';

export function createInitialState(
  seed: string,
  content: ContentRegistry,
): GameState {
  const districts = content.listDistricts();
  const startDistrict = districts[0];
  if (!startDistrict) {
    throw new Error('Cannot create initial state without a district.');
  }
  const balance = content.balance;
  const initial = balance.initial;
  // Ensure initial candy exists and is a valid candy definition.
  content.getCandy(initial.candyId);

  const districtStates: Record<DistrictId, DistrictRuntimeState> = {};
  for (const district of districts) {
    districtStates[district.id] = { visited: district.id === startDistrict.id };
  }
  const npcStates: Record<NpcId, NpcRuntimeState> = {};
  for (const npc of content.listNpcs()) {
    npcStates[npc.id] = { relationship: 0, interactions: 0 };
  }
  const channelStates: Record<ChannelId, ChannelRuntimeState> = {};
  for (const channel of content.listChannels()) {
    channelStates[channel.id] = {
      unlocked: channel.unlockedByDefault,
      salesCompleted: 0,
    };
  }

  const inventory: Partial<Record<ItemId, number>> = {};
  if (initial.candyQuantity > 0) {
    inventory[initial.candyId] = initial.candyQuantity;
  }

  return {
    gameId: gameIdFromSeed(seed),
    seed,
    rng: createRngState(seed),
    status: 'playing',
    clock: {
      day: initial.day,
      minutes: initial.minutes,
    },
    player: {
      districtId: startDistrict.id,
      x: startDistrict.spawnPoint.x,
      y: startDistrict.spawnPoint.y,
      facing: 'down',
      level: 1,
      xp: 0,
      skillPoints: 0,
      stats: {
        charisma: 0,
        streetwise: 0,
        haggling: 0,
      },
      skills: {},
    },
    money: initial.money,
    heat: initial.heat,
    reputation: initial.reputation,
    inventory,
    districts: districtStates,
    npcs: npcStates,
    channels: channelStates,
    police: {
      nextEncounterSeq: 1,
    },
    flags: {
      firstSaleCompleted: false,
      metSupplier: false,
    },
    stats: {
      salesCompleted: 0,
      salesRejected: 0,
      totalEarned: 0,
      totalDonated: 0,
      bribesAttempted: 0,
    },
  };
}
