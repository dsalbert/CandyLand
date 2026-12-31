import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  DialogueAction,
  DialogueNodeDefinition,
  DialogueTreeDefinition,
} from '@core/content/content-schemas';
import type { DialogueNodeId, DialogueTreeId, NpcId } from '@core/types/ids';

/**
 * UI-local dialogue traversal controller. Active dialogue is never stored in
 * GameState; cancelling clears the traversal and skips pending node actions.
 */
export class DialogueController {
  private readonly content: ContentRegistry;
  private npcId: NpcId | undefined;
  private tree: DialogueTreeDefinition | undefined;
  private nodeId: DialogueNodeId | undefined;

  constructor(content: ContentRegistry) {
    this.content = content;
  }

  openNpc(npcId: NpcId): boolean {
    const npc = this.content.getNpc(npcId);
    const tree = this.content.getDialogueTree(npc.dialogueTreeId);
    if (!tree || !tree.nodes[tree.startNodeId]) {
      this.reset();
      return false;
    }
    this.npcId = npcId;
    this.tree = tree;
    this.nodeId = tree.startNodeId;
    return true;
  }

  openTree(treeId: DialogueTreeId, npcId?: NpcId): boolean {
    const tree = this.content.getDialogueTree(treeId);
    if (!tree || !tree.nodes[tree.startNodeId]) {
      this.reset();
      return false;
    }
    this.tree = tree;
    this.npcId = npcId;
    this.nodeId = tree.startNodeId;
    return true;
  }

  reset(): void {
    this.npcId = undefined;
    this.tree = undefined;
    this.nodeId = undefined;
  }

  cancel(): void {
    this.reset();
  }

  isOpen(): boolean {
    return this.tree !== undefined && this.nodeId !== undefined;
  }

  getNpcId(): NpcId | undefined {
    return this.npcId;
  }

  getTree(): DialogueTreeDefinition | undefined {
    return this.tree;
  }

  getNodeId(): DialogueNodeId | undefined {
    return this.nodeId;
  }

  getNode(): DialogueNodeDefinition | undefined {
    if (!this.tree || !this.nodeId) return undefined;
    return this.tree.nodes[this.nodeId];
  }

  getChoices(): NonNullable<DialogueNodeDefinition['choices']> {
    return this.getNode()?.choices ?? [];
  }

  /**
   * Advances a linear/terminal node. Returns an action to execute (after
   * closing the dialogue) or undefined. Check `isOpen()` to detect closure.
   */
  advance(): DialogueAction | undefined {
    const node = this.getNode();
    if (!node || !this.tree) return undefined;
    if (node.choices && node.choices.length > 0) {
      return undefined;
    }
    if (node.nextNodeId) {
      this.nodeId = node.nextNodeId;
      return undefined;
    }
    const action = node.action;
    this.reset();
    return action;
  }

  /**
   * Selects a choice by id. Returns its action (dialogue closes) or undefined
   * after navigating to the choice's next node.
   */
  selectChoice(choiceId: string): DialogueAction | undefined {
    const node = this.getNode();
    if (!node || !node.choices) return undefined;
    const choice = node.choices.find((entry) => entry.id === choiceId);
    if (!choice) return undefined;
    if (choice.action) {
      const action = choice.action;
      this.reset();
      return action;
    }
    if (choice.nextNodeId) {
      this.nodeId = choice.nextNodeId;
      return undefined;
    }
    this.reset();
    return undefined;
  }
}
