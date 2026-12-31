import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import { GAME_HEIGHT, GAME_WIDTH } from '../theme/layout';
import type { FocusDirection, UiControl } from '../controls';

export interface ScreenBaseOptions {
  withBackdrop?: boolean;
  backdropColor?: number;
  backdropAlpha?: number;
  depth?: number;
}

/**
 * Base class for canvas UI screens/modals: owns a root container, an optional
 * click-swallowing backdrop, a focusable control list, and focus restoration.
 */
export abstract class ScreenBase {
  readonly root: Phaser.GameObjects.Container;
  protected readonly scene: Phaser.Scene;
  protected readonly controls: UiControl[] = [];
  protected readonly backdrop: Phaser.GameObjects.Rectangle | undefined;
  private focusIndex = 0;
  private destroyed = false;
  private requestCloseCallback: (() => void) | undefined;

  constructor(scene: Phaser.Scene, options: ScreenBaseOptions = {}) {
    this.scene = scene;
    this.root = scene.add.container(0, 0);
    this.root.setDepth(options.depth ?? 100);
    if (options.withBackdrop ?? true) {
      const backdrop = new Phaser.GameObjects.Rectangle(
        scene,
        0,
        0,
        GAME_WIDTH,
        GAME_HEIGHT,
        options.backdropColor ?? COLORS.overlay,
        options.backdropAlpha ?? 0.55,
      ).setOrigin(0, 0);
      backdrop.setInteractive();
      this.root.add(backdrop);
      this.backdrop = backdrop;
    } else {
      this.backdrop = undefined;
    }
  }

  setRequestClose(callback: () => void): void {
    this.requestCloseCallback = callback;
  }

  /** Enable/disable pointer hit-testing for every interactive object in this screen. */
  setPointerEnabled(enabled: boolean): void {
    const visit = (object: Phaser.GameObjects.GameObject): void => {
      if (object.input) {
        object.input.enabled = enabled;
      }
      const children = (object as Phaser.GameObjects.Container).list;
      if (Array.isArray(children)) {
        for (const child of children) visit(child);
      }
    };
    visit(this.root);
  }

  protected requestClose(): void {
    this.requestCloseCallback?.();
  }

  protected addToRoot(
    ...objects: Phaser.GameObjects.GameObject[]
  ): void {
    this.root.add(objects);
  }

  protected registerControl<T extends UiControl>(
    control: T,
    options: { initialFocus?: boolean } = {},
  ): T {
    if (!this.controls.includes(control)) {
      this.controls.push(control);
    }
    control.setFocusRequester?.(() => {
      this.focusControl(control);
    });
    if (options.initialFocus) {
      this.focusControl(control);
    }
    return control;
  }

  protected resetControls(): void {
    for (const control of this.controls) {
      control.blur();
    }
    this.controls.length = 0;
    this.focusIndex = 0;
  }

  protected focusFirstEnabled(): void {
    const index = this.controls.findIndex((control) => control.isEnabled());
    if (index >= 0) {
      this.setFocusIndex(index);
    } else {
      for (const control of this.controls) control.blur();
    }
  }

  protected focusControl(control: UiControl): void {
    const index = this.controls.indexOf(control);
    if (index < 0) return;
    this.setFocusIndex(index);
  }

  protected setFocusIndex(index: number): void {
    if (this.controls.length === 0) return;
    const count = this.controls.length;
    const start = ((Math.round(index) % count) + count) % count;
    for (let offset = 0; offset < count; offset += 1) {
      const candidateIndex = (start + offset) % count;
      const candidate = this.controls[candidateIndex];
      if (candidate && candidate.isEnabled()) {
        this.focusIndex = candidateIndex;
        for (let i = 0; i < count; i += 1) {
          const control = this.controls[i];
          if (!control) continue;
          if (i === candidateIndex) control.focus();
          else control.blur();
        }
        return;
      }
    }
    // All controls disabled: still track index so activation can surface errors.
    this.focusIndex = start;
    for (let i = 0; i < count; i += 1) {
      const control = this.controls[i];
      if (!control) continue;
      if (i === start) control.focus();
      else control.blur();
    }
  }

  getFocusedControl(): UiControl | undefined {
    return this.controls[this.focusIndex];
  }

  getFocusToken(): string | undefined {
    return this.getFocusedControl()?.id;
  }

  focusByToken(token: string | undefined): boolean {
    if (!token) return false;
    const control = this.controls.find((entry) => entry.id === token && entry.isEnabled());
    if (!control) return false;
    this.focusControl(control);
    return true;
  }

  restoreFocus(token?: string): void {
    if (this.focusByToken(token)) return;
    this.focusFirstEnabled();
  }

  moveFocus(direction: FocusDirection): void {
    const focused = this.getFocusedControl();
    if (focused?.handleDirection?.(direction)) return;
    if (this.controls.length === 0) return;
    const delta = direction === 'down' || direction === 'right' ? 1 : -1;
    const base = focused ? this.controls.indexOf(focused) : 0;
    if (this.controls.length === 1) {
      // Keep single-control screens focused.
      this.setFocusIndex(Math.max(0, base));
      return;
    }
    for (let step = 1; step <= this.controls.length; step += 1) {
      const next = (base + delta * step + this.controls.length) % this.controls.length;
      const control = this.controls[next];
      if (control?.isEnabled()) {
        this.setFocusIndex(next);
        return;
      }
    }
  }

  activateFocused(): void {
    const focused = this.getFocusedControl();
    if (focused?.isEnabled()) {
      focused.activate();
    }
  }

  isTextEntryFocused(): boolean {
    const focused = this.getFocusedControl();
    return Boolean(focused?.isTextEntry?.());
  }

  /**
   * Override in screens that want Enter/E/Space on a focused text field to
   * submit (e.g. charity amount). Returning false keeps text entry safe.
   */
  handleTextEntryActivation(keyCode: string): boolean {
    void keyCode;
    return false;
  }

  handleTextToken(token: string): boolean {
    const focused = this.getFocusedControl();
    if (!focused || !focused.isEnabled() || !focused.isTextEntry?.()) {
      return false;
    }
    focused.handleTextToken?.(token);
    return true;
  }

  handleBack(): void {
    this.requestClose();
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.root.destroy(true);
  }
}
