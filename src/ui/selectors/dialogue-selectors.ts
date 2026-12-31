import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { DialogueController } from '../DialogueController';

export interface DialogueChoiceView {
  id: string;
  label: string;
}

export interface DialogueView {
  npcId: string;
  treeId: string;
  nodeId: string;
  speakerName: string;
  text: string;
  choices: DialogueChoiceView[];
  hasChoices: boolean;
  canAdvance: boolean;
}

export function selectDialogueView(
  controller: DialogueController,
  content: ContentRegistry,
): DialogueView | undefined {
  const tree = controller.getTree();
  const node = controller.getNode();
  if (!tree || !node) return undefined;
  const speakerName =
    node.speaker === 'player'
      ? 'You'
      : content.getNpc(node.speaker).name;
  const choices = (node.choices ?? []).map((choice) => ({
    id: choice.id,
    label: choice.label,
  }));
  return {
    npcId: controller.getNpcId() ?? '',
    treeId: tree.id,
    nodeId: node.id,
    speakerName,
    text: node.text,
    choices,
    hasChoices: choices.length > 0,
    canAdvance: choices.length === 0,
  };
}
