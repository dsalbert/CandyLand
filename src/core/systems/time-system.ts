import type { BalanceConfig } from '@core/content/content-schemas';
import type { GameClock } from '@core/types/common';
import { MINUTES_PER_DAY } from '@core/types/common';
import type { TimeCostCommandType } from '@core/commands/Command';
import type { GameState } from '@core/state/GameState';
import type { ClockAdvancedEvent } from '@core/events/GameEvent';

export function advanceClock(clock: GameClock, minutes: number): GameClock {
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new RangeError('Clock advance minutes must be a nonnegative integer.');
  }
  const total = clock.minutes + minutes;
  const dayIncrement = Math.floor(total / MINUTES_PER_DAY);
  return {
    day: clock.day + dayIncrement,
    minutes: total % MINUTES_PER_DAY,
  };
}

export function advanceStateClock(
  state: GameState,
  minutes: number,
): ClockAdvancedEvent {
  state.clock = advanceClock(state.clock, minutes);
  return {
    type: 'ClockAdvanced',
    minutes,
    clock: { ...state.clock },
  };
}

export function formatGameClock(clock: GameClock): string {
  const hours = Math.floor(clock.minutes / 60);
  const minutes = clock.minutes % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return `Day ${clock.day} ${hh}:${mm}`;
}

export const formatClock = formatGameClock;

export function getActionTimeCostMinutes(
  action: TimeCostCommandType,
  balance: BalanceConfig,
): number {
  switch (action) {
    case 'SELL_CANDY':
      return balance.saleTimeCostMinutes;
    case 'LEARN_SKILL':
      return balance.learnSkillTimeCostMinutes;
    case 'BUY_CANDY_STOCK':
      return balance.restockTimeCostMinutes;
    case 'DONATE_CHARITY':
      return balance.charityTimeCostMinutes;
    case 'OFFER_BRIBE':
      return balance.bribeTimeCostMinutes;
    case 'BRIBE_POLICE':
      return balance.bribeTimeCostMinutes;
    case 'PAY_BAIL':
      return balance.jail.bailTimeCostMinutes;
    case 'PRESENT_ARGUMENT':
      return balance.court.argumentTimeCostMinutes;
    case 'REST_OR_ADVANCE_TIME':
      return balance.restTimeCostMinutes;
    case 'TRAVEL_TO_DISTRICT':
      return balance.travelTimeCostMinutes;
    case 'RUN_PASSIVE_SALE':
      return balance.passiveSaleTimeCostMinutes;
  }
}
