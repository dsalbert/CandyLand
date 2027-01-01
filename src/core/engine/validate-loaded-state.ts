import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameEvent } from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import type { Facing, GameStatus } from '@core/types/common';
import { FACINGS, GAME_STATUSES } from '@core/types/common';
import type { BuildingId } from '@core/types/ids';
import { getMaxPossibleInventoryCapacity } from '@core/systems/channel-system';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isFacing(value: unknown): value is Facing {
  return typeof value === 'string' && (FACINGS as readonly string[]).includes(value);
}

function isGameStatus(value: unknown): value is GameStatus {
  return typeof value === 'string' && (GAME_STATUSES as readonly string[]).includes(value);
}

export function validateGameState(
  state: GameState,
  content: ContentRegistry,
): string[] {
  const issues: string[] = [];
  const push = (message: string): void => {
    issues.push(message);
  };
  if (!isRecord(state)) {
    return ['GameState must be an object.'];
  }
  if (Object.prototype.hasOwnProperty.call(state, 'schemaVersion')) {
    push('GameState must not contain schemaVersion.');
  }
  if (Object.prototype.hasOwnProperty.call(state, 'eventLog')) {
    push('GameState must not contain eventLog.');
  }
  if (Object.prototype.hasOwnProperty.call(state, 'activeDialogue')) {
    push('GameState must not contain activeDialogue.');
  }
  if (!isNonEmptyString(state.gameId)) push('gameId must be a nonempty string.');
  if (typeof state.seed !== 'string') push('seed must be a string.');

  if (!isRecord(state.rng) || !isInteger(state.rng.s) || state.rng.s < 0 || state.rng.s > 0xffffffff) {
    push('rng must contain an unsigned 32-bit integer state s.');
  }
  if (!isGameStatus(state.status)) {
    push(`status '${String(state.status)}' is not valid.`);
  }
  if (!isRecord(state.clock)) {
    push('clock must be an object.');
  } else {
    if (!isInteger(state.clock.day) || state.clock.day < 1) {
      push('clock.day must be an integer >= 1.');
    }
    if (!isInteger(state.clock.minutes) || state.clock.minutes < 0 || state.clock.minutes > 1439) {
      push('clock.minutes must be an integer in 0..1439.');
    }
  }

  const stateRecord = state as unknown as Record<string, unknown>;
  const clockDay =
    isRecord(state.clock) && isInteger(state.clock.day)
      ? state.clock.day
      : undefined;
  const hasJail =
    Object.prototype.hasOwnProperty.call(stateRecord, 'jail') &&
    stateRecord.jail !== undefined;
  const jailRaw = stateRecord.jail;
  if (state.status === 'jailed') {
    if (!hasJail) {
      push('jail must be set while status is jailed.');
    } else if (!isRecord(jailRaw)) {
      push('jail must be an object.');
    } else {
      if (
        !isInteger(jailRaw.releaseDay) ||
        jailRaw.releaseDay < 1 ||
        (clockDay !== undefined && jailRaw.releaseDay < clockDay)
      ) {
        push('jail.releaseDay must be an integer >= 1 and >= clock.day.');
      }
      if (!isInteger(jailRaw.bailAmount) || jailRaw.bailAmount < 0) {
        push('jail.bailAmount must be a nonnegative integer.');
      }
      if (typeof jailRaw.trialUsed !== 'boolean') {
        push('jail.trialUsed must be a boolean.');
      }
    }
  } else if (hasJail) {
    push('jail must be absent unless status is jailed.');
  }

  const hasTrial =
    Object.prototype.hasOwnProperty.call(stateRecord, 'trial') &&
    stateRecord.trial !== undefined;
  const trialRaw = stateRecord.trial;
  if (state.status === 'court') {
    if (!hasTrial) {
      push('trial must be set while status is court.');
    } else if (!isRecord(trialRaw)) {
      push('trial must be an object.');
    } else {
      const rounds = content.balance.court.rounds;
      if (
        !isInteger(trialRaw.round) ||
        trialRaw.round < 1 ||
        trialRaw.round > rounds
      ) {
        push(`trial.round must be an integer in 1..${rounds}.`);
      }
      if (!isInteger(trialRaw.persuasion) || trialRaw.persuasion < 0) {
        push('trial.persuasion must be a nonnegative integer.');
      }
      if (!isInteger(trialRaw.releaseDay) || trialRaw.releaseDay < 1) {
        push('trial.releaseDay must be an integer >= 1.');
      }
      if (!isInteger(trialRaw.bailAmount) || trialRaw.bailAmount < 0) {
        push('trial.bailAmount must be a nonnegative integer.');
      }
      if (!Array.isArray(trialRaw.usedApproachIds)) {
        push('trial.usedApproachIds must be an array.');
      } else {
        const seen = new Set<string>();
        for (let index = 0; index < trialRaw.usedApproachIds.length; index += 1) {
          const approachId = trialRaw.usedApproachIds[index];
          if (!isNonEmptyString(approachId)) {
            push(
              `trial.usedApproachIds[${index}] must be a nonempty string.`,
            );
          } else if (!content.hasTrialApproach(approachId)) {
            push(
              `trial.usedApproachIds[${index}] references unknown trial approach '${approachId}'.`,
            );
          } else if (seen.has(approachId)) {
            push(
              `trial.usedApproachIds[${index}] duplicates trial approach '${approachId}'.`,
            );
          } else {
            seen.add(approachId);
          }
        }
        if (
          isInteger(trialRaw.round) &&
          trialRaw.round >= 1 &&
          trialRaw.usedApproachIds.length !== trialRaw.round - 1
        ) {
          push(
            `trial.usedApproachIds must contain ${trialRaw.round - 1} entries for trial.round ${trialRaw.round}.`,
          );
        }
      }
    }
  } else if (hasTrial) {
    push('trial must be absent unless status is court.');
  }

  if (!isRecord(state.player)) {
    push('player must be an object.');
  } else {
    if (typeof state.player.districtId !== 'string' || !content.hasDistrict(state.player.districtId)) {
      push(`player references unknown district '${String(state.player.districtId ?? '')}'.`);
    }
    const interiorId = (
      state.player as unknown as { interiorId?: unknown }
    ).interiorId;
    if (interiorId !== undefined) {
      if (typeof interiorId !== 'string' || !content.hasBuilding(interiorId)) {
        push(
          `player references unknown building '${String(interiorId ?? '')}'.`,
        );
      } else {
        const building = content.getBuilding(interiorId as BuildingId);
        if (
          typeof state.player.districtId === 'string' &&
          building.districtId !== state.player.districtId
        ) {
          push(
            `player interiorId '${String(interiorId)}' belongs to district '${String(building.districtId)}', not '${state.player.districtId}'.`,
          );
        }
      }
    }
    if (!isFiniteNumber(state.player.x) || !isFiniteNumber(state.player.y)) {
      push('player x/y must be finite numbers.');
    }
    if (!isFacing(state.player.facing)) {
      push(`player facing '${String(state.player.facing)}' is invalid.`);
    }
    const levelValid = isInteger(state.player.level) && state.player.level >= 1;
    const xpValid = isInteger(state.player.xp) && state.player.xp >= 0;
    if (!levelValid) {
      push('player.level must be an integer >= 1.');
    }
    if (!xpValid) {
      push('player.xp must be a nonnegative integer.');
    }
    if (
      levelValid &&
      xpValid &&
      isInteger(content.balance.xpPerLevel) &&
      content.balance.xpPerLevel >= 1
    ) {
      const xpToNextLevel = content.balance.xpPerLevel * state.player.level;
      if (state.player.xp >= xpToNextLevel) {
        push(
          `player.xp must be less than ${xpToNextLevel} for level ${state.player.level}.`,
        );
      }
    }
    if (!isInteger(state.player.skillPoints) || state.player.skillPoints < 0) {
      push('player.skillPoints must be a nonnegative integer.');
    }
    if (!isRecord(state.player.stats)) {
      push('player.stats must be an object.');
    } else {
      for (const key of ['charisma', 'streetwise', 'haggling'] as const) {
        const value = state.player.stats[key];
        if (!isInteger(value) || value < 0 || value > 100) {
          push(`player.stats.${key} must be an integer in 0..100.`);
        }
      }
    }
    if (!isRecord(state.player.skills)) {
      push('player.skills must be an object.');
    } else {
      for (const [skillId, rank] of Object.entries(state.player.skills)) {
        if (!content.hasSkill(skillId)) {
          push(`player.skills references unknown skill '${skillId}'.`);
          continue;
        }
        const skill = content.getSkill(skillId as never);
        if (!isInteger(rank) || rank < 0 || rank > skill.maxRank) {
          push(`player.skills.${skillId} must be an integer in 0..${skill.maxRank}.`);
        }
      }
    }
  }

  if (!isInteger(state.money) || state.money < 0) {
    push('money must be a nonnegative integer.');
  }
  if (!isInteger(state.heat) || state.heat < 0 || state.heat > 100) {
    push('heat must be an integer in 0..100.');
  }
  if (
    !isInteger(state.reputation) ||
    state.reputation < 0 ||
    state.reputation > content.balance.maxReputation ||
    state.reputation > 100
  ) {
    push(`reputation must be an integer in 0..${Math.min(100, content.balance.maxReputation)}.`);
  }

  if (!isRecord(state.inventory)) {
    push('inventory must be an object.');
  } else {
    for (const [itemId, quantity] of Object.entries(state.inventory)) {
      if (!content.hasItem(itemId)) {
        push(`inventory references unknown item '${itemId}'.`);
        continue;
      }
      const item = content.getItem(itemId as never);
      if (item.kind !== 'candy' && item.kind !== 'consumable') {
        push(`inventory item '${itemId}' has unsupported kind '${String(item.kind)}'.`);
      }
      const maxCapacity = getMaxPossibleInventoryCapacity(content);
      if (!isInteger(quantity) || quantity <= 0) {
        push(`inventory item '${itemId}' must have a positive integer quantity.`);
      } else if (quantity > maxCapacity) {
        push(`inventory item '${itemId}' quantity ${quantity} exceeds maximum inventory capacity ${maxCapacity}.`);
      }
    }
  }

  const runtimeMaps = [
    ['districts', state.districts, content.listDistricts().map((entry) => entry.id), 'district'],
    ['npcs', state.npcs, content.listNpcs().map((entry) => entry.id), 'NPC'],
    ['channels', state.channels, content.listChannels().map((entry) => entry.id), 'channel'],
  ] as const;
  for (const [mapName, mapValue, expectedIds, label] of runtimeMaps) {
    if (!isRecord(mapValue)) {
      push(`${mapName} must be an object.`);
      continue;
    }
    for (const id of expectedIds) {
      if (!Object.prototype.hasOwnProperty.call(mapValue, id)) {
        push(`Missing runtime state for ${label} '${id}' in ${mapName}.`);
      }
    }
    for (const [id, entry] of Object.entries(mapValue)) {
      if (!(expectedIds as readonly string[]).includes(id)) {
        push(`${mapName} references unknown ${label} '${id}'.`);
        continue;
      }
      if (!isRecord(entry)) {
        push(`${mapName}.${id} must be an object.`);
        continue;
      }
      if (mapName === 'districts') {
        if (typeof entry.visited !== 'boolean') {
          push(`districts.${id}.visited must be a boolean.`);
        }
      } else if (mapName === 'npcs') {
        if (!isInteger(entry.relationship) || entry.relationship < 0 || entry.relationship > 100) {
          push(`npcs.${id}.relationship must be an integer in 0..100.`);
        }
        if (!isInteger(entry.interactions) || entry.interactions < 0) {
          push(`npcs.${id}.interactions must be a nonnegative integer.`);
        }
      } else {
        if (typeof entry.unlocked !== 'boolean') {
          push(`channels.${id}.unlocked must be a boolean.`);
        }
        if (!isInteger(entry.salesCompleted) || entry.salesCompleted < 0) {
          push(`channels.${id}.salesCompleted must be a nonnegative integer.`);
        }
      }
    }
  }

  if (!isRecord(state.police)) {
    push('police must be an object.');
  } else {
    if (!isInteger(state.police.nextEncounterSeq) || state.police.nextEncounterSeq < 1) {
      push('police.nextEncounterSeq must be an integer >= 1.');
    }
    const hasEncounterId = state.police.encounterId !== undefined;
    if (state.status === 'policeEncounter') {
      if (!isNonEmptyString(state.police.encounterId)) {
        push('police.encounterId must be set while status is policeEncounter.');
      }
    } else if (hasEncounterId) {
      push('police.encounterId must be absent unless status is policeEncounter.');
    }
  }

  if (!isRecord(state.flags)) {
    push('flags must be an object.');
  } else {
    if (typeof state.flags.firstSaleCompleted !== 'boolean') {
      push('flags.firstSaleCompleted must be a boolean.');
    }
    if (typeof state.flags.metSupplier !== 'boolean') {
      push('flags.metSupplier must be a boolean.');
    }
  }

  if (!isRecord(state.stats)) {
    push('stats must be an object.');
  } else {
    for (const key of [
      'salesCompleted',
      'salesRejected',
      'totalEarned',
      'totalDonated',
      'bribesAttempted',
    ] as const) {
      const value = state.stats[key];
      if (!isInteger(value) || value < 0) {
        push(`stats.${key} must be a nonnegative integer.`);
      }
    }
  }
  return issues;
}

export const validateLoadedState = validateGameState;

export interface PositionSanitizationResult {
  state: GameState;
  notifications: GameEvent[];
}

export function sanitizeLoadedPosition(
  state: GameState,
  content: ContentRegistry,
): PositionSanitizationResult {
  const interiorId = state.player.interiorId;
  if (interiorId !== undefined && content.hasBuilding(interiorId)) {
    const building = content.getBuilding(interiorId);
    const positionOk =
      Number.isFinite(state.player.x) &&
      Number.isFinite(state.player.y) &&
      content.isWalkableInBuilding(interiorId, state.player.x, state.player.y);
    if (positionOk) {
      return { state, notifications: [] };
    }
    const next = cloneGameState(state);
    next.player.x = building.interiorSpawn.x;
    next.player.y = building.interiorSpawn.y;
    const notification: GameEvent = {
      type: 'NotificationRaised',
      code: 'POSITION_RESET',
      message:
        'Saved position was out of bounds or blocked by a solid tile; moved to the building spawn point.',
    };
    return { state: next, notifications: [notification] };
  }
  const district = content.getDistrict(state.player.districtId);
  const positionOk =
    Number.isFinite(state.player.x) &&
    Number.isFinite(state.player.y) &&
    content.isWalkable(state.player.districtId, state.player.x, state.player.y);
  if (positionOk) {
    return { state, notifications: [] };
  }
  const next = cloneGameState(state);
  next.player.x = district.spawnPoint.x;
  next.player.y = district.spawnPoint.y;
  const notification: GameEvent = {
    type: 'NotificationRaised',
    code: 'POSITION_RESET',
    message:
      'Saved position was out of bounds or blocked by a solid tile; moved to the district spawn point.',
  };
  return { state: next, notifications: [notification] };
}
