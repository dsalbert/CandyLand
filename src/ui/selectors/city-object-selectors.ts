import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { CityObjectAction } from '@core/content/content-schemas';
import type { GameState } from '@core/state/GameState';
import type { CityObjectId } from '@core/types/ids';
import { advanceClock, formatGameClock } from '@core/systems/time-system';

export interface CityObjectView {
  id: CityObjectId;
  name: string;
  prompt: string;
  description: string;
  action: CityObjectAction;
  restMinutes: number;
  clockText: string;
  previewClockText: string;
  heat: number;
  canRest: boolean;
  unavailableReason?: string;
  validationError?: string;
}

/**
 * Pure view model for an interactive city object. Unknown object IDs return a
 * safe degraded view so the screen can show a readable validation error.
 */
export function selectCityObjectView(
  state: Pick<GameState, 'clock' | 'heat' | 'status'>,
  content: ContentRegistry,
  objectId: CityObjectId,
): CityObjectView {
  const clockText = formatGameClock(state.clock);
  if (!content.hasCityObject(objectId)) {
    return {
      id: objectId,
      name: String(objectId),
      prompt: '',
      description: 'This city object is not available.',
      action: 'inspect',
      restMinutes: 0,
      clockText,
      previewClockText: clockText,
      heat: state.heat,
      canRest: false,
      validationError: `Unknown city object '${String(objectId)}'.`,
    };
  }
  const object = content.getCityObject(objectId);
  const restMinutes =
    object.action === 'rest' ? content.balance.restTimeCostMinutes : 0;
  const previewClockText =
    object.action === 'rest'
      ? formatGameClock(advanceClock(state.clock, restMinutes))
      : clockText;
  let unavailableReason: string | undefined;
  if (object.action === 'rest' && state.status !== 'playing') {
    unavailableReason = 'Resting is only available while playing.';
  }
  const canRest =
    object.action === 'rest' && unavailableReason === undefined;
  return {
    id: object.id,
    name: object.name,
    prompt: object.prompt,
    description: object.description,
    action: object.action,
    restMinutes,
    clockText,
    previewClockText,
    heat: state.heat,
    canRest,
    ...(unavailableReason ? { unavailableReason } : {}),
  };
}
