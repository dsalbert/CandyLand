import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import { COLORS } from '../theme/colors';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { ListView } from '../widgets/ListView';
import { Panel } from '../widgets/Panel';
import { selectInventoryView } from '../selectors/inventory-selectors';
import { ScreenBase } from './ScreenBase';

export interface InventoryScreenOptions {
  state: GameState;
  content: ContentRegistry;
  onClose: () => void;
}

export class InventoryScreen extends ScreenBase {
  constructor(scene: Phaser.Scene, options: InventoryScreenOptions) {
    super(scene);
    this.setRequestClose(options.onClose);
    const view = selectInventoryView(options.state, options.content);
    const panelX = 80;
    const panelY = 28;
    const panelWidth = 480;
    const panelHeight = 300;
    const panel = new Panel(scene, panelX, panelY, panelWidth, panelHeight, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, panelX + 12, panelY + 10, 'Inventory', {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(
      scene,
      panelX + panelWidth - 12,
      panelY + 14,
      'Esc: Close',
      { tint: COLORS.textDim, originX: 1, originY: 0 },
    );
    this.addToRoot(panel, title, hint);

    if (view.empty) {
      const empty = new Label(
        scene,
        panelX + panelWidth / 2,
        panelY + 132,
        'Inventory is empty.',
        { tint: COLORS.textMuted, originX: 0.5, originY: 0.5 },
      );
      this.addToRoot(empty);
    } else {
      const list = new ListView(scene, panelX + 12, panelY + 40, {
        id: 'inventory-list',
        width: panelWidth - 24,
        itemHeight: 34,
        maxVisibleRows: 6,
      });
      list.setItems(
        view.entries.map((entry) => ({
          id: entry.itemId,
          label: `${entry.name}  x${entry.quantity}`,
          detail: entry.description,
        })),
      );
      list.setEnabled(false);
      this.addToRoot(list);
    }

    const closeButton = new Button(
      scene,
      panelX + panelWidth / 2 - 60,
      panelY + panelHeight - 38,
      {
        id: 'inventory-close',
        label: 'Close',
        width: 120,
        height: 24,
        kind: 'primary',
        onClick: options.onClose,
      },
    );
    this.addToRoot(closeButton);
    this.registerControl(closeButton, { initialFocus: true });
  }
}
