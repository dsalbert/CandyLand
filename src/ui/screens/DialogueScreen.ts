import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { DialogueAction } from '@core/content/content-schemas';
import { COLORS } from '../theme/colors';
import { wrapText } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { ListView } from '../widgets/ListView';
import { Panel } from '../widgets/Panel';
import type { DialogueController } from '../DialogueController';
import { selectDialogueView } from '../selectors/dialogue-selectors';
import { ScreenBase } from './ScreenBase';

export interface DialogueScreenOptions {
  controller: DialogueController;
  content: ContentRegistry;
  onAction: (action: DialogueAction) => void;
  onClose: () => void;
}

/** Bottom dialogue panel with linear advance and keyboard/mouse choices. */
export class DialogueScreen extends ScreenBase {
  private readonly controller: DialogueController;
  private readonly content: ContentRegistry;
  private readonly onAction: (action: DialogueAction) => void;
  private readonly onClose: () => void;
  private dynamic: Phaser.GameObjects.Container | undefined;
  private finished = false;

  constructor(scene: Phaser.Scene, options: DialogueScreenOptions) {
    super(scene, { backdropAlpha: 0.2 });
    this.controller = options.controller;
    this.content = options.content;
    this.onAction = options.onAction;
    this.onClose = options.onClose;
    this.render();
  }

  private render(): void {
    if (this.finished) return;
    if (this.dynamic) {
      this.dynamic.destroy(true);
      this.dynamic = undefined;
    }
    this.resetControls();
    const view = selectDialogueView(this.controller, this.content);
    if (!view) {
      this.finish(undefined);
      return;
    }
    const dynamic = this.scene.add.container(0, 0);
    this.dynamic = dynamic;
    this.addToRoot(dynamic);

    const panel = new Panel(this.scene, 8, 192, 624, 160, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    dynamic.add(panel);

    const speaker = new Label(this.scene, 20, 202, view.speakerName, {
      tint: COLORS.accent,
    });
    const body = wrapText(view.text, 96);
    const text = new Label(this.scene, 20, 218, body, {
      tint: COLORS.text,
    });
    dynamic.add([speaker, text]);

    if (view.hasChoices) {
      const list = new ListView(this.scene, 20, 252, {
        id: 'dialogue-choices',
        width: 468,
        itemHeight: 20,
        maxVisibleRows: 4,
        activateOnClick: true,
        onActivate: (item) => {
          this.choose(item.id);
        },
      });
      list.setItems(
        view.choices.map((choice) => ({
          id: choice.id,
          label: choice.label,
        })),
      );
      const cancel = new Button(this.scene, 504, 316, {
        id: 'dialogue-cancel',
        label: 'Cancel',
        width: 112,
        height: 22,
        onClick: () => {
          this.cancel();
        },
      });
      const hint = new Label(
        this.scene,
        20,
        334,
        'Up/Down: Choose   Enter / E / Space: Select   Esc: Cancel',
        { tint: COLORS.textDim },
      );
      dynamic.add([list, cancel, hint]);
      this.registerControl(list, { initialFocus: true });
      this.registerControl(cancel);
    } else {
      const advance = new Button(this.scene, 20, 314, {
        id: 'dialogue-continue',
        label: 'Continue',
        width: 140,
        height: 24,
        kind: 'primary',
        onClick: () => {
          this.advance();
        },
      });
      const cancel = new Button(this.scene, 172, 314, {
        id: 'dialogue-cancel',
        label: 'Cancel',
        width: 110,
        height: 24,
        onClick: () => {
          this.cancel();
        },
      });
      const hint = new Label(
        this.scene,
        300,
        326,
        'Enter / E / Space: Continue   Esc: Cancel',
        { tint: COLORS.textDim, originX: 0, originY: 0.5 },
      );
      dynamic.add([advance, cancel, hint]);
      this.registerControl(advance, { initialFocus: true });
      this.registerControl(cancel);
    }
  }

  private advance(): void {
    if (this.finished) return;
    const action = this.controller.advance();
    if (action) {
      this.finish(action);
      return;
    }
    if (!this.controller.isOpen()) {
      this.finish(undefined);
      return;
    }
    this.render();
  }

  private choose(choiceId: string): void {
    if (this.finished) return;
    const action = this.controller.selectChoice(choiceId);
    if (action) {
      this.finish(action);
      return;
    }
    if (!this.controller.isOpen()) {
      this.finish(undefined);
      return;
    }
    this.render();
  }

  private cancel(): void {
    if (this.finished) return;
    this.controller.cancel();
    this.finish(undefined);
  }

  private finish(action: DialogueAction | undefined): void {
    if (this.finished) return;
    this.finished = true;
    if (action) {
      this.onAction(action);
    } else {
      this.onClose();
    }
  }

  override handleBack(): void {
    this.cancel();
  }
}
