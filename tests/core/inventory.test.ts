import { describe, expect, it } from 'vitest';
import {
  addInventoryItem,
  canRemoveInventoryItem,
  channelId,
  getInventoryQuantity,
  itemId,
  listInventoryEntries,
  removeInventoryItem,
  unlockChannel,
  type Inventory,
} from '@core/index';
import { createTestRegistry, createTestState, mutateState } from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const consumable = itemId('mint');

describe('inventory operations', () => {
  it('stacks items and reports quantities', () => {
    let inventory: Inventory = {};
    inventory = addInventoryItem(inventory, candy, 3);
    inventory = addInventoryItem(inventory, candy, 2);
    inventory = addInventoryItem(inventory, consumable, 1);
    expect(getInventoryQuantity(inventory, candy)).toBe(5);
    expect(getInventoryQuantity(inventory, consumable)).toBe(1);
    expect(getInventoryQuantity(inventory, itemId('missing'))).toBe(0);
    expect(listInventoryEntries(inventory)).toEqual(
      expect.arrayContaining([
        { itemId: candy, quantity: 5 },
        { itemId: consumable, quantity: 1 },
      ]),
    );
  });

  it('ignores zero additions and removes zero-quantity entries', () => {
    const zero = addInventoryItem({}, candy, 0);
    expect(zero).toEqual({});
    expect(Object.prototype.hasOwnProperty.call(zero, candy)).toBe(false);

    const withZero: Inventory = { [candy]: 0 };
    expect(addInventoryItem(withZero, consumable, 1)).toEqual({ [consumable]: 1 });

    let inventory = addInventoryItem({}, candy, 1);
    inventory = removeInventoryItem(inventory, candy, 1);
    expect(inventory).toEqual({});
    expect(Object.prototype.hasOwnProperty.call(inventory, candy)).toBe(false);
    expect(removeInventoryItem({ [candy]: 2 }, candy, 0)).toEqual({ [candy]: 2 });
  });

  it('rejects oversell, invalid quantities, and insufficient stock', () => {
    const inventory = { [candy]: 2 };
    expect(canRemoveInventoryItem(inventory, candy, 2)).toBe(true);
    expect(canRemoveInventoryItem(inventory, candy, 3)).toBe(false);
    expect(() => removeInventoryItem(inventory, candy, 3)).toThrow(/Insufficient/);
    expect(inventory).toEqual({ [candy]: 2 });
    expect(() => addInventoryItem(inventory, candy, -1)).toThrow();
    expect(() => addInventoryItem(inventory, candy, 1.5)).toThrow();
    expect(() => addInventoryItem(inventory, candy, Number.NaN)).toThrow();
    expect(() => removeInventoryItem(inventory, candy, Number.POSITIVE_INFINITY)).toThrow();
    expect(() => removeInventoryItem(inventory, candy, -1)).toThrow();
  });
});

describe('channel unlocks are separate from inventory stacks', () => {
  it('unlocks a channel without adding inventory items', () => {
    const content = createTestRegistry();
    const emptyInventory = mutateState(createTestState('channels', content), (draft) => {
      draft.inventory = {};
      draft.channels[channelId('street')]!.unlocked = false;
    });
    const unlocked = unlockChannel(emptyInventory, channelId('street'), content);
    expect(unlocked.channels[channelId('street')]!.unlocked).toBe(true);
    expect(unlocked.inventory).toEqual({});
  });

  it('lists only stackable candy item quantities in the initial inventory', () => {
    const content = createTestRegistry();
    const state = createTestState('key-assets', content);
    expect(Object.keys(state.inventory)).toEqual(['sour-strawberry']);
    expect(listInventoryEntries(state.inventory)).toEqual([
      { itemId: itemId('sour-strawberry'), quantity: 10 },
    ]);
  });
});
