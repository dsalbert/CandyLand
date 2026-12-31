import type { NpcRuntimeState } from '@core/state/GameState';

export function incrementNpcInteractions(state: NpcRuntimeState): NpcRuntimeState {
  return { ...state, interactions: state.interactions + 1 };
}

export function incrementNpcRelationship(
  state: NpcRuntimeState,
  amount = 1,
): NpcRuntimeState {
  return {
    ...state,
    relationship: Math.min(100, Math.max(0, state.relationship + amount)),
  };
}
