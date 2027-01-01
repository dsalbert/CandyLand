import type {
  BuildingDefinition,
  CandyDefinition,
  ContentDataset,
} from '@core/content/content-schemas';
import {
  buildingId,
  channelId,
  cityObjectId,
  dialogueNodeId,
  dialogueTreeId,
  districtId,
  interactionId,
  itemId,
  npcId,
  skillId,
} from '@core/types/ids';
import { buildingMapContracts } from './building-maps';
import { CONTENT_VERSION } from './content-version';
import {
  downtownMapContract,
  uptownMapContract,
} from './district-maps';

export { buildingMapContracts, downtownMapContract, uptownMapContract };

const sourStrawberry: CandyDefinition = {
  id: itemId('sour-strawberry'),
  kind: 'candy',
  name: 'Sour Strawberry',
  description: 'A tart, sugary strawberry chew.',
  basePrice: 7,
  baseRisk: 1,
  tags: ['fruity', 'sour'],
};

const saltedCaramel: CandyDefinition = {
  id: itemId('salted-caramel'),
  kind: 'candy',
  name: 'Salted Caramel',
  description: 'A rich, buttery caramel with a salty finish.',
  basePrice: 9,
  baseRisk: 2,
  tags: ['rich', 'sweet'],
};

export const gameContentDataset: ContentDataset = {
  contentVersion: CONTENT_VERSION,
  balance: {
    baseSaleSuccess: 0.65,
    heatPenaltyPerHeatPoint: 0.002,
    quantityPenaltyPerUnit: 0,
    minSuccessChance: 0.1,
    maxSuccessChance: 0.95,
    tagAffinityBonus: 0.05,
    baseTransactionRisk: 1,
    rejectedSaleRiskMultiplier: 0.5,
    saleTimeCostMinutes: 10,
    restockTimeCostMinutes: 5,
    charityTimeCostMinutes: 5,
    bribeTimeCostMinutes: 5,
    restTimeCostMinutes: 60,
    travelTimeCostMinutes: 30,
    passiveSaleTimeCostMinutes: 20,
    xpPerSuccessfulSale: 20,
    xpPerLevel: 100,
    learnSkillTimeCostMinutes: 15,
    heatDecayMinutesPerPoint: 60,
    heatThreshold: 100,
    maxReputation: 100,
    maxInventoryPerItem: 30,
    bribe: {
      cost: 25,
      successChance: 0.5,
      heatReduction: 60,
    },
    proactiveBribe: {
      cost: 30,
      successChance: 0.6,
      heatReduction: 25,
      failureHeatIncrease: 20,
      minHeat: 1,
    },
    jail: {
      sentenceDays: 1,
      bailCost: 100,
      bailTimeCostMinutes: 10,
      confiscateMoneyPercent: 25,
      confiscateCandyPercent: 50,
      heatAfterBooking: 25,
    },
    court: {
      rounds: 3,
      persuasionToDismiss: 4,
      persuasionToReduce: 2,
      argumentTimeCostMinutes: 10,
      bailReductionPercent: 50,
      bailIncreasePercent: 25,
      extraSentenceDays: 1,
    },
    charity: {
      moneyPerHeatPoint: 1,
      moneyPerReputationPoint: 5,
      minDonation: 5,
    },
    initial: {
      money: 30,
      heat: 0,
      reputation: 0,
      day: 1,
      minutes: 480,
      candyId: itemId('sour-strawberry'),
      candyQuantity: 10,
    },
  },
  items: [sourStrawberry, saltedCaramel],
  skills: [
    {
      id: skillId('smooth-talker'),
      name: 'Smooth Talker',
      maxRank: 5,
      saleSuccessBonusPerRank: 0.03,
    },
    {
      id: skillId('cold-reader'),
      name: 'Cold Reader',
      maxRank: 3,
      saleSuccessBonusPerRank: 0.05,
    },
  ],
  districts: [
    {
      id: districtId('downtown'),
      name: 'Downtown',
      tilemapKey: 'downtown',
      spawnPoint: { x: 80, y: 96 },
      bounds: { widthPx: 704, heightPx: 416 },
      interactionRadiusPx: 24,
      priceMultiplier: 1.0,
      riskMultiplier: 1.0,
      demandBonus: 0,
      npcIds: [npcId('mara')],
      interactionIds: [
        interactionId('city-charity'),
        interactionId('candy-wholesaler'),
      ],
      cityObjectIds: [
        cityObjectId('downtown-plaza-bench'),
        cityObjectId('downtown-park-bench'),
        cityObjectId('downtown-plaza-fountain'),
        cityObjectId('downtown-plaza-clock'),
      ],
      buildingIds: [
        buildingId('downtown-sweet-spot'),
        buildingId('downtown-civic-hall'),
      ],
    },
    {
      id: districtId('uptown'),
      name: 'Uptown',
      tilemapKey: 'uptown',
      spawnPoint: { x: 96, y: 112 },
      bounds: { widthPx: 832, heightPx: 480 },
      interactionRadiusPx: 24,
      priceMultiplier: 1.25,
      riskMultiplier: 1.2,
      demandBonus: 0.05,
      npcIds: [npcId('jules')],
      interactionIds: [
        interactionId('uptown-charity'),
        interactionId('uptown-supplier'),
      ],
      cityObjectIds: [
        cityObjectId('uptown-garden-bench'),
        cityObjectId('uptown-pond-bench'),
        cityObjectId('uptown-garden-fountain'),
        cityObjectId('uptown-civic-clock'),
      ],
      buildingIds: [
        buildingId('uptown-confectionery'),
        buildingId('uptown-marble-gallery'),
      ],
    },
  ],
  npcs: [
    {
      id: npcId('mara'),
      name: 'Mara',
      spriteKey: 'npc-mara',
      dialogueTreeId: dialogueTreeId('mara-dialogue'),
      preferences: {
        candyTags: ['fruity'],
        priceMultiplier: 1.0,
        trustBonus: 0,
      },
    },
    {
      id: npcId('jules'),
      name: 'Jules',
      spriteKey: 'npc-jules',
      dialogueTreeId: dialogueTreeId('jules-dialogue'),
      preferences: {
        candyTags: ['rich', 'sweet'],
        priceMultiplier: 1.0,
        trustBonus: 0,
      },
    },
  ],
  dialogueTrees: [
    {
      id: dialogueTreeId('mara-dialogue'),
      startNodeId: dialogueNodeId('greeting'),
      nodes: {
        [dialogueNodeId('greeting')]: {
          id: dialogueNodeId('greeting'),
          speaker: npcId('mara'),
          text: 'Hey there! Looking to move some sweets?',
          choices: [
            {
              id: 'sell',
              label: 'Sell candy',
              action: {
                type: 'OPEN_STREET_SALE',
                channelId: channelId('street'),
                npcId: npcId('mara'),
              },
            },
            {
              id: 'talk',
              label: 'Talk',
              nextNodeId: dialogueNodeId('chat'),
            },
            {
              id: 'leave',
              label: 'Leave',
              action: { type: 'CLOSE' },
            },
          ],
        },
        [dialogueNodeId('chat')]: {
          id: dialogueNodeId('chat'),
          speaker: npcId('mara'),
          text: 'Word on the street is Sour Strawberry sells fast around here.',
          choices: [
            {
              id: 'back',
              label: 'Back',
              nextNodeId: dialogueNodeId('greeting'),
            },
            {
              id: 'leave',
              label: 'Leave',
              action: { type: 'CLOSE' },
            },
          ],
        },
      },
    },
    {
      id: dialogueTreeId('jules-dialogue'),
      startNodeId: dialogueNodeId('greeting'),
      nodes: {
        [dialogueNodeId('greeting')]: {
          id: dialogueNodeId('greeting'),
          speaker: npcId('jules'),
          text: 'Well, look who wandered uptown. Got something sweet for me?',
          choices: [
            {
              id: 'sell',
              label: 'Sell candy',
              action: {
                type: 'OPEN_STREET_SALE',
                channelId: channelId('street'),
                npcId: npcId('jules'),
              },
            },
            {
              id: 'talk',
              label: 'Talk',
              nextNodeId: dialogueNodeId('chat'),
            },
            {
              id: 'leave',
              label: 'Leave',
              action: { type: 'CLOSE' },
            },
          ],
        },
        [dialogueNodeId('chat')]: {
          id: dialogueNodeId('chat'),
          speaker: npcId('jules'),
          text: 'Uptown tastes are pricey. Rich, sweet candy moves fast up here.',
          choices: [
            {
              id: 'back',
              label: 'Back',
              nextNodeId: dialogueNodeId('greeting'),
            },
            {
              id: 'leave',
              label: 'Leave',
              action: { type: 'CLOSE' },
            },
          ],
        },
      },
    },
  ],
  channels: [
    {
      id: channelId('street'),
      name: 'Street',
      mode: 'active',
      unlockedByDefault: true,
      priceMultiplier: 1.0,
      riskMultiplier: 1.0,
      successBonus: 0,
    },
    {
      id: channelId('internet'),
      name: 'Internet',
      mode: 'passive',
      unlockedByDefault: false,
      unlockRequirements: [{ type: 'money', amount: 80 }],
      priceMultiplier: 0.9,
      riskMultiplier: 0.5,
      successBonus: 0.1,
    },
    {
      id: channelId('home'),
      name: 'Home',
      mode: 'passive',
      unlockedByDefault: false,
      unlockRequirements: [{ type: 'money', amount: 120 }],
      priceMultiplier: 1.0,
      riskMultiplier: 0.5,
      successBonus: 0.05,
      upkeepCostPerDay: 10,
      capacityBonus: 10,
    },
    {
      id: channelId('car'),
      name: 'Car',
      mode: 'passive',
      unlockedByDefault: false,
      unlockRequirements: [{ type: 'money', amount: 200 }],
      priceMultiplier: 1.1,
      riskMultiplier: 0.75,
      successBonus: 0,
      upkeepCostPerDay: 5,
      capacityBonus: 20,
    },
  ],
  charities: [
    {
      id: interactionId('city-charity'),
      name: 'City Charity',
    },
    {
      id: interactionId('uptown-charity'),
      name: 'Uptown Charity',
    },
  ],
  suppliers: [
    {
      id: interactionId('candy-wholesaler'),
      name: 'Candy Wholesaler',
      candyId: itemId('sour-strawberry'),
      unitCost: 2,
      maxStock: 30,
    },
    {
      id: interactionId('uptown-supplier'),
      name: 'Uptown Supplier',
      candyId: itemId('salted-caramel'),
      unitCost: 3,
      maxStock: 30,
    },
  ],
  trialApproaches: [
    {
      id: 'calm-testimony',
      name: 'Calm Testimony',
      description:
        'Give a measured, plain-spoken account of the night in question.',
      successChance: 0.75,
      reputationSuccessBonus: 0,
      persuasionPoints: 1,
    },
    {
      id: 'character-witness',
      name: 'Character Witness',
      description:
        'Call on your standing in the city to vouch for your conduct.',
      successChance: 0.45,
      reputationSuccessBonus: 0.4,
      persuasionPoints: 1,
    },
    {
      id: 'procedural-motion',
      name: 'Procedural Motion',
      description:
        'Challenge the paperwork with a technical motion that could sway the judge.',
      successChance: 0.35,
      reputationSuccessBonus: 0.1,
      persuasionPoints: 2,
    },
  ],
  cityObjects: [
    {
      id: cityObjectId('downtown-plaza-bench'),
      name: 'Plaza Bench',
      prompt: 'E: Sit on Plaza Bench',
      description:
        'A wrought-iron bench facing the plaza fountain. Resting here for an hour lets the city pass by and may cool your heat.',
      action: 'rest',
    },
    {
      id: cityObjectId('downtown-park-bench'),
      name: 'Park Bench',
      prompt: 'E: Sit on Park Bench',
      description:
        'A quiet bench beside the park pond. A short rest here advances time, may cool your heat, and lets daily upkeep settle.',
      action: 'rest',
    },
    {
      id: cityObjectId('downtown-plaza-fountain'),
      name: 'Candy Plaza Fountain',
      prompt: 'E: Inspect Candy Plaza Fountain',
      description:
        'Coins glint beneath the fountain water. A brass plaque reads: "Wish sweetly, spend wisely."',
      action: 'inspect',
    },
    {
      id: cityObjectId('downtown-plaza-clock'),
      name: 'Plaza Clock',
      prompt: 'E: Inspect Plaza Clock',
      description:
        'A tall civic clock keeps perfect action-time. Its hands only move when you do something that takes time.',
      action: 'inspect',
    },
    {
      id: cityObjectId('uptown-garden-bench'),
      name: 'Garden Bench',
      prompt: 'E: Sit on Garden Bench',
      description:
        'A marble garden bench beside the uptown fountain. Resting here for an hour may cool your heat and settle daily upkeep.',
      action: 'rest',
    },
    {
      id: cityObjectId('uptown-pond-bench'),
      name: 'Pond Bench',
      prompt: 'E: Sit on Pond Bench',
      description:
        'A shaded bench overlooking the uptown pond. A quiet hour here advances time and may cool your heat.',
      action: 'rest',
    },
    {
      id: cityObjectId('uptown-garden-fountain'),
      name: 'Garden Fountain',
      prompt: 'E: Inspect Garden Fountain',
      description:
        'The uptown garden fountain sparkles in the afternoon light. A small plaque dedicates it to "the sweetest neighborhood."',
      action: 'inspect',
    },
    {
      id: cityObjectId('uptown-civic-clock'),
      name: 'Civic Hall Clock',
      prompt: 'E: Inspect Civic Hall Clock',
      description:
        'The civic hall clock looms over the forecourt. A brass notice promises that court is always in session during action-time.',
      action: 'inspect',
    },
  ],
  buildings: [
    {
      id: buildingId('downtown-sweet-spot'),
      name: 'Sweet Spot Candy Shop',
      districtId: districtId('downtown'),
      exteriorPosition: { x: 104, y: 88 },
      prompt: 'E: Enter Sweet Spot Candy Shop',
      description:
        'Walls of striped candy jars and a polished counter make this the sweetest shop downtown.',
      interiorTilemapKey: 'sweet-spot-candy-shop-interior',
      interiorBounds: { widthPx: 160, heightPx: 112 },
      interiorSpawn: { x: 88, y: 56 },
      interiorExit: { x: 88, y: 88 },
      exitPrompt: 'E: Exit to Downtown',
    },
    {
      id: buildingId('downtown-civic-hall'),
      name: 'Downtown Civic Hall',
      districtId: districtId('downtown'),
      exteriorPosition: { x: 600, y: 360 },
      prompt: 'E: Enter Downtown Civic Hall',
      description:
        'A marble lobby with brass trim and civic banners. The city runs on sweet paperwork here.',
      interiorTilemapKey: 'downtown-civic-hall-interior',
      interiorBounds: { widthPx: 192, heightPx: 128 },
      interiorSpawn: { x: 104, y: 72 },
      interiorExit: { x: 104, y: 104 },
      exitPrompt: 'E: Exit to Downtown',
    },
    {
      id: buildingId('uptown-confectionery'),
      name: 'Uptown Confectionery',
      districtId: districtId('uptown'),
      exteriorPosition: { x: 488, y: 264 },
      prompt: 'E: Enter Uptown Confectionery',
      description:
        'A pastel showroom of gold-trimmed cases presenting Uptown\'s most elegant sweets.',
      interiorTilemapKey: 'uptown-confectionery-interior',
      interiorBounds: { widthPx: 160, heightPx: 128 },
      interiorSpawn: { x: 88, y: 72 },
      interiorExit: { x: 88, y: 104 },
      exitPrompt: 'E: Exit to Uptown',
    },
    {
      id: buildingId('uptown-marble-gallery'),
      name: 'Uptown Marble Gallery',
      districtId: districtId('uptown'),
      exteriorPosition: { x: 72, y: 424 },
      prompt: 'E: Enter Uptown Marble Gallery',
      description:
        'A quiet marble gallery of candy-wrapper art, marble hearts, and polished floors.',
      interiorTilemapKey: 'uptown-marble-gallery-interior',
      interiorBounds: { widthPx: 192, heightPx: 112 },
      interiorSpawn: { x: 104, y: 56 },
      interiorExit: { x: 104, y: 88 },
      exitPrompt: 'E: Exit to Uptown',
    },
  ] satisfies BuildingDefinition[],
  maps: {
    downtown: downtownMapContract,
    uptown: uptownMapContract,
    ...buildingMapContracts,
  },
};
