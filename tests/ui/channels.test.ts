import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ContentRegistry, channelId, itemId, skillId } from '@core/index';
import {
  describeChannelDetails,
  describeChannelRequirements,
  selectChannelOrderView,
  selectChannelsView,
  selectInitialChannelIndex,
} from '@ui/index';
import {
  cloneDataset,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const street = channelId('street');
const internet = channelId('internet');
const home = channelId('home');
const car = channelId('car');
const candy = itemId('sour-strawberry');
const caramel = itemId('salted-caramel');
const smoothTalker = skillId('smooth-talker');

describe('channel selectors', () => {
  it('renders deterministic channel rows with badges, requirements, and capacity', () => {
    const content = createTestRegistry();
    const state = createTestState('channels-view', content);
    const view = selectChannelsView(state, content);
    expect(view).toMatchObject({
      money: 30,
      inventoryCapacity: 30,
      passiveSaleTimeCostMinutes: 20,
    });
    expect(view.channels.map((row) => row.id)).toEqual([
      'street',
      'internet',
      'home',
      'car',
    ]);
    expect(view.channels[0]).toMatchObject({
      id: street,
      mode: 'active',
      unlocked: true,
      active: true,
      locked: false,
      badge: 'ACTIVE',
      canUnlock: false,
      requirementText: 'None',
    });
    expect(view.channels[1]).toMatchObject({
      id: internet,
      mode: 'passive',
      unlocked: false,
      active: false,
      locked: true,
      badge: 'LOCKED',
      canUnlock: false,
      unlockBlockedReason: 'Requires $80 (have $30).',
      requirementText: '$80',
    });
    expect(view.channels[2]).toMatchObject({
      id: home,
      upkeepCostPerDay: 10,
      capacityBonus: 10,
      canUnlock: false,
    });
    expect(view.channels[3]).toMatchObject({
      id: car,
      upkeepCostPerDay: 5,
      capacityBonus: 20,
    });
    expect(selectInitialChannelIndex(view)).toBe(0);

    const rich = selectChannelsView(
      mutateState(state, (draft) => {
        draft.money = 130;
      }),
      content,
    );
    expect(rich.channels[1]).toMatchObject({ canUnlock: true });
    expect(rich.channels[1]?.unlockBlockedReason).toBeUndefined();
    expect(rich.channels[2]).toMatchObject({ canUnlock: true });
    expect(rich.channels[3]).toMatchObject({
      canUnlock: false,
      unlockBlockedReason: 'Requires $200 (have $130).',
    });
    expect(describeChannelDetails(rich.channels[1]!, content)).toContain(
      'Price x0.9 | Risk x0.5 | Success +10%',
    );
  });

  it('describes unlocked passive channels and selects the first unlocked passive', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('channels-owned', content), (draft) => {
      draft.money = 50;
      draft.channels[internet]!.unlocked = true;
      draft.channels[internet]!.salesCompleted = 3;
      draft.channels[home]!.unlocked = true;
    });
    const view = selectChannelsView(state, content);
    expect(view.inventoryCapacity).toBe(40);
    expect(view.channels[1]).toMatchObject({
      badge: 'OWNED',
      unlocked: true,
      active: false,
      locked: false,
      canUnlock: false,
      salesCompleted: 3,
      detail: 'No upkeep',
    });
    expect(view.channels[2]).toMatchObject({
      badge: 'OWNED',
      detail: 'Upkeep $10/day | Capacity +10',
    });
    expect(selectInitialChannelIndex(view)).toBe(1);
    expect(describeChannelDetails(view.channels[1]!, content)).toContain('Sales 3');
    expect(describeChannelDetails(view.channels[2]!, content)).toContain(
      'Upkeep $10/day',
    );
  });

  it('formats item and skill unlock requirements', () => {
    const dataset = cloneDataset();
    const internetChannel = dataset.channels.find((channel) => channel.id === 'internet')!;
    internetChannel.unlockRequirements = [
      { type: 'item', itemId: candy, quantity: 5 },
      { type: 'skill', skillId: smoothTalker, rank: 2 },
    ];
    const content = new ContentRegistry(dataset);
    const channel = content.getChannel(internet);
    expect(describeChannelRequirements(channel, content)).toBe(
      'Sour Strawberry x5 + Smooth Talker rank 2',
    );
    const state = createTestState('channels-requirements', content);
    const row = selectChannelsView(state, content).channels[1]!;
    expect(row.unlockBlockedReason).toBe('Requires Smooth Talker rank 2 (have 0).');
    const skilled = mutateState(state, (draft) => {
      draft.inventory[candy] = 2;
      draft.player.skills[smoothTalker] = 2;
    });
    expect(selectChannelsView(skilled, content).channels[1]?.unlockBlockedReason).toBe(
      'Requires 5 Sour Strawberry (have 2).',
    );
    const itemReady = mutateState(skilled, (draft) => {
      draft.inventory[candy] = 5;
    });
    expect(selectChannelsView(itemReady, content).channels[1]).toMatchObject({
      canUnlock: true,
    });
    expect(
      selectChannelsView(itemReady, content).channels[1]?.unlockBlockedReason,
    ).toBeUndefined();
  });

  it('computes passive order views and previews for active, locked, owned, and empty states', () => {
    const content = createTestRegistry();
    const base = createTestState('channel-order', content);
    const activeOrder = selectChannelOrderView(base, content, { channelId: street });
    expect(activeOrder).toMatchObject({
      channelId: street,
      passive: false,
      confirmAvailable: false,
      error: 'Active channels are used from the world.',
    });

    const lockedOrder = selectChannelOrderView(base, content, {
      channelId: internet,
    });
    expect(lockedOrder).toMatchObject({
      channelId: internet,
      unlocked: false,
      confirmAvailable: false,
      error: "Channel 'Internet' is locked.",
    });

    const owned = mutateState(base, (draft) => {
      draft.channels[internet]!.unlocked = true;
      draft.inventory[candy] = 10;
      draft.inventory[caramel] = 2;
    });
    const order = selectChannelOrderView(owned, content, {
      channelId: internet,
      quantity: 3,
    });
    expect(order).toMatchObject({
      candyId: candy,
      candyName: 'Sour Strawberry',
      ownedQuantity: 10,
      maxQuantity: 10,
      quantity: 3,
      confirmAvailable: true,
    });
    expect(order.ownedCandyIds).toEqual([candy, caramel]);
    expect(order.preview).toEqual({
      unitPrice: 6,
      totalProceeds: 18,
      successPercent: 75,
      successRiskAdded: 3,
      rejectedRiskAdded: 1,
      successHeatPreview: 3,
      rejectedHeatPreview: 1,
    });

    const clamped = selectChannelOrderView(owned, content, {
      channelId: internet,
      quantity: 99,
    });
    expect(clamped.quantity).toBe(10);
    expect(clamped.confirmAvailable).toBe(true);

    const caramelOrder = selectChannelOrderView(owned, content, {
      channelId: internet,
      candyId: caramel,
      quantity: 1,
    });
    expect(caramelOrder).toMatchObject({
      candyId: caramel,
      preview: { unitPrice: 8, totalProceeds: 8, successPercent: 75 },
    });

    const empty = mutateState(owned, (draft) => {
      draft.inventory = {};
    });
    const outOfStock = selectChannelOrderView(empty, content, {
      channelId: internet,
    });
    expect(outOfStock).toMatchObject({
      outOfStock: true,
      quantity: 0,
      confirmAvailable: false,
      error: 'Out of stock - no candy available to sell.',
    });
    expect(outOfStock.ownedCandyIds).toEqual([]);

    const fallback = selectChannelOrderView(owned, content, {
      channelId: internet,
      candyId: itemId('ghost-candy'),
    });
    expect(fallback.candyId).toBe(candy);
  });
});

describe('Channels screen and pause wiring', () => {
  it('wires ChannelsScreen to selectors, actions, refresh, and bounded messages', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/ChannelsScreen.ts'),
      'utf8',
    );
    expect(source).toContain("new Panel(scene, x, y, width, height");
    expect(source).toContain("id: 'channels-list'");
    expect(source).toContain("id: 'channels-action'");
    expect(source).toContain("id: 'channels-quantity'");
    expect(source).toContain("id: 'channels-change-candy'");
    expect(source).toContain("id: 'channels-cancel'");
    expect(source).toContain('selectChannelsView(');
    expect(source).toContain('selectChannelOrderView(');
    expect(source).toContain('wrapTextLimited(text, 76, 1)');
    expect(source).toContain('this.refreshView(row.id)');
    expect(source).toContain('this.options.onUnlock(row.id)');
    expect(source).toContain('this.options.onRunOrder(row.id, candyId, quantity)');
    expect(source).toContain('Esc: Back');
  });

  it('adds a Channels button to Pause and handles channel events/commands in UIScene', () => {
    const pauseSource = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/PauseMenuScreen.ts'),
      'utf8',
    );
    expect(pauseSource).toContain('onChannels');
    expect(pauseSource).toContain("id: 'pause-channels'");
    expect(pauseSource).toContain("label: 'Channels'");

    const uiSource = readFileSync(
      resolve(process.cwd(), 'src/game/scenes/UIScene.ts'),
      'utf8',
    );
    expect(uiSource).toContain('new ChannelsScreen(');
    expect(uiSource).toContain("type: 'UNLOCK_CHANNEL'");
    expect(uiSource).toContain("type: 'RUN_PASSIVE_SALE'");
    expect(uiSource).toContain('PassiveSaleCompleted');
    expect(uiSource).toContain('PassiveSaleRejected');
    expect(uiSource).toContain('UpkeepCharged');
    expect(uiSource).toContain('ChannelLocked');
  });
});
