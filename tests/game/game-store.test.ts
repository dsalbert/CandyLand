import { describe, expect, it, vi } from 'vitest';
import {
  GameSession,
  parseEnvelope,
  type GameEvent,
} from '@core/index';
import { InMemorySaveStorage } from '@platform/index';
import { GameStore, shallowEqual } from '@game/GameStore';
import {
  BRIDGE_EVENT_NAMES,
  PhaserEventBridge,
} from '@game/PhaserEventBridge';
import {
  InteractionController,
  type InteractionActivation,
} from '@game/world/InteractionController';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
} from '../helpers/fixtures';

function createHarness(seed = 'candyland') {
  const content = createTestRegistry();
  const storage = new InMemorySaveStorage();
  const clock = new FakeClock();
  const ids = new SequenceIdGenerator();
  const session = new GameSession({
    content,
    storage,
    clock,
    idGenerator: ids,
  });
  const store = new GameStore({ session, content });
  store.newGame(seed);
  return { content, storage, clock, ids, session, store };
}

describe('GameStore selectors and transform sync', () => {
  it('compares view models shallowly and skips HUD selectors during walking', () => {
    expect(shallowEqual({ a: 1, b: 2 }, { a: 1, b: 2 })).toBe(true);
    expect(shallowEqual({ a: 1, b: 2 }, { a: 1, b: 3 })).toBe(false);
    expect(shallowEqual({ a: { nested: 1 } }, { a: { nested: 1 } })).toBe(false);
    expect(shallowEqual([1, 2], [1, 2])).toBe(true);
    expect(shallowEqual(1, 1)).toBe(true);
    expect(shallowEqual(1, 2)).toBe(false);

    const { store } = createHarness();
    const hudListener = vi.fn();
    const coordinateListener = vi.fn();
    const stateListener = vi.fn();
    const unsubscribeHud = store.select(
      (state) => ({
        money: state.money,
        heat: state.heat,
        reputation: state.reputation,
        day: state.clock.day,
        minutes: state.clock.minutes,
      }),
      hudListener,
      shallowEqual,
    );
    store.select(
      (state) => ({
        x: state.player.x,
        y: state.player.y,
        facing: state.player.facing,
      }),
      coordinateListener,
      shallowEqual,
    );
    const unsubscribeState = store.subscribe(stateListener);

    store.queuePlayerTransform({ x: 101.5, y: 88.25, facing: 'left' });
    store.flushPlayerTransform();

    expect(store.getState().player).toMatchObject({
      x: 101.5,
      y: 88.25,
      facing: 'left',
    });
    expect(hudListener).not.toHaveBeenCalled();
    expect(coordinateListener).toHaveBeenCalledTimes(1);
    expect(stateListener).toHaveBeenCalledTimes(1);

    store.setPlayerFacing('right');
    expect(hudListener).not.toHaveBeenCalled();
    expect(coordinateListener).toHaveBeenCalledTimes(2);
    expect(stateListener).toHaveBeenCalledTimes(2);

    unsubscribeHud();
    unsubscribeState();
    store.queuePlayerTransform({ x: 110, y: 90, facing: 'down' });
    store.flushPlayerTransform();
    expect(hudListener).not.toHaveBeenCalled();
    expect(stateListener).toHaveBeenCalledTimes(2);
  });

  it('commits SYNC_PLAYER_TRANSFORM and SET_PLAYER_FACING without events, RNG, or time changes', async () => {
    const { store } = createHarness();
    const before = store.getState();
    const events: GameEvent[] = [];
    store.onEvent((event) => events.push(event));

    const syncResult = store.dispatchFrameSync({
      type: 'SYNC_PLAYER_TRANSFORM',
      x: 123.25,
      y: 77.5,
      facing: 'up',
    });
    expect(syncResult.error).toBeUndefined();
    expect(store.getState().player).toMatchObject({
      x: 123.25,
      y: 77.5,
      facing: 'up',
    });
    expect(store.getState().rng).toEqual(before.rng);
    expect(store.getState().clock).toEqual(before.clock);
    expect(events).toEqual([]);

    const facingResult = await store.dispatch({
      type: 'SET_PLAYER_FACING',
      facing: 'left',
    });
    expect(facingResult.error).toBeUndefined();
    expect(store.getState().player.facing).toBe('left');
    expect(store.getState().rng).toEqual(before.rng);
    expect(store.getState().clock).toEqual(before.clock);
    expect(events).toEqual([]);

    const domainResult = await store.dispatch({ type: 'REST_OR_ADVANCE_TIME' });
    expect(domainResult.error).toBeUndefined();
    expect(store.getState().clock).toEqual({ day: 1, minutes: 540 });
    expect(events.map((event) => event.type)).toEqual(['ClockAdvanced']);
    expect(hudSelectorSnapshot(store.getState())).toEqual({
      money: 30,
      heat: 0,
      reputation: 0,
      day: 1,
      minutes: 540,
    });
  });

  it('flushes the final transform synchronously before save', async () => {
    const { store, storage } = createHarness();
    store.queuePlayerTransform({ x: 133.75, y: 84.5, facing: 'right' });

    const savePromise = store.save('slot-1');
    // State is committed synchronously before the save promise resolves.
    expect(store.getState().player).toMatchObject({
      x: 133.75,
      y: 84.5,
      facing: 'right',
    });
    await savePromise;

    const raw = storage.getRaw('slot-1');
    expect(raw).toBeDefined();
    const envelope = parseEnvelope(raw!);
    expect(envelope.state.player).toMatchObject({
      x: 133.75,
      y: 84.5,
      facing: 'right',
    });
  });

  it('flushes before interaction activation and pause entry', () => {
    const { store } = createHarness();
    const observed: Array<{ x: number; y: number; facing: string }> = [];
    const activations: InteractionActivation[] = [];
    const controller = new InteractionController({
      targets: [
        {
          id: 'mara',
          type: 'npc',
          x: 112,
          y: 96,
          prompt: 'E: Talk to Mara',
        },
      ],
      defaultRadius: 24,
      beforeActivate: () => {
        store.flushPlayerTransform();
      },
      onActivate: (activation) => {
        activations.push(activation);
        const player = store.getState().player;
        observed.push({ x: player.x, y: player.y, facing: player.facing });
      },
    });

    store.queuePlayerTransform({ x: 109.5, y: 96.25, facing: 'left' });
    controller.update({ x: 109.5, y: 96.25 });
    expect(controller.activateNearest()).toEqual({
      targetId: 'mara',
      targetType: 'npc',
    });
    expect(activations).toEqual([{ targetId: 'mara', targetType: 'npc' }]);
    expect(observed).toEqual([{ x: 109.5, y: 96.25, facing: 'left' }]);
    // World interaction activation does not change gameplay rules/state.
    expect(store.getState().money).toBe(30);
    expect(store.getState().clock).toEqual({ day: 1, minutes: 480 });

    store.queuePlayerTransform({ x: 115, y: 99, facing: 'down' });
    store.enterPause();
    expect(store.getState().player).toMatchObject({
      x: 115,
      y: 99,
      facing: 'down',
    });
  });

  it('forwards core events and interaction activations through PhaserEventBridge', () => {
    const { store } = createHarness();
    const emitted: Array<{ event: string; payload: unknown }> = [];
    const bridge = new PhaserEventBridge({
      emit(event: string, ...args: unknown[]) {
        emitted.push({ event, payload: args[0] });
      },
    });
    const disconnect = bridge.connectStore(store);

    store.newGame('bridge-seed');
    expect(emitted).toContainEqual({
      event: BRIDGE_EVENT_NAMES.CORE_EVENT,
      payload: expect.objectContaining({ type: 'GameStarted' }),
    });
    expect(emitted).toContainEqual({
      event: `${BRIDGE_EVENT_NAMES.CORE_EVENT_PREFIX}GameStarted`,
      payload: expect.objectContaining({ type: 'GameStarted' }),
    });

    emitted.length = 0;
    const activation: InteractionActivation = {
      targetId: 'city-charity',
      targetType: 'charity',
    };
    bridge.createInteractionHandler()(activation);
    expect(emitted).toEqual([
      {
        event: BRIDGE_EVENT_NAMES.INTERACTION_ACTIVATED,
        payload: activation,
      },
      {
        event: `${BRIDGE_EVENT_NAMES.INTERACTION_ACTIVATED_PREFIX}charity`,
        payload: activation,
      },
    ]);

    emitted.length = 0;
    bridge.setInputBlocked(true);
    bridge.setInputBlocked(true);
    expect(bridge.isInputBlocked()).toBe(true);
    expect(emitted).toEqual([
      {
        event: BRIDGE_EVENT_NAMES.INPUT_BLOCKED_CHANGED,
        payload: true,
      },
    ]);
    disconnect();
    store.newGame('after-disconnect');
    expect(emitted).toHaveLength(1);
  });
});

function hudSelectorSnapshot(state: ReturnType<GameStore['getState']>) {
  return {
    money: state.money,
    heat: state.heat,
    reputation: state.reputation,
    day: state.clock.day,
    minutes: state.clock.minutes,
  };
}
