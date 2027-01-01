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

export const PAUSE_MENU_PANEL: Rect = {
  x: 170,
  y: 34,
  width: 300,
  height: 292,
};
export const PAUSE_MENU_BUTTON_COUNT = 9;

/** Top-left rect for the numbered pause-menu button (0..8). */
export function getPauseMenuButtonRect(index: number): Rect {
  if (!Number.isInteger(index) || index < 0 || index >= PAUSE_MENU_BUTTON_COUNT) {
    throw new RangeError(`Pause menu button index must be 0..${PAUSE_MENU_BUTTON_COUNT - 1}.`);
  }
  return {
    x: PAUSE_MENU_PANEL.x + 40,
    y: PAUSE_MENU_PANEL.y + 40 + index * 24,
    width: PAUSE_MENU_PANEL.width - 80,
    height: 20,
  };
}

export function isWithinCanvas(rect: Rect, width = GAME_WIDTH, height = GAME_HEIGHT): boolean {
  return (
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= width &&
    rect.y + rect.height <= height
  );
}

export const JAIL_SCREEN_PANEL: Rect = {
  x: 64,
  y: 12,
  width: 512,
  height: 336,
};

const JAIL_INNER_X = JAIL_SCREEN_PANEL.x + 16;
const JAIL_BUTTON_WIDTH = 224;

/** Top-left rects for the five Jail-screen actions within the 640x360 canvas. */
export const JAIL_SCREEN_BUTTON_RECTS = {
  payBail: {
    x: JAIL_INNER_X,
    y: JAIL_SCREEN_PANEL.y + 180,
    width: JAIL_BUTTON_WIDTH,
    height: 24,
  },
  serveTime: {
    x: JAIL_INNER_X + 240,
    y: JAIL_SCREEN_PANEL.y + 180,
    width: JAIL_BUTTON_WIDTH,
    height: 24,
  },
  requestTrial: {
    x: JAIL_INNER_X,
    y: JAIL_SCREEN_PANEL.y + 214,
    width: JAIL_BUTTON_WIDTH * 2 + 16,
    height: 24,
  },
  loadGame: {
    x: JAIL_INNER_X,
    y: JAIL_SCREEN_PANEL.y + 248,
    width: JAIL_BUTTON_WIDTH,
    height: 24,
  },
  newGame: {
    x: JAIL_INNER_X + 240,
    y: JAIL_SCREEN_PANEL.y + 248,
    width: JAIL_BUTTON_WIDTH,
    height: 24,
  },
} as const satisfies Record<string, Rect>;

export const COURT_SCREEN_PANEL: Rect = {
  x: 44,
  y: 8,
  width: 552,
  height: 344,
};
