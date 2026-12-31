import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import type { FocusDirection, UiControl } from '../controls';
import { Label } from './Label';

export interface ListViewItem {
  id: string;
  label: string;
  detail?: string;
  badge?: string;
  disabled?: boolean;
}

export interface ListViewOptions {
  id?: string;
  width: number;
  itemHeight?: number;
  maxVisibleRows?: number;
  activateOnClick?: boolean;
  onSelectionChange?: (item: ListViewItem | undefined, index: number) => void;
  onActivate?: (item: ListViewItem) => void;
}

interface RowViews {
  background: Phaser.GameObjects.Rectangle;
  label: Label;
  detail?: Label;
  badge?: Label;
  item: ListViewItem;
}

/** Keyboard/mouse list for dialogue choices, inventory rows, and save slots. */
export class ListView
  extends Phaser.GameObjects.Container
  implements UiControl
{
  readonly id: string;
  private readonly listWidth: number;
  private readonly itemHeight: number;
  private readonly maxVisibleRows: number;
  private readonly activateOnClick: boolean;
  private readonly onSelectionChange:
    | ((item: ListViewItem | undefined, index: number) => void)
    | undefined;
  private readonly onActivate: ((item: ListViewItem) => void) | undefined;
  private readonly hitAreaRect: Phaser.GameObjects.Rectangle;
  private rows: RowViews[] = [];
  private items: ListViewItem[] = [];
  private selectedIndex = -1;
  private scrollOffset = 0;
  private focused = false;
  private enabled = true;
  private focusRequester: (() => void) | undefined;

  constructor(scene: Phaser.Scene, x: number, y: number, options: ListViewOptions) {
    super(scene, x, y);
    this.id = options.id ?? 'list';
    this.listWidth = options.width;
    this.itemHeight = options.itemHeight ?? 22;
    this.maxVisibleRows = options.maxVisibleRows ?? 10;
    this.activateOnClick = options.activateOnClick ?? false;
    this.onSelectionChange = options.onSelectionChange;
    this.onActivate = options.onActivate;

    this.hitAreaRect = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      this.listWidth,
      this.itemHeight,
      0x000000,
      0.001,
    ).setOrigin(0, 0);
    this.add(this.hitAreaRect);
    scene.add.existing(this);
  }

  setFocusRequester(requester: () => void): void {
    this.focusRequester = requester;
  }

  private requestFocus(): void {
    if (this.focusRequester) {
      this.focusRequester();
    } else {
      this.focus();
    }
  }

  setItems(items: readonly ListViewItem[], selectedIndex?: number): void {
    this.items = [...items];
    this.rebuildRows();
    const nextIndex =
      selectedIndex !== undefined
        ? selectedIndex
        : this.selectedIndex >= 0 && this.selectedIndex < items.length
          ? this.selectedIndex
          : items.length > 0
            ? 0
            : -1;
    this.selectedIndex = this.clampIndex(nextIndex);
    this.ensureSelectionVisible();
    this.updateRowVisuals();
  }

  private clampIndex(index: number): number {
    if (this.items.length === 0) return -1;
    return Math.min(this.items.length - 1, Math.max(0, Math.round(index)));
  }

  private clearRows(): void {
    for (const row of this.rows) {
      row.background.destroy();
      row.label.destroy();
      row.detail?.destroy();
      row.badge?.destroy();
    }
    this.rows = [];
  }

  private rebuildRows(): void {
    this.clearRows();
    const visibleCount = Math.min(this.items.length, this.maxVisibleRows);
    for (let visibleRow = 0; visibleRow < visibleCount; visibleRow += 1) {
      const item = this.items[visibleRow + this.scrollOffset];
      if (!item) continue;
      const index = visibleRow + this.scrollOffset;
      const y = visibleRow * this.itemHeight;
      const background = new Phaser.GameObjects.Rectangle(
        this.scene,
        0,
        y,
        this.listWidth,
        this.itemHeight - 2,
        COLORS.panelAlt,
        1,
      ).setOrigin(0, 0);
      background.setInteractive({ useHandCursor: true });
      const hasDetail = Boolean(item.detail);
      const label = new Label(
        this.scene,
        6,
        hasDetail ? y + 3 : y + Math.max(2, (this.itemHeight - 10) / 2),
        item.label,
        { size: 8, originX: 0, originY: 0 },
      );
      let detail: Label | undefined;
      if (item.detail) {
        detail = new Label(
          this.scene,
          6,
          y + 14,
          item.detail,
          { size: 8, tint: COLORS.textMuted, originX: 0, originY: 0 },
        );
      }
      let badge: Label | undefined;
      if (item.badge) {
        badge = new Label(
          this.scene,
          this.listWidth - 6,
          hasDetail ? y + 3 : y + Math.max(2, (this.itemHeight - 10) / 2),
          item.badge,
          {
            size: 8,
            tint: item.disabled ? COLORS.textDim : COLORS.warning,
            originX: 1,
            originY: 0,
          },
        );
      }
      this.add([background, label]);
      if (detail) this.add(detail);
      if (badge) this.add(badge);
      const rowIndex = index;
      background.on('pointerdown', () => {
        this.requestFocus();
        this.setSelectedIndex(rowIndex, true);
        if (this.activateOnClick) {
          this.activate();
        }
      });
      this.rows.push({
        background,
        label,
        ...(detail ? { detail } : {}),
        ...(badge ? { badge } : {}),
        item,
      });
    }
    this.setSize(this.listWidth, Math.max(1, visibleCount * this.itemHeight));
  }

  private ensureSelectionVisible(): void {
    if (this.selectedIndex < 0) return;
    if (this.selectedIndex < this.scrollOffset) {
      this.scrollOffset = this.selectedIndex;
    } else if (
      this.selectedIndex >=
      this.scrollOffset + this.maxVisibleRows
    ) {
      this.scrollOffset = this.selectedIndex - this.maxVisibleRows + 1;
    }
    const maxOffset = Math.max(0, this.items.length - this.maxVisibleRows);
    this.scrollOffset = Math.min(maxOffset, Math.max(0, this.scrollOffset));
  }

  private updateRowVisuals(): void {
    for (let visibleRow = 0; visibleRow < this.rows.length; visibleRow += 1) {
      const row = this.rows[visibleRow]!;
      const globalIndex = visibleRow + this.scrollOffset;
      const selected = globalIndex === this.selectedIndex;
      let fill: number = selected ? COLORS.accentDark : COLORS.panelAlt;
      let border: number = selected ? COLORS.accent : COLORS.borderDim;
      if (row.item.disabled) {
        fill = COLORS.hpBackdrop;
        border = COLORS.borderDim;
      }
      if (selected && this.focused) {
        border = COLORS.focus;
      }
      row.background.setFillStyle(fill, 1);
      row.background.setStrokeStyle(selected ? 2 : 1, border, 1);
    }
  }

  setSelectedIndex(index: number, notify = false): void {
    const next = this.clampIndex(index);
    if (next === this.selectedIndex) {
      this.updateRowVisuals();
      return;
    }
    this.selectedIndex = next;
    this.ensureSelectionVisible();
    this.rebuildRows();
    this.updateRowVisuals();
    if (notify) this.notifySelection();
  }

  private notifySelection(): void {
    const item =
      this.selectedIndex >= 0 ? this.items[this.selectedIndex] : undefined;
    this.onSelectionChange?.(item, this.selectedIndex);
  }

  getItems(): readonly ListViewItem[] {
    return this.items;
  }

  getSelectedIndex(): number {
    return this.selectedIndex;
  }

  getSelectedItem(): ListViewItem | undefined {
    return this.selectedIndex >= 0 ? this.items[this.selectedIndex] : undefined;
  }

  handleDirection(direction: FocusDirection): boolean {
    if (direction === 'up' || direction === 'down') {
      if (this.items.length === 0) return true;
      const delta = direction === 'up' ? -1 : 1;
      this.setSelectedIndex(this.selectedIndex + delta, true);
      return true;
    }
    return false;
  }

  activate(): void {
    const item = this.getSelectedItem();
    if (!item || item.disabled || !this.enabled) return;
    this.onActivate?.(item);
  }

  focus(): void {
    this.focused = true;
    this.updateRowVisuals();
  }

  blur(): void {
    this.focused = false;
    this.updateRowVisuals();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }
}
