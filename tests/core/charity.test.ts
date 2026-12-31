import { describe, expect, it } from 'vitest';
import { interactionId, type DonateCharityCommand } from '@core/index';
import {
  advance,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const charity = interactionId('city-charity');

function donate(amount: number, charityId = charity): DonateCharityCommand {
  return { type: 'DONATE_CHARITY', charityId, amount };
}

describe('charity donations and reputation', () => {
  it('applies the documented scaled effects for a valid donation', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('charity', content), (draft) => {
      draft.money = 100;
      draft.heat = 50;
      draft.reputation = 0;
    });
    const result = advance(state, donate(25), content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.money).toBe(75);
    expect(next.heat).toBe(25);
    expect(next.reputation).toBe(5);
    expect(next.clock).toEqual({ day: 1, minutes: 485 });
    expect(next.stats.totalDonated).toBe(25);
    expect(next.rng).toEqual(state.rng);
    expect(result.events.map((event) => event.type)).toEqual([
      'CharityDonated',
      'MoneyChanged',
      'ReputationChanged',
      'HeatChanged',
      'ClockAdvanced',
    ]);
    expect(result.events).toContainEqual({
      type: 'CharityDonated',
      charityId: charity,
      amount: 25,
      heatReduced: 25,
      reputationGained: 5,
    });
  });

  it('rejects invalid donation inputs without changing state or rng', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('charity-invalid', content), (draft) => {
      draft.money = 100;
      draft.heat = 50;
    });
    const snapshot = JSON.parse(JSON.stringify(state));
    const invalidAmounts = [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 4, 101];
    for (const amount of invalidAmounts) {
      const result = advance(state, donate(amount), content);
      expect(result.error, String(amount)).toBeDefined();
      expect(result.state).toEqual(snapshot);
      expect(result.state.rng).toEqual(snapshot.rng);
      expect(result.state.clock).toEqual(snapshot.clock);
      expect(result.events).toEqual([]);
    }
    const unknown = advance(state, donate(5, interactionId('ghost-charity')), content);
    expect(unknown.error).toBeDefined();
    expect(unknown.error?.message).toMatch(/ghost-charity/);
    expect(unknown.state).toEqual(snapshot);

    const supplierAsCharity = advance(state, donate(5, interactionId('candy-wholesaler')), content);
    expect(supplierAsCharity.error).toBeDefined();
    expect(supplierAsCharity.state).toEqual(snapshot);
  });

  it('makes splitting strictly worse than donating the sum for reputation', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('split', content), (draft) => {
      draft.money = 100;
      draft.heat = 50;
      draft.reputation = 0;
    });

    const firstSplit = advance(base, donate(8), content);
    expect(firstSplit.error).toBeUndefined();
    const secondSplit = advance(firstSplit.state, donate(8), content);
    expect(secondSplit.error).toBeUndefined();

    const combined = advance(base, donate(16), content);
    expect(combined.error).toBeUndefined();

    const splitHeatReduction = 50 - secondSplit.state.heat;
    const combinedHeatReduction = 50 - combined.state.heat;
    expect(splitHeatReduction).toBe(16);
    expect(combinedHeatReduction).toBe(16);
    expect(secondSplit.state.reputation).toBe(2);
    expect(combined.state.reputation).toBe(3);
    expect(secondSplit.state.reputation).toBeLessThan(combined.state.reputation);
    expect(secondSplit.state.money).toBe(84);
    expect(combined.state.money).toBe(84);
    expect(secondSplit.state.stats.totalDonated).toBe(16);
  });

  it('caps reputation at maxReputation and heat reduction at current heat', () => {
    const content = createTestRegistry();
    const almostMaxRep = mutateState(createTestState('rep-cap', content), (draft) => {
      draft.money = 100;
      draft.heat = 10;
      draft.reputation = 98;
    });
    const capped = advance(almostMaxRep, donate(25), content);
    expect(capped.error).toBeUndefined();
    expect(capped.state.reputation).toBe(100);
    expect(capped.state.heat).toBe(0);
    expect(capped.state.stats.totalDonated).toBe(25);
    expect(capped.events).toContainEqual(
      expect.objectContaining({
        type: 'CharityDonated',
        heatReduced: 10,
        reputationGained: 2,
      }),
    );
  });

  it('accumulates totalDonated across donations', () => {
    const content = createTestRegistry();
    let state = mutateState(createTestState('donation-total', content), (draft) => {
      draft.money = 100;
      draft.heat = 40;
    });
    const first = advance(state, donate(5), content);
    state = first.state;
    const second = advance(state, donate(10), content);
    state = second.state;
    expect(state.stats.totalDonated).toBe(15);
    expect(state.money).toBe(85);
    expect(state.heat).toBe(25);
    expect(state.reputation).toBe(3);
  });
});
