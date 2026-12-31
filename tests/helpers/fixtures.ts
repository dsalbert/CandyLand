import type {
  Clock,
  ContentDataset,
  ContentRegistry,
  GameState,
  IdGenerator,
  SaveEnvelope,
  SaveSlotId,
} from '@core/index';
import {
  CURRENT_SCHEMA_VERSION,
  createInitialState,
  createRngState,
  nextRandom,
  transition,
} from '@core/index';
import {
  CONTENT_VERSION,
  createGameContentRegistry,
  gameContentDataset,
} from '@content/index';

export function createTestRegistry(): ContentRegistry {
  return createGameContentRegistry();
}

export function cloneDataset(): ContentDataset {
  return JSON.parse(JSON.stringify(gameContentDataset)) as ContentDataset;
}

export function createTestState(
  seed = 'test-seed',
  content: ContentRegistry = createTestRegistry(),
): GameState {
  return createInitialState(seed, content);
}

export function mutateState(
  state: GameState,
  mutate: (draft: GameState) => void,
): GameState {
  const draft = JSON.parse(JSON.stringify(state)) as GameState;
  mutate(draft);
  return draft;
}

export function firstRolls(seed: string, count: number): number[] {
  const rng = createRngState(seed);
  const rolls: number[] = [];
  for (let i = 0; i < count; i += 1) rolls.push(nextRandom(rng));
  return rolls;
}

export function findSeed(
  predicate: (rolls: number[]) => boolean,
  count = 2,
  prefix = 'seed',
): string {
  for (let i = 0; i < 10000; i += 1) {
    const seed = `${prefix}-${i}`;
    if (predicate(firstRolls(seed, count))) return seed;
  }
  throw new Error('Unable to find a seed matching predicate.');
}

export class FakeClock implements Clock {
  iso = '2026-01-01T00:00:00.000Z';
  ms = 1767225600000;

  nowIso(): string {
    return this.iso;
  }

  nowMs(): number {
    return this.ms;
  }

  set(iso: string, ms?: number): void {
    this.iso = iso;
    if (ms !== undefined) this.ms = ms;
  }
}

export class SequenceIdGenerator implements IdGenerator {
  private counter = 0;

  next(prefix: string): string {
    this.counter += 1;
    return `${prefix}-${this.counter}`;
  }

  get count(): number {
    return this.counter;
  }
}

export function makeEnvelope(
  state: GameState,
  overrides: Partial<SaveEnvelope> = {},
): SaveEnvelope {
  return {
    format: 'candyland-save',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    contentVersion: CONTENT_VERSION,
    saveId: 'save-test',
    slotId: 'slot-1' as SaveSlotId,
    savedAt: '2026-01-01T00:00:00.000Z',
    playtimeMs: 0,
    state,
    ...overrides,
  };
}

export function advance(
  state: GameState,
  command: Parameters<typeof transition>[1],
  content: ContentRegistry,
) {
  return transition(state, command, { content });
}
