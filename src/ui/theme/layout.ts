export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;
export const SCREEN_PADDING = 8;
export const MODAL_PANEL_PADDING = 12;
export const CONTENT_WIDTH = GAME_WIDTH - SCREEN_PADDING * 2;
export const CONTENT_HEIGHT = GAME_HEIGHT - SCREEN_PADDING * 2;
export const HUD_HEIGHT = 28;
export const BUTTON_HEIGHT = 24;
export const SMALL_BUTTON_HEIGHT = 20;
export const ROW_HEIGHT = 34;
export const DIALOGUE_HEIGHT = 132;
export const TOAST_HEIGHT = 22;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function isWithinCanvas(rect: Rect, width = GAME_WIDTH, height = GAME_HEIGHT): boolean {
  return (
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= width &&
    rect.y + rect.height <= height
  );
}
