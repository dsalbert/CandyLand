import { describe, expect, it } from 'vitest';
import {
  interactionId,
  itemId,
  type BuyCandyStockCommand,
} from '@core/index';
import {
  advance,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const supplierId = interactionId('candy-wholesaler');
const candy = itemId('sour-strawberry');

function buy(quantity: number): BuyCandyStockCommand {
  return { type: 'BUY_CANDY_STOCK', supplierId, quantity };
}

describe('BUY_CANDY_STOCK', () => {
  it('buys stock with sufficient funds and sets metSupplier', () => {
    const content = createTestRegistry();
    const state = createTestState('restock', content);
    const result = advance(state, buy(5), content);
    expect(result.error).toBeUndefined();
    expect(result.state.money).toBe(20);
    expect(result.state.inventory[candy]).toBe(15);
    expect(result.state.flags.metSupplier).toBe(true);
    expect(result.state.clock).toEqual({ day: 1, minutes: 485 });
    expect(result.state.rng).toEqual(state.rng);
    expect(result.state.heat).toBe(0);
    expect(result.events.map((event) => event.type)).toEqual([
      'StockPurchased',
      'InventoryChanged',
      'MoneyChanged',
      'ClockAdvanced',
    ]);
    expect(result.events).toContainEqual({
      type: 'StockPurchased',
      supplierId,
      candyId: candy,
      quantity: 5,
      unitCost: 2,
      totalCost: 10,
    });
  });

  it('rejects purchases with insufficient funds without state, time, rng, or flag changes', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('poor', content), (draft) => {
      draft.money = 3;
    });
    const result = advance(state, buy(2), content);
    expect(result.error).toBeDefined();
    expect(result.error?.message).toMatch(/available|costs/i);
    expect(result.state).toEqual(state);
    expect(result.state.flags.metSupplier).toBe(false);
    expect(result.events).toEqual([]);
  });

  it('rejects purchases above maxInventoryPerItem', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('cap', content), (draft) => {
      draft.inventory[candy] = 28;
    });
    const result = advance(state, buy(3), content);
    expect(result.error).toBeDefined();
    expect(result.error?.message).toMatch(/30/);
    expect(result.state).toEqual(state);
  });

  it('rejects invalid quantities and supplier stock limits', () => {
    const content = createTestRegistry();
    const state = createTestState('invalid-restock', content);
    for (const quantity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = advance(state, buy(quantity), content);
      expect(result.error, String(quantity)).toBeDefined();
      expect(result.state).toEqual(state);
      expect(result.events).toEqual([]);
    }
    const aboveMaxStock = advance(
      mutateState(state, (draft) => {
        draft.money = 1000;
        draft.inventory = {};
      }),
      buy(31),
      content,
    );
    expect(aboveMaxStock.error).toBeDefined();
    expect(aboveMaxStock.error?.message).toMatch(/30/);
    expect(aboveMaxStock.state.rng).toEqual(state.rng);
  });

  it('rejects unknown suppliers without changing state', () => {
    const content = createTestRegistry();
    const state = createTestState('unknown-supplier', content);
    const result = advance(
      state,
      { type: 'BUY_CANDY_STOCK', supplierId: interactionId('ghost'), quantity: 1 },
      content,
    );
    expect(result.error).toBeDefined();
    expect(result.error?.message).toMatch(/ghost/);
    expect(result.state).toEqual(state);
  });

  it('allows valid purchase at exactly max stock and cap boundaries without consuming rng', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('boundary', content), (draft) => {
      draft.money = 60;
      draft.inventory = {};
    });
    const result = advance(state, buy(30), content);
    expect(result.error).toBeUndefined();
    expect(result.state.money).toBe(0);
    expect(result.state.inventory[candy]).toBe(30);
    expect(result.state.rng).toEqual(state.rng);
  });
});
