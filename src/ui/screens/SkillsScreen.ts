import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { SkillId } from '@core/types/ids';
import { COLORS } from '../theme/colors';
import { wrapTextLimited } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { ListView } from '../widgets/ListView';
import { Panel } from '../widgets/Panel';
import { ProgressBar } from '../widgets/ProgressBar';
import {
  formatSkillBonusPercent,
  isSkillLearnable,
  resolveSkillSelectionIndex,
  selectSkillsInlineMessage,
  selectSkillsView,
  type SkillRowView,
  type SkillsView,
} from '../selectors/skill-selectors';
import { ScreenBase } from './ScreenBase';

export interface SkillsScreenOptions {
  content: ContentRegistry;
  getState: () => GameState;
  onLearn: (skillId: SkillId) => Promise<string | undefined>;
  onClose: () => void;
}

/** Pause-submenu progression screen listing skills with rank/bonus and learning. */
export class SkillsScreen extends ScreenBase {
  private readonly options: SkillsScreenOptions;
  private view!: SkillsView;
  private readonly skillList: ListView;
  private readonly statsLabel: Label;
  private readonly xpBar: ProgressBar;
  private readonly costLabel: Label;
  private readonly messageLabel: Label;
  private readonly learnButton: Button;
  private selectedIndex = -1;
  private submitError: string | undefined;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: SkillsScreenOptions) {
    super(scene);
    this.options = options;
    this.setRequestClose(options.onClose);

    const x = 80;
    const y = 24;
    const width = 480;
    const height = 312;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'Skills', {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: Back', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.statsLabel = new Label(scene, innerX, y + 36, '', {
      tint: COLORS.text,
    });
    this.xpBar = new ProgressBar(scene, innerX, y + 50, width - 32, 8, {
      fillColor: COLORS.accent,
    });
    this.costLabel = new Label(scene, innerX, y + 64, '', {
      tint: COLORS.textMuted,
    });
    this.addToRoot(panel, title, hint, this.statsLabel, this.xpBar, this.costLabel);

    this.skillList = new ListView(scene, innerX, y + 84, {
      id: 'skills-list',
      width: width - 32,
      itemHeight: 44,
      maxVisibleRows: 3,
      activateOnClick: false,
      onSelectionChange: (_item, index) => {
        if (index < 0) return;
        this.selectedIndex = index;
        this.onSelectionChanged();
      },
      onActivate: (item) => {
        const index = this.view.skills.findIndex((row) => row.id === item.id);
        if (index >= 0) this.selectedIndex = index;
        void this.confirmLearn();
      },
    });
    this.addToRoot(this.skillList);
    this.registerControl(this.skillList, { initialFocus: true });

    this.messageLabel = new Label(scene, innerX, y + 220, '', {
      tint: COLORS.danger,
    });
    this.addToRoot(this.messageLabel);

    this.learnButton = new Button(scene, innerX, y + 244, {
      id: 'skills-learn',
      label: 'Learn Skill',
      width: 150,
      height: 24,
      kind: 'primary',
      onClick: () => {
        void this.confirmLearn();
      },
    });
    const cancelButton = new Button(scene, innerX + 166, y + 244, {
      id: 'skills-cancel',
      label: 'Cancel',
      width: 120,
      height: 24,
      onClick: options.onClose,
    });
    const controlsHint = new Label(
      scene,
      innerX,
      y + 278,
      'Up/Down: Choose skill   Enter / E / Space: Learn   Esc: Back',
      { tint: COLORS.textDim },
    );
    this.addToRoot(this.learnButton, cancelButton, controlsHint);
    this.registerControl(this.learnButton);
    this.registerControl(cancelButton);

    this.refreshView();
  }

  private selectedRow(): SkillRowView | undefined {
    return this.view.skills[this.selectedIndex];
  }

  private refreshView(preferredSkillId?: SkillId): void {
    this.view = selectSkillsView(this.options.getState(), this.options.content);
    this.statsLabel.setText(
      `Level ${this.view.level}    XP ${this.view.xp}/${this.view.xpToNextLevel}    Skill Points ${this.view.skillPoints}`,
    );
    this.xpBar.setValue(this.view.xpPercent);
    this.costLabel.setText(
      `Learning a skill costs ${this.view.learnTimeCostMinutes} min.`,
    );
    this.selectedIndex = resolveSkillSelectionIndex(this.view, {
      ...(preferredSkillId ? { preferredSkillId } : {}),
      currentIndex: this.selectedIndex,
    });
    this.skillList.setItems(
      this.view.skills.map((row) => ({
        id: row.id,
        label: `${row.name}  Rank ${row.rank}/${row.maxRank}`,
        detail: row.maxed
          ? `Sale bonus +${formatSkillBonusPercent(row.currentBonus)}% (MAX)`
          : `Sale bonus +${formatSkillBonusPercent(row.currentBonus)}%  Next +${formatSkillBonusPercent(row.nextBonus)}%`,
        badge: row.maxed ? 'MAX' : row.canLearn ? 'READY' : 'LOCKED',
      })),
      this.selectedIndex,
    );
    this.selectedIndex = this.skillList.getSelectedIndex();
    this.updateLearnButton();
    this.applyInlineMessage();
  }

  private onSelectionChanged(): void {
    if (this.isDestroyed()) return;
    this.submitError = undefined;
    this.applyInlineMessage();
    this.updateLearnButton();
  }

  private updateLearnButton(): void {
    if (this.isDestroyed()) return;
    this.learnButton.setEnabled(
      !this.submitting && isSkillLearnable(this.selectedRow()),
    );
  }

  private applyInlineMessage(): void {
    if (this.isDestroyed()) return;
    const message = selectSkillsInlineMessage(
      this.selectedRow(),
      this.submitError,
    );
    if (!message) {
      this.clearMessage();
      return;
    }
    const color =
      message.tone === 'danger'
        ? COLORS.danger
        : message.tone === 'warning'
          ? COLORS.warning
          : COLORS.textMuted;
    this.setMessage(message.text, color);
  }

  private clearMessage(): void {
    if (this.isDestroyed()) return;
    this.messageLabel.setText('');
  }

  private setMessage(text: string, color: number): void {
    if (this.isDestroyed()) return;
    this.messageLabel.setText(wrapTextLimited(text, 72, 2));
    this.messageLabel.setTint(color);
  }

  private async confirmLearn(): Promise<void> {
    if (this.submitting) return;
    const row = this.selectedRow();
    if (!row) return;
    if (!row.canLearn) {
      this.setMessage(
        row.unavailableReason ?? 'Cannot learn this skill.',
        COLORS.warning,
      );
      return;
    }
    this.submitting = true;
    this.submitError = undefined;
    this.clearMessage();
    this.updateLearnButton();
    const learnedSkillId = row.id;
    const error = await this.options.onLearn(learnedSkillId);
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.submitError = error;
      this.applyInlineMessage();
      this.updateLearnButton();
      return;
    }
    this.submitError = undefined;
    this.refreshView(learnedSkillId);
  }
}
