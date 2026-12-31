import { formatGameClock } from '@core/systems/time-system';
import type { GameState } from '@core/state/GameState';

export interface ClockView {
  day: number;
  minutes: number;
  text: string;
}

export function selectClockView(
  state: Pick<GameState, 'clock'>,
): ClockView {
  return {
    day: state.clock.day,
    minutes: state.clock.minutes,
    text: formatGameClock(state.clock),
  };
}
