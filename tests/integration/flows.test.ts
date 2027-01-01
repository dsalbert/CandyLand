import { describe, expect, it } from 'vitest';
import {
  GameSession,
  channelId,
  interactionId,
  itemId,
  npcId,
  serializeEnvelope,
  type GameState,
} from '@core/index';
import { InMemorySaveStorage } from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  findSeed,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');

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

async function seedSessionAtState(
  session: GameSession,
  storage: InMemorySaveStorage,
  state: GameState,
  slotId: 'slot-1' = 'slot-1',
): Promise<void> {
  storage.setRaw(slotId, serializeEnvelope(makeEnvelope(state, { slotId })));
  await session.load(slotId);
}

describe('headless gameplay integration flows', () => {
  it('new game -> buy stock -> sale -> rejected sale', async () => {
    const seed = findSeed(
      (rolls) => rolls[0]! < 0.65 && rolls[1]! >= 0.85,
      2,
      'street-loop',
    );
    const { session } = createSession();
    const started = session.newGame(seed);
    expect(started.events[0]?.type).toBe('GameStarted');

    const bought = await session.dispatch({
      type: 'BUY_CANDY_STOCK',
      supplierId: interactionId('candy-wholesaler'),
      quantity: 5,
    });
    expect(bought.error).toBeUndefined();
    expect(bought.state.money).toBe(20);
    expect(bought.state.inventory[candy]).toBe(15);
    expect(bought.state.flags.metSupplier).toBe(true);

    const sold = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(sold.error).toBeUndefined();
    expect(sold.events.some((event) => event.type === 'SaleCompleted')).toBe(true);
    expect(sold.state.money).toBe(27);
    expect(sold.state.inventory[candy]).toBe(14);
    expect(sold.state.heat).toBe(2);
    expect(sold.state.npcs[mara]).toEqual({ interactions: 1, relationship: 1 });

    const rejected = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(rejected.error).toBeUndefined();
    expect(rejected.events.some((event) => event.type === 'SaleRejected')).toBe(true);
    expect(rejected.state.money).toBe(27);
    expect(rejected.state.inventory[candy]).toBe(14);
    expect(rejected.state.heat).toBe(3);
    expect(rejected.state.stats.salesCompleted).toBe(1);
    expect(rejected.state.stats.salesRejected).toBe(1);
    expect(rejected.state.npcs[mara]).toEqual({ interactions: 2, relationship: 1 });
    expect(session.getState()).toEqual(rejected.state);
  });

  it('charity reduction and restock recovery loop', async () => {
    const { session } = createSession();
    session.newGame('candyland');

    const bulkSale = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 10,
    });
    expect(bulkSale.error).toBeUndefined();
    expect(bulkSale.state.inventory).toEqual({});
    expect(bulkSale.state.money).toBe(100);
    expect(bulkSale.state.heat).toBe(11);

    const donated = await session.dispatch({
      type: 'DONATE_CHARITY',
      charityId: interactionId('city-charity'),
      amount: 5,
    });
    expect(donated.error).toBeUndefined();
    expect(donated.state.money).toBe(95);
    expect(donated.state.heat).toBe(6);
    expect(donated.state.reputation).toBe(1);
    expect(donated.events.some((event) => event.type === 'CharityDonated')).toBe(true);

    const restocked = await session.dispatch({
      type: 'BUY_CANDY_STOCK',
      supplierId: interactionId('candy-wholesaler'),
      quantity: 5,
    });
    expect(restocked.error).toBeUndefined();
    expect(restocked.state.money).toBe(85);
    expect(restocked.state.inventory[candy]).toBe(5);
    expect(restocked.state.flags.metSupplier).toBe(true);
    expect(restocked.state.clock).toEqual({ day: 1, minutes: 500 });
    expect(restocked.events.some((event) => event.type === 'StockPurchased')).toBe(true);
  });

  it('reaches a police encounter at the heat threshold and resolves it with a successful bribe', async () => {
    const seed = findSeed(
      (rolls) => rolls[0]! < 0.65 && rolls[1]! < 0.45,
      2,
      'bribe-success',
    );
    const content = createTestRegistry();
    const state = mutateState(createTestState(seed, content), (draft) => {
      draft.heat = 99;
      draft.inventory[candy] = 2;
    });
    const { session, storage } = createSession();
    await seedSessionAtState(session, storage, state);

    const sale = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(sale.error).toBeUndefined();
    expect(sale.state.heat).toBe(100);
    expect(sale.state.status).toBe('policeEncounter');
    expect(sale.state.police.encounterId).toBe('encounter-1');
    expect(sale.events.some((event) => event.type === 'PoliceEncounterStarted')).toBe(true);

    const bribe = await session.dispatch({ type: 'OFFER_BRIBE' });
    expect(bribe.error).toBeUndefined();
    expect(bribe.state.status).toBe('playing');
    expect(bribe.state.money).toBe(5);
    expect(bribe.state.heat).toBe(40);
    expect(bribe.state.police.encounterId).toBeUndefined();
    expect(bribe.state.stats.bribesAttempted).toBe(1);
    expect(bribe.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['BribeAccepted', 'MoneyChanged', 'HeatChanged', 'ClockAdvanced']),
    );
  });

  it('resolves a failed bribe to jail and blocks further run actions', async () => {
    const seed = findSeed(
      (rolls) => rolls[0]! < 0.65 && rolls[1]! >= 0.55,
      2,
      'bribe-fail',
    );
    const content = createTestRegistry();
    const state = mutateState(createTestState(seed, content), (draft) => {
      draft.heat = 99;
      draft.inventory[candy] = 2;
    });
    const { session, storage } = createSession();
    await seedSessionAtState(session, storage, state);

    const sale = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(sale.state.status).toBe('policeEncounter');
    const bribe = await session.dispatch({ type: 'OFFER_BRIBE' });
    expect(bribe.error).toBeUndefined();
    expect(bribe.state.status).toBe('jailed');
    expect(bribe.state.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(bribe.state.money).toBe(
      sale.state.money - Math.floor((sale.state.money * 25) / 100),
    );
    expect(bribe.state.heat).toBe(25);
    expect(bribe.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['BribeRejected', 'PlayerArrested', 'JailBooked']),
    );

    const blocked = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(blocked.error).toBeDefined();
    expect(blocked.state).toEqual(bribe.state);
  });

  it('resolves a police encounter by accepting arrest into jail', async () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('candyland', content), (draft) => {
      draft.heat = 99;
      draft.inventory[candy] = 1;
    });
    const { session, storage } = createSession();
    await seedSessionAtState(session, storage, state);

    const sale = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(sale.state.status).toBe('policeEncounter');
    const snapshot = JSON.parse(JSON.stringify(sale.state));
    const arrest = await session.dispatch({ type: 'ACCEPT_ARREST' });
    expect(arrest.error).toBeUndefined();
    expect(arrest.state.status).toBe('jailed');
    expect(arrest.state.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(arrest.state.money).toBe(
      snapshot.money - Math.floor((snapshot.money * 25) / 100),
    );
    expect(arrest.state.heat).toBe(25);
    expect(arrest.state.rng).toEqual(snapshot.rng);
    expect(arrest.state.clock).toEqual(snapshot.clock);
    expect(arrest.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['PlayerArrested', 'JailBooked']),
    );
  });
});
