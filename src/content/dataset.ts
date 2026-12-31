import type { CandyDefinition, ContentDataset } from '@core/content/content-schemas';
import {
  channelId,
  dialogueNodeId,
  dialogueTreeId,
  districtId,
  interactionId,
  itemId,
  npcId,
  skillId,
} from '@core/types/ids';
import { CONTENT_VERSION } from './content-version';
import {
  downtownMapContract,
  uptownMapContract,
} from './district-maps';

export { downtownMapContract, uptownMapContract };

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
  maps: {
    downtown: downtownMapContract,
    uptown: uptownMapContract,
  },
};
