export type FocusDirection = 'up' | 'down' | 'left' | 'right';

/**
 * Shared keyboard/mouse focus contract implemented by canvas widgets.
 * Screens/focus scopes route arrow navigation, activation, and text tokens.
 */
export interface UiControl {
  readonly id: string;
  focus(): void;
  blur(): void;
  activate(): void;
  isEnabled(): boolean;
  isTextEntry?(): boolean;
  handleDirection?(direction: FocusDirection): boolean;
  handleTextToken?(token: string): void;
  setFocusRequester?(requester: () => void): void;
}

export const ACTIVATION_KEY_CODES: readonly string[] = [
  'Enter',
  'KeyE',
  'Space',
];

export function isActivationKeyCode(keyCode: string): boolean {
  return ACTIVATION_KEY_CODES.includes(keyCode);
}

/** Enter/E/Space on a focused quantity selector submits/confirms the screen. */
export function shouldConfirmFromQuantityActivation(
  focusedId: string | undefined,
  quantityId: string,
  enabled: boolean,
): boolean {
  return enabled && focusedId === quantityId;
}

/**
 * Enter/E/Space on a focused text field submits the screen when the screen
 * opts in (charity amount), while preserving normal text entry.
 */
export function shouldConfirmFromTextEntryActivation(
  focusedId: string | undefined,
  textEntryId: string,
  keyCode: string,
  enabled: boolean,
): boolean {
  return (
    enabled &&
    focusedId === textEntryId &&
    isActivationKeyCode(keyCode)
  );
}
