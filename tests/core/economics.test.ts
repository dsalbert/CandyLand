import { describe, expect, it } from 'vitest';
import {
  calculateUnitPrice,
  channelId,
  computeSalePreview,
  interactionId,
  itemId,
  npcId,
} from '@core/index';
import { advance, createTestRegistry, createTestState, mutateState } from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');

describe('economic sanity and integer currency', () => {
  it('keeps unit and total prices as positive integers across property cases', () => {
    const content = createTestRegistry();
    const candyDef = content.getCandy(candy);
    const basePrices = [1, 2, 3, 7, 13, 21];
    const multipliers = [0.1, 0.25, 0.5, 0.75, 1, 1.1, 1.33, 1.75, 2.5];
    for (const basePrice of basePrices) {
      for (const districtMultiplier of multipliers) {
        for (const channelMultiplier of multipliers.slice(0, 5)) {
          const unitPrice = calculateUnitPrice(
            { basePrice },
            { priceMultiplier: districtMultiplier },
            { priceMultiplier: channelMultiplier },
            { preferences: { priceMultiplier: 1, trustBonus: 0 } },
          );
          expect(Number.isInteger(unitPrice)).toBe(true);
          expect(unitPrice).toBeGreaterThanOrEqual(1);
          for (const quantity of [1, 2, 5, 10]) {
            const total = unitPrice * quantity;
            expect(Number.isInteger(total)).toBe(true);
            expect(total).toBeGreaterThan(0);
          }
        }
      }
    }
    expect(candyDef.basePrice).toBe(7);
  });

  it('keeps live currency and stat totals integer across command sequences', () => {
    const content = createTestRegistry();
    for (let i = 0; i < 12; i += 1) {
      let state = createTestState(`property-${i}`, content);
      const bought = advance(
        state,
        { type: 'BUY_CANDY_STOCK', supplierId: interactionId('candy-wholesaler'), quantity: 1 },
        content,
      );
      expect(bought.error).toBeUndefined();
      state = bought.state;
      const sold = advance(
        state,
        { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 1 },
        content,
      );
      expect(sold.error).toBeUndefined();
      state = sold.state;
      const donated = advance(
        state,
        { type: 'DONATE_CHARITY', charityId: interactionId('city-charity'), amount: 5 },
        content,
      );
      expect(donated.error).toBeUndefined();
      state = donated.state;
      expect(Number.isInteger(state.money)).toBe(true);
      expect(state.money).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(state.stats.totalEarned)).toBe(true);
      expect(Number.isInteger(state.stats.totalDonated)).toBe(true);
      for (const quantity of Object.values(state.inventory)) {
        expect(Number.isInteger(quantity)).toBe(true);
      }
    }
  });

  it('has a positive low-heat expected sale margin after wholesale cost and charity mitigation', () => {
    const content = createTestRegistry();
    const state = createTestState('margin', content);
    const preview = computeSalePreview(
      state,
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    const supplier = content.getSupplier(interactionId('candy-wholesaler'));
    const expectedProceeds = preview.successChance * preview.totalProceeds;
    const expectedRiskHeat =
      preview.successChance * preview.successRiskAdded +
      (1 - preview.successChance) * preview.rejectedRiskAdded;
    const expectedMitigationCost =
      expectedRiskHeat * content.balance.charity.moneyPerHeatPoint;
    const expectedMargin =
      expectedProceeds - supplier.unitCost - expectedMitigationCost;
    expect(expectedProceeds).toBeCloseTo(4.9, 10);
    expect(expectedRiskHeat).toBeCloseTo(1.7, 10);
    expect(expectedMitigationCost).toBeCloseTo(1.7, 10);
    expect(expectedMargin).toBeCloseTo(1.2, 10);
    expect(expectedMargin).toBeGreaterThan(0);
  });

  it('gives Uptown Salted Caramel distinct price, demand, and risk previews', () => {
    const content = createTestRegistry();
    const jules = npcId('jules');
    const saltedCaramel = itemId('salted-caramel');
    const uptownState = mutateState(createTestState('uptown-preview', content), (draft) => {
      draft.player.districtId = 'uptown' as never;
      draft.inventory[saltedCaramel] = 2;
    });
    const preview = computeSalePreview(
      uptownState,
      { candyId: saltedCaramel, channelId: street, npcId: jules, quantity: 1 },
      content,
    );
    expect(preview).toMatchObject({
      unitPrice: 11,
      totalProceeds: 11,
      tagAffinityBonus: 0.05,
      successRiskAdded: 3,
      rejectedRiskAdded: 2,
    });
    expect(Number(preview.successChance.toFixed(6))).toBe(0.75);
    expect(computeSalePreview(
      uptownState,
      { candyId: saltedCaramel, channelId: street, npcId: jules, quantity: 1 },
      content,
    ).unitPrice).toBeGreaterThan(
      computeSalePreview(
        createTestState('downtown-preview', content),
        { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
        content,
      ).unitPrice,
    );
    expect(content.getNpc(jules).preferences.candyTags).toEqual(['rich', 'sweet']);
    expect(content.getSupplier(interactionId('uptown-supplier')).candyId).toBe(
      'salted-caramel',
    );
    expect(content.getCharity(interactionId('uptown-charity')).name).toBe(
      'Uptown Charity',
    );
  });

  it('supports a viable restock -> sell -> charity mitigation loop', () => {
    const content = createTestRegistry();
    const initial = createTestState('candyland', content);
    const bought = advance(
      initial,
      { type: 'BUY_CANDY_STOCK', supplierId: interactionId('candy-wholesaler'), quantity: 1 },
      content,
    );
    expect(bought.error).toBeUndefined();
    const sold = advance(
      bought.state,
      { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(sold.error).toBeUndefined();
    expect(sold.state.heat).toBe(2);
    const donated = advance(
      sold.state,
      { type: 'DONATE_CHARITY', charityId: interactionId('city-charity'), amount: 5 },
      content,
    );
    expect(donated.error).toBeUndefined();
    expect(donated.state.money).toBeGreaterThanOrEqual(initial.money);
    expect(donated.state.inventory[candy]).toBe(10);
    expect(donated.state.heat).toBe(0);
    expect(donated.state.reputation).toBe(1);
    expect(donated.state.clock).toEqual({ day: 1, minutes: 500 });
  });
});
