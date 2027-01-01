import { describe, expect, it } from 'vitest';
import {
  ContentRegistry,
  ContentValidationError,
  channelId,
  dialogueNodeId,
  interactionId,
  itemId,
  npcId,
  validateContent,
  type ContentDataset,
} from '@core/index';
import {
  CONTENT_VERSION,
  createGameContentRegistry,
  gameContentDataset,
} from '@content/index';
import { cloneDataset } from '../helpers/fixtures';

function issuesOf(dataset: ContentDataset): string[] {
  return validateContent(dataset).map((issue) => `${issue.path}: ${issue.message}`);
}

function expectIssue(dataset: ContentDataset, pattern: RegExp): void {
  const issues = issuesOf(dataset);
  expect(issues.length, 'expected at least one validation issue').toBeGreaterThan(0);
  expect(issues.join('\n')).toMatch(pattern);
}

describe('content dataset and registry', () => {
  it('validates the shipped dataset and exposes a content version', () => {
    expect(validateContent(gameContentDataset)).toEqual([]);
    expect(CONTENT_VERSION).toBe('1.7.0');
    const registry = createGameContentRegistry();
    expect(registry.version).toBe(CONTENT_VERSION);
    expect(registry.version).toBe('1.7.0');
    expect(registry.version.length).toBeGreaterThan(0);
    expect(registry.getCandy(itemId('sour-strawberry'))).toMatchObject({
      basePrice: 7,
      baseRisk: 1,
      tags: ['fruity', 'sour'],
    });
    expect(registry.getCandy(itemId('salted-caramel'))).toMatchObject({
      name: 'Salted Caramel',
      basePrice: 9,
      baseRisk: 2,
      tags: ['rich', 'sweet'],
    });
    expect(
      registry.listSkills().map((skill) => ({
        id: skill.id,
        name: skill.name,
        maxRank: skill.maxRank,
        saleSuccessBonusPerRank: skill.saleSuccessBonusPerRank,
      })),
    ).toEqual([
      {
        id: 'smooth-talker',
        name: 'Smooth Talker',
        maxRank: 5,
        saleSuccessBonusPerRank: 0.03,
      },
      {
        id: 'cold-reader',
        name: 'Cold Reader',
        maxRank: 3,
        saleSuccessBonusPerRank: 0.05,
      },
    ]);
    expect(registry.getSkill('smooth-talker' as never).name).toBe('Smooth Talker');
    expect(registry.hasSkill('cold-reader')).toBe(true);
    expect(registry.hasSkill('ghost-skill')).toBe(false);
    expect(registry.listDistricts().map((district) => district.name)).toEqual([
      'Downtown',
      'Uptown',
    ]);
    expect(registry.getDistrict(registry.listDistricts()[0]!.id).name).toBe('Downtown');
    expect(registry.getDistrict(registry.listDistricts()[1]!.id)).toMatchObject({
      id: 'uptown',
      name: 'Uptown',
      tilemapKey: 'uptown',
      spawnPoint: { x: 96, y: 112 },
      bounds: { widthPx: 832, heightPx: 480 },
      priceMultiplier: 1.25,
      riskMultiplier: 1.2,
      demandBonus: 0.05,
      npcIds: ['jules'],
      interactionIds: ['uptown-charity', 'uptown-supplier'],
      cityObjectIds: [
        'uptown-garden-bench',
        'uptown-pond-bench',
        'uptown-garden-fountain',
        'uptown-civic-clock',
      ],
      buildingIds: ['uptown-confectionery', 'uptown-marble-gallery'],
    });
    expect(registry.getSupplier(interactionId('candy-wholesaler'))).toMatchObject({
      unitCost: 2,
      maxStock: 30,
      candyId: 'sour-strawberry',
    });
    expect(registry.getSupplier(interactionId('uptown-supplier'))).toMatchObject({
      name: 'Uptown Supplier',
      candyId: 'salted-caramel',
    });
    expect(registry.getCharity(interactionId('city-charity')).name).toBe('City Charity');
    expect(registry.getCharity(interactionId('uptown-charity')).name).toBe('Uptown Charity');
    expect(registry.getChannel(channelId('street'))).toMatchObject({
      mode: 'active',
      unlockedByDefault: true,
      priceMultiplier: 1,
      riskMultiplier: 1,
      successBonus: 0,
    });
    expect(registry.listChannels().map((channel) => channel.id)).toEqual([
      'street',
      'internet',
      'home',
      'car',
    ]);
    expect(registry.getChannel(channelId('internet'))).toMatchObject({
      mode: 'passive',
      unlockedByDefault: false,
      unlockRequirements: [{ type: 'money', amount: 80 }],
      priceMultiplier: 0.9,
      riskMultiplier: 0.5,
      successBonus: 0.1,
    });
    expect(registry.getChannel(channelId('home'))).toMatchObject({
      mode: 'passive',
      unlockedByDefault: false,
      unlockRequirements: [{ type: 'money', amount: 120 }],
      upkeepCostPerDay: 10,
      capacityBonus: 10,
    });
    expect(registry.getChannel(channelId('car'))).toMatchObject({
      mode: 'passive',
      unlockedByDefault: false,
      unlockRequirements: [{ type: 'money', amount: 200 }],
      priceMultiplier: 1.1,
      riskMultiplier: 0.75,
      upkeepCostPerDay: 5,
      capacityBonus: 20,
    });
    const tree = registry.getDialogueTree(registry.getNpc(npcId('mara')).dialogueTreeId);
    const labels = tree.nodes[tree.startNodeId]!.choices!.map((choice) => choice.label);
    expect(labels).toEqual(expect.arrayContaining(['Sell candy', 'Talk', 'Leave']));
    const jules = registry.getNpc(npcId('jules'));
    expect(jules).toMatchObject({ name: 'Jules', spriteKey: 'npc-jules' });
    const julesTree = registry.getDialogueTree(jules.dialogueTreeId);
    const julesLabels = julesTree.nodes[julesTree.startNodeId]!.choices!.map(
      (choice) => choice.label,
    );
    expect(julesLabels).toEqual(['Sell candy', 'Talk', 'Leave']);
    expect(registry.balance).toMatchObject({
      baseSaleSuccess: 0.65,
      tagAffinityBonus: 0.05,
      heatPenaltyPerHeatPoint: 0.002,
      quantityPenaltyPerUnit: 0,
      minSuccessChance: 0.1,
      maxSuccessChance: 0.95,
      baseTransactionRisk: 1,
      rejectedSaleRiskMultiplier: 0.5,
      travelTimeCostMinutes: 30,
      passiveSaleTimeCostMinutes: 20,
      xpPerSuccessfulSale: 20,
      xpPerLevel: 100,
      learnSkillTimeCostMinutes: 15,
      heatDecayMinutesPerPoint: 60,
      heatThreshold: 100,
      maxReputation: 100,
      maxInventoryPerItem: 30,
    });
    expect(registry.balance.bribe).toEqual({ cost: 25, successChance: 0.5, heatReduction: 60 });
    expect(registry.balance.proactiveBribe).toEqual({
      cost: 30,
      successChance: 0.6,
      heatReduction: 25,
      failureHeatIncrease: 20,
      minHeat: 1,
    });
    expect(registry.balance.jail).toEqual({
      sentenceDays: 1,
      bailCost: 100,
      bailTimeCostMinutes: 10,
      confiscateMoneyPercent: 25,
      confiscateCandyPercent: 50,
      heatAfterBooking: 25,
    });
    expect(registry.balance.court).toEqual({
      rounds: 3,
      persuasionToDismiss: 4,
      persuasionToReduce: 2,
      argumentTimeCostMinutes: 10,
      bailReductionPercent: 50,
      bailIncreasePercent: 25,
      extraSentenceDays: 1,
    });
    expect(
      registry.listTrialApproaches().map((approach) => ({
        id: approach.id,
        successChance: approach.successChance,
        reputationSuccessBonus: approach.reputationSuccessBonus,
        persuasionPoints: approach.persuasionPoints,
      })),
    ).toEqual([
      {
        id: 'calm-testimony',
        successChance: 0.75,
        reputationSuccessBonus: 0,
        persuasionPoints: 1,
      },
      {
        id: 'character-witness',
        successChance: 0.45,
        reputationSuccessBonus: 0.4,
        persuasionPoints: 1,
      },
      {
        id: 'procedural-motion',
        successChance: 0.35,
        reputationSuccessBonus: 0.1,
        persuasionPoints: 2,
      },
    ]);
    expect(registry.hasTrialApproach('calm-testimony')).toBe(true);
    expect(registry.hasTrialApproach('ghost-approach')).toBe(false);
    expect(registry.getTrialApproach('character-witness')).toMatchObject({
      name: 'Character Witness',
      description: expect.stringContaining('standing'),
    });
    expect(registry.balance.charity).toEqual({
      moneyPerHeatPoint: 1,
      moneyPerReputationPoint: 5,
      minDonation: 5,
    });
    expect(registry.balance.initial).toMatchObject({
      money: 30,
      heat: 0,
      reputation: 0,
      day: 1,
      minutes: 480,
      candyId: 'sour-strawberry',
      candyQuantity: 10,
    });
  });

  it('validates court balance defaults and rejects invalid court balance fields', () => {
    const invalidCases: Array<[string, (dataset: ContentDataset) => void, RegExp]> = [
      ['zero rounds', (dataset) => { dataset.balance.court.rounds = 0; }, /balance\.court\.rounds/],
      ['fractional rounds', (dataset) => { dataset.balance.court.rounds = 1.5; }, /balance\.court\.rounds/],
      ['zero dismiss threshold', (dataset) => { dataset.balance.court.persuasionToDismiss = 0; }, /balance\.court\.persuasionToDismiss/],
      ['zero reduce threshold', (dataset) => { dataset.balance.court.persuasionToReduce = 0; }, /balance\.court\.persuasionToReduce/],
      ['inverted thresholds', (dataset) => { dataset.balance.court.persuasionToReduce = 4; }, /persuasionToReduce.*persuasionToDismiss/],
      ['negative argument time', (dataset) => { dataset.balance.court.argumentTimeCostMinutes = -1; }, /balance\.court\.argumentTimeCostMinutes/],
      ['fractional argument time', (dataset) => { dataset.balance.court.argumentTimeCostMinutes = 1.5; }, /balance\.court\.argumentTimeCostMinutes/],
      ['reduction percent above 100', (dataset) => { dataset.balance.court.bailReductionPercent = 101; }, /balance\.court\.bailReductionPercent/],
      ['negative increase percent', (dataset) => { dataset.balance.court.bailIncreasePercent = -1; }, /balance\.court\.bailIncreasePercent/],
      ['negative extra days', (dataset) => { dataset.balance.court.extraSentenceDays = -1; }, /balance\.court\.extraSentenceDays/],
      ['fractional extra days', (dataset) => { dataset.balance.court.extraSentenceDays = 0.5; }, /balance\.court\.extraSentenceDays/],
      ['missing court config', (dataset) => { (dataset.balance as unknown as Record<string, unknown>).court = undefined; }, /balance\.court/],
    ];
    for (const [label, mutate, pattern] of invalidCases) {
      const dataset = cloneDataset();
      mutate(dataset);
      expectIssue(dataset, pattern);
      expect(issuesOf(dataset).join('\n'), label).toMatch(pattern);
    }

    const reachable = cloneDataset();
    expect(issuesOf(reachable)).toEqual([]);
  });

  it('validates trial approach definitions and reachable persuasion pool', () => {
    const invalidCases: Array<[string, (dataset: ContentDataset) => void, RegExp]> = [
      ['empty id', (dataset) => { dataset.trialApproaches[0]!.id = ''; }, /trialApproaches.*id/],
      ['duplicate id', (dataset) => { dataset.trialApproaches[1]!.id = dataset.trialApproaches[0]!.id; }, /Duplicate trial approach id 'calm-testimony'/],
      ['empty name', (dataset) => { dataset.trialApproaches[0]!.name = ''; }, /trialApproaches\[0\]\.name/],
      ['empty description', (dataset) => { dataset.trialApproaches[0]!.description = ''; }, /trialApproaches\[0\]\.description/],
      ['nonfinite chance', (dataset) => { dataset.trialApproaches[0]!.successChance = Number.NaN; }, /successChance.*finite/],
      ['chance above one', (dataset) => { dataset.trialApproaches[0]!.successChance = 1.1; }, /successChance.*<= 1/],
      ['negative bonus', (dataset) => { dataset.trialApproaches[0]!.reputationSuccessBonus = -0.1; }, /reputationSuccessBonus.*>= 0/],
      ['nonfinite bonus', (dataset) => { dataset.trialApproaches[0]!.reputationSuccessBonus = Number.POSITIVE_INFINITY; }, /reputationSuccessBonus.*finite/],
      ['zero persuasion points', (dataset) => { dataset.trialApproaches[0]!.persuasionPoints = 0; }, /persuasionPoints.*>= 1/],
      ['fractional persuasion points', (dataset) => { dataset.trialApproaches[0]!.persuasionPoints = 1.5; }, /persuasionPoints.*integer/],
      ['too few approaches', (dataset) => { dataset.trialApproaches = dataset.trialApproaches.slice(0, 2); }, /at least court\.rounds \(3\) approaches/],
      ['empty approaches', (dataset) => { dataset.trialApproaches = []; }, /at least court\.rounds \(3\) approaches/],
      ['unreachable dismissal', (dataset) => { dataset.balance.court.persuasionToDismiss = 5; }, /top 3 trial approaches total 4 persuasion, below court\.persuasionToDismiss \(5\)/],
      ['non-array approaches', (dataset) => { (dataset as unknown as Record<string, unknown>).trialApproaches = 'bad'; }, /trialApproaches must be an array/],
    ];
    for (const [label, mutate, pattern] of invalidCases) {
      const dataset = cloneDataset();
      mutate(dataset);
      expect(issuesOf(dataset).join('\n'), label).toMatch(pattern);
    }
  });

  it('supports consumable items and rejects the reserved key kind', () => {
    const withConsumable = cloneDataset();
    withConsumable.items.push({
      id: itemId('mint'),
      kind: 'consumable',
      name: 'Mint',
      description: 'A fresh mint.',
    });
    expect(validateContent(withConsumable)).toEqual([]);

    const withKey = cloneDataset();
    withKey.items.push({
      id: itemId('car-key'),
      kind: 'key' as never,
      name: 'Car Key',
      description: 'Reserved kind.',
    });
    expectIssue(withKey, /kind.*candy.*consumable/);
  });

  it('exposes isWalkable backed by the validated collision grid', () => {
    const registry = createGameContentRegistry();
    expect(registry.isWalkable(registry.listDistricts()[0]!.id, 80, 96)).toBe(true);
    expect(registry.isWalkable(registry.listDistricts()[0]!.id, 24, 24)).toBe(false);
    expect(registry.isWalkable(registry.listDistricts()[0]!.id, -1, 10)).toBe(false);
    expect(registry.isWalkable(registry.listDistricts()[0]!.id, 704, 10)).toBe(false);
    expect(registry.isWalkable('unknown' as never, 80, 96)).toBe(false);
  });

  it('throws ContentValidationError with readable issues for invalid content', () => {
    const dataset = cloneDataset();
    dataset.balance.bribe.heatReduction = 0;
    expect(() => new ContentRegistry(dataset)).toThrow(ContentValidationError);
    try {
      new ContentRegistry(dataset);
    } catch (error) {
      expect(error).toBeInstanceOf(ContentValidationError);
      const validationError = error as ContentValidationError;
      expect(validationError.issues.length).toBeGreaterThan(0);
      expect(validationError.message).toMatch(/heatReduction/);
    }
  });
});

describe('content uniqueness and references', () => {
  it('rejects duplicates within content types', () => {
    const duplicateItem = cloneDataset();
    duplicateItem.items.push({ ...duplicateItem.items[0]! });
    expectIssue(duplicateItem, /Duplicate item id 'sour-strawberry'/);

    const duplicateNpc = cloneDataset();
    duplicateNpc.npcs.push({ ...duplicateNpc.npcs[0]! });
    expectIssue(duplicateNpc, /Duplicate NPC id 'mara'/);

    const duplicateDistrict = cloneDataset();
    duplicateDistrict.districts.push({ ...duplicateDistrict.districts[0]! });
    expectIssue(duplicateDistrict, /Duplicate district id 'downtown'/);

    const duplicateChannel = cloneDataset();
    duplicateChannel.channels.push({ ...duplicateChannel.channels[0]! });
    expectIssue(duplicateChannel, /Duplicate channel id 'street'/);
  });

  it('rejects a charity/supplier InteractionId collision across the shared namespace', () => {
    const dataset = cloneDataset();
    dataset.suppliers[0]!.id = interactionId('city-charity');
    const issues = issuesOf(dataset);
    expect(issues.join('\n')).toMatch(/Duplicate InteractionId 'city-charity'/);
  });

  it('rejects missing NPC, interaction, dialogue tree, candy, and action references', () => {
    const missingNpc = cloneDataset();
    missingNpc.districts[0]!.npcIds.push(npcId('missing-npc'));
    const npcIssues = issuesOf(missingNpc).join('\n');
    expect(npcIssues).toMatch(/missing-npc/);
    expect(npcIssues).toMatch(/references unknown NPC/);

    const missingInteraction = cloneDataset();
    missingInteraction.districts[0]!.interactionIds.push(interactionId('missing-interaction'));
    expectIssue(missingInteraction, /missing-interaction/);

    const missingTree = cloneDataset();
    missingTree.dialogueTrees = [];
    expectIssue(missingTree, /mara-dialogue/);

    const missingCandy = cloneDataset();
    missingCandy.suppliers[0]!.candyId = itemId('ghost-candy');
    expectIssue(missingCandy, /ghost-candy/);

    const missingChannel = cloneDataset();
    const firstChoice = missingChannel.dialogueTrees[0]!.nodes[dialogueNodeId('greeting')]!.choices![0]!;
    if (firstChoice.action?.type === 'OPEN_STREET_SALE') {
      firstChoice.action.channelId = channelId('ghost-channel');
    }
    expectIssue(missingChannel, /ghost-channel/);

    const missingSupplier = cloneDataset();
    const tree = missingSupplier.dialogueTrees[0]!;
    tree.nodes[dialogueNodeId('greeting')]!.choices!.push({
      id: 'supplier',
      label: 'Supplier',
      action: { type: 'OPEN_SUPPLIER', supplierId: interactionId('ghost-supplier') },
    });
    expectIssue(missingSupplier, /ghost-supplier/);

    const missingSpeaker = cloneDataset();
    missingSpeaker.dialogueTrees[0]!.nodes[dialogueNodeId('greeting')]!.speaker = npcId('ghost-speaker');
    expectIssue(missingSpeaker, /ghost-speaker/);
  });
});

describe('dialogue graph validation', () => {
  it('rejects invalid start nodes, missing next nodes, unreachable nodes, and dead choices', () => {
    const missingStart = cloneDataset();
    missingStart.dialogueTrees[0]!.startNodeId = dialogueNodeId('missing-node');
    expectIssue(missingStart, /missing start node 'missing-node'/);

    const missingNext = cloneDataset();
    missingNext.dialogueTrees[0]!.nodes[dialogueNodeId('greeting')]!.nextNodeId = dialogueNodeId('missing-next');
    expectIssue(missingNext, /missing next node 'missing-next'/);

    const missingChoiceNext = cloneDataset();
    missingChoiceNext.dialogueTrees[0]!.nodes[dialogueNodeId('greeting')]!.choices![1]!.nextNodeId = dialogueNodeId('missing-choice');
    expectIssue(missingChoiceNext, /missing-choice/);

    const unreachable = cloneDataset();
    unreachable.dialogueTrees[0]!.nodes[dialogueNodeId('unreachable')] = {
      id: dialogueNodeId('unreachable'),
      speaker: 'player',
      text: 'Nobody can reach me.',
    };
    expectIssue(unreachable, /unreachable from start node/);

    const deadChoice = cloneDataset();
    deadChoice.dialogueTrees[0]!.nodes[dialogueNodeId('greeting')]!.choices!.push({
      id: 'dead',
      label: 'Do nothing',
    });
    expectIssue(deadChoice, /must have a nextNodeId or action/);

    const badAction = cloneDataset();
    const greeting = badAction.dialogueTrees[0]!.nodes[dialogueNodeId('greeting')]!;
    greeting.action = { type: 'UNKNOWN_ACTION' } as never;
    expectIssue(badAction, /unknown dialogue action type/);

    const duplicateChoice = cloneDataset();
    const choices = duplicateChoice.dialogueTrees[0]!.nodes[dialogueNodeId('greeting')]!.choices!;
    choices.push({ id: choices[0]!.id, label: 'Again', action: { type: 'CLOSE' } });
    expectIssue(duplicateChoice, /Duplicate dialogue choice id/);
  });
});

describe('balance, numeric ranges, and initial state validation', () => {
  it('rejects invalid bribe and charity configuration', () => {
    const bribe = cloneDataset();
    bribe.balance.bribe.heatReduction = 0;
    expectIssue(bribe, /bribe\.heatReduction/);

    const negativeBribe = cloneDataset();
    negativeBribe.balance.bribe.heatReduction = -5;
    expectIssue(negativeBribe, /bribe\.heatReduction/);

    const charityMin = cloneDataset();
    charityMin.balance.charity.minDonation = 4;
    expectIssue(charityMin, /minDonation.*>= max\(moneyPerHeatPoint, moneyPerReputationPoint\)/);

    const charityZero = cloneDataset();
    charityZero.balance.charity.moneyPerReputationPoint = 0;
    expectIssue(charityZero, /moneyPerReputationPoint/);
  });

  it('rejects invalid heat decay, proactive bribe, and jail configuration', () => {
    const decayZero = cloneDataset();
    decayZero.balance.heatDecayMinutesPerPoint = 0;
    expectIssue(decayZero, /heatDecayMinutesPerPoint/);

    const decayFractional = cloneDataset();
    decayFractional.balance.heatDecayMinutesPerPoint = 1.5;
    expectIssue(decayFractional, /heatDecayMinutesPerPoint.*integer/);

    const decayMissing = cloneDataset();
    delete (decayMissing.balance as Partial<typeof decayMissing.balance>)
      .heatDecayMinutesPerPoint;
    expectIssue(decayMissing, /heatDecayMinutesPerPoint/);

    const proactiveCost = cloneDataset();
    proactiveCost.balance.proactiveBribe.cost = 0;
    expectIssue(proactiveCost, /proactiveBribe\.cost/);

    const proactiveChance = cloneDataset();
    proactiveChance.balance.proactiveBribe.successChance = 1.2;
    expectIssue(proactiveChance, /proactiveBribe\.successChance/);

    const proactiveReduction = cloneDataset();
    proactiveReduction.balance.proactiveBribe.heatReduction = 0;
    expectIssue(proactiveReduction, /proactiveBribe\.heatReduction/);

    const proactiveFailure = cloneDataset();
    proactiveFailure.balance.proactiveBribe.failureHeatIncrease = 0;
    expectIssue(proactiveFailure, /proactiveBribe\.failureHeatIncrease/);

    const proactiveMinHeatZero = cloneDataset();
    proactiveMinHeatZero.balance.proactiveBribe.minHeat = 0;
    expectIssue(proactiveMinHeatZero, /proactiveBribe\.minHeat/);

    const proactiveMinHeatHigh = cloneDataset();
    proactiveMinHeatHigh.balance.proactiveBribe.minHeat = 100;
    expectIssue(proactiveMinHeatHigh, /proactiveBribe\.minHeat/);

    const proactiveMissing = cloneDataset();
    delete (proactiveMissing.balance as Partial<typeof proactiveMissing.balance>)
      .proactiveBribe;
    expectIssue(proactiveMissing, /proactiveBribe/);

    const sentenceDays = cloneDataset();
    sentenceDays.balance.jail.sentenceDays = 0;
    expectIssue(sentenceDays, /jail\.sentenceDays/);

    const bailCost = cloneDataset();
    bailCost.balance.jail.bailCost = 0;
    expectIssue(bailCost, /jail\.bailCost/);

    const bailTime = cloneDataset();
    bailTime.balance.jail.bailTimeCostMinutes = -1;
    expectIssue(bailTime, /jail\.bailTimeCostMinutes/);

    const bailTimeZero = cloneDataset();
    bailTimeZero.balance.jail.bailTimeCostMinutes = 0;
    expect(validateContent(bailTimeZero)).toEqual([]);

    const moneyPercentLow = cloneDataset();
    moneyPercentLow.balance.jail.confiscateMoneyPercent = -1;
    expectIssue(moneyPercentLow, /jail\.confiscateMoneyPercent/);

    const moneyPercentHigh = cloneDataset();
    moneyPercentHigh.balance.jail.confiscateMoneyPercent = 101;
    expectIssue(moneyPercentHigh, /jail\.confiscateMoneyPercent/);

    const candyPercentFractional = cloneDataset();
    candyPercentFractional.balance.jail.confiscateCandyPercent = 50.5;
    expectIssue(candyPercentFractional, /jail\.confiscateCandyPercent.*integer/);

    const heatAfterHigh = cloneDataset();
    heatAfterHigh.balance.jail.heatAfterBooking = 100;
    expectIssue(heatAfterHigh, /jail\.heatAfterBooking/);

    const heatAfterNegative = cloneDataset();
    heatAfterNegative.balance.jail.heatAfterBooking = -1;
    expectIssue(heatAfterNegative, /jail\.heatAfterBooking/);

    const zeroPercents = cloneDataset();
    zeroPercents.balance.jail.confiscateMoneyPercent = 0;
    zeroPercents.balance.jail.confiscateCandyPercent = 0;
    zeroPercents.balance.jail.heatAfterBooking = 0;
    expect(validateContent(zeroPercents)).toEqual([]);

    const jailMissing = cloneDataset();
    delete (jailMissing.balance as Partial<typeof jailMissing.balance>).jail;
    expectIssue(jailMissing, /jail/);
  });

  it('rejects out-of-range balance values and invalid initial state', () => {
    const baseSuccess = cloneDataset();
    baseSuccess.balance.baseSaleSuccess = 1.2;
    expectIssue(baseSuccess, /baseSaleSuccess/);

    const chanceOrder = cloneDataset();
    chanceOrder.balance.minSuccessChance = 0.8;
    chanceOrder.balance.maxSuccessChance = 0.2;
    expectIssue(chanceOrder, /minSuccessChance.*<= maxSuccessChance/);

    const risk = cloneDataset();
    risk.balance.baseTransactionRisk = 0;
    expectIssue(risk, /baseTransactionRisk/);

    const nonIntegerRisk = cloneDataset();
    nonIntegerRisk.balance.baseTransactionRisk = 1.5;
    expectIssue(nonIntegerRisk, /baseTransactionRisk.*integer/);

    const time = cloneDataset();
    time.balance.restTimeCostMinutes = 0;
    expectIssue(time, /restTimeCostMinutes/);

    const cap = cloneDataset();
    cap.balance.maxInventoryPerItem = 0;
    expectIssue(cap, /maxInventoryPerItem/);

    const initialStock = cloneDataset();
    initialStock.balance.initial.candyQuantity = 31;
    expectIssue(initialStock, /candyQuantity/);

    const initialHeat = cloneDataset();
    initialHeat.balance.initial.heat = 101;
    expectIssue(initialHeat, /initial\.heat/);

    const initialCandy = cloneDataset();
    initialCandy.balance.initial.candyId = itemId('ghost-candy');
    expectIssue(initialCandy, /ghost-candy/);

    const initialMoney = cloneDataset();
    initialMoney.balance.initial.money = -1;
    expectIssue(initialMoney, /initial\.money/);

    const negativeTravel = cloneDataset();
    negativeTravel.balance.travelTimeCostMinutes = -1;
    expectIssue(negativeTravel, /travelTimeCostMinutes/);

    const fractionalTravel = cloneDataset();
    fractionalTravel.balance.travelTimeCostMinutes = 12.5;
    expectIssue(fractionalTravel, /travelTimeCostMinutes.*integer/);

    const missingTravel = cloneDataset();
    delete (missingTravel.balance as Partial<typeof missingTravel.balance>)
      .travelTimeCostMinutes;
    expectIssue(missingTravel, /travelTimeCostMinutes/);

    const zeroTravel = cloneDataset();
    zeroTravel.balance.travelTimeCostMinutes = 0;
    expect(validateContent(zeroTravel)).toEqual([]);
  });

  it('validates skill definitions and channel skill unlock references', () => {
    const duplicate = cloneDataset();
    duplicate.skills.push({ ...duplicate.skills[0]! });
    expectIssue(duplicate, /Duplicate skill id 'smooth-talker'/);

    const emptyName = cloneDataset();
    emptyName.skills[0]!.name = '';
    expectIssue(emptyName, /smooth-talker.*name/);

    const fractionalRank = cloneDataset();
    fractionalRank.skills[0]!.maxRank = 2.5;
    expectIssue(fractionalRank, /maxRank.*integer/);

    const zeroBonus = cloneDataset();
    zeroBonus.skills[0]!.saleSuccessBonusPerRank = 0;
    expectIssue(zeroBonus, /saleSuccessBonusPerRank.*> 0/);

    const negativeBonus = cloneDataset();
    negativeBonus.skills[0]!.saleSuccessBonusPerRank = -0.1;
    expectIssue(negativeBonus, /saleSuccessBonusPerRank/);

    const oversizedBonus = cloneDataset();
    oversizedBonus.skills[0]!.saleSuccessBonusPerRank = 1.5;
    expectIssue(oversizedBonus, /saleSuccessBonusPerRank.*<= 1/);

    const unknownSkill = cloneDataset();
    unknownSkill.channels[0]!.unlockRequirements = [
      { type: 'skill', skillId: 'ghost-skill' as never, rank: 1 },
    ];
    expectIssue(unknownSkill, /unknown skill 'ghost-skill'/);

    const excessiveRank = cloneDataset();
    excessiveRank.channels[0]!.unlockRequirements = [
      { type: 'skill', skillId: 'cold-reader' as never, rank: 4 },
    ];
    expectIssue(excessiveRank, /Unlock skill rank must be <= 3/);

    const validUnlock = cloneDataset();
    validUnlock.channels[0]!.unlockRequirements = [
      { type: 'skill', skillId: 'cold-reader' as never, rank: 3 },
    ];
    expect(validateContent(validUnlock)).toEqual([]);
  });

  it('validates passive channel configuration and passive order time', () => {
    const lockedWithoutRequirements = cloneDataset();
    lockedWithoutRequirements.channels[1]!.unlockRequirements = [];
    expectIssue(
      lockedWithoutRequirements,
      /Locked channels must declare at least one unlock requirement/,
    );

    const activeUpkeep = cloneDataset();
    activeUpkeep.channels[0]!.upkeepCostPerDay = 5;
    expectIssue(activeUpkeep, /Active channels must not declare upkeepCostPerDay/);

    const activeCapacity = cloneDataset();
    activeCapacity.channels[0]!.capacityBonus = 5;
    expectIssue(activeCapacity, /Active channels must not declare capacityBonus/);

    const negativeUpkeep = cloneDataset();
    negativeUpkeep.channels[2]!.upkeepCostPerDay = -1;
    expectIssue(negativeUpkeep, /upkeepCostPerDay/);

    const fractionalCapacity = cloneDataset();
    fractionalCapacity.channels[2]!.capacityBonus = 1.5;
    expectIssue(fractionalCapacity, /capacityBonus.*integer/);

    const negativePassiveTime = cloneDataset();
    negativePassiveTime.balance.passiveSaleTimeCostMinutes = -1;
    expectIssue(negativePassiveTime, /passiveSaleTimeCostMinutes/);

    const fractionalPassiveTime = cloneDataset();
    fractionalPassiveTime.balance.passiveSaleTimeCostMinutes = 1.5;
    expectIssue(fractionalPassiveTime, /passiveSaleTimeCostMinutes.*integer/);

    const zeroPassiveTime = cloneDataset();
    zeroPassiveTime.balance.passiveSaleTimeCostMinutes = 0;
    expect(validateContent(zeroPassiveTime)).toEqual([]);
  });

  it('validates progression balance settings and accepts allowed zero values', () => {
    const negativeXp = cloneDataset();
    negativeXp.balance.xpPerSuccessfulSale = -1;
    expectIssue(negativeXp, /xpPerSuccessfulSale/);

    const fractionalXp = cloneDataset();
    fractionalXp.balance.xpPerSuccessfulSale = 2.5;
    expectIssue(fractionalXp, /xpPerSuccessfulSale.*integer/);

    const zeroLevelXp = cloneDataset();
    zeroLevelXp.balance.xpPerLevel = 0;
    expectIssue(zeroLevelXp, /xpPerLevel/);

    const fractionalLevelXp = cloneDataset();
    fractionalLevelXp.balance.xpPerLevel = 100.5;
    expectIssue(fractionalLevelXp, /xpPerLevel.*integer/);

    const negativeLearnTime = cloneDataset();
    negativeLearnTime.balance.learnSkillTimeCostMinutes = -1;
    expectIssue(negativeLearnTime, /learnSkillTimeCostMinutes/);

    const fractionalLearnTime = cloneDataset();
    fractionalLearnTime.balance.learnSkillTimeCostMinutes = 1.5;
    expectIssue(fractionalLearnTime, /learnSkillTimeCostMinutes.*integer/);

    const zeroAllowed = cloneDataset();
    zeroAllowed.balance.xpPerSuccessfulSale = 0;
    zeroAllowed.balance.learnSkillTimeCostMinutes = 0;
    expect(validateContent(zeroAllowed)).toEqual([]);
  });

  it('rejects invalid item, skill, district, NPC, channel, and supplier values', () => {
    const itemPrice = cloneDataset();
    (itemPrice.items[0] as unknown as { basePrice: number }).basePrice = 0;
    expectIssue(itemPrice, /basePrice/);

    const itemRisk = cloneDataset();
    (itemRisk.items[0] as unknown as { baseRisk: number }).baseRisk = -1;
    expectIssue(itemRisk, /baseRisk/);

    const skill = cloneDataset();
    skill.skills.push({
      id: 'haggling' as never,
      name: 'Haggling',
      maxRank: 0,
      saleSuccessBonusPerRank: 0.01,
    });
    expectIssue(skill, /maxRank/);

    const districtPrice = cloneDataset();
    districtPrice.districts[0]!.priceMultiplier = 0;
    expectIssue(districtPrice, /priceMultiplier/);

    const districtSpawn = cloneDataset();
    districtSpawn.districts[0]!.spawnPoint = { x: 500, y: 96 };
    expectIssue(districtSpawn, /spawnPoint/);

    const npcTrust = cloneDataset();
    npcTrust.npcs[0]!.preferences.trustBonus = 1.5;
    expectIssue(npcTrust, /trustBonus/);

    const channelMode = cloneDataset();
    (channelMode.channels[0] as { mode: string }).mode = 'idle';
    expectIssue(channelMode, /mode must be 'active' or 'passive'/);

    const channelSuccess = cloneDataset();
    channelSuccess.channels[0]!.successBonus = 2;
    expectIssue(channelSuccess, /successBonus/);

    const unlockItem = cloneDataset();
    unlockItem.channels[0]!.unlockRequirements = [
      { type: 'item', itemId: itemId('ghost-item'), quantity: 1 },
    ];
    expectIssue(unlockItem, /ghost-item/);

    const supplierCost = cloneDataset();
    supplierCost.suppliers[0]!.unitCost = 0;
    expectIssue(supplierCost, /unitCost/);
  });
});

describe('map contract validation', () => {
  it('rejects missing maps, missing/reordered layers, and wrong map metadata', () => {
    const noMap = cloneDataset();
    delete noMap.maps.downtown;
    expectIssue(noMap, /missing map 'downtown'/);

    const missingGround = cloneDataset();
    missingGround.maps.downtown!.layers = missingGround.maps.downtown!.layers!.filter(
      (layer) => layer.name !== 'ground',
    );
    expectIssue(missingGround, /ground/);

    const reordered = cloneDataset();
    const layers = reordered.maps.downtown!.layers!;
    [layers[0], layers[1]] = [layers[1]!, layers[0]!];
    expectIssue(reordered, /layers must be exactly ground, collision, objects/);

    const infinite = cloneDataset();
    infinite.maps.downtown!.infinite = true;
    expectIssue(infinite, /finite/);

    const tileSize = cloneDataset();
    tileSize.maps.downtown!.tilewidth = 32;
    expectIssue(tileSize, /tile size/);

    const wrongObjectsType = cloneDataset();
    wrongObjectsType.maps.downtown!.layers![2]!.type = 'objectlayer';
    expectIssue(wrongObjectsType, /objectgroup/);

    const collisionDimensions = cloneDataset();
    collisionDimensions.maps.downtown!.layers![1]!.data!.pop();
    expectIssue(collisionDimensions, /data length/);
  });

  it('rejects external tilesets and tileset metadata mismatches', () => {
    const external = cloneDataset();
    external.maps.downtown!.tilesets![0]!.source = 'tileset-16.tsx';
    expectIssue(external, /External tileset source/);

    const wrongName = cloneDataset();
    wrongName.maps.downtown!.tilesets![0]!.name = 'other';
    expectIssue(wrongName, /Tileset name/);

    const wrongCount = cloneDataset();
    wrongCount.maps.downtown!.tilesets![0]!.tilecount = 32;
    expectIssue(wrongCount, /Tileset tilecount/);

    const wrongColumns = cloneDataset();
    wrongColumns.maps.downtown!.tilesets![0]!.columns = 4;
    expectIssue(wrongColumns, /Tileset columns/);

    const missingTileset = cloneDataset();
    missingTileset.maps.downtown!.tilesets = [];
    expectIssue(missingTileset, /exactly one embedded tileset/);
  });

  it('rejects invalid object markers and marker references', () => {
    const unknownType = cloneDataset();
    objectsOf(unknownType)[1]!.type = 'enemy';
    expectIssue(unknownType, /invalid class\/type 'enemy'/);

    const missingContentId = cloneDataset();
    delete objectsOf(missingContentId)[1]!.properties;
    expectIssue(missingContentId, /missing a nonempty contentId/);

    const unknownNpc = cloneDataset();
    setMarkerContentId(unknownNpc, 1, 'ghost-npc');
    const unknownNpcIssues = issuesOf(unknownNpc).join('\n');
    expect(unknownNpcIssues).toMatch(/ghost-npc/);
    expect(unknownNpcIssues).toMatch(/unknown NPC/);

    const unknownCharity = cloneDataset();
    setMarkerContentId(unknownCharity, 3, 'ghost-charity');
    expectIssue(unknownCharity, /ghost-charity/);

    const unknownSupplier = cloneDataset();
    setMarkerContentId(unknownSupplier, 2, 'ghost-supplier');
    expectIssue(unknownSupplier, /ghost-supplier/);

    const duplicateSpawn = cloneDataset();
    objectsOf(duplicateSpawn).push({
      id: 99,
      name: 'spawn-2',
      type: 'spawn',
      x: 80,
      y: 96,
      properties: [{ name: 'contentId', type: 'string', value: 'downtown' }],
    });
    expectIssue(duplicateSpawn, /exactly one spawn marker/);

    const noSpawn = cloneDataset();
    noSpawn.maps.downtown!.layers![2]!.objects = objectsOf(noSpawn).filter(
      (object) => object.type !== 'spawn',
    );
    expectIssue(noSpawn, /exactly one spawn marker/);

    const mismatchSpawn = cloneDataset();
    objectsOf(mismatchSpawn)[0]!.x = 90;
    expectIssue(mismatchSpawn, /spawn marker position must match/);

    const outside = cloneDataset();
    objectsOf(outside)[1]!.x = 999;
    expectIssue(outside, /outside the map bounds/);

    const exactWidthEdge = cloneDataset();
    objectsOf(exactWidthEdge)[1]!.x = 704;
    expectIssue(exactWidthEdge, /outside the map bounds/);

    const exactHeightEdge = cloneDataset();
    objectsOf(exactHeightEdge)[1]!.y = 416;
    expectIssue(exactHeightEdge, /outside the map bounds/);

    const solidSpawn = cloneDataset();
    solidSpawn.districts[0]!.spawnPoint = { x: 24, y: 24 };
    setObjectPosition(objectsOf(solidSpawn), 0, 24, 24);
    expectIssue(solidSpawn, /spawn point overlaps a solid tile/);

    const bounds = cloneDataset();
    bounds.districts[0]!.bounds.widthPx = 640;
    expectIssue(bounds, /bounds must match map/);
  });
});

describe('malformed content datasets', () => {
  it('returns readable issues instead of throwing for missing or non-array collections', () => {
    const fields = [
      'items',
      'skills',
      'districts',
      'npcs',
      'dialogueTrees',
      'channels',
      'charities',
      'suppliers',
      'maps',
    ] as const;
    for (const field of fields) {
      for (const badValue of [undefined, null, 'not-an-array', 42]) {
        const dataset = cloneDataset();
        (dataset as unknown as Record<string, unknown>)[field] = badValue;
        let issues: ReturnType<typeof validateContent>;
        expect(() => {
          issues = validateContent(dataset);
        }, `${field}=${String(badValue)}`).not.toThrow();
        expect(issues!.length, `${field}=${String(badValue)}`).toBeGreaterThan(0);
        expect(() => new ContentRegistry(dataset)).toThrow(ContentValidationError);
      }
    }
  });

  it('survives malformed dialogue entries, map objects, and district nested fields', () => {
    const dataset = cloneDataset();
    dataset.dialogueTrees = [
      null as never,
      { id: 'broken-tree', startNodeId: null, nodes: null } as never,
    ];
    dataset.npcs = [null as never];
    dataset.charities = [null as never, { id: null } as never];
    dataset.suppliers = [null as never, { id: null } as never];
    const district = dataset.districts[0] as unknown as Record<string, unknown>;
    district.bounds = null;
    district.spawnPoint = null;
    district.npcIds = 'not-an-array';
    district.interactionIds = { bad: true };
    const map = {
      orientation: 'orthogonal',
      infinite: false,
      renderorder: 'right-down',
      width: 20,
      height: 12,
      tilewidth: 16,
      tileheight: 16,
      layers: [
        {
          name: 'ground',
          type: 'tilelayer',
          width: 20,
          height: 12,
          data: Array.from({ length: 240 }, () => 1),
        },
        {
          name: 'collision',
          type: 'tilelayer',
          width: 20,
          height: 12,
          data: Array.from({ length: 240 }, () => 0),
        },
        {
          name: 'objects',
          type: 'objectgroup',
          objects: [null, { type: 'npc', x: 10, y: 10, properties: [null] }],
        },
      ],
      tilesets: 'not-an-array',
    };
    dataset.maps.downtown = map as never;

    let issues: ReturnType<typeof validateContent>;
    expect(() => {
      issues = validateContent(dataset);
    }).not.toThrow();
    expect(issues!.length).toBeGreaterThan(0);
    const text = issues!.map((issue) => `${issue.path}: ${issue.message}`).join('\n');
    expect(text).toMatch(/Dialogue node|Dialogue tree|map object|tileset|npcIds/);
    expect(() => new ContentRegistry(dataset)).toThrow(ContentValidationError);
  });
});

function objectsOf(dataset: ContentDataset) {
  return dataset.maps.downtown!.layers![2]!.objects!;
}

function setMarkerContentId(dataset: ContentDataset, objectIndex: number, value: string): void {
  const object = objectsOf(dataset)[objectIndex]!;
  object.properties = [{ name: 'contentId', type: 'string', value }];
}

function setObjectPosition(
  objects: { x: number; y: number }[],
  index: number,
  x: number,
  y: number,
): void {
  objects[index]!.x = x;
  objects[index]!.y = y;
}
