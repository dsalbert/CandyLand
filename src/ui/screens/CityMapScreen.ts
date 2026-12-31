import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { DistrictId } from '@core/types/ids';
import { COLORS } from '../theme/colors';
import { wrapText } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { ListView } from '../widgets/ListView';
import { Panel } from '../widgets/Panel';
import {
  canTravelFromCityMap,
  selectCityMapView,
  selectInitialCityMapIndex,
  type CityMapView,
} from '../selectors/city-map-selectors';
import { ScreenBase } from './ScreenBase';

export interface CityMapScreenOptions {
  content: ContentRegistry;
  getState: () => GameState;
  onTravel: (districtId: DistrictId) => Promise<string | undefined>;
  onClose: () => void;
}

/** Pause-submenu travel map listing every district with current/visited state. */
export class CityMapScreen extends ScreenBase {
  private readonly options: CityMapScreenOptions;
  private readonly view: CityMapView;
  private readonly districtList: ListView;
  private readonly travelButton: Button;
  private readonly messageLabel: Label;
  private selectedIndex = 0;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: CityMapScreenOptions) {
    super(scene);
    this.options = options;
    this.setRequestClose(options.onClose);
    this.view = selectCityMapView(options.getState(), options.content);
    this.selectedIndex = selectInitialCityMapIndex(this.view);

    const x = 88;
    const y = 24;
    const width = 464;
    const height = 312;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'City Map', {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: Back', {
      tint: COLORS.textDim,
      originX: 1,
    });
    const subtitle = new Label(
      scene,
      innerX,
      y + 42,
      `Current district: ${this.view.currentDistrictName}    Travel time: ${this.view.travelTimeText}`,
      { tint: COLORS.textMuted },
    );
    this.addToRoot(panel, title, hint, subtitle);

    this.districtList = new ListView(scene, innerX, y + 70, {
      id: 'city-map-districts',
      width: width - 32,
      itemHeight: 42,
      maxVisibleRows: 4,
      activateOnClick: false,
      onSelectionChange: (_item, index) => {
        if (index < 0) return;
        this.selectedIndex = index;
        this.clearMessage();
        this.updateTravelButton();
      },
      onActivate: (item) => {
        const index = this.view.districts.findIndex(
          (district) => district.id === item.id,
        );
        if (index >= 0) this.selectedIndex = index;
        void this.confirmTravel();
      },
    });
    this.districtList.setItems(
      this.view.districts.map((district) => ({
        id: district.id,
        label: district.name,
        detail: `${this.districtStatusText(district)}  |  Travel time: ${district.travelTimeText}`,
        badge: district.isCurrent
          ? 'CURRENT'
          : district.visited
            ? 'VISITED'
            : 'UNVISITED',
        disabled: district.isCurrent,
      })),
      this.selectedIndex,
    );
    this.selectedIndex = Math.max(0, this.districtList.getSelectedIndex());
    this.addToRoot(this.districtList);
    this.registerControl(this.districtList, { initialFocus: true });

    this.messageLabel = new Label(scene, innerX, y + 240, '', {
      tint: COLORS.danger,
    });
    this.addToRoot(this.messageLabel);

    this.travelButton = new Button(scene, innerX, y + 266, {
      id: 'city-map-travel',
      label: 'Travel',
      width: 150,
      height: 24,
      kind: 'primary',
      onClick: () => {
        void this.confirmTravel();
      },
    });
    const cancelButton = new Button(scene, innerX + 166, y + 266, {
      id: 'city-map-cancel',
      label: 'Cancel',
      width: 120,
      height: 24,
      onClick: options.onClose,
    });
    const controlsHint = new Label(
      scene,
      innerX,
      y + 296,
      'Up/Down: Choose district   Enter / E / Space: Travel   Esc: Back',
      { tint: COLORS.textDim },
    );
    this.addToRoot(this.travelButton, cancelButton, controlsHint);
    this.registerControl(this.travelButton);
    this.registerControl(cancelButton);
    this.updateTravelButton();
  }

  private districtStatusText(
    district: CityMapView['districts'][number],
  ): string {
    if (district.isCurrent) return 'Current location';
    return district.visited ? 'Visited' : 'Not visited';
  }

  private selectedDistrict():
    | CityMapView['districts'][number]
    | undefined {
    return this.view.districts[this.selectedIndex];
  }

  private clearMessage(): void {
    if (this.isDestroyed()) return;
    this.messageLabel.setText('');
  }

  private updateTravelButton(): void {
    if (this.isDestroyed()) return;
    this.travelButton.setEnabled(
      !this.submitting &&
        canTravelFromCityMap(this.view, this.selectedIndex),
    );
  }

  private async confirmTravel(): Promise<void> {
    if (this.submitting) return;
    const target = this.selectedDistrict();
    if (!target) return;
    if (!target.canTravel) {
      this.messageLabel.setText(
        wrapText(`You are already in ${target.name}.`, 72),
      );
      this.messageLabel.setTint(COLORS.danger);
      return;
    }
    this.submitting = true;
    this.clearMessage();
    this.updateTravelButton();
    const error = await this.options.onTravel(target.id);
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.messageLabel.setText(wrapText(error, 72));
      this.messageLabel.setTint(COLORS.danger);
    }
    this.updateTravelButton();
  }
}
