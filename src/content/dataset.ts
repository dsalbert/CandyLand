import type {
  CandyDefinition,
  ContentDataset,
  TiledMapContract,
} from '@core/content/content-schemas';
import {
  channelId,
  dialogueNodeId,
  dialogueTreeId,
  districtId,
  interactionId,
  itemId,
  npcId,
} from '@core/types/ids';
import { CONTENT_VERSION } from './content-version';

const MAP_WIDTH = 20;
const MAP_HEIGHT = 12;
const TILE_SIZE = 16;

export const downtownMapContract: TiledMapContract = {
  type: 'map',
  orientation: 'orthogonal',
  infinite: false,
  renderorder: 'right-down',
  width: MAP_WIDTH,
  height: MAP_HEIGHT,
  tilewidth: TILE_SIZE,
  tileheight: TILE_SIZE,
  layers: [
    {
      id: 1,
      name: 'ground',
      type: 'tilelayer',
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      data: Array.from({ length: MAP_WIDTH * MAP_HEIGHT }, (_, index) => {
        const x = index % MAP_WIDTH;
        const y = Math.floor(index / MAP_WIDTH);
        const isSidewalkRow = y === 2 || y === 3 || y === 6 || y === 7 || y === 10;
        return isSidewalkRow && x >= 2 && x <= 17 ? 2 : 1;
      }),
      visible: true,
    },
    {
      id: 2,
      name: 'collision',
      type: 'tilelayer',
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      data: Array.from({ length: MAP_WIDTH * MAP_HEIGHT }, (_, index) => {
        const x = index % MAP_WIDTH;
        const y = Math.floor(index / MAP_WIDTH);
        return (x === 1 && y === 1) || (x === 18 && y === 10) ? 1 : 0;
      }),
      visible: true,
    },
    {
      id: 3,
      name: 'objects',
      type: 'objectgroup',
      objects: [
        {
          id: 1,
          name: 'spawn',
          type: 'spawn',
          x: 80,
          y: 96,
          width: 0,
          height: 0,
          properties: [{ name: 'contentId', type: 'string', value: 'downtown' }],
        },
        {
          id: 2,
          name: 'mara',
          type: 'npc',
          x: 112,
          y: 96,
          width: 0,
          height: 0,
          properties: [{ name: 'contentId', type: 'string', value: 'mara' }],
        },
        {
          id: 3,
          name: 'candy-wholesaler',
          type: 'supplier',
          x: 160,
          y: 96,
          width: 0,
          height: 0,
          properties: [{ name: 'contentId', type: 'string', value: 'candy-wholesaler' }],
        },
        {
          id: 4,
          name: 'city-charity',
          type: 'charity',
          x: 208,
          y: 96,
          width: 0,
          height: 0,
          properties: [{ name: 'contentId', type: 'string', value: 'city-charity' }],
        },
      ],
    },
  ],
  tilesets: [
    {
      firstgid: 1,
      name: 'tileset-16',
      tilewidth: 16,
      tileheight: 16,
      margin: 0,
      spacing: 0,
      tilecount: 64,
      columns: 8,
      image: 'assets/tilesets/tileset-16.png',
      imagewidth: 128,
      imageheight: 128,
    },
  ],
};

const sourStrawberry: CandyDefinition = {
  id: itemId('sour-strawberry'),
  kind: 'candy',
  name: 'Sour Strawberry',
  description: 'A tart, sugary strawberry chew.',
  basePrice: 7,
  baseRisk: 1,
  tags: ['fruity', 'sour'],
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
    heatThreshold: 100,
    maxReputation: 100,
    maxInventoryPerItem: 30,
    bribe: {
      cost: 25,
      successChance: 0.5,
      heatReduction: 60,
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
  items: [sourStrawberry],
  skills: [],
  districts: [
    {
      id: districtId('downtown'),
      name: 'Downtown',
      tilemapKey: 'downtown',
      spawnPoint: { x: 80, y: 96 },
      bounds: { widthPx: 320, heightPx: 192 },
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
  ],
  charities: [
    {
      id: interactionId('city-charity'),
      name: 'City Charity',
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
  ],
  maps: {
    downtown: downtownMapContract,
  },
};
