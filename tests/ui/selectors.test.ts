import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  channelId,
  dialogueNodeId,
  dialogueTreeId,
  districtId,
  interactionId,
  itemId,
  npcId,
  serializeEnvelope,
  type ContentDataset,
} from '@core/index';
import { shallowEqual } from '@game/GameStore';
import {
  cloneDataset,
  createTestRegistry,
  createTestState,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';
import {
  DialogueController,
  ModalStack,
  ToastQueue,
  isActivationKeyCode,
  shouldConfirmFromQuantityActivation,
  shouldConfirmFromTextEntryActivation,
  wrapText,
  wrapTextLimited,
  truncateText,
  formatSkillBonusPercent,
  isSkillLearnable,
  selectSkillRow,
  selectSkillsView,
  selectInitialSkillIndex,
  describeSkillLearnAvailability,
} from '@ui/index';
import { selectClockView } from '@ui/selectors/clock-selectors';
import {
  canTravelFromCityMap,
  formatTravelTime,
  selectCityMapView,
  selectInitialCityMapIndex,
} from '@ui/selectors/city-map-selectors';
import {
  selectInventoryView,
  selectSupplierView,
} from '@ui/selectors/inventory-selectors';
import {
  selectSaleView,
  selectDefaultSaleCandyId,
  selectOwnedSaleCandyIds,
} from '@ui/selectors/sale-selectors';
import {
  selectHudStatus,
  selectHeatView,
  selectPoliceView,
  selectRunSummary,
  selectCharityView,
  validateDonationInput,
} from '@ui/selectors/risk-selectors';
import {
  formatPlaytime,
  formatSavedAt,
  selectContinueCandidate,
  selectSaveSlotViews,
} from '@ui/selectors/save-selectors';
import { selectDialogueView } from '@ui/selectors/dialogue-selectors';
import { ContentRegistry } from '@core/content/ContentRegistry';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');
const charity = interactionId('city-charity');
const supplierId = interactionId('candy-wholesaler');

describe('clock, heat, and HUD selectors', () => {
  it('formats the 24-hour action clock', () => {
    expect(selectClockView({ clock: { day: 3, minutes: 485 } })).toEqual({
      day: 3,
      minutes: 485,
      text: 'Day 3 08:05',
    });
  });

  it('returns heat percentage, label bands, and colors', () => {
    const cases: Array<[number, string]> = [
      [0, 'Low'],
      [24, 'Low'],
      [25, 'Watch'],
      [49, 'Watch'],
      [50, 'High'],
      [74, 'High'],
      [75, 'Critical'],
      [99, 'Critical'],
      [100, 'Bust'],
      [150, 'Bust'],
      [-5, 'Low'],
    ];
    for (const [heat, label] of cases) {
      const view = selectHeatView(heat);
      expect(view.label).toBe(label);
      expect(view.percent).toBeGreaterThanOrEqual(0);
      expect(view.percent).toBeLessThanOrEqual(1);
    }
  });

  it('builds HUD status with primitives that ignore player movement', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('hud', content), (draft) => {
      draft.heat = 30;
    });
    const moved = mutateState(base, (draft) => {
      draft.player.x += 10;
      draft.player.y += 5;
      draft.player.facing = 'left';
    });
    const a = selectHudStatus(base, content);
    const b = selectHudStatus(moved, content);
    expect(a).toMatchObject({
      money: 30,
      heatValue: 30,
      heatLabel: 'Watch',
      clockText: 'Day 1 08:00',
      districtName: 'Downtown',
    });
    expect(shallowEqual(a, b)).toBe(true);
  });
});

describe('city map selectors', () => {
  it('lists districts in content order with current, visited, availability, and travel time', () => {
    const content = createTestRegistry();
    const base = createTestState('city-map', content);
    expect(formatTravelTime(30)).toBe('30 min');
    const view = selectCityMapView(base, content);
    expect(view).toMatchObject({
      currentDistrictId: 'downtown',
      currentDistrictName: 'Downtown',
      travelTimeMinutes: 30,
      travelTimeText: '30 min',
    });
    expect(view.districts).toEqual([
      {
        id: 'downtown',
        name: 'Downtown',
        isCurrent: true,
        visited: true,
        canTravel: false,
        travelTimeMinutes: 30,
        travelTimeText: '30 min',
      },
      {
        id: 'uptown',
        name: 'Uptown',
        isCurrent: false,
        visited: false,
        canTravel: true,
        travelTimeMinutes: 30,
        travelTimeText: '30 min',
      },
    ]);

    const inUptown = mutateState(base, (draft) => {
      draft.player.districtId = districtId('uptown');
      draft.districts[districtId('uptown')] = { visited: true };
    });
    const uptownView = selectCityMapView(inUptown, content);
    expect(uptownView.currentDistrictName).toBe('Uptown');
    expect(uptownView.districts[0]).toMatchObject({
      isCurrent: false,
      visited: true,
      canTravel: true,
    });
    expect(uptownView.districts[1]).toMatchObject({
      isCurrent: true,
      visited: true,
      canTravel: false,
    });

    // Initial City Map selection skips the disabled current district so the
    // Travel action is immediately enabled when a destination exists.
    const downtownInitial = selectInitialCityMapIndex(view);
    expect(downtownInitial).toBe(1);
    expect(view.districts[downtownInitial]).toMatchObject({
      id: 'uptown',
      canTravel: true,
    });
    expect(canTravelFromCityMap(view, downtownInitial)).toBe(true);
    expect(canTravelFromCityMap(view, 0)).toBe(false);

    const uptownInitial = selectInitialCityMapIndex(uptownView);
    expect(uptownInitial).toBe(0);
    expect(uptownView.districts[uptownInitial]).toMatchObject({
      id: 'downtown',
      canTravel: true,
    });
    expect(canTravelFromCityMap(uptownView, uptownInitial)).toBe(true);
    expect(canTravelFromCityMap(uptownView, 1)).toBe(false);
  });

  it('ignores unrelated state and updates HUD district/visited after travel', () => {
    const content = createTestRegistry();
    const base = createTestState('city-map-stable', content);
    const changed = mutateState(base, (draft) => {
      draft.money = 999;
      draft.heat = 40;
      draft.reputation = 12;
      draft.clock = { day: 5, minutes: 100 };
      draft.inventory = {};
      draft.player.x = 1;
      draft.player.y = 2;
      draft.player.facing = 'right';
      draft.stats.salesCompleted = 9;
    });
    expect(selectCityMapView(changed, content)).toEqual(
      selectCityMapView(base, content),
    );

    const traveled = mutateState(base, (draft) => {
      draft.player.districtId = districtId('uptown');
      draft.districts[districtId('uptown')] = { visited: true };
    });
    expect(selectHudStatus(traveled, content).districtName).toBe('Uptown');
    const cityMap = selectCityMapView(traveled, content);
    expect(cityMap.currentDistrictName).toBe('Uptown');
    expect(cityMap.districts[1]?.visited).toBe(true);
  });
});

describe('skills selectors', () => {
  it('returns level, XP progress, skill points, and skill rows with availability reasons', () => {
    const content = createTestRegistry();
    const base = createTestState('skills-view', content);
    const empty = selectSkillsView(base, content);
    expect(empty).toEqual({
      level: 1,
      xp: 0,
      xpToNextLevel: 100,
      xpPercent: 0,
      skillPoints: 0,
      learnTimeCostMinutes: 15,
      skills: [
        {
          id: 'smooth-talker',
          name: 'Smooth Talker',
          rank: 0,
          maxRank: 5,
          maxed: false,
          saleSuccessBonusPerRank: 0.03,
          currentBonus: 0,
          nextBonus: 0.03,
          canLearn: false,
          unavailableReason: 'No skill points available.',
        },
        {
          id: 'cold-reader',
          name: 'Cold Reader',
          rank: 0,
          maxRank: 3,
          maxed: false,
          saleSuccessBonusPerRank: 0.05,
          currentBonus: 0,
          nextBonus: 0.05,
          canLearn: false,
          unavailableReason: 'No skill points available.',
        },
      ],
    });
    expect(formatSkillBonusPercent(0.06)).toBe(6);
    expect(isSkillLearnable(empty.skills[0])).toBe(false);
    expect(selectInitialSkillIndex(empty)).toBe(0);
    expect(describeSkillLearnAvailability(empty.skills[0]!)).toBe(
      'No skill points available.',
    );
    expect(selectSkillRow(empty, 'smooth-talker' as never)?.name).toBe('Smooth Talker');
    expect(selectSkillRow(empty, 'ghost-skill' as never)).toBeUndefined();

    const progressed = mutateState(base, (draft) => {
      draft.player.level = 2;
      draft.player.xp = 50;
      draft.player.skillPoints = 2;
      draft.player.skills['smooth-talker' as never] = 2;
      draft.player.skills['cold-reader' as never] = 3;
    });
    const view = selectSkillsView(progressed, content);
    expect(view).toMatchObject({
      level: 2,
      xp: 50,
      xpToNextLevel: 200,
      xpPercent: 0.25,
      skillPoints: 2,
      learnTimeCostMinutes: 15,
    });
    const smooth = selectSkillRow(view, 'smooth-talker' as never);
    expect(smooth).toMatchObject({
      rank: 2,
      maxRank: 5,
      maxed: false,
      currentBonus: 0.06,
      nextBonus: 0.09,
      canLearn: true,
    });
    expect(smooth?.unavailableReason).toBeUndefined();
    expect(isSkillLearnable(smooth)).toBe(true);
    expect(describeSkillLearnAvailability(smooth!)).toBe('Ready to learn.');
    expect(selectInitialSkillIndex(view)).toBe(0);

    const onlyColdLearnable = mutateState(progressed, (draft) => {
      draft.player.skills['smooth-talker' as never] = 5;
      draft.player.skills['cold-reader' as never] = 1;
    });
    const coldView = selectSkillsView(onlyColdLearnable, content);
    expect(selectInitialSkillIndex(coldView)).toBe(1);
    expect(describeSkillLearnAvailability(coldView.skills[0]!)).toBe(
      'Max rank reached.',
    );

    const cold = selectSkillRow(view, 'cold-reader' as never);
    expect(cold).toMatchObject({
      rank: 3,
      maxRank: 3,
      maxed: true,
      canLearn: false,
      unavailableReason: 'Max rank reached.',
    });
    expect(cold?.currentBonus).toBeCloseTo(0.15, 10);
    expect(cold?.nextBonus).toBeCloseTo(0.15, 10);
    expect(isSkillLearnable(cold)).toBe(false);

    const clamped = selectSkillsView(
      mutateState(progressed, (draft) => {
        draft.player.xp = 999;
        draft.player.skills['cold-reader' as never] = 99;
      }),
      content,
    );
    expect(clamped.xpPercent).toBe(1);
    expect(clamped.skills[1]).toMatchObject({ rank: 3, maxed: true });
  });

  it('ignores unrelated state and only reads progression fields', () => {
    const content = createTestRegistry();
    const base = createTestState('skills-stable', content);
    const changed = mutateState(base, (draft) => {
      draft.money = 999;
      draft.heat = 40;
      draft.clock = { day: 5, minutes: 100 };
      draft.inventory = {};
      draft.player.x = 1;
      draft.player.y = 2;
      draft.player.facing = 'right';
      draft.stats.salesCompleted = 9;
    });
    expect(selectSkillsView(changed, content)).toEqual(
      selectSkillsView(base, content),
    );
  });
});

describe('inventory, supplier, and sale selectors', () => {
  it('lists owned items and produces an empty state', () => {
    const content = createTestRegistry();
    const state = createTestState('inventory-view', content);
    const view = selectInventoryView(state, content);
    expect(view.empty).toBe(false);
    expect(view.entries).toEqual([
      expect.objectContaining({
        itemId: candy,
        name: 'Sour Strawberry',
        quantity: 10,
      }),
    ]);
    const empty = mutateState(state, (draft) => {
      draft.inventory = {};
    });
    expect(selectInventoryView(empty, content)).toEqual({
      entries: [],
      empty: true,
    });
  });

  it('computes supplier cost and validation errors', () => {
    const content = createTestRegistry();
    const state = createTestState('supplier', content);
    const supplier = content.getSupplier(supplierId);
    const valid = selectSupplierView(state, supplier, 'Sour Strawberry', 30, 5);
    expect(valid).toMatchObject({
      unitCost: 2,
      quantity: 5,
      owned: 10,
      stockCap: 30,
      totalCost: 10,
      money: 30,
      valid: true,
    });
    expect(valid.validationError).toBeUndefined();

    const expensive = selectSupplierView(
      state,
      supplier,
      'Sour Strawberry',
      30,
      20,
    );
    expect(expensive.valid).toBe(false);
    expect(expensive.totalCost).toBe(40);
    expect(expensive.validationError).toMatch(/Not enough money/);

    const richState = mutateState(state, (draft) => {
      draft.money = 100;
    });
    const overCap = selectSupplierView(
      richState,
      supplier,
      'Sour Strawberry',
      30,
      25,
    );
    expect(overCap.validationError).toMatch(/Stock cap/);

    const tooMany = selectSupplierView(
      state,
      supplier,
      'Sour Strawberry',
      30,
      31,
    );
    expect(tooMany.validationError).toMatch(/at most 30/);

    const zero = selectSupplierView(state, supplier, 'Sour Strawberry', 30, 0);
    expect(zero.valid).toBe(false);
  });

  it('selects owned candies by NPC preference and falls back safely', () => {
    const content = createTestRegistry();
    const saltedCaramel = itemId('salted-caramel');
    const jules = npcId('jules');
    const initial = createTestState('sale-default', content);
    expect(selectDefaultSaleCandyId(content)).toBe(candy);
    expect(selectDefaultSaleCandyId(content, initial, jules)).toBe(candy);
    expect(selectOwnedSaleCandyIds(initial, content)).toEqual([candy]);

    const bothOwned = mutateState(initial, (draft) => {
      draft.inventory[saltedCaramel] = 2;
    });
    expect(selectOwnedSaleCandyIds(bothOwned, content)).toEqual([
      candy,
      saltedCaramel,
    ]);
    expect(selectDefaultSaleCandyId(content, bothOwned, jules)).toBe(
      saltedCaramel,
    );
    expect(selectDefaultSaleCandyId(content, bothOwned, mara)).toBe(candy);

    const onlySalted = mutateState(initial, (draft) => {
      draft.inventory = { [saltedCaramel]: 1 };
    });
    expect(selectDefaultSaleCandyId(content, onlySalted, jules)).toBe(
      saltedCaramel,
    );
    expect(selectDefaultSaleCandyId(content, onlySalted, mara)).toBe(
      saltedCaramel,
    );

    const empty = mutateState(initial, (draft) => {
      draft.inventory = {};
    });
    expect(selectOwnedSaleCandyIds(empty, content)).toEqual([]);
    expect(selectDefaultSaleCandyId(content, empty, jules)).toBe(candy);
  });

  it('previews Uptown Salted Caramel through default selection without an explicit candyId', () => {
    const content = createTestRegistry();
    const saltedCaramel = itemId('salted-caramel');
    const jules = npcId('jules');
    const state = mutateState(createTestState('uptown-ui-preview', content), (draft) => {
      draft.player.districtId = districtId('uptown');
      draft.inventory[saltedCaramel] = 1;
    });
    const view = selectSaleView(state, content, {
      channelId: street,
      npcId: jules,
      quantity: 1,
    });
    expect(view).toMatchObject({
      candyId: saltedCaramel,
      candyName: 'Salted Caramel',
      ownedQuantity: 1,
      quantity: 1,
      outOfStock: false,
      confirmAvailable: true,
      preview: {
        unitPrice: 11,
        totalProceeds: 11,
        successPercent: 75,
        successRiskAdded: 3,
        rejectedRiskAdded: 2,
      },
    });
  });

  it('previews integer sale price, success, risk, heat, and out-of-stock', () => {
    const content = createTestRegistry();
    const state = createTestState('sale-preview', content);
    expect(selectDefaultSaleCandyId(content)).toBe(candy);
    const view = selectSaleView(state, content, {
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(view).toMatchObject({
      candyName: 'Sour Strawberry',
      ownedQuantity: 10,
      maxQuantity: 10,
      quantity: 1,
      outOfStock: false,
      confirmAvailable: true,
      heat: 0,
    });
    expect(view.preview).toEqual({
      unitPrice: 7,
      totalProceeds: 7,
      successChance: expect.closeTo(0.7, 6),
      successPercent: 70,
      successRiskAdded: 2,
      rejectedRiskAdded: 1,
      successHeatPreview: 2,
      rejectedHeatPreview: 1,
    });

    const bulk = selectSaleView(state, content, {
      channelId: street,
      npcId: mara,
      quantity: 10,
    });
    expect(bulk.preview?.totalProceeds).toBe(70);
    expect(bulk.preview?.successRiskAdded).toBe(11);
    expect(bulk.preview?.rejectedRiskAdded).toBe(6);

    const clamped = selectSaleView(state, content, {
      channelId: street,
      npcId: mara,
      quantity: 999,
    });
    expect(clamped.quantity).toBe(10);
    expect(clamped.confirmAvailable).toBe(true);

    const nearBust = mutateState(state, (draft) => {
      draft.heat = 99;
    });
    const nearBustView = selectSaleView(nearBust, content, {
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(nearBustView.preview?.successHeatPreview).toBe(100);
    expect(nearBustView.preview?.rejectedHeatPreview).toBe(100);

    const empty = mutateState(state, (draft) => {
      draft.inventory = {};
    });
    const out = selectSaleView(empty, content, {
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(out.outOfStock).toBe(true);
    expect(out.confirmAvailable).toBe(false);
    expect(out.quantity).toBe(0);
    expect(out.error).toMatch(/Out of stock/);
    expect(out.preview).toBeUndefined();
  });
});

describe('charity, police, and run-summary selectors', () => {
  it('validates donations and previews capped integer effects', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('charity', content), (draft) => {
      draft.money = 100;
      draft.heat = 50;
      draft.reputation = 0;
    });
    expect(selectCharityView(state, content, charity)).toMatchObject({
      charityName: 'City Charity',
      money: 100,
      heat: 50,
      minDonation: 5,
      quickAmounts: [5, 10, 25],
    });
    const valid = validateDonationInput('25', state, content);
    expect(valid).toMatchObject({
      valid: true,
      amount: 25,
      heatReduced: 25,
      reputationGained: 5,
      heatAfter: 25,
      reputationAfter: 5,
    });
    const capped = validateDonationInput('25', mutateState(state, (d) => {
      d.heat = 5;
      d.reputation = 99;
    }), content);
    expect(capped).toMatchObject({
      valid: true,
      heatReduced: 5,
      reputationGained: 1,
      heatAfter: 0,
      reputationAfter: 100,
    });
    for (const raw of ['', 'abc', '0', '-5', '5.5', '4', '101']) {
      const invalid = validateDonationInput(raw, state, content);
      expect(invalid.valid, raw).toBe(false);
      expect(invalid.error, raw).toBeTruthy();
      expect(invalid.heatAfter).toBe(50);
      expect(invalid.reputationAfter).toBe(0);
    }
  });

  it('builds police encounter eligibility and jailed run summaries', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('police', content), (draft) => {
      draft.status = 'policeEncounter';
      draft.heat = 100;
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
      draft.money = 30;
    });
    expect(selectPoliceView(state, content)).toMatchObject({
      heat: 100,
      heatLabel: 'Bust',
      bribeCost: 25,
      bribeSuccessPercent: 50,
      heatReduction: 60,
      bribeAffordable: true,
      canBribe: true,
      canAcceptArrest: true,
    });
    const poor = mutateState(state, (draft) => {
      draft.money = 10;
    });
    const poorView = selectPoliceView(poor, content);
    expect(poorView).toMatchObject({
      bribeAffordable: false,
      canBribe: false,
      canAcceptArrest: true,
    });
    expect(poorView.warning).toMatch(/Bust/);

    const jailed = mutateState(state, (draft) => {
      draft.status = 'jailed';
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
      delete draft.police.encounterId;
      draft.stats.salesCompleted = 2;
      draft.stats.salesRejected = 1;
      draft.stats.totalEarned = 21;
      draft.stats.totalDonated = 5;
    });
    expect(selectRunSummary(jailed, content)).toMatchObject({
      clockText: 'Day 1 08:00',
      money: 30,
      heat: 100,
      salesCompleted: 2,
      salesRejected: 1,
      totalEarned: 21,
      totalDonated: 5,
      candyCount: 10,
    });
  });
});

describe('save selectors', () => {
  it('formats metadata and chooses Continue deterministically with slot priority', () => {
    expect(formatSavedAt('2026-06-01T09:05:00.000Z')).toBe('2026-06-01 09:05');
    expect(formatSavedAt(undefined)).toBe('');
    expect(formatPlaytime(0)).toBe('0s');
    expect(formatPlaytime(65_000)).toBe('1m 05s');
    expect(formatPlaytime(3_720_000)).toBe('1h 02m');

    const content = createTestRegistry();
    const state = createTestState('continue-select', content);
    const savedAt = '2026-06-01T10:00:00.000Z';
    const slots = [
      { ...makeEnvelope(state), slotId: 'slot-1' as const, savedAt },
      { ...makeEnvelope(state), slotId: 'slot-2' as const, savedAt },
      { ...makeEnvelope(state), slotId: 'autosave' as const, savedAt },
    ].map((envelope, index) => ({
      slotId: envelope.slotId,
      kind: envelope.slotId === 'autosave' ? ('autosave' as const) : ('manual' as const),
      exists: true,
      corrupt: false,
      savedAt: envelope.savedAt,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      ...(index === 0 ? { summary: { day: 2, money: 37, heat: 4, districtName: 'Downtown' } } : {}),
    }));
    expect(selectContinueCandidate(slots)?.slotId).toBe('slot-1');
    expect(selectContinueCandidate(slots.slice(1))?.slotId).toBe('slot-2');
    expect(selectContinueCandidate(slots.slice(2))?.slotId).toBe('autosave');
    expect(
      selectContinueCandidate([
        ...slots,
        {
          slotId: 'slot-3',
          kind: 'manual',
          exists: true,
          corrupt: true,
          savedAt: '2027-01-01T00:00:00.000Z',
        },
      ])?.slotId,
    ).toBe('slot-1');
    expect(
      selectContinueCandidate([
        { slotId: 'slot-1', kind: 'manual', exists: false, corrupt: false },
      ]),
    ).toBeUndefined();
    expect(selectContinueCandidate([])).toBeUndefined();
  });

  it('describes empty, corrupt, occupied, and autosave rows', () => {
    const content = createTestRegistry();
    const state = createTestState('save-view', content);
    const savedAt = '2026-06-01T10:00:00.000Z';
    const meta = [
      {
        slotId: 'slot-1' as const,
        kind: 'manual' as const,
        exists: true,
        corrupt: false,
        savedAt,
        playtimeMs: 65_000,
        summary: { day: 2, money: 37, heat: 4, districtName: 'Downtown' },
      },
      {
        slotId: 'slot-2' as const,
        kind: 'manual' as const,
        exists: true,
        corrupt: true,
        error: 'Corrupt save data: bad json',
      },
      {
        slotId: 'autosave' as const,
        kind: 'autosave' as const,
        exists: true,
        corrupt: false,
        savedAt,
        summary: { day: 1, money: 30, heat: 0, districtName: 'Downtown' },
      },
    ];
    const views = selectSaveSlotViews(meta);
    expect(views).toHaveLength(4);
    const [slot1, slot2, slot3, autosave] = views;
    expect(slot1).toMatchObject({
      slotId: 'slot-1',
      title: 'Slot 1',
      exists: true,
      corrupt: false,
      canLoad: true,
      canSave: true,
      canImport: true,
      canDelete: true,
      canExport: true,
      requiresOverwrite: true,
      requiresDeleteConfirmation: true,
    });
    expect(slot1!.lines.join(' ')).toMatch(/Day 2/);
    expect(slot1!.lines.join(' ')).toMatch(/1m 05s/);
    expect(slot2).toMatchObject({
      slotId: 'slot-2',
      corrupt: true,
      badge: 'CORRUPT',
      canLoad: false,
      canExport: false,
      canDelete: true,
      canSave: true,
    });
    expect(slot3).toMatchObject({
      slotId: 'slot-3',
      exists: false,
      canLoad: false,
      canDelete: false,
      requiresOverwrite: false,
    });
    expect(slot3!.lines).toEqual(['Empty']);
    expect(autosave).toMatchObject({
      slotId: 'autosave',
      title: 'Autosave',
      canSave: false,
      canImport: false,
      canLoad: true,
      canDelete: true,
      canExport: true,
    });
    expect(serializeEnvelope(makeEnvelope(state))).toContain('candyland-save');
  });
});

describe('DialogueController and view selector', () => {
  it('traverses choices, executes actions directly, and supports cancel', () => {
    const content = createTestRegistry();
    const controller = new DialogueController(content);
    expect(controller.openNpc(mara)).toBe(true);
    expect(controller.isOpen()).toBe(true);
    let view = selectDialogueView(controller, content)!;
    expect(view).toMatchObject({
      speakerName: 'Mara',
      text: 'Hey there! Looking to move some sweets?',
      hasChoices: true,
      canAdvance: false,
    });
    expect(view.choices.map((choice) => choice.label)).toEqual([
      'Sell candy',
      'Talk',
      'Leave',
    ]);

    expect(controller.selectChoice('talk')).toBeUndefined();
    view = selectDialogueView(controller, content)!;
    expect(view.nodeId).toBe('chat');
    expect(view.text).toMatch(/Sour Strawberry/);
    expect(controller.selectChoice('back')).toBeUndefined();
    expect(selectDialogueView(controller, content)?.nodeId).toBe('greeting');

    expect(controller.selectChoice('sell')).toEqual({
      type: 'OPEN_STREET_SALE',
      channelId: street,
      npcId: mara,
    });
    expect(controller.isOpen()).toBe(false);
    expect(selectDialogueView(controller, content)).toBeUndefined();

    controller.openNpc(mara);
    expect(controller.selectChoice('leave')).toEqual({ type: 'CLOSE' });
    expect(controller.isOpen()).toBe(false);

    controller.openNpc(mara);
    controller.cancel();
    expect(controller.isOpen()).toBe(false);
    expect(controller.getNode()).toBeUndefined();
  });

  it('advances linear nodes and executes terminal node actions after advance', () => {
    const dataset: ContentDataset = cloneDataset();
    dataset.dialogueTrees.push({
      id: dialogueTreeId('linear-dialogue'),
      startNodeId: dialogueNodeId('line-1'),
      nodes: {
        [dialogueNodeId('line-1')]: {
          id: dialogueNodeId('line-1'),
          speaker: 'player',
          text: 'First line.',
          nextNodeId: dialogueNodeId('line-2'),
        },
        [dialogueNodeId('line-2')]: {
          id: dialogueNodeId('line-2'),
          speaker: mara,
          text: 'Last line.',
          action: { type: 'OPEN_SUPPLIER', supplierId },
        },
      },
    });
    dataset.npcs[0]!.dialogueTreeId = dialogueTreeId('linear-dialogue');
    const content = new ContentRegistry(dataset);
    const controller = new DialogueController(content);
    controller.openNpc(mara);
    expect(selectDialogueView(controller, content)).toMatchObject({
      speakerName: 'You',
      text: 'First line.',
      canAdvance: true,
    });
    expect(controller.advance()).toBeUndefined();
    expect(controller.getNode()?.id).toBe('line-2');
    expect(selectDialogueView(controller, content)?.speakerName).toBe('Mara');
    expect(controller.advance()).toEqual({
      type: 'OPEN_SUPPLIER',
      supplierId,
    });
    expect(controller.isOpen()).toBe(false);

    // Cancel before advancing past the terminal node skips its action.
    controller.openNpc(mara);
    controller.advance();
    controller.cancel();
    expect(controller.isOpen()).toBe(false);
  });
});

describe('screen activation decisions', () => {
  it('confirms from initial quantity/text-entry focus on activation keys', () => {
    expect(isActivationKeyCode('Enter')).toBe(true);
    expect(isActivationKeyCode('KeyE')).toBe(true);
    expect(isActivationKeyCode('Space')).toBe(true);
    expect(isActivationKeyCode('KeyA')).toBe(false);
    expect(isActivationKeyCode('Escape')).toBe(false);

    expect(shouldConfirmFromQuantityActivation('sale-quantity', 'sale-quantity', true)).toBe(true);
    expect(shouldConfirmFromQuantityActivation('sale-quantity', 'sale-quantity', false)).toBe(false);
    expect(shouldConfirmFromQuantityActivation('sale-cancel', 'sale-quantity', true)).toBe(false);
    expect(shouldConfirmFromQuantityActivation(undefined, 'sale-quantity', true)).toBe(false);

    expect(shouldConfirmFromTextEntryActivation('charity-amount', 'charity-amount', 'Enter', true)).toBe(true);
    expect(shouldConfirmFromTextEntryActivation('charity-amount', 'charity-amount', 'KeyE', true)).toBe(true);
    expect(shouldConfirmFromTextEntryActivation('charity-amount', 'charity-amount', 'Space', true)).toBe(true);
    expect(shouldConfirmFromTextEntryActivation('charity-amount', 'charity-amount', 'KeyA', false)).toBe(false);
    expect(shouldConfirmFromTextEntryActivation('charity-amount', 'charity-amount', 'KeyA', true)).toBe(false);
    expect(shouldConfirmFromTextEntryActivation('charity-confirm', 'charity-amount', 'Enter', true)).toBe(false);
  });
});

describe('ModalStack, ToastQueue, and text helpers', () => {
  it('tracks modal stack and restores focus tokens across pop/replace', () => {
    const stack = new ModalStack();
    expect(stack.isEmpty()).toBe(true);
    stack.push({ id: 'inventory', kind: 'inventory', dismissible: true }, 'world-focus');
    stack.push({ id: 'pause', kind: 'pause', dismissible: true }, 'inventory-close');
    stack.push({ id: 'city-map', kind: 'cityMap', dismissible: true }, 'pause-city-map');
    expect(stack.size()).toBe(3);
    expect(stack.top()?.kind).toBe('cityMap');
    expect(stack.hasKind('inventory')).toBe(true);
    expect(stack.pop()).toMatchObject({
      entry: { id: 'city-map', kind: 'cityMap' },
      previousFocusToken: 'pause-city-map',
    });
    expect(stack.top()?.kind).toBe('pause');

    const replaced = stack.replaceTop({
      id: 'save',
      kind: 'saveLoad',
      dismissible: true,
    });
    expect(replaced).toMatchObject({
      entry: { id: 'pause', kind: 'pause' },
      previousFocusToken: 'inventory-close',
    });
    expect(stack.top()?.id).toBe('save');
    const poppedSave = stack.pop();
    expect(poppedSave?.entry.id).toBe('save');
    expect(poppedSave?.previousFocusToken).toBe('inventory-close');
    const poppedInventory = stack.pop();
    expect(poppedInventory?.previousFocusToken).toBe('world-focus');
    expect(stack.isEmpty()).toBe(true);
    expect(stack.pop()).toBeUndefined();
    expect(stack.replaceTop({ id: 'pause', kind: 'pause', dismissible: true })).toBeUndefined();
    expect(stack.top()?.id).toBe('pause');
    expect(stack.clear()).toHaveLength(1);
  });

  it('queues toasts and rotates after durations without blocking input', () => {
    const queue = new ToastQueue(1000);
    expect(queue.advance(16)).toBeUndefined();
    const first = queue.enqueue('Saved', 'success', 500);
    const second = queue.enqueue('Error', 'error', 800);
    expect(queue.currentToast?.id).toBe(first.id);
    expect(queue.advance(100)?.text).toBe('Saved');
    expect(queue.advance(400)?.id).toBe(second.id);
    expect(queue.pendingCount).toBe(0);
    expect(queue.advance(800)).toBeUndefined();
    queue.enqueue('One', 'info', 100);
    queue.enqueue('Two', 'info', 100);
    queue.dismissCurrent();
    expect(queue.advance(0)?.text).toBe('Two');
    queue.clear();
    expect(queue.advance(10)).toBeUndefined();
  });

  it('wraps and truncates dialogue/error copy', () => {
    expect(wrapText('one two three four', 8)).toBe('one two\nthree\nfour');
    expect(wrapTextLimited('alpha beta gamma delta epsilon', 10, 2)).toContain('...');
    expect(truncateText('abcdef', 4)).toBe('a...');
    expect(truncateText('abc', 4)).toBe('abc');
  });
});
