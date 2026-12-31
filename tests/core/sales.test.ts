import { describe, expect, it } from 'vitest';
import {
  ContentRegistry,
  calculateTotalProceeds,
  calculateUnitPrice,
  channelId,
  computeSalePreview,
  createSaleOffer,
  itemId,
  nextRandom,
  npcId,
  type SellCandyCommand,
} from '@core/index';
import {
  advance,
  cloneDataset,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');

function sell(quantity: number, overrides: Partial<SellCandyCommand> = {}): SellCandyCommand {
  return {
    type: 'SELL_CANDY',
    candyId: candy,
    channelId: street,
    npcId: mara,
    quantity,
    ...overrides,
  };
}

describe('sale preview and formulas', () => {
  it('computes integer prices, totals, and the default preview', () => {
    const content = createTestRegistry();
    const state = createTestState('preview', content);
    const preview = computeSalePreview(
      state,
      { candyId: candy, channelId: street, npcId: mara, quantity: 3 },
      content,
    );
    expect(preview.unitPrice).toBe(7);
    expect(Number.isInteger(preview.unitPrice)).toBe(true);
    expect(preview.totalProceeds).toBe(21);
    expect(Number.isInteger(preview.totalProceeds)).toBe(true);
    expect(Number(preview.successChance.toFixed(6))).toBe(0.7);
    expect(preview.tagAffinityBonus).toBe(0.05);
    expect(preview.quantityPenalty).toBe(0);
    expect(preview.successRiskAdded).toBe(4);
    expect(preview.rejectedRiskAdded).toBe(2);
    expect(calculateTotalProceeds(preview.unitPrice, 3)).toBe(21);
  });

  it('rounds fractional prices and enforces a minimum price of 1', () => {
    const content = createTestRegistry();
    const state = createTestState('price-rounding', content);
    const district = content.getDistrict(state.player.districtId);
    const channel = content.getChannel(street);
    const npc = content.getNpc(mara);
    const candyDef = content.getCandy(candy);

    expect(
      calculateUnitPrice(
        candyDef,
        { priceMultiplier: 1.1 },
        { priceMultiplier: 1 },
        { preferences: { ...npc.preferences, priceMultiplier: 1 } },
      ),
    ).toBe(8);
    expect(
      calculateUnitPrice(
        candyDef,
        { priceMultiplier: 0.1 },
        { priceMultiplier: 0.1 },
        { preferences: { ...npc.preferences, priceMultiplier: 0.1 } },
      ),
    ).toBe(1);
    expect(Number.isInteger(calculateUnitPrice(candyDef, district, channel, npc))).toBe(true);
  });

  it('applies tag affinity only on matching tags', () => {
    const matching = createTestRegistry();
    const matchingState = createTestState('tags', matching);
    const matchPreview = computeSalePreview(
      matchingState,
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      matching,
    );
    expect(matchPreview.tagAffinityBonus).toBe(0.05);
    expect(Number(matchPreview.successChance.toFixed(6))).toBe(0.7);

    const dataset = cloneDataset();
    dataset.npcs[0]!.preferences.candyTags = ['spicy'];
    const nonMatching = new ContentRegistry(dataset);
    const nonMatchingPreview = computeSalePreview(
      createTestState('tags', nonMatching),
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      nonMatching,
    );
    expect(nonMatchingPreview.tagAffinityBonus).toBe(0);
    expect(Number(nonMatchingPreview.successChance.toFixed(6))).toBe(0.65);
  });

  it('adds skill bonuses, applies heat penalty, and clamps success chance', () => {
    const dataset = cloneDataset();
    dataset.skills.push({
      id: 'haggling' as never,
      name: 'Haggling',
      maxRank: 5,
      saleSuccessBonusPerRank: 0.02,
    });
    const content = new ContentRegistry(dataset);
    const base = createTestState('skills', content);
    const skilled = mutateState(base, (draft) => {
      draft.player.skills['haggling' as never] = 2;
    });
    const skilledPreview = computeSalePreview(
      skilled,
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(skilledPreview.skillBonus).toBeCloseTo(0.04, 10);
    expect(Number(skilledPreview.successChance.toFixed(6))).toBe(0.74);

    const hot = mutateState(base, (draft) => {
      draft.heat = 50;
    });
    const hotPreview = computeSalePreview(
      hot,
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(hotPreview.heatPenalty).toBeCloseTo(0.1, 10);
    expect(Number(hotPreview.successChance.toFixed(6))).toBe(0.6);

    const highDataset = cloneDataset();
    highDataset.balance.baseSaleSuccess = 0.9;
    highDataset.balance.tagAffinityBonus = 0.5;
    const highContent = new ContentRegistry(highDataset);
    const highPreview = computeSalePreview(
      createTestState('high', highContent),
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      highContent,
    );
    expect(highPreview.successChance).toBe(0.95);

    const lowDataset = cloneDataset();
    lowDataset.balance.heatPenaltyPerHeatPoint = 0.01;
    const lowContent = new ContentRegistry(lowDataset);
    const lowState = mutateState(createTestState('low', lowContent), (draft) => {
      draft.heat = 80;
    });
    const lowPreview = computeSalePreview(
      lowState,
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      lowContent,
    );
    expect(lowPreview.successChance).toBe(0.1);
  });

  it('reports the zero-stock offer as non-confirmable without changing state', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('zero-stock-offer', content), (draft) => {
      draft.inventory = {};
    });
    const snapshot = JSON.parse(JSON.stringify(state));
    const offer = createSaleOffer(
      state,
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(offer.outOfStock).toBe(true);
    expect(offer.confirmAvailable).toBe(false);
    expect(offer.ownedQuantity).toBe(0);
    expect(offer.preview?.unitPrice).toBe(7);
    expect(offer.error).toMatch(/stock/i);
    expect(state).toEqual(snapshot);
  });
});

describe('SELL_CANDY validation', () => {
  it('rejects malformed quantities, oversell, zero stock, and unknown IDs without changes', () => {
    const content = createTestRegistry();
    const state = createTestState('sale-validation', content);
    const snapshot = JSON.parse(JSON.stringify(state));

    const malformed = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 11];
    for (const quantity of malformed) {
      const result = advance(state, sell(quantity), content);
      expect(result.error, String(quantity)).toBeDefined();
      expect(result.state).toEqual(snapshot);
      expect(result.state.rng).toEqual(snapshot.rng);
      expect(result.state.npcs[mara]).toEqual({ relationship: 0, interactions: 0 });
      expect(result.state.flags.firstSaleCompleted).toBe(false);
      expect(result.state.stats).toEqual(snapshot.stats);
      expect(result.events).toEqual([]);
    }

    const unknown = [
      sell(1, { candyId: itemId('ghost-candy') }),
      sell(1, { channelId: channelId('ghost-channel') }),
      sell(1, { npcId: npcId('ghost-npc') }),
    ];
    for (const command of unknown) {
      const result = advance(state, command, content);
      expect(result.error).toBeDefined();
      expect(result.state).toEqual(snapshot);
      expect(result.events).toEqual([]);
    }

    const zeroStockState = mutateState(state, (draft) => {
      draft.inventory = {};
    });
    const zeroResult = advance(zeroStockState, sell(1), content);
    expect(zeroResult.error).toBeDefined();
    expect(zeroResult.error?.message).toMatch(/out of stock/i);
    expect(zeroResult.state).toEqual(zeroStockState);
  });
});

describe('SELL_CANDY resolution', () => {
  it('completes a successful one-candy sale with seed candyland', () => {
    const content = createTestRegistry();
    const state = createTestState('candyland', content);
    const result = advance(state, sell(1), content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.inventory[candy]).toBe(9);
    expect(next.money).toBe(37);
    expect(next.heat).toBe(2);
    expect(next.clock).toEqual({ day: 1, minutes: 490 });
    expect(next.npcs[mara]).toEqual({ interactions: 1, relationship: 1 });
    expect(next.stats.salesCompleted).toBe(1);
    expect(next.stats.totalEarned).toBe(7);
    expect(next.channels[street]).toEqual({ unlocked: true, salesCompleted: 1 });
    expect(next.flags.firstSaleCompleted).toBe(true);
    expect(next.rng).toEqual(oneDrawFrom(state.rng));
    expect(result.events.some((event) => event.type === 'SaleCompleted')).toBe(true);
    expect(result.events).toContainEqual(
      expect.objectContaining({
        type: 'SaleCompleted',
        quantity: 1,
        unitPrice: 7,
        totalProceeds: 7,
        riskAdded: 2,
      }),
    );
    expect(result.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['SaleCompleted', 'InventoryChanged', 'MoneyChanged', 'HeatChanged', 'ClockAdvanced']),
    );
  });

  it('resolves a bulk sale all-or-nothing with exactly one RNG draw', () => {
    const content = createTestRegistry();
    const state = createTestState('candyland', content);
    const result = advance(state, sell(10), content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.inventory).toEqual({});
    expect(Object.prototype.hasOwnProperty.call(next.inventory, candy)).toBe(false);
    expect(next.money).toBe(100);
    expect(next.heat).toBe(11);
    expect(next.clock).toEqual({ day: 1, minutes: 490 });
    expect(next.stats.salesCompleted).toBe(1);
    expect(next.npcs[mara]).toEqual({ interactions: 1, relationship: 1 });
    expect(next.rng).toEqual(oneDrawFrom(state.rng));
    expect(result.events).toContainEqual(
      expect.objectContaining({
        type: 'SaleCompleted',
        quantity: 10,
        totalProceeds: 70,
        riskAdded: 11,
      }),
    );
  });

  it('resolves a rejected sale with seed lucky', () => {
    const content = createTestRegistry();
    const state = createTestState('lucky', content);
    const result = advance(state, sell(1), content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.inventory[candy]).toBe(10);
    expect(next.money).toBe(30);
    expect(next.heat).toBe(1);
    expect(next.clock).toEqual({ day: 1, minutes: 490 });
    expect(next.npcs[mara]).toEqual({ interactions: 1, relationship: 0 });
    expect(next.stats.salesRejected).toBe(1);
    expect(next.stats.salesCompleted).toBe(0);
    expect(next.stats.totalEarned).toBe(0);
    expect(next.channels[street]!.salesCompleted).toBe(0);
    expect(next.flags.firstSaleCompleted).toBe(false);
    expect(next.rng).toEqual(oneDrawFrom(state.rng));
    expect(result.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['SaleRejected', 'NotificationRaised', 'HeatChanged', 'ClockAdvanced']),
    );
  });

  it('triggers a police encounter when success or rejection reaches the heat threshold', () => {
    const content = createTestRegistry();
    const rejectedState = mutateState(createTestState('lucky', content), (draft) => {
      draft.heat = 99;
      draft.inventory[candy] = 1;
    });
    const rejected = advance(rejectedState, sell(1), content);
    expect(rejected.error).toBeUndefined();
    expect(rejected.state.heat).toBe(100);
    expect(rejected.state.status).toBe('policeEncounter');
    expect(rejected.state.police.encounterId).toBe('encounter-1');
    expect(rejected.state.inventory[candy]).toBe(1);
    expect(rejected.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['SaleRejected', 'PoliceEncounterStarted']),
    );

    const successState = mutateState(createTestState('candyland', content), (draft) => {
      draft.heat = 99;
      draft.inventory[candy] = 1;
    });
    const success = advance(successState, sell(1), content);
    expect(success.state.heat).toBe(100);
    expect(success.state.status).toBe('policeEncounter');
    expect(success.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['SaleCompleted', 'PoliceEncounterStarted']),
    );
  });

  it('clamps NPC relationship at 100 on repeated successful sales', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('candyland', content), (draft) => {
      draft.npcs[mara] = { relationship: 100, interactions: 4 };
      draft.inventory[candy] = 5;
    });
    const result = advance(state, sell(1), content);
    expect(result.error).toBeUndefined();
    expect(result.state.npcs[mara]).toEqual({ relationship: 100, interactions: 5 });
  });
});

function oneDrawFrom(rng: { s: number }): { s: number } {
  const copy = { s: rng.s };
  nextRandom(copy);
  return copy;
}
