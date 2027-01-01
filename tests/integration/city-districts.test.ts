import { describe, expect, it } from 'vitest';
import {
  GameSession,
  channelId,
  districtId,
  interactionId,
  itemId,
  npcId,
  serializeEnvelope,
  transition,
  type GameState,
} from '@core/index';
import { selectHudStatus } from '@ui/selectors/risk-selectors';
import {
  selectDefaultSaleCandyId,
  selectSaleView,
} from '@ui/selectors/sale-selectors';
import { InMemorySaveStorage } from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const uptown = districtId('uptown');
const downtown = districtId('downtown');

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

describe('city districts travel integration', () => {
  it('travels to Uptown, updates HUD district, saves, and restores state in Uptown', async () => {
    const { session, storage, content } = createSession();
    session.newGame('travel-save-flow');
    const traveled = await session.dispatch({
      type: 'TRAVEL_TO_DISTRICT',
      districtId: uptown,
    });
    expect(traveled.error).toBeUndefined();
    expect(traveled.events.map((event) => event.type)).toEqual([
      'DistrictTraveled',
      'ClockAdvanced',
    ]);
    expect(traveled.state.player).toMatchObject({
      districtId: 'uptown',
      x: 96,
      y: 112,
      facing: 'down',
    });
    expect(traveled.state.districts[uptown]).toEqual({ visited: true });
    expect(traveled.state.clock).toEqual({ day: 1, minutes: 510 });
    expect(selectHudStatus(traveled.state, content).districtName).toBe('Uptown');
    expect(await storage.read('autosave')).toBeNull();

    // Move inside Uptown and change facing so save/load restoration is meaningful.
    const facing = await session.dispatch({
      type: 'SET_PLAYER_FACING',
      facing: 'left',
    });
    expect(facing.error).toBeUndefined();
    const saved = await session.save('slot-1');
    expect(saved.envelope.state.player.districtId).toBe('uptown');
    expect(saved.envelope.schemaVersion).toBe(6);
    const slots = await session.listSlots();
    expect(slots.find((slot) => slot.slotId === 'slot-1')).toMatchObject({
      exists: true,
      corrupt: false,
      summary: { day: 1, money: 30, heat: 0, districtName: 'Uptown' },
    });

    const loader = createSession(storage);
    const loaded = await loader.session.load('slot-1');
    expect(loaded.state.player).toMatchObject({
      districtId: 'uptown',
      x: 96,
      y: 112,
      facing: 'left',
    });
    expect(loaded.state.districts[uptown]).toEqual({ visited: true });
    expect(loaded.state.clock).toEqual({ day: 1, minutes: 510 });
    expect(loaded.state.rng).toEqual(traveled.state.rng);

    const continueLoader = createSession(storage);
    const continued = await continueLoader.session.continue();
    expect(continued?.slotId).toBe('slot-1');
    expect(continued?.state.player).toMatchObject({
      districtId: 'uptown',
      x: 96,
      y: 112,
    });
    expect(
      selectHudStatus(continued!.state, continueLoader.content).districtName,
    ).toBe('Uptown');
  });

  it('autosaves travel day rollover and leaves state/time/RNG/autosave unchanged on invalid travel', async () => {
    const content = createTestRegistry();
    const nearMidnight = mutateState(createTestState('travel-midnight', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
    });
    const { session, storage } = createSession();
    storage.setRaw(
      'slot-1',
      serializeEnvelope(makeEnvelope(nearMidnight, { slotId: 'slot-1' })),
    );
    await session.load('slot-1');
    const traveled = await session.dispatch({
      type: 'TRAVEL_TO_DISTRICT',
      districtId: uptown,
    });
    expect(traveled.error).toBeUndefined();
    expect(traveled.state.clock).toEqual({ day: 2, minutes: 25 });
    const autosave = await storage.read('autosave');
    expect(autosave?.state).toEqual(traveled.state);
    expect(autosave?.state.player.districtId).toBe('uptown');
    const rawAuto = storage.getRaw('autosave');

    const snapshot = JSON.parse(JSON.stringify(traveled.state));
    const invalid = await session.dispatch({
      type: 'TRAVEL_TO_DISTRICT',
      districtId: uptown,
    });
    expect(invalid.error).toBeDefined();
    expect(invalid.state).toEqual(snapshot);
    expect(session.getState()).toEqual(snapshot);
    expect(storage.getRaw('autosave')).toBe(rawAuto);

    const invalidUnknown = await session.dispatch({
      type: 'TRAVEL_TO_DISTRICT',
      districtId: districtId('ghost'),
    });
    expect(invalidUnknown.error).toBeDefined();
    expect(session.getState()).toEqual(snapshot);
    expect(storage.getRaw('autosave')).toBe(rawAuto);
  });

  it('supports restocking and selling Salted Caramel in Uptown with district modifiers', async () => {
    const { session, content } = createSession();
    session.newGame('candyland');
    const travel = await session.dispatch({
      type: 'TRAVEL_TO_DISTRICT',
      districtId: uptown,
    });
    expect(travel.error).toBeUndefined();
    const bought = await session.dispatch({
      type: 'BUY_CANDY_STOCK',
      supplierId: interactionId('uptown-supplier'),
      quantity: 1,
    });
    expect(bought.error).toBeUndefined();
    expect(bought.state.money).toBe(27);
    expect(bought.state.inventory[itemId('salted-caramel')]).toBe(1);
    expect(bought.state.clock).toEqual({ day: 1, minutes: 515 });

    const jules = npcId('jules');
    const selectedCandyId = selectDefaultSaleCandyId(
      content,
      bought.state,
      jules,
    );
    expect(selectedCandyId).toBe(itemId('salted-caramel'));
    const preview = selectSaleView(bought.state, content, {
      channelId: channelId('street'),
      npcId: jules,
      quantity: 1,
    });
    expect(preview).toMatchObject({
      candyId: itemId('salted-caramel'),
      candyName: 'Salted Caramel',
      preview: {
        unitPrice: 11,
        totalProceeds: 11,
        successPercent: 75,
        successRiskAdded: 3,
      },
    });
    expect(preview.confirmAvailable).toBe(true);

    const sold = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: preview.candyId,
      channelId: channelId('street'),
      npcId: jules,
      quantity: 1,
    });
    expect(sold.error).toBeUndefined();
    expect(sold.state.money).toBe(38);
    expect(sold.state.heat).toBe(3);
    expect(sold.state.clock).toEqual({ day: 1, minutes: 525 });
    expect(sold.state.npcs[npcId('jules')]).toEqual({
      relationship: 1,
      interactions: 1,
    });
    expect(sold.state.channels[channelId('street')]).toEqual({
      unlocked: true,
      salesCompleted: 1,
    });
    expect(sold.state.districts[uptown]).toEqual({ visited: true });
  });

  it('does not allow travel during police encounter or arrest', async () => {
    const content = createTestRegistry();
    const { session, storage } = createSession();
    const encounterState = mutateState(createTestState('travel-blocked', content), (draft) => {
      draft.status = 'policeEncounter';
      draft.heat = 100;
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    storage.setRaw(
      'slot-1',
      serializeEnvelope(makeEnvelope(encounterState, { slotId: 'slot-1' })),
    );
    await session.load('slot-1');
    const blocked = await session.dispatch({
      type: 'TRAVEL_TO_DISTRICT',
      districtId: uptown,
    });
    expect(blocked.error).toBeDefined();
    expect(session.getState().player.districtId).toBe('downtown');
    const jailed = await session.dispatch({ type: 'ACCEPT_ARREST' });
    expect(jailed.error).toBeUndefined();
    expect(jailed.state.status).toBe('jailed');
    const snapshot = JSON.parse(JSON.stringify(session.getState()));
    const blockedJail = await session.dispatch({
      type: 'TRAVEL_TO_DISTRICT',
      districtId: uptown,
    });
    expect(blockedJail.error).toBeDefined();
    expect(session.getState()).toEqual(snapshot);
  });

  it('replays travel deterministically without consuming RNG', () => {
    const content = createTestRegistry();
    const run = (): { state: GameState; events: unknown[] } => {
      let state = createTestState('travel-replay', content);
      const events: unknown[] = [];
      for (const district of [uptown, downtown, uptown]) {
        const result = transition(
          state,
          { type: 'TRAVEL_TO_DISTRICT', districtId: district },
          { content },
        );
        state = result.state;
        events.push(...result.events);
      }
      return { state, events };
    };
    const a = run();
    const b = run();
    expect(a.state).toEqual(b.state);
    expect(a.events).toEqual(b.events);
    expect(a.state.rng).toEqual(createTestState('travel-replay', content).rng);
    expect(a.state.clock).toEqual({ day: 1, minutes: 570 });
  });
});
