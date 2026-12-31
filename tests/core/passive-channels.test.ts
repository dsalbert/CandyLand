import { describe, expect, it } from 'vitest';
import {
  ContentRegistry,
  applyDailyUpkeep,
  channelId,
  computePassiveSalePreview,
  getActionTimeCostMinutes,
  getInventoryCapacity,
  getMaxPossibleInventoryCapacity,
  interactionId,
  itemId,
  nextRandom,
  npcId,
  skillId,
  validateGameState,
  type GameState,
  type RunPassiveSaleCommand,
  type UnlockChannelCommand,
} from '@core/index';
import {
  advance,
  cloneDataset,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const saltedCaramel = itemId('salted-caramel');
const street = channelId('street');
const internet = channelId('internet');
const home = channelId('home');
const car = channelId('car');
const smoothTalker = skillId('smooth-talker');

function unlock(channel = internet): UnlockChannelCommand {
  return { type: 'UNLOCK_CHANNEL', channelId: channel };
}

function order(
  channel = internet,
  quantity = 1,
  candyId = candy,
): RunPassiveSaleCommand {
  return {
    type: 'RUN_PASSIVE_SALE',
    channelId: channel,
    candyId,
    quantity,
  };
}

function rngAfterOneRoll(state: GameState): { s: number } {
  const rng = { s: state.rng.s };
  nextRandom(rng);
  return rng;
}

describe('channel capacity and passive previews', () => {
  it('computes capacity from unlocked channel bonuses and a maximum from all content', () => {
    const content = createTestRegistry();
    const base = createTestState('capacity', content);
    expect(getInventoryCapacity(base, content)).toBe(30);
    expect(getMaxPossibleInventoryCapacity(content)).toBe(60);
    const homeUnlocked = mutateState(base, (draft) => {
      draft.channels[home]!.unlocked = true;
    });
    expect(getInventoryCapacity(homeUnlocked, content)).toBe(40);
    const allUnlocked = mutateState(homeUnlocked, (draft) => {
      draft.channels[car]!.unlocked = true;
    });
    expect(getInventoryCapacity(allUnlocked, content)).toBe(60);
  });

  it('computes no-NPC passive previews with price, skill, heat, quantity, and risk rules', () => {
    const content = createTestRegistry();
    const state = createTestState('passive-preview', content);
    const base = computePassiveSalePreview(
      state,
      { candyId: candy, channelId: internet, quantity: 1 },
      content,
    );
    expect(base).toMatchObject({
      unitPrice: 6,
      totalProceeds: 6,
      skillBonus: 0,
      heatPenalty: 0,
      quantityPenalty: 0,
      perUnitRisk: 0.5,
      successRiskAdded: 2,
      rejectedRiskAdded: 1,
    });
    expect(Number(base.successChance.toFixed(6))).toBe(0.75);
    expect(Number.isInteger(base.unitPrice)).toBe(true);
    expect(Number.isInteger(base.totalProceeds)).toBe(true);

    const bulk = computePassiveSalePreview(
      state,
      { candyId: candy, channelId: internet, quantity: 3 },
      content,
    );
    expect(bulk.totalProceeds).toBe(18);
    expect(bulk.successRiskAdded).toBe(3);
    expect(bulk.rejectedRiskAdded).toBe(1);

    const skilledHot = mutateState(state, (draft) => {
      draft.heat = 50;
      draft.player.skills[smoothTalker] = 1;
    });
    const adjusted = computePassiveSalePreview(
      skilledHot,
      { candyId: candy, channelId: internet, quantity: 1 },
      content,
    );
    expect(adjusted.skillBonus).toBeCloseTo(0.03, 10);
    expect(adjusted.heatPenalty).toBeCloseTo(0.1, 10);
    expect(Number(adjusted.successChance.toFixed(6))).toBe(0.68);

    const homePreview = computePassiveSalePreview(
      state,
      { candyId: saltedCaramel, channelId: home, quantity: 1 },
      content,
    );
    expect(homePreview.unitPrice).toBe(9);
    expect(Number(homePreview.successChance.toFixed(6))).toBe(0.7);

    const carPreview = computePassiveSalePreview(
      state,
      { candyId: candy, channelId: car, quantity: 1 },
      content,
    );
    expect(carPreview.unitPrice).toBe(8);
    expect(Number(carPreview.successChance.toFixed(6))).toBe(0.65);

    const clampedDataset = cloneDataset();
    clampedDataset.balance.baseSaleSuccess = 0.95;
    clampedDataset.balance.heatPenaltyPerHeatPoint = 0.02;
    const clampedContent = new ContentRegistry(clampedDataset);
    const maxState = mutateState(createTestState('clamp-high', clampedContent), (draft) => {
      draft.heat = 0;
    });
    expect(
      computePassiveSalePreview(
        maxState,
        { candyId: candy, channelId: internet, quantity: 1 },
        clampedContent,
      ).successChance,
    ).toBe(0.95);
    const minState = mutateState(maxState, (draft) => {
      draft.heat = 100;
    });
    expect(
      computePassiveSalePreview(
        minState,
        { candyId: candy, channelId: internet, quantity: 1 },
        clampedContent,
      ).successChance,
    ).toBe(0.1);

    expect(() =>
      computePassiveSalePreview(
        state,
        { candyId: candy, channelId: internet, quantity: 0 },
        content,
      ),
    ).toThrow();
    expect(() =>
      computePassiveSalePreview(
        state,
        { candyId: candy, channelId: internet, quantity: 1.5 },
        content,
      ),
    ).toThrow();
  });

  it('exposes passive order time cost', () => {
    const content = createTestRegistry();
    expect(getActionTimeCostMinutes('RUN_PASSIVE_SALE', content.balance)).toBe(20);
  });
});

describe('UNLOCK_CHANNEL command', () => {
  it('unlocks a channel, deducts money, and consumes no clock or RNG', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('unlock-internet', content), (draft) => {
      draft.money = 100;
    });
    const result = advance(state, unlock(internet), content);
    expect(result.error).toBeUndefined();
    expect(result.state.money).toBe(20);
    expect(result.state.channels[internet]).toEqual({
      unlocked: true,
      salesCompleted: 0,
    });
    expect(result.state.clock).toEqual(state.clock);
    expect(result.state.rng).toEqual(state.rng);
    expect(result.events).toEqual([
      { type: 'ChannelUnlocked', channelId: internet },
      { type: 'MoneyChanged', money: 20, delta: -80 },
    ]);
  });

  it('rejects unmet, duplicate, unknown, and non-playing unlocks without changes', () => {
    const content = createTestRegistry();
    const base = createTestState('unlock-invalid', content);
    const snapshot = JSON.parse(JSON.stringify(base)) as GameState;

    const poor = advance(base, unlock(internet), content);
    expect(poor.error?.code).toBe('REQUIREMENTS_NOT_MET');
    expect(poor.state).toEqual(snapshot);
    expect(poor.events).toEqual([]);

    const already = advance(base, unlock(street), content);
    expect(already.error?.code).toBe('CHANNEL_ALREADY_UNLOCKED');
    expect(already.state).toEqual(snapshot);

    const unknown = advance(
      base,
      { type: 'UNLOCK_CHANNEL', channelId: channelId('ghost') },
      content,
    );
    expect(unknown.error?.code).toBe('UNKNOWN_CHANNEL');
    expect(unknown.state).toEqual(snapshot);

    const encounter = mutateState(base, (draft) => {
      draft.money = 500;
      draft.status = 'policeEncounter';
      draft.police.encounterId = 'encounter-1';
    });
    const blocked = advance(encounter, unlock(internet), content);
    expect(blocked.error?.code).toBe('INVALID_STATUS');
    expect(blocked.state).toEqual(encounter);
  });

  it('aggregates and consumes item/money costs while checking skill requirements', () => {
    const dataset = cloneDataset();
    const homeChannel = dataset.channels.find((channel) => channel.id === 'home')!;
    homeChannel.unlockRequirements = [
      { type: 'money', amount: 20 },
      { type: 'item', itemId: candy, quantity: 5 },
      { type: 'item', itemId: candy, quantity: 2 },
      { type: 'skill', skillId: smoothTalker, rank: 2 },
    ];
    const content = new ContentRegistry(dataset);
    const base = mutateState(createTestState('unlock-composite', content), (draft) => {
      draft.money = 100;
      draft.inventory[candy] = 10;
    });

    const missingSkill = advance(base, unlock(home), content);
    expect(missingSkill.error?.code).toBe('REQUIREMENTS_NOT_MET');
    expect(missingSkill.error?.message).toMatch(/Smooth Talker rank 2/);
    expect(missingSkill.state).toEqual(base);

    const lowStock = mutateState(base, (draft) => {
      draft.player.skills[smoothTalker] = 2;
      draft.inventory[candy] = 6;
    });
    const missingItem = advance(lowStock, unlock(home), content);
    expect(missingItem.error?.code).toBe('REQUIREMENTS_NOT_MET');
    expect(missingItem.error?.message).toMatch(/7 Sour Strawberry/);
    expect(missingItem.state).toEqual(lowStock);

    const ready = mutateState(lowStock, (draft) => {
      draft.inventory[candy] = 10;
    });
    const unlocked = advance(ready, unlock(home), content);
    expect(unlocked.error).toBeUndefined();
    expect(unlocked.state.money).toBe(80);
    expect(unlocked.state.inventory[candy]).toBe(3);
    expect(unlocked.state.channels[home]!.unlocked).toBe(true);
    expect(unlocked.state.player.skills[smoothTalker]).toBe(2);
    expect(unlocked.events).toEqual([
      { type: 'ChannelUnlocked', channelId: home },
      { type: 'MoneyChanged', money: 80, delta: -20 },
      {
        type: 'InventoryChanged',
        itemId: candy,
        quantity: 3,
        delta: -7,
      },
    ]);
  });
});

describe('RUN_PASSIVE_SALE command', () => {
  it('resolves a successful passive order with deterministic channel math', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('candyland', content), (draft) => {
      draft.money = 100;
      draft.channels[internet]!.unlocked = true;
      draft.channels[internet]!.salesCompleted = 2;
    });
    const result = advance(state, order(internet, 1), content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.money).toBe(106);
    expect(next.inventory[candy]).toBe(9);
    expect(next.heat).toBe(2);
    expect(next.clock).toEqual({ day: 1, minutes: 500 });
    expect(next.player).toMatchObject({ level: 1, xp: 20, skillPoints: 0 });
    expect(next.stats).toMatchObject({
      salesCompleted: 1,
      salesRejected: 0,
      totalEarned: 6,
    });
    expect(next.flags.firstSaleCompleted).toBe(true);
    expect(next.channels[internet]).toEqual({ unlocked: true, salesCompleted: 3 });
    expect(next.channels[street]).toEqual({ unlocked: true, salesCompleted: 0 });
    expect(next.rng).toEqual(rngAfterOneRoll(state));
    expect(result.events).toEqual([
      {
        type: 'PassiveSaleCompleted',
        channelId: internet,
        candyId: candy,
        quantity: 1,
        unitPrice: 6,
        totalProceeds: 6,
        riskAdded: 2,
        heat: 2,
      },
      { type: 'InventoryChanged', itemId: candy, quantity: 9, delta: -1 },
      { type: 'MoneyChanged', money: 106, delta: 6 },
      { type: 'HeatChanged', heat: 2, delta: 2, label: 'Low' },
      { type: 'XpGained', amount: 20, xp: 20, level: 1 },
      { type: 'ClockAdvanced', minutes: 20, clock: { day: 1, minutes: 500 } },
    ]);
  });

  it('resolves a rejected passive order without stock, money, or XP changes', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('lucky', content), (draft) => {
      draft.money = 100;
      draft.channels[internet]!.unlocked = true;
    });
    const result = advance(state, order(internet, 1), content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.money).toBe(100);
    expect(next.inventory[candy]).toBe(10);
    expect(next.heat).toBe(1);
    expect(next.clock).toEqual({ day: 1, minutes: 500 });
    expect(next.player).toMatchObject({ level: 1, xp: 0, skillPoints: 0 });
    expect(next.stats).toMatchObject({ salesCompleted: 0, salesRejected: 1 });
    expect(next.channels[internet]).toEqual({ unlocked: true, salesCompleted: 0 });
    expect(next.flags.firstSaleCompleted).toBe(false);
    expect(next.rng).toEqual(rngAfterOneRoll(state));
    expect(result.events.map((event) => event.type)).toEqual([
      'PassiveSaleRejected',
      'NotificationRaised',
      'HeatChanged',
      'ClockAdvanced',
    ]);
    expect(result.events[0]).toMatchObject({
      type: 'PassiveSaleRejected',
      channelId: internet,
      riskAdded: 1,
      heat: 1,
    });
    expect(result.events[1]).toMatchObject({
      type: 'NotificationRaised',
      code: 'PASSIVE_SALE_REJECTED',
    });
  });

  it('uses one RNG draw for bulk quantities and awards flat XP', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('candyland', content), (draft) => {
      draft.channels[internet]!.unlocked = true;
    });
    const result = advance(state, order(internet, 3), content);
    expect(result.error).toBeUndefined();
    expect(result.state.inventory[candy]).toBe(7);
    expect(result.state.money).toBe(48);
    expect(result.state.heat).toBe(3);
    expect(result.state.player.xp).toBe(20);
    expect(result.state.rng).toEqual(rngAfterOneRoll(state));
    expect(
      result.events.filter((event) => event.type === 'PassiveSaleCompleted'),
    ).toHaveLength(1);
  });

  it('levels up and emits LevelUp with a reward', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('candyland', content), (draft) => {
      draft.channels[internet]!.unlocked = true;
      draft.player.xp = 90;
    });
    const result = advance(state, order(internet, 1), content);
    expect(result.error).toBeUndefined();
    expect(result.state.player).toMatchObject({
      level: 2,
      xp: 10,
      skillPoints: 1,
    });
    expect(result.events).toContainEqual({
      type: 'LevelUp',
      level: 2,
      skillPoints: 1,
    });
  });

  it('triggers a police encounter when passive risk reaches the threshold', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('candyland', content), (draft) => {
      draft.channels[internet]!.unlocked = true;
      draft.heat = 99;
    });
    const result = advance(state, order(internet, 1), content);
    expect(result.error).toBeUndefined();
    expect(result.state.heat).toBe(100);
    expect(result.state.status).toBe('policeEncounter');
    expect(result.state.police.encounterId).toBe('encounter-1');
    expect(result.events).toContainEqual({
      type: 'PoliceEncounterStarted',
      encounterId: 'encounter-1',
      heat: 100,
    });
  });

  it('rejects invalid passive orders without state, clock, or RNG changes', () => {
    const content = createTestRegistry();
    const base = createTestState('passive-invalid', content);
    const snapshot = JSON.parse(JSON.stringify(base)) as GameState;

    const locked = advance(base, order(internet, 1), content);
    expect(locked.error?.code).toBe('CHANNEL_LOCKED');
    expect(locked.state).toEqual(snapshot);

    const active = advance(base, order(street, 1), content);
    expect(active.error?.code).toBe('CHANNEL_NOT_PASSIVE');
    expect(active.state).toEqual(snapshot);

    const unknownChannel = advance(
      base,
      order(channelId('ghost'), 1),
      content,
    );
    expect(unknownChannel.error?.code).toBe('UNKNOWN_CONTENT');
    expect(unknownChannel.state).toEqual(snapshot);

    const unknownCandy = advance(
      base,
      order(internet, 1, itemId('ghost-candy')),
      content,
    );
    expect(unknownCandy.error?.code).toBe('UNKNOWN_CONTENT');
    expect(unknownCandy.state).toEqual(snapshot);

    const unlockedBase = mutateState(base, (draft) => {
      draft.channels[internet]!.unlocked = true;
    });
    const unlockedSnapshot = JSON.parse(JSON.stringify(unlockedBase)) as GameState;
    for (const quantity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = advance(unlockedBase, order(internet, quantity), content);
      expect(result.error?.code, String(quantity)).toBe('INVALID_QUANTITY');
      expect(result.state).toEqual(unlockedSnapshot);
      expect(result.events).toEqual([]);
    }
    const oversell = advance(unlockedBase, order(internet, 11), content);
    expect(oversell.error?.code).toBe('INSUFFICIENT_STOCK');
    expect(oversell.state).toEqual(unlockedSnapshot);

    const empty = mutateState(unlockedBase, (draft) => {
      draft.inventory = {};
    });
    const outOfStock = advance(empty, order(internet, 1), content);
    expect(outOfStock.error?.code).toBe('OUT_OF_STOCK');
    expect(outOfStock.state).toEqual(empty);

    const encounter = mutateState(unlockedBase, (draft) => {
      draft.status = 'policeEncounter';
      draft.police.encounterId = 'encounter-1';
    });
    const blocked = advance(encounter, order(internet, 1), content);
    expect(blocked.error?.code).toBe('INVALID_STATUS');
    expect(blocked.state).toEqual(encounter);
  });
});

describe('daily upkeep and capacity enforcement', () => {
  it('charges upkeep on day rollover and appends events after ClockAdvanced', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('upkeep-paid', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
      draft.money = 50;
      draft.channels[home]!.unlocked = true;
    });
    const result = advance(state, { type: 'REST_OR_ADVANCE_TIME' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 2, minutes: 55 });
    expect(result.state.money).toBe(40);
    expect(result.state.rng).toEqual(state.rng);
    expect(result.events).toEqual([
      {
        type: 'ClockAdvanced',
        minutes: 60,
        clock: { day: 2, minutes: 55 },
      },
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 40 },
      { type: 'MoneyChanged', money: 40, delta: -10 },
    ]);
  });

  it('locks channels in content order when upkeep cannot be paid', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('upkeep-lock', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
      draft.money = 12;
      draft.channels[home]!.unlocked = true;
      draft.channels[car]!.unlocked = true;
    });
    const result = advance(state, { type: 'REST_OR_ADVANCE_TIME' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.money).toBe(2);
    expect(result.state.channels[home]!.unlocked).toBe(true);
    expect(result.state.channels[car]!.unlocked).toBe(false);
    expect(result.events).toEqual([
      {
        type: 'ClockAdvanced',
        minutes: 60,
        clock: { day: 2, minutes: 55 },
      },
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 2 },
      { type: 'ChannelLocked', channelId: car, reason: 'Unpaid upkeep.' },
      { type: 'MoneyChanged', money: 2, delta: -10 },
    ]);
  });

  it('locks an unaffordable channel without changing money', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('upkeep-poor', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
      draft.money = 5;
      draft.channels[home]!.unlocked = true;
    });
    const result = advance(state, { type: 'REST_OR_ADVANCE_TIME' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.money).toBe(5);
    expect(result.state.channels[home]!.unlocked).toBe(false);
    expect(result.events).toEqual([
      {
        type: 'ClockAdvanced',
        minutes: 60,
        clock: { day: 2, minutes: 55 },
      },
      { type: 'ChannelLocked', channelId: home, reason: 'Unpaid upkeep.' },
    ]);
  });

  it('does not charge upkeep when day rollover ends in an encounter or arrest', () => {
    const content = createTestRegistry();
    const encounterState = mutateState(createTestState('candyland', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
      draft.money = 100;
      draft.heat = 99;
      draft.channels[home]!.unlocked = true;
    });
    const encounter = advance(
      encounterState,
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: npcId('mara'),
        quantity: 1,
      },
      content,
    );
    expect(encounter.error).toBeUndefined();
    expect(encounter.state.status).toBe('policeEncounter');
    expect(encounter.state.clock.day).toBe(2);
    expect(encounter.state.money).toBe(107);
    expect(encounter.events.map((event) => event.type)).not.toContain('UpkeepCharged');

    const arrestState = mutateState(createTestState('lucky', content), (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
      draft.money = 100;
      draft.channels[home]!.unlocked = true;
      draft.status = 'policeEncounter';
      draft.police.encounterId = 'encounter-1';
      draft.police.nextEncounterSeq = 2;
    });
    const arrest = advance(arrestState, { type: 'OFFER_BRIBE' }, content);
    expect(arrest.error).toBeUndefined();
    expect(arrest.state.status).toBe('jailed');
    expect(arrest.state.clock).toEqual({ day: 2, minutes: 3 });
    expect(arrest.state.money).toBe(75);
    expect(arrest.state.inventory[candy]).toBe(5);
    expect(arrest.state.heat).toBe(0);
    expect(arrest.events.map((event) => event.type)).not.toContain('UpkeepCharged');
  });

  it('applies multiple elapsed days when the clock jumps', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('multi-day', content), (draft) => {
      draft.clock = { day: 5, minutes: 60 };
      draft.money = 25;
      draft.channels[home]!.unlocked = true;
    });
    const events = applyDailyUpkeep(state, 1, content);
    expect(state.money).toBe(5);
    expect(events).toEqual([
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 15 },
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 5 },
      { type: 'ChannelLocked', channelId: home, reason: 'Unpaid upkeep.' },
      { type: 'MoneyChanged', money: 5, delta: -20 },
    ]);
    expect(applyDailyUpkeep(state, 5, content)).toEqual([]);
  });

  it('accepts saved inventory up to total possible capacity and rejects beyond it', () => {
    const content = createTestRegistry();
    const base = createTestState('load-capacity', content);
    const within = mutateState(base, (draft) => {
      draft.inventory[candy] = 60;
    });
    expect(validateGameState(within, content)).toEqual([]);
    const beyond = mutateState(base, (draft) => {
      draft.inventory[candy] = 61;
    });
    expect(validateGameState(beyond, content).join(' ')).toMatch(/exceeds maximum inventory capacity 60/);
  });

  it('uses unlocked capacity for restocking and keeps max capacity valid on load', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('capacity-restock', content), (draft) => {
      draft.money = 1000;
      draft.inventory[candy] = 25;
    });
    const blocked = advance(
      base,
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 10,
      },
      content,
    );
    expect(blocked.error?.code).toBe('EXCEEDS_STOCK_CAP');
    expect(blocked.error?.message).toMatch(/30/);

    const unlocked = mutateState(base, (draft) => {
      draft.channels[home]!.unlocked = true;
    });
    const allowed = advance(
      unlocked,
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 10,
      },
      content,
    );
    expect(allowed.error).toBeUndefined();
    expect(allowed.state.inventory[candy]).toBe(35);
    expect(allowed.state.money).toBe(980);

    const tooHigh = mutateState(unlocked, (draft) => {
      draft.inventory[candy] = 55;
    });
    const overflow = advance(
      tooHigh,
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 10,
      },
      content,
    );
    expect(overflow.error?.code).toBe('EXCEEDS_STOCK_CAP');
    expect(overflow.error?.message).toMatch(/40/);
  });
});
