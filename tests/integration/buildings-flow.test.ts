import { describe, expect, it } from 'vitest';
import {
  GameSession,
  buildingId,
  serializeEnvelope,
} from '@core/index';
import { selectHudStatus } from '@ui/selectors/risk-selectors';
import { InMemorySaveStorage } from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const sweetSpot = buildingId('downtown-sweet-spot');

function createSession(storage = new InMemorySaveStorage()) {
  const content = createTestRegistry();
  const session = new GameSession({
    content,
    storage,
    clock: new FakeClock(),
    idGenerator: new SequenceIdGenerator(),
  });
  return { session, storage, content };
}

describe('enterable building integration flows', () => {
  it('enters, saves, reloads, and exits a building deterministically without time/RNG/autosave', async () => {
    const { session, storage, content } = createSession();
    session.newGame('building-save-flow');
    const initial = session.getState();
    const entered = await session.dispatch({
      type: 'ENTER_BUILDING',
      buildingId: sweetSpot,
    });
    expect(entered.error).toBeUndefined();
    expect(entered.events).toEqual([
      {
        type: 'BuildingEntered',
        buildingId: 'downtown-sweet-spot',
        districtId: 'downtown',
      },
    ]);
    expect(entered.state.player).toMatchObject({
      districtId: 'downtown',
      interiorId: 'downtown-sweet-spot',
      x: 88,
      y: 56,
      facing: 'up',
    });
    expect(entered.state.clock).toEqual(initial.clock);
    expect(entered.state.rng).toEqual(initial.rng);
    expect(entered.state.money).toBe(initial.money);
    expect(selectHudStatus(entered.state, content).districtName).toBe(
      'Sweet Spot Candy Shop',
    );
    expect(await storage.read('autosave')).toBeNull();

    const saved = await session.save('slot-1');
    expect(saved.envelope.schemaVersion).toBe(6);
    expect(saved.envelope.contentVersion).toBe('1.7.0');
    expect(saved.envelope.state.player).toMatchObject({
      interiorId: 'downtown-sweet-spot',
      x: 88,
      y: 56,
      facing: 'up',
    });
    expect(saved.envelope.state).toEqual(entered.state);

    const loader = createSession(storage);
    const loaded = await loader.session.load('slot-1');
    expect(loaded.state).toEqual(entered.state);
    expect(loaded.notifications).toEqual([]);
    expect(selectHudStatus(loaded.state, loader.content).districtName).toBe(
      'Sweet Spot Candy Shop',
    );
    expect(loaded.events.map((event) => event.type)).toContain('GameLoaded');

    const exited = await loader.session.dispatch({ type: 'EXIT_BUILDING' });
    expect(exited.error).toBeUndefined();
    expect(exited.events).toEqual([
      {
        type: 'BuildingExited',
        buildingId: 'downtown-sweet-spot',
        districtId: 'downtown',
      },
    ]);
    expect(exited.state.player).toMatchObject({
      districtId: 'downtown',
      x: 104,
      y: 88,
      facing: 'down',
    });
    expect('interiorId' in exited.state.player).toBe(false);
    expect(exited.state.clock).toEqual(initial.clock);
    expect(exited.state.rng).toEqual(initial.rng);
    expect(selectHudStatus(exited.state, loader.content).districtName).toBe(
      'Downtown',
    );
    expect(await storage.read('autosave')).toBeNull();
  });

  it('rejects invalid interior saves and sanitizes blocked interior positions on load', async () => {
    const content = createTestRegistry();
    const base = createTestState('building-load-validation', content);
    const inside = mutateState(base, (draft) => {
      draft.player.interiorId = sweetSpot;
      draft.player.x = 88;
      draft.player.y = 56;
      draft.player.facing = 'up';
    });

    const storage = new InMemorySaveStorage();
    const invalid = mutateState(inside, (draft) => {
      draft.player.interiorId = buildingId('ghost-building');
    });
    storage.setRaw('slot-1', serializeEnvelope(makeEnvelope(invalid)));
    const { session: invalidSession } = createSession(storage);
    await expect(invalidSession.load('slot-1')).rejects.toThrow(/ghost-building/);

    const blocked = mutateState(inside, (draft) => {
      draft.player.x = 8;
      draft.player.y = 8;
    });
    storage.setRaw('slot-2', serializeEnvelope(makeEnvelope(blocked)));
    const { session: blockedSession } = createSession(storage);
    const loaded = await blockedSession.load('slot-2');
    expect(loaded.state.player).toMatchObject({
      interiorId: 'downtown-sweet-spot',
      x: 88,
      y: 56,
    });
    expect(loaded.notifications).toEqual([
      expect.objectContaining({
        type: 'NotificationRaised',
        code: 'POSITION_RESET',
        message: expect.stringMatching(/building spawn point/),
      }),
    ]);

    const rawLegacy = JSON.stringify({
      ...makeEnvelope(base, {
        schemaVersion: 4,
        contentVersion: '1.5.0',
        saveId: 'legacy-v4-building',
      }),
    });
    storage.setRaw('slot-3', rawLegacy);
    const { session: legacySession } = createSession(storage);
    const migrated = await legacySession.load('slot-3');
    expect(migrated.envelope.schemaVersion).toBe(6);
    expect(migrated.envelope.saveId).toBe('legacy-v4-building');
    expect(migrated.state.player).toEqual(base.player);
    expect('interiorId' in migrated.state.player).toBe(false);
  });
});
