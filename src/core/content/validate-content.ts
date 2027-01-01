import type {
  BalanceConfig,
  BuildingDefinition,
  CandyDefinition,
  ContentDataset,
  DialogueChoice,
  DialogueNodeDefinition,
  DialogueTreeDefinition,
  DistrictDefinition,
  NpcDefinition,
  TiledMapContract,
  UnlockRequirement,
} from '@core/content/content-schemas';
import type { ContentValidationIssue } from '@core/content/content-errors';
import { ContentValidationError } from '@core/content/content-errors';
import {
  validateDistrictMap,
  validateInteriorMap,
} from '@core/content/map-validation';

type PushIssue = (path: string, message: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function checkString(value: unknown, path: string, label: string, push: PushIssue): void {
  if (!nonEmptyString(value)) {
    push(path, `${label} must be a nonempty string.`);
  }
}

function checkNumberRange(
  value: unknown,
  path: string,
  label: string,
  min: number,
  max: number | undefined,
  integer: boolean,
  push: PushIssue,
): void {
  if (!isFiniteNumber(value)) {
    push(path, `${label} must be a finite number.`);
    return;
  }
  if (integer && !Number.isInteger(value)) {
    push(path, `${label} must be an integer.`);
  }
  if (value < min) {
    push(path, `${label} must be >= ${min}.`);
  }
  if (max !== undefined && value > max) {
    push(path, `${label} must be <= ${max}.`);
  }
}

function validateUniqueIds<T extends { id: string }>(
  entries: readonly T[],
  collectionPath: string,
  label: string,
  push: PushIssue,
): Map<string, T> {
  const map = new Map<string, T>();
  for (const entry of entries) {
    if (!isRecord(entry) || !nonEmptyString(entry.id)) {
      push(`${collectionPath}[?].id`, `${label} id must be a nonempty string.`);
      continue;
    }
    if (map.has(entry.id)) {
      push(
        `${collectionPath}.${entry.id}`,
        `Duplicate ${label} id '${entry.id}'.`,
      );
    } else {
      map.set(entry.id, entry);
    }
  }
  return map;
}

function validateDialogueAction(
  action: unknown,
  path: string,
  context: string,
  channelIds: ReadonlySet<string>,
  npcIds: ReadonlySet<string>,
  supplierIds: ReadonlySet<string>,
  push: PushIssue,
): void {
  if (!isRecord(action) || typeof action.type !== 'string') {
    push(path, `${context} action must be an object with a type.`);
    return;
  }
  if (action.type === 'CLOSE') return;
  if (action.type === 'OPEN_STREET_SALE') {
    if (!nonEmptyString(action.channelId) || !channelIds.has(action.channelId)) {
      push(
        path,
        `${context} OPEN_STREET_SALE action references unknown channel '${String(action.channelId ?? '')}'.`,
      );
    }
    if (!nonEmptyString(action.npcId) || !npcIds.has(action.npcId)) {
      push(
        path,
        `${context} OPEN_STREET_SALE action references unknown NPC '${String(action.npcId ?? '')}'.`,
      );
    }
    return;
  }
  if (action.type === 'OPEN_SUPPLIER') {
    if (!nonEmptyString(action.supplierId) || !supplierIds.has(action.supplierId)) {
      push(
        path,
        `${context} OPEN_SUPPLIER action references unknown supplier '${String(action.supplierId ?? '')}'.`,
      );
    }
    return;
  }
  push(
    path,
    `${context} has unknown dialogue action type '${String(action.type)}'.`,
  );
}

function validateDialogueTrees(
  dialogueTrees: readonly DialogueTreeDefinition[],
  channelIds: ReadonlySet<string>,
  npcIds: ReadonlySet<string>,
  supplierIds: ReadonlySet<string>,
  push: PushIssue,
): void {
  for (let treeIndex = 0; treeIndex < dialogueTrees.length; treeIndex += 1) {
    const tree = dialogueTrees[treeIndex];
    const path = `dialogueTrees[${treeIndex}]`;
    if (!isRecord(tree)) {
      push(path, 'Dialogue tree must be an object.');
      continue;
    }
    const treeId = nonEmptyString(tree.id) ? tree.id : `#${treeIndex}`;
    const treePath = `dialogueTrees.${treeId}`;
    checkString(tree.id, `${treePath}.id`, 'Dialogue tree id', push);
    const nodesRecord: Record<string, unknown> | undefined = isRecord(tree.nodes)
      ? (tree.nodes as unknown as Record<string, unknown>)
      : undefined;
    if (!nodesRecord) {
      push(`${treePath}.nodes`, `Dialogue tree '${treeId}' must have a nodes map.`);
      continue;
    }
    const nodeKeys = Object.keys(nodesRecord);
    if (nodeKeys.length === 0) {
      push(`${treePath}.nodes`, `Dialogue tree '${treeId}' must contain at least one node.`);
    }
    if (!nonEmptyString(tree.startNodeId)) {
      push(`${treePath}.startNodeId`, `Dialogue tree '${treeId}' must have a start node.`);
    } else if (!Object.prototype.hasOwnProperty.call(nodesRecord, tree.startNodeId)) {
      push(
        `${treePath}.startNodeId`,
        `Dialogue tree '${treeId}' references missing start node '${tree.startNodeId}'.`,
      );
    }

    for (const nodeKey of nodeKeys) {
      const rawNode = nodesRecord[nodeKey];
      const nodePath = `${treePath}.nodes.${nodeKey}`;
      if (!isRecord(rawNode)) {
        push(nodePath, `Dialogue node '${nodeKey}' must be an object.`);
        continue;
      }
      const node = rawNode as unknown as DialogueNodeDefinition;
      if (node.id !== nodeKey) {
        push(
          `${nodePath}.id`,
          `Dialogue node key '${nodeKey}' must match node.id '${String(node.id)}'.`,
        );
      }
      if (
        node.speaker !== 'player' &&
        (!nonEmptyString(node.speaker) || !npcIds.has(node.speaker))
      ) {
        push(
          `${nodePath}.speaker`,
          `Dialogue node '${nodeKey}' in tree '${treeId}' references unknown speaker '${String(node.speaker ?? '')}'.`,
        );
      }
      if (typeof node.text !== 'string' || node.text.length === 0) {
        push(
          `${nodePath}.text`,
          `Dialogue node '${nodeKey}' in tree '${treeId}' must have text.`,
        );
      }
      if (
        node.nextNodeId !== undefined &&
        (!nonEmptyString(node.nextNodeId) ||
          !Object.prototype.hasOwnProperty.call(nodesRecord, node.nextNodeId))
      ) {
        push(
          `${nodePath}.nextNodeId`,
          `Dialogue node '${nodeKey}' in tree '${treeId}' references missing next node '${String(node.nextNodeId)}'.`,
        );
      }
      if (node.action !== undefined) {
        validateDialogueAction(
          node.action,
          `${nodePath}.action`,
          `Dialogue node '${nodeKey}' in tree '${treeId}'`,
          channelIds,
          npcIds,
          supplierIds,
          push,
        );
      }
      if (node.choices !== undefined) {
        if (!Array.isArray(node.choices)) {
          push(`${nodePath}.choices`, `Dialogue node '${nodeKey}' choices must be an array.`);
        } else {
          const choiceIds = new Set<string>();
          for (let choiceIndex = 0; choiceIndex < node.choices.length; choiceIndex += 1) {
            const rawChoice = node.choices[choiceIndex] as unknown;
            const choicePath = `${nodePath}.choices[${choiceIndex}]`;
            if (!isRecord(rawChoice)) {
              push(choicePath, 'Dialogue choice must be an object.');
              continue;
            }
            const choice = rawChoice as unknown as DialogueChoice;
            if (!nonEmptyString(choice.id)) {
              push(`${choicePath}.id`, 'Dialogue choice id must be a nonempty string.');
            } else if (choiceIds.has(choice.id)) {
              push(
                `${choicePath}.id`,
                `Duplicate dialogue choice id '${choice.id}' in node '${nodeKey}'.`,
              );
            } else {
              choiceIds.add(choice.id);
            }
            if (!nonEmptyString(choice.label)) {
              push(`${choicePath}.label`, 'Dialogue choice label must be a nonempty string.');
            }
            if (choice.nextNodeId === undefined && choice.action === undefined) {
              push(
                choicePath,
                `Dialogue choice '${String(choice.id ?? choiceIndex)}' must have a nextNodeId or action.`,
              );
            }
            if (
              choice.nextNodeId !== undefined &&
              (!nonEmptyString(choice.nextNodeId) ||
                !Object.prototype.hasOwnProperty.call(nodesRecord, choice.nextNodeId))
            ) {
              push(
                `${choicePath}.nextNodeId`,
                `Dialogue choice in node '${nodeKey}' references missing next node '${String(choice.nextNodeId)}'.`,
              );
            }
            if (choice.action !== undefined) {
              validateDialogueAction(
                choice.action,
                `${choicePath}.action`,
                `Dialogue choice '${String(choice.id ?? choiceIndex)}' in node '${nodeKey}'`,
                channelIds,
                npcIds,
                supplierIds,
                push,
              );
            }
          }
        }
      }
    }

    if (
      nonEmptyString(tree.startNodeId) &&
      Object.prototype.hasOwnProperty.call(nodesRecord, tree.startNodeId)
    ) {
      const reachable = new Set<string>();
      const queue: string[] = [tree.startNodeId];
      while (queue.length > 0) {
        const key = queue.shift()!;
        if (reachable.has(key)) continue;
        reachable.add(key);
        const rawNode = nodesRecord[key];
        if (!isRecord(rawNode)) continue;
        const node = rawNode as unknown as DialogueNodeDefinition;
        if (nonEmptyString(node.nextNodeId) && !reachable.has(node.nextNodeId)) {
          queue.push(node.nextNodeId);
        }
        if (Array.isArray(node.choices)) {
          for (const choice of node.choices) {
            if (
              isRecord(choice) &&
              nonEmptyString(choice.nextNodeId) &&
              !reachable.has(choice.nextNodeId)
            ) {
              queue.push(choice.nextNodeId);
            }
          }
        }
      }
      for (const nodeKey of nodeKeys) {
        if (!reachable.has(nodeKey)) {
          push(
            `${treePath}.nodes.${nodeKey}`,
            `Dialogue node '${nodeKey}' in tree '${treeId}' is unreachable from start node '${tree.startNodeId}'.`,
          );
        }
      }
    }
  }
}

function validateBalance(dataset: ContentDataset, push: PushIssue): void {
  const balance = dataset.balance as Partial<BalanceConfig> | undefined;
  if (!isRecord(balance)) {
    push('balance', 'Balance configuration must be an object.');
    return;
  }
  checkNumberRange(balance.baseSaleSuccess, 'balance.baseSaleSuccess', 'baseSaleSuccess', 0, 1, false, push);
  checkNumberRange(balance.heatPenaltyPerHeatPoint, 'balance.heatPenaltyPerHeatPoint', 'heatPenaltyPerHeatPoint', 0, undefined, false, push);
  checkNumberRange(balance.quantityPenaltyPerUnit, 'balance.quantityPenaltyPerUnit', 'quantityPenaltyPerUnit', 0, undefined, false, push);
  checkNumberRange(balance.minSuccessChance, 'balance.minSuccessChance', 'minSuccessChance', 0, 1, false, push);
  checkNumberRange(balance.maxSuccessChance, 'balance.maxSuccessChance', 'maxSuccessChance', 0, 1, false, push);
  if (
    isFiniteNumber(balance.minSuccessChance) &&
    isFiniteNumber(balance.maxSuccessChance) &&
    balance.minSuccessChance > balance.maxSuccessChance
  ) {
    push('balance.minSuccessChance', 'minSuccessChance must be <= maxSuccessChance.');
  }
  checkNumberRange(balance.tagAffinityBonus, 'balance.tagAffinityBonus', 'tagAffinityBonus', 0, 1, false, push);
  checkNumberRange(balance.baseTransactionRisk, 'balance.baseTransactionRisk', 'baseTransactionRisk', 1, undefined, true, push);
  checkNumberRange(balance.rejectedSaleRiskMultiplier, 'balance.rejectedSaleRiskMultiplier', 'rejectedSaleRiskMultiplier', 0, undefined, false, push);
  if (isFiniteNumber(balance.rejectedSaleRiskMultiplier) && balance.rejectedSaleRiskMultiplier <= 0) {
    push('balance.rejectedSaleRiskMultiplier', 'rejectedSaleRiskMultiplier must be > 0.');
  }
  checkNumberRange(balance.saleTimeCostMinutes, 'balance.saleTimeCostMinutes', 'saleTimeCostMinutes', 0, undefined, true, push);
  checkNumberRange(balance.restockTimeCostMinutes, 'balance.restockTimeCostMinutes', 'restockTimeCostMinutes', 0, undefined, true, push);
  checkNumberRange(balance.charityTimeCostMinutes, 'balance.charityTimeCostMinutes', 'charityTimeCostMinutes', 0, undefined, true, push);
  checkNumberRange(balance.bribeTimeCostMinutes, 'balance.bribeTimeCostMinutes', 'bribeTimeCostMinutes', 0, undefined, true, push);
  checkNumberRange(balance.restTimeCostMinutes, 'balance.restTimeCostMinutes', 'restTimeCostMinutes', 1, undefined, true, push);
  checkNumberRange(balance.travelTimeCostMinutes, 'balance.travelTimeCostMinutes', 'travelTimeCostMinutes', 0, undefined, true, push);
  checkNumberRange(balance.passiveSaleTimeCostMinutes, 'balance.passiveSaleTimeCostMinutes', 'passiveSaleTimeCostMinutes', 0, undefined, true, push);
  checkNumberRange(balance.xpPerSuccessfulSale, 'balance.xpPerSuccessfulSale', 'xpPerSuccessfulSale', 0, undefined, true, push);
  checkNumberRange(balance.xpPerLevel, 'balance.xpPerLevel', 'xpPerLevel', 1, undefined, true, push);
  checkNumberRange(balance.learnSkillTimeCostMinutes, 'balance.learnSkillTimeCostMinutes', 'learnSkillTimeCostMinutes', 0, undefined, true, push);
  checkNumberRange(balance.heatDecayMinutesPerPoint, 'balance.heatDecayMinutesPerPoint', 'heatDecayMinutesPerPoint', 1, undefined, true, push);
  if (balance.heatThreshold !== 100) {
    push('balance.heatThreshold', 'heatThreshold must be 100 for the vertical slice.');
  }
  checkNumberRange(balance.maxReputation, 'balance.maxReputation', 'maxReputation', 1, 100, true, push);
  checkNumberRange(balance.maxInventoryPerItem, 'balance.maxInventoryPerItem', 'maxInventoryPerItem', 1, undefined, true, push);

  const bribe = balance.bribe as Partial<BalanceConfig['bribe']> | undefined;
  if (!isRecord(bribe)) {
    push('balance.bribe', 'Bribe configuration must be an object.');
  } else {
    checkNumberRange(bribe.cost, 'balance.bribe.cost', 'bribe.cost', 1, undefined, true, push);
    checkNumberRange(bribe.successChance, 'balance.bribe.successChance', 'bribe.successChance', 0, 1, false, push);
    if (!isInteger(bribe.heatReduction) || bribe.heatReduction < 1) {
      push(
        'balance.bribe.heatReduction',
        'bribe.heatReduction must be an integer >= 1.',
      );
    }
  }

  const belowThresholdMax =
    isFiniteNumber(balance.heatThreshold) && balance.heatThreshold >= 1
      ? balance.heatThreshold - 1
      : 99;

  const proactiveBribe = balance.proactiveBribe as
    | Partial<BalanceConfig['proactiveBribe']>
    | undefined;
  if (!isRecord(proactiveBribe)) {
    push('balance.proactiveBribe', 'Proactive bribe configuration must be an object.');
  } else {
    checkNumberRange(
      proactiveBribe.cost,
      'balance.proactiveBribe.cost',
      'proactiveBribe.cost',
      1,
      undefined,
      true,
      push,
    );
    checkNumberRange(
      proactiveBribe.successChance,
      'balance.proactiveBribe.successChance',
      'proactiveBribe.successChance',
      0,
      1,
      false,
      push,
    );
    checkNumberRange(
      proactiveBribe.heatReduction,
      'balance.proactiveBribe.heatReduction',
      'proactiveBribe.heatReduction',
      1,
      undefined,
      true,
      push,
    );
    checkNumberRange(
      proactiveBribe.failureHeatIncrease,
      'balance.proactiveBribe.failureHeatIncrease',
      'proactiveBribe.failureHeatIncrease',
      1,
      undefined,
      true,
      push,
    );
    checkNumberRange(
      proactiveBribe.minHeat,
      'balance.proactiveBribe.minHeat',
      'proactiveBribe.minHeat',
      1,
      belowThresholdMax,
      true,
      push,
    );
  }

  const jail = balance.jail as Partial<BalanceConfig['jail']> | undefined;
  if (!isRecord(jail)) {
    push('balance.jail', 'Jail configuration must be an object.');
  } else {
    checkNumberRange(jail.sentenceDays, 'balance.jail.sentenceDays', 'jail.sentenceDays', 1, undefined, true, push);
    checkNumberRange(jail.bailCost, 'balance.jail.bailCost', 'jail.bailCost', 1, undefined, true, push);
    checkNumberRange(
      jail.bailTimeCostMinutes,
      'balance.jail.bailTimeCostMinutes',
      'jail.bailTimeCostMinutes',
      0,
      undefined,
      true,
      push,
    );
    checkNumberRange(
      jail.confiscateMoneyPercent,
      'balance.jail.confiscateMoneyPercent',
      'jail.confiscateMoneyPercent',
      0,
      100,
      true,
      push,
    );
    checkNumberRange(
      jail.confiscateCandyPercent,
      'balance.jail.confiscateCandyPercent',
      'jail.confiscateCandyPercent',
      0,
      100,
      true,
      push,
    );
    checkNumberRange(
      jail.heatAfterBooking,
      'balance.jail.heatAfterBooking',
      'jail.heatAfterBooking',
      0,
      belowThresholdMax,
      true,
      push,
    );
  }

  const court = balance.court as Partial<BalanceConfig['court']> | undefined;
  if (!isRecord(court)) {
    push('balance.court', 'Court configuration must be an object.');
  } else {
    checkNumberRange(court.rounds, 'balance.court.rounds', 'court.rounds', 1, undefined, true, push);
    checkNumberRange(
      court.persuasionToDismiss,
      'balance.court.persuasionToDismiss',
      'court.persuasionToDismiss',
      1,
      undefined,
      true,
      push,
    );
    checkNumberRange(
      court.persuasionToReduce,
      'balance.court.persuasionToReduce',
      'court.persuasionToReduce',
      1,
      undefined,
      true,
      push,
    );
    if (
      isInteger(court.persuasionToDismiss) &&
      isInteger(court.persuasionToReduce) &&
      court.persuasionToReduce >= court.persuasionToDismiss
    ) {
      push(
        'balance.court.persuasionToReduce',
        'court.persuasionToReduce must be < court.persuasionToDismiss.',
      );
    }
    checkNumberRange(
      court.argumentTimeCostMinutes,
      'balance.court.argumentTimeCostMinutes',
      'court.argumentTimeCostMinutes',
      0,
      undefined,
      true,
      push,
    );
    checkNumberRange(
      court.bailReductionPercent,
      'balance.court.bailReductionPercent',
      'court.bailReductionPercent',
      0,
      100,
      true,
      push,
    );
    checkNumberRange(
      court.bailIncreasePercent,
      'balance.court.bailIncreasePercent',
      'court.bailIncreasePercent',
      0,
      100,
      true,
      push,
    );
    checkNumberRange(
      court.extraSentenceDays,
      'balance.court.extraSentenceDays',
      'court.extraSentenceDays',
      0,
      undefined,
      true,
      push,
    );
  }

  const charity = balance.charity as Partial<BalanceConfig['charity']> | undefined;
  if (!isRecord(charity)) {
    push('balance.charity', 'Charity configuration must be an object.');
  } else {
    checkNumberRange(charity.moneyPerHeatPoint, 'balance.charity.moneyPerHeatPoint', 'charity.moneyPerHeatPoint', 1, undefined, true, push);
    checkNumberRange(charity.moneyPerReputationPoint, 'balance.charity.moneyPerReputationPoint', 'charity.moneyPerReputationPoint', 1, undefined, true, push);
    checkNumberRange(charity.minDonation, 'balance.charity.minDonation', 'charity.minDonation', 1, undefined, true, push);
    if (
      isInteger(charity.moneyPerHeatPoint) &&
      isInteger(charity.moneyPerReputationPoint) &&
      isInteger(charity.minDonation) &&
      charity.minDonation < Math.max(charity.moneyPerHeatPoint, charity.moneyPerReputationPoint)
    ) {
      push(
        'balance.charity.minDonation',
        'charity.minDonation must be >= max(moneyPerHeatPoint, moneyPerReputationPoint).',
      );
    }
  }

  const initial = balance.initial as Partial<BalanceConfig['initial']> | undefined;
  if (!isRecord(initial)) {
    push('balance.initial', 'Initial state configuration must be an object.');
  } else {
    checkNumberRange(initial.money, 'balance.initial.money', 'initial.money', 0, undefined, true, push);
    checkNumberRange(initial.heat, 'balance.initial.heat', 'initial.heat', 0, 100, true, push);
    if (isInteger(initial.heat) && balance.heatThreshold === 100 && initial.heat > balance.heatThreshold) {
      push('balance.initial.heat', 'initial.heat must be <= heatThreshold.');
    }
    if (isInteger(balance.maxReputation)) {
      checkNumberRange(initial.reputation, 'balance.initial.reputation', 'initial.reputation', 0, balance.maxReputation, true, push);
    } else {
      checkNumberRange(initial.reputation, 'balance.initial.reputation', 'initial.reputation', 0, 100, true, push);
    }
    checkNumberRange(initial.day, 'balance.initial.day', 'initial.day', 1, undefined, true, push);
    checkNumberRange(initial.minutes, 'balance.initial.minutes', 'initial.minutes', 0, 1439, true, push);
    checkString(initial.candyId, 'balance.initial.candyId', 'initial.candyId', push);
    checkNumberRange(initial.candyQuantity, 'balance.initial.candyQuantity', 'initial.candyQuantity', 0, undefined, true, push);
    if (isInteger(balance.maxInventoryPerItem) && isInteger(initial.candyQuantity) && initial.candyQuantity > balance.maxInventoryPerItem) {
      push(
        'balance.initial.candyQuantity',
        `initial.candyQuantity must be <= maxInventoryPerItem (${balance.maxInventoryPerItem}).`,
      );
    }
  }
}

export function validateContent(dataset: ContentDataset): ContentValidationIssue[] {
  const issues: ContentValidationIssue[] = [];
  const push: PushIssue = (path, message) => {
    issues.push({ path, message });
  };
  if (!isRecord(dataset)) {
    return [{ path: '', message: 'Content dataset must be an object.' }];
  }
  checkString(dataset.contentVersion, 'contentVersion', 'contentVersion', push);

  const items = Array.isArray(dataset.items) ? dataset.items : [];
  if (!Array.isArray(dataset.items)) push('items', 'items must be an array.');
  const skills = Array.isArray(dataset.skills) ? dataset.skills : [];
  if (!Array.isArray(dataset.skills)) push('skills', 'skills must be an array.');
  const districts = Array.isArray(dataset.districts) ? dataset.districts : [];
  if (!Array.isArray(dataset.districts)) push('districts', 'districts must be an array.');
  const npcs = Array.isArray(dataset.npcs) ? dataset.npcs : [];
  if (!Array.isArray(dataset.npcs)) push('npcs', 'npcs must be an array.');
  const dialogueTrees = Array.isArray(dataset.dialogueTrees) ? dataset.dialogueTrees : [];
  if (!Array.isArray(dataset.dialogueTrees)) push('dialogueTrees', 'dialogueTrees must be an array.');
  const channels = Array.isArray(dataset.channels) ? dataset.channels : [];
  if (!Array.isArray(dataset.channels)) push('channels', 'channels must be an array.');
  const charities = Array.isArray(dataset.charities) ? dataset.charities : [];
  if (!Array.isArray(dataset.charities)) push('charities', 'charities must be an array.');
  const suppliers = Array.isArray(dataset.suppliers) ? dataset.suppliers : [];
  if (!Array.isArray(dataset.suppliers)) push('suppliers', 'suppliers must be an array.');
  const trialApproaches = Array.isArray(dataset.trialApproaches)
    ? dataset.trialApproaches
    : [];
  if (!Array.isArray(dataset.trialApproaches)) {
    push('trialApproaches', 'trialApproaches must be an array.');
  }
  const cityObjects = Array.isArray(dataset.cityObjects) ? dataset.cityObjects : [];
  if (!Array.isArray(dataset.cityObjects)) push('cityObjects', 'cityObjects must be an array.');
  const buildings = Array.isArray(dataset.buildings) ? dataset.buildings : [];
  if (!Array.isArray(dataset.buildings)) push('buildings', 'buildings must be an array.');

  validateBalance(dataset, push);

  const itemsById = validateUniqueIds(items, 'items', 'item', push);
  for (const item of items) {
    if (!isRecord(item)) continue;
    const path = `items.${String(item.id)}`;
    checkString(item.id, `${path}.id`, 'Item id', push);
    if (item.kind !== 'candy' && item.kind !== 'consumable') {
      push(
        `${path}.kind`,
        `Item '${String(item.id)}' has invalid kind '${String(item.kind)}'; MVP ItemKind is 'candy' | 'consumable'.`,
      );
    }
    checkString(item.name, `${path}.name`, 'Item name', push);
    if (typeof item.description !== 'string') {
      push(`${path}.description`, `Item '${String(item.id)}' description must be a string.`);
    }
    if (item.kind === 'candy') {
      const candy = item as unknown as CandyDefinition;
      checkNumberRange(candy.basePrice, `${path}.basePrice`, 'Candy basePrice', 1, undefined, true, push);
      checkNumberRange(candy.baseRisk, `${path}.baseRisk`, 'Candy baseRisk', 0, undefined, true, push);
      if (!Array.isArray(candy.tags)) {
        push(`${path}.tags`, `Candy '${String(item.id)}' tags must be an array.`);
      } else {
        for (const tag of candy.tags) {
          if (!nonEmptyString(tag)) {
            push(`${path}.tags`, `Candy '${String(item.id)}' tags must be nonempty strings.`);
            break;
          }
        }
      }
    }
  }
  const candyIds = new Set<string>();
  for (const item of items) {
    if (isRecord(item) && item.kind === 'candy' && typeof item.id === 'string') {
      candyIds.add(item.id);
    }
  }

  const skillsById = validateUniqueIds(skills, 'skills', 'skill', push);
  for (const skill of skills) {
    if (!isRecord(skill)) continue;
    const path = `skills.${String(skill.id)}`;
    checkString(skill.id, `${path}.id`, 'Skill id', push);
    checkString(skill.name, `${path}.name`, 'Skill name', push);
    checkNumberRange(skill.maxRank, `${path}.maxRank`, 'Skill maxRank', 1, undefined, true, push);
    checkNumberRange(skill.saleSuccessBonusPerRank, `${path}.saleSuccessBonusPerRank`, 'Skill saleSuccessBonusPerRank', 0, 1, false, push);
    if (
      isFiniteNumber(skill.saleSuccessBonusPerRank) &&
      skill.saleSuccessBonusPerRank <= 0
    ) {
      push(
        `${path}.saleSuccessBonusPerRank`,
        'Skill saleSuccessBonusPerRank must be > 0.',
      );
    }
  }

  validateUniqueIds(channels, 'channels', 'channel', push);
  for (const channel of channels) {
    if (!isRecord(channel)) continue;
    const path = `channels.${String(channel.id)}`;
    checkString(channel.id, `${path}.id`, 'Channel id', push);
    checkString(channel.name, `${path}.name`, 'Channel name', push);
    if (channel.mode !== 'active' && channel.mode !== 'passive') {
      push(`${path}.mode`, `Channel '${String(channel.id)}' mode must be 'active' or 'passive'.`);
    }
    if (typeof channel.unlockedByDefault !== 'boolean') {
      push(`${path}.unlockedByDefault`, `Channel '${String(channel.id)}' unlockedByDefault must be a boolean.`);
    }
    checkNumberRange(channel.priceMultiplier, `${path}.priceMultiplier`, 'Channel priceMultiplier', 0, undefined, false, push);
    if (isFiniteNumber(channel.priceMultiplier) && channel.priceMultiplier <= 0) {
      push(`${path}.priceMultiplier`, 'Channel priceMultiplier must be > 0.');
    }
    checkNumberRange(channel.riskMultiplier, `${path}.riskMultiplier`, 'Channel riskMultiplier', 0, undefined, false, push);
    if (isFiniteNumber(channel.riskMultiplier) && channel.riskMultiplier <= 0) {
      push(`${path}.riskMultiplier`, 'Channel riskMultiplier must be > 0.');
    }
    checkNumberRange(channel.successBonus, `${path}.successBonus`, 'Channel successBonus', 0, 1, false, push);
    if (channel.upkeepCostPerDay !== undefined) {
      checkNumberRange(channel.upkeepCostPerDay, `${path}.upkeepCostPerDay`, 'Channel upkeepCostPerDay', 0, undefined, true, push);
    }
    if (channel.capacityBonus !== undefined) {
      checkNumberRange(channel.capacityBonus, `${path}.capacityBonus`, 'Channel capacityBonus', 0, undefined, true, push);
    }
    if (channel.mode === 'active') {
      if (channel.upkeepCostPerDay !== undefined) {
        push(`${path}.upkeepCostPerDay`, 'Active channels must not declare upkeepCostPerDay.');
      }
      if (channel.capacityBonus !== undefined) {
        push(`${path}.capacityBonus`, 'Active channels must not declare capacityBonus.');
      }
    }
    if (
      channel.unlockedByDefault === false &&
      (!Array.isArray(channel.unlockRequirements) || channel.unlockRequirements.length === 0)
    ) {
      push(`${path}.unlockRequirements`, 'Locked channels must declare at least one unlock requirement.');
    }
    if (channel.unlockRequirements !== undefined) {
      if (!Array.isArray(channel.unlockRequirements)) {
        push(`${path}.unlockRequirements`, 'unlockRequirements must be an array.');
      } else {
        channel.unlockRequirements.forEach((rawRequirement, index) => {
          const requirement = rawRequirement as unknown as UnlockRequirement;
          const reqPath = `${path}.unlockRequirements[${index}]`;
          if (!isRecord(requirement)) {
            push(reqPath, 'Unlock requirement must be an object.');
            return;
          }
          if (requirement.type === 'money') {
            checkNumberRange(requirement.amount, `${reqPath}.amount`, 'Unlock money amount', 1, undefined, true, push);
          } else if (requirement.type === 'item') {
            if (!nonEmptyString(requirement.itemId) || !itemsById.has(requirement.itemId)) {
              push(`${reqPath}.itemId`, `Unlock requirement references unknown item '${String(requirement.itemId ?? '')}'.`);
            }
            checkNumberRange(requirement.quantity, `${reqPath}.quantity`, 'Unlock item quantity', 1, undefined, true, push);
          } else if (requirement.type === 'skill') {
            const skillDef = nonEmptyString(requirement.skillId)
              ? skillsById.get(requirement.skillId)
              : undefined;
            if (!skillDef) {
              push(`${reqPath}.skillId`, `Unlock requirement references unknown skill '${String(requirement.skillId ?? '')}'.`);
            }
            const maxRank =
              skillDef && isFiniteNumber(skillDef.maxRank) && skillDef.maxRank >= 1
                ? skillDef.maxRank
                : undefined;
            checkNumberRange(
              requirement.rank,
              `${reqPath}.rank`,
              'Unlock skill rank',
              1,
              maxRank,
              true,
              push,
            );
          } else {
            push(reqPath, `Unlock requirement has unknown type '${String((requirement as { type?: string }).type)}'.`);
          }
        });
      }
    }
  }

  validateUniqueIds(charities, 'charities', 'charity', push);
  validateUniqueIds(suppliers, 'suppliers', 'supplier', push);
  const interactionIds = new Set<string>();
  for (const charity of charities) {
    if (!isRecord(charity)) continue;
    const path = `charities.${String(charity.id)}`;
    checkString(charity.id, `${path}.id`, 'Charity id', push);
    checkString(charity.name, `${path}.name`, 'Charity name', push);
    if (nonEmptyString(charity.id)) {
      if (interactionIds.has(charity.id)) {
        push(
          `${path}.id`,
          `Duplicate InteractionId '${charity.id}' (charity and supplier share one namespace).`,
        );
      }
      interactionIds.add(charity.id);
    }
  }
  for (const supplier of suppliers) {
    if (!isRecord(supplier)) continue;
    const path = `suppliers.${String(supplier.id)}`;
    checkString(supplier.id, `${path}.id`, 'Supplier id', push);
    checkString(supplier.name, `${path}.name`, 'Supplier name', push);
    if (nonEmptyString(supplier.id)) {
      if (interactionIds.has(supplier.id)) {
        push(
          `${path}.id`,
          `Duplicate InteractionId '${supplier.id}' (charity and supplier share one namespace).`,
        );
      }
      interactionIds.add(supplier.id);
    }
    if (!nonEmptyString(supplier.candyId) || !candyIds.has(supplier.candyId)) {
      push(`${path}.candyId`, `Supplier '${String(supplier.id)}' references unknown candy '${String(supplier.candyId ?? '')}'.`);
    }
    checkNumberRange(supplier.unitCost, `${path}.unitCost`, 'Supplier unitCost', 1, undefined, true, push);
    checkNumberRange(supplier.maxStock, `${path}.maxStock`, 'Supplier maxStock', 1, undefined, true, push);
  }

  validateUniqueIds(trialApproaches, 'trialApproaches', 'trial approach', push);
  const approachPoints: number[] = [];
  let allApproachesValid = true;
  for (let index = 0; index < trialApproaches.length; index += 1) {
    const approach = trialApproaches[index];
    const path = `trialApproaches[${index}]`;
    if (!isRecord(approach)) {
      push(path, 'Trial approach must be an object.');
      allApproachesValid = false;
      continue;
    }
    const label = nonEmptyString(approach.id) ? `'${approach.id}'` : `#${index}`;
    checkString(approach.id, `${path}.id`, 'Trial approach id', push);
    checkString(approach.name, `${path}.name`, 'Trial approach name', push);
    checkString(
      approach.description,
      `${path}.description`,
      'Trial approach description',
      push,
    );
    checkNumberRange(
      approach.successChance,
      `${path}.successChance`,
      `Trial approach ${label} successChance`,
      0,
      1,
      false,
      push,
    );
    checkNumberRange(
      approach.reputationSuccessBonus,
      `${path}.reputationSuccessBonus`,
      `Trial approach ${label} reputationSuccessBonus`,
      0,
      undefined,
      false,
      push,
    );
    checkNumberRange(
      approach.persuasionPoints,
      `${path}.persuasionPoints`,
      `Trial approach ${label} persuasionPoints`,
      1,
      undefined,
      true,
      push,
    );
    if (
      isInteger(approach.persuasionPoints) &&
      approach.persuasionPoints >= 1
    ) {
      approachPoints.push(approach.persuasionPoints);
    } else {
      allApproachesValid = false;
    }
  }
  const courtConfig =
    isRecord(dataset.balance) && isRecord(dataset.balance.court)
      ? dataset.balance.court
      : undefined;
  if (
    courtConfig &&
    isInteger(courtConfig.rounds) &&
    courtConfig.rounds >= 1
  ) {
    if (trialApproaches.length < courtConfig.rounds) {
      push(
        'trialApproaches',
        `trialApproaches must contain at least court.rounds (${courtConfig.rounds}) approaches.`,
      );
    }
    if (
      allApproachesValid &&
      isInteger(courtConfig.persuasionToDismiss) &&
      trialApproaches.length >= courtConfig.rounds
    ) {
      const topRoundsPoints = [...approachPoints]
        .sort((a, b) => b - a)
        .slice(0, courtConfig.rounds)
        .reduce((sum, points) => sum + points, 0);
      if (topRoundsPoints < courtConfig.persuasionToDismiss) {
        push(
          'trialApproaches',
          `The top ${courtConfig.rounds} trial approaches total ${topRoundsPoints} persuasion, below court.persuasionToDismiss (${courtConfig.persuasionToDismiss}).`,
        );
      }
    }
  }

  validateUniqueIds(cityObjects, 'cityObjects', 'city object', push);
  const cityObjectIds = new Set<string>();
  for (const cityObject of cityObjects) {
    if (!isRecord(cityObject)) continue;
    const path = `cityObjects.${String(cityObject.id)}`;
    checkString(cityObject.id, `${path}.id`, 'City object id', push);
    checkString(cityObject.name, `${path}.name`, 'City object name', push);
    checkString(cityObject.prompt, `${path}.prompt`, 'City object prompt', push);
    checkString(
      cityObject.description,
      `${path}.description`,
      'City object description',
      push,
    );
    if (cityObject.action !== 'inspect' && cityObject.action !== 'rest') {
      push(
        `${path}.action`,
        `City object '${String(cityObject.id)}' action must be 'inspect' or 'rest'.`,
      );
    }
    if (nonEmptyString(cityObject.id)) cityObjectIds.add(cityObject.id);
  }

  validateUniqueIds(buildings, 'buildings', 'building', push);
  const buildingIds = new Set<string>();
  const buildingDistrictById = new Map<string, string>();
  const districtIds = new Set<string>();
  for (const district of districts) {
    if (isRecord(district) && nonEmptyString(district.id)) districtIds.add(district.id);
  }
  for (const building of buildings) {
    if (!isRecord(building)) continue;
    const path = `buildings.${String(building.id)}`;
    checkString(building.id, `${path}.id`, 'Building id', push);
    checkString(building.name, `${path}.name`, 'Building name', push);
    checkString(building.districtId, `${path}.districtId`, 'Building districtId', push);
    checkString(building.prompt, `${path}.prompt`, 'Building prompt', push);
    checkString(
      building.description,
      `${path}.description`,
      'Building description',
      push,
    );
    checkString(
      building.interiorTilemapKey,
      `${path}.interiorTilemapKey`,
      'Building interiorTilemapKey',
      push,
    );
    checkString(building.exitPrompt, `${path}.exitPrompt`, 'Building exitPrompt', push);

    if (
      !nonEmptyString(building.districtId) ||
      !districtIds.has(building.districtId)
    ) {
      push(
        `${path}.districtId`,
        `Building '${String(building.id)}' references unknown district '${String(building.districtId ?? '')}'.`,
      );
    }
    const bounds = isRecord(building.interiorBounds)
      ? building.interiorBounds
      : undefined;
    if (!bounds) {
      push(`${path}.interiorBounds`, 'Building interiorBounds must be an object.');
    } else {
      checkNumberRange(
        bounds.widthPx,
        `${path}.interiorBounds.widthPx`,
        'Building interiorBounds.widthPx',
        1,
        undefined,
        true,
        push,
      );
      checkNumberRange(
        bounds.heightPx,
        `${path}.interiorBounds.heightPx`,
        'Building interiorBounds.heightPx',
        1,
        undefined,
        true,
        push,
      );
    }
    for (const [field, point] of [
      ['exteriorPosition', building.exteriorPosition],
      ['interiorSpawn', building.interiorSpawn],
      ['interiorExit', building.interiorExit],
    ] as const) {
      if (
        !isRecord(point) ||
        !isFiniteNumber(point.x) ||
        !isFiniteNumber(point.y)
      ) {
        push(
          `${path}.${field}`,
          `Building ${field} must have finite x/y coordinates.`,
        );
      }
    }
    if (nonEmptyString(building.id)) {
      buildingIds.add(building.id);
      if (nonEmptyString(building.districtId)) {
        buildingDistrictById.set(building.id, building.districtId);
      }
    }
  }

  const dialogueTreeIds = new Set<string>();
  for (const tree of dialogueTrees) {
    if (!isRecord(tree)) continue;
    if (nonEmptyString(tree.id)) {
      if (dialogueTreeIds.has(tree.id)) {
        push(`dialogueTrees.${tree.id}.id`, `Duplicate dialogue tree id '${tree.id}'.`);
      }
      dialogueTreeIds.add(tree.id);
    }
  }

  validateUniqueIds(npcs, 'npcs', 'NPC', push);
  const npcIds = new Set<string>();
  for (const npc of npcs) {
    if (isRecord(npc) && nonEmptyString(npc.id)) npcIds.add(npc.id);
  }
  for (const npc of npcs) {
    if (!isRecord(npc)) continue;
    const path = `npcs.${String(npc.id)}`;
    checkString(npc.id, `${path}.id`, 'NPC id', push);
    checkString(npc.name, `${path}.name`, 'NPC name', push);
    checkString(npc.spriteKey, `${path}.spriteKey`, 'NPC spriteKey', push);
    if (!nonEmptyString(npc.dialogueTreeId) || !dialogueTreeIds.has(npc.dialogueTreeId)) {
      push(`${path}.dialogueTreeId`, `NPC '${String(npc.id)}' references unknown dialogue tree '${String(npc.dialogueTreeId ?? '')}'.`);
    }
    const preferences = npc.preferences as NpcDefinition['preferences'] | undefined;
    if (!isRecord(preferences)) {
      push(`${path}.preferences`, `NPC '${String(npc.id)}' preferences must be an object.`);
    } else {
      if (preferences.candyTags !== undefined) {
        if (!Array.isArray(preferences.candyTags)) {
          push(`${path}.preferences.candyTags`, 'preferences.candyTags must be an array.');
        } else {
          for (const tag of preferences.candyTags) {
            if (!nonEmptyString(tag)) {
              push(`${path}.preferences.candyTags`, 'preferences.candyTags must contain nonempty strings.');
              break;
            }
          }
        }
      }
      checkNumberRange(preferences.priceMultiplier, `${path}.preferences.priceMultiplier`, 'NPC priceMultiplier', 0, undefined, false, push);
      if (isFiniteNumber(preferences.priceMultiplier) && preferences.priceMultiplier <= 0) {
        push(`${path}.preferences.priceMultiplier`, 'NPC priceMultiplier must be > 0.');
      }
      checkNumberRange(preferences.trustBonus, `${path}.preferences.trustBonus`, 'NPC trustBonus', 0, 1, false, push);
    }
  }

  const channelIds = new Set<string>();
  for (const channel of channels) {
    if (isRecord(channel) && nonEmptyString(channel.id)) channelIds.add(channel.id);
  }
  const supplierIds = new Set<string>();
  for (const supplier of suppliers) {
    if (isRecord(supplier) && nonEmptyString(supplier.id)) supplierIds.add(supplier.id);
  }
  validateDialogueTrees(dialogueTrees, channelIds, npcIds, supplierIds, push);

  validateUniqueIds(districts, 'districts', 'district', push);
  const cityObjectDistricts = new Map<string, string>();
  const buildingDistricts = new Map<string, string>();
  const listedBuildings = new Set<string>();
  for (const district of districts) {
    if (!isRecord(district)) continue;
    const path = `districts.${String(district.id)}`;
    checkString(district.id, `${path}.id`, 'District id', push);
    checkString(district.name, `${path}.name`, 'District name', push);
    checkString(district.tilemapKey, `${path}.tilemapKey`, 'District tilemapKey', push);
    const spawn = district.spawnPoint as DistrictDefinition['spawnPoint'] | undefined;
    if (!isRecord(spawn)) {
      push(`${path}.spawnPoint`, `District '${String(district.id)}' spawnPoint must be an object.`);
    } else {
      if (!isFiniteNumber(spawn.x) || !isFiniteNumber(spawn.y)) {
        push(`${path}.spawnPoint`, `District '${String(district.id)}' spawnPoint x/y must be finite numbers.`);
      }
    }
    const bounds = district.bounds as DistrictDefinition['bounds'] | undefined;
    if (!isRecord(bounds)) {
      push(`${path}.bounds`, `District '${String(district.id)}' bounds must be an object.`);
    } else {
      checkNumberRange(bounds.widthPx, `${path}.bounds.widthPx`, 'District bounds.widthPx', 1, undefined, true, push);
      checkNumberRange(bounds.heightPx, `${path}.bounds.heightPx`, 'District bounds.heightPx', 1, undefined, true, push);
      if (
        isRecord(spawn) &&
        isFiniteNumber(spawn.x) &&
        isFiniteNumber(spawn.y) &&
        isInteger(bounds.widthPx) &&
        isInteger(bounds.heightPx) &&
        (spawn.x < 0 || spawn.y < 0 || spawn.x >= bounds.widthPx || spawn.y >= bounds.heightPx)
      ) {
        push(`${path}.spawnPoint`, `District '${String(district.id)}' spawnPoint must be inside its bounds.`);
      }
    }
    checkNumberRange(district.interactionRadiusPx, `${path}.interactionRadiusPx`, 'District interactionRadiusPx', 1, undefined, false, push);
    if (isFiniteNumber(district.interactionRadiusPx) && district.interactionRadiusPx <= 0) {
      push(`${path}.interactionRadiusPx`, 'District interactionRadiusPx must be > 0.');
    }
    checkNumberRange(district.priceMultiplier, `${path}.priceMultiplier`, 'District priceMultiplier', 0, undefined, false, push);
    if (isFiniteNumber(district.priceMultiplier) && district.priceMultiplier <= 0) {
      push(`${path}.priceMultiplier`, 'District priceMultiplier must be > 0.');
    }
    checkNumberRange(district.riskMultiplier, `${path}.riskMultiplier`, 'District riskMultiplier', 0, undefined, false, push);
    if (isFiniteNumber(district.riskMultiplier) && district.riskMultiplier <= 0) {
      push(`${path}.riskMultiplier`, 'District riskMultiplier must be > 0.');
    }
    checkNumberRange(district.demandBonus, `${path}.demandBonus`, 'District demandBonus', 0, 1, false, push);
    if (!Array.isArray(district.npcIds)) {
      push(`${path}.npcIds`, 'District npcIds must be an array.');
    } else {
      const seenNpcs = new Set<string>();
      for (const districtNpcId of district.npcIds) {
        if (!nonEmptyString(districtNpcId) || !npcIds.has(districtNpcId)) {
          push(`${path}.npcIds`, `District '${String(district.id)}' references unknown NPC '${String(districtNpcId)}'.`);
        } else if (seenNpcs.has(districtNpcId)) {
          push(`${path}.npcIds`, `District '${String(district.id)}' lists duplicate NPC '${districtNpcId}'.`);
        }
        if (nonEmptyString(districtNpcId)) seenNpcs.add(districtNpcId);
      }
    }
    if (!Array.isArray(district.interactionIds)) {
      push(`${path}.interactionIds`, 'District interactionIds must be an array.');
    } else {
      const seenInteractions = new Set<string>();
      for (const interactionId of district.interactionIds) {
        if (!nonEmptyString(interactionId) || !interactionIds.has(interactionId)) {
          push(`${path}.interactionIds`, `District '${String(district.id)}' references unknown interaction '${String(interactionId)}'.`);
        } else if (seenInteractions.has(interactionId)) {
          push(`${path}.interactionIds`, `District '${String(district.id)}' lists duplicate interaction '${interactionId}'.`);
        }
        if (nonEmptyString(interactionId)) seenInteractions.add(interactionId);
      }
    }
    if (!Array.isArray(district.cityObjectIds)) {
      push(`${path}.cityObjectIds`, 'District cityObjectIds must be an array.');
    } else {
      const seenCityObjects = new Set<string>();
      for (const districtCityObjectId of district.cityObjectIds) {
        if (!nonEmptyString(districtCityObjectId) || !cityObjectIds.has(districtCityObjectId)) {
          push(
            `${path}.cityObjectIds`,
            `District '${String(district.id)}' references unknown city object '${String(districtCityObjectId)}'.`,
          );
        } else if (seenCityObjects.has(districtCityObjectId)) {
          push(
            `${path}.cityObjectIds`,
            `District '${String(district.id)}' lists duplicate city object '${districtCityObjectId}'.`,
          );
        } else {
          const priorDistrict = cityObjectDistricts.get(districtCityObjectId);
          if (priorDistrict !== undefined && priorDistrict !== String(district.id)) {
            push(
              `${path}.cityObjectIds`,
              `City object '${districtCityObjectId}' is listed in multiple districts ('${priorDistrict}' and '${String(district.id)}').`,
            );
          } else {
            cityObjectDistricts.set(districtCityObjectId, String(district.id));
          }
        }
        if (nonEmptyString(districtCityObjectId)) seenCityObjects.add(districtCityObjectId);
      }
    }
    if (!Array.isArray(district.buildingIds)) {
      push(`${path}.buildingIds`, 'District buildingIds must be an array.');
    } else {
      const seenBuildings = new Set<string>();
      for (const districtBuildingId of district.buildingIds) {
        if (!nonEmptyString(districtBuildingId) || !buildingIds.has(districtBuildingId)) {
          push(
            `${path}.buildingIds`,
            `District '${String(district.id)}' references unknown building '${String(districtBuildingId)}'.`,
          );
        } else if (seenBuildings.has(districtBuildingId)) {
          push(
            `${path}.buildingIds`,
            `District '${String(district.id)}' lists duplicate building '${districtBuildingId}'.`,
          );
        } else {
          const buildingDistrict = buildingDistrictById.get(districtBuildingId);
          if (
            buildingDistrict !== undefined &&
            buildingDistrict !== String(district.id)
          ) {
            push(
              `${path}.buildingIds`,
              `Building '${districtBuildingId}' belongs to district '${buildingDistrict}', not '${String(district.id)}'.`,
            );
          } else {
            const priorDistrict = buildingDistricts.get(districtBuildingId);
            if (priorDistrict !== undefined && priorDistrict !== String(district.id)) {
              push(
                `${path}.buildingIds`,
                `Building '${districtBuildingId}' is listed in multiple districts ('${priorDistrict}' and '${String(district.id)}').`,
              );
            } else {
              buildingDistricts.set(districtBuildingId, String(district.id));
              listedBuildings.add(districtBuildingId);
            }
          }
        }
        if (nonEmptyString(districtBuildingId)) seenBuildings.add(districtBuildingId);
      }
    }
  }
  for (const [buildingId, districtId] of buildingDistrictById) {
    if (!listedBuildings.has(buildingId)) {
      push(
        `buildings.${buildingId}.districtId`,
        `Building '${buildingId}' must be listed in district '${districtId}'.buildingIds.`,
      );
    }
  }

  const initial = isRecord(dataset.balance) ? dataset.balance.initial : undefined;
  if (isRecord(initial) && nonEmptyString(initial.candyId) && !candyIds.has(initial.candyId)) {
    push(
      'balance.initial.candyId',
      `Initial candyId references unknown candy '${initial.candyId}'.`,
    );
  }

  if (districts.length === 0) {
    push('districts', 'Content must define at least one district.');
  }

  const maps = isRecord(dataset.maps)
    ? (dataset.maps as Record<string, TiledMapContract>)
    : undefined;
  if (!maps) {
    push('maps', 'Content must provide map contracts keyed by tilemapKey.');
  } else {
    for (const district of districts) {
      if (!isRecord(district) || !nonEmptyString(district.tilemapKey)) continue;
      const map = maps[district.tilemapKey];
      if (!map) {
        push(
          `maps.${district.tilemapKey}`,
          `District '${String(district.id)}' references missing map '${district.tilemapKey}'.`,
        );
      } else {
        validateDistrictMap(dataset, district as DistrictDefinition, map, push);
      }
    }
    for (const building of buildings) {
      if (!isRecord(building) || !nonEmptyString(building.interiorTilemapKey)) continue;
      const map = maps[building.interiorTilemapKey];
      if (!map) {
        push(
          `maps.${building.interiorTilemapKey}`,
          `Building '${String(building.id)}' references missing interior map '${building.interiorTilemapKey}'.`,
        );
      } else {
        validateInteriorMap(building as unknown as BuildingDefinition, map, push);
      }
    }
  }

  return issues;
}

export function assertValidContent(dataset: ContentDataset): void {
  const issues = validateContent(dataset);
  if (issues.length > 0) {
    throw new ContentValidationError(issues);
  }
}
