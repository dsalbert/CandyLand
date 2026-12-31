import { describe, expect, it } from 'vitest';
import {
  channelId,
  districtId,
  interactionId,
  itemId,
  maybeTriggerPoliceEncounter,
  npcId,
  skillId,
} from '@core/index';
import {
  advance,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');

describe('configured action time costs', () => {
  it('advances time for every valid domain action', () => {
    const content = createTestRegistry();
    const base = createTestState('time-costs', content);
    const saleSeedState = createTestState('candyland', content);

    const sale = advance(
      saleSeedState,
      { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(sale.state.clock).toEqual({ day: 1, minutes: 490 });

    const restock = advance(
      base,
      { type: 'BUY_CANDY_STOCK', supplierId: interactionId('candy-wholesaler'), quantity: 1 },
      content,
    );
    expect(restock.state.clock).toEqual({ day: 1, minutes: 485 });

    const donation = advance(
      base,
      { type: 'DONATE_CHARITY', charityId: interactionId('city-charity'), amount: 5 },
      content,
    );
    expect(donation.state.clock).toEqual({ day: 1, minutes: 485 });

    const rest = advance(base, { type: 'REST_OR_ADVANCE_TIME' }, content);
    expect(rest.state.clock).toEqual({ day: 1, minutes: 540 });

    const travel = advance(
      base,
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('uptown') },
      content,
    );
    expect(travel.error).toBeUndefined();
    expect(travel.state.clock).toEqual({ day: 1, minutes: 510 });

    const learnBase = mutateState(base, (draft) => {
      draft.player.level = 2;
      draft.player.skillPoints = 1;
    });
    const learn = advance(
      learnBase,
      { type: 'LEARN_SKILL', skillId: skillId('smooth-talker') },
      content,
    );
    expect(learn.error).toBeUndefined();
    expect(learn.state.clock).toEqual({ day: 1, minutes: 495 });

    const encounter = mutateState(createTestState('candyland', content), (draft) => {
      draft.heat = 100;
    });
    maybeTriggerPoliceEncounter(encounter, content);
    const bribe = advance(encounter, { type: 'OFFER_BRIBE' }, content);
    expect(bribe.state.clock).toEqual({ day: 1, minutes: 485 });
    expect(bribe.state.status).toBe('playing');
  });

  it('rolls the day forward for every time-advancing action', () => {
    const content = createTestRegistry();

    const restState = mutateState(createTestState('roll-rest', content), (draft) => {
      draft.clock = { day: 1, minutes: 1430 };
    });
    expect(advance(restState, { type: 'REST_OR_ADVANCE_TIME' }, content).state.clock).toEqual({
      day: 2,
      minutes: 50,
    });

    const saleState = mutateState(createTestState('candyland', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
    });
    expect(
      advance(
        saleState,
        { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 1 },
        content,
      ).state.clock,
    ).toEqual({ day: 2, minutes: 5 });

    const restockState = mutateState(createTestState('roll-restock', content), (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
    });
    expect(
      advance(
        restockState,
        { type: 'BUY_CANDY_STOCK', supplierId: interactionId('candy-wholesaler'), quantity: 1 },
        content,
      ).state.clock,
    ).toEqual({ day: 2, minutes: 3 });

    const donationState = mutateState(createTestState('roll-donate', content), (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
    });
    expect(
      advance(
        donationState,
        { type: 'DONATE_CHARITY', charityId: interactionId('city-charity'), amount: 5 },
        content,
      ).state.clock,
    ).toEqual({ day: 2, minutes: 3 });

    const bribeState = mutateState(createTestState('candyland', content), (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
      draft.heat = 100;
    });
    maybeTriggerPoliceEncounter(bribeState, content);
    const bribe = advance(bribeState, { type: 'OFFER_BRIBE' }, content);
    expect(bribe.error).toBeUndefined();
    expect(bribe.state.clock).toEqual({ day: 2, minutes: 3 });
    expect(bribe.state.status).toBe('playing');

    const travelState = mutateState(createTestState('roll-travel', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
    });
    const travel = advance(
      travelState,
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('uptown') },
      content,
    );
    expect(travel.error).toBeUndefined();
    expect(travel.state.clock).toEqual({ day: 2, minutes: 25 });

    const learnState = mutateState(createTestState('roll-learn', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
      draft.player.level = 2;
      draft.player.skillPoints = 1;
    });
    const learn = advance(
      learnState,
      { type: 'LEARN_SKILL', skillId: skillId('cold-reader') },
      content,
    );
    expect(learn.error).toBeUndefined();
    expect(learn.state.clock).toEqual({ day: 2, minutes: 10 });
  });

  it('does not advance time when validation fails', () => {
    const content = createTestRegistry();
    const base = createTestState('time-invalid', content);
    const badCommands = [
      { type: 'SELL_CANDY' as const, candyId: candy, channelId: street, npcId: mara, quantity: 0 },
      { type: 'BUY_CANDY_STOCK' as const, supplierId: interactionId('candy-wholesaler'), quantity: 0 },
      { type: 'DONATE_CHARITY' as const, charityId: interactionId('city-charity'), amount: 1 },
      { type: 'OFFER_BRIBE' as const },
      { type: 'ACCEPT_ARREST' as const },
      { type: 'TRAVEL_TO_DISTRICT' as const, districtId: districtId('downtown') },
      { type: 'TRAVEL_TO_DISTRICT' as const, districtId: districtId('ghost-district') },
      { type: 'LEARN_SKILL' as const, skillId: skillId('smooth-talker') },
      { type: 'LEARN_SKILL' as const, skillId: skillId('ghost-skill') },
      { type: 'SYNC_PLAYER_TRANSFORM' as const, x: 1, y: 2, facing: 'down' as const },
      { type: 'SET_PLAYER_FACING' as const, facing: 'up' as const },
    ];
    for (const command of badCommands) {
      const result = advance(base, command, content);
      if (command.type === 'SYNC_PLAYER_TRANSFORM' || command.type === 'SET_PLAYER_FACING') {
        expect(result.error).toBeUndefined();
      } else {
        expect(result.error, command.type).toBeDefined();
      }
      expect(result.state.clock).toEqual(base.clock);
    }
  });
});
