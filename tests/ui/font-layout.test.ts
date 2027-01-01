import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COLORS, colorToCss } from '@ui/theme/colors';
import {
  CONTENT_HEIGHT,
  CONTENT_WIDTH,
  GAME_HEIGHT,
  GAME_WIDTH,
  COURT_SCREEN_PANEL,
  PAUSE_MENU_BUTTON_COUNT,
  PAUSE_MENU_PANEL,
  getPauseMenuButtonRect,
  isWithinCanvas,
} from '@ui/theme/layout';
import {
  BITMAP_FONT_IMAGE_URL,
  BITMAP_FONT_KEY,
  BITMAP_FONT_URL,
} from '@ui/theme/typography';

describe('bitmap font asset and canvas layout contract', () => {
  it('ships the bitmap font .fnt/.png pair with 95 ASCII glyphs', () => {
    const fntPath = resolve(process.cwd(), 'public', BITMAP_FONT_URL);
    const pngPath = resolve(process.cwd(), 'public', BITMAP_FONT_IMAGE_URL);
    const fnt = readFileSync(fntPath, 'utf8');
    expect(BITMAP_FONT_KEY).toBe('candyland');
    expect(BITMAP_FONT_URL).toBe('assets/fonts/candyland.fnt');
    expect(BITMAP_FONT_IMAGE_URL).toBe('assets/fonts/candyland.png');
    expect(fnt).toContain('<font>');
    expect(fnt).toContain('face="Candyland"');
    expect(fnt).toContain('file="candyland.png"');
    expect(fnt).toContain('<info');
    expect(fnt).toContain('<common');
    expect(fnt).toContain('<chars count="95">');
    const chars = [...fnt.matchAll(/<char id="(\d+)"/g)].map((match) => Number(match[1]));
    expect(chars).toHaveLength(95);
    expect(chars[0]).toBe(32);
    expect(chars[chars.length - 1]).toBe(126);
    expect(fnt).not.toMatch(/https?:\/\//);

    const png = readFileSync(pngPath);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    // IHDR chunk begins at byte 8; width/height are big-endian at 16/20.
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    expect(width).toBe(96);
    expect(height).toBe(54);
  });

  it('uses 640x360 logical canvas with integer 2x/3x target scaling', () => {
    expect(GAME_WIDTH).toBe(640);
    expect(GAME_HEIGHT).toBe(360);
    expect(1280 / GAME_WIDTH).toBe(2);
    expect(1920 / GAME_WIDTH).toBe(3);
    expect(720 / GAME_HEIGHT).toBe(2);
    expect(1080 / GAME_HEIGHT).toBe(3);
    expect(CONTENT_WIDTH).toBe(624);
    expect(CONTENT_HEIGHT).toBe(344);
  });

  it('keeps every screen frame inside the 640x360 logical canvas', () => {
    const frames: Array<[string, { x: number; y: number; width: number; height: number }]> = [
      ['main-menu', { x: 120, y: 36, width: 400, height: 288 }],
      ['dialogue', { x: 8, y: 192, width: 624, height: 160 }],
      ['inventory', { x: 80, y: 28, width: 480, height: 300 }],
      ['supplier', { x: 88, y: 30, width: 464, height: 300 }],
      ['sale', { x: 84, y: 26, width: 472, height: 308 }],
      ['charity', { x: 88, y: 24, width: 464, height: 312 }],
      ['pause', { x: 170, y: 34, width: 300, height: 292 }],
      ['channels', { x: 64, y: 12, width: 512, height: 336 }],
      ['city-object', { x: 88, y: 36, width: 464, height: 288 }],
      ['skills', { x: 80, y: 24, width: 480, height: 312 }],
      ['save-load', { x: 8, y: 8, width: 624, height: 344 }],
      ['police-encounter', { x: 76, y: 34, width: 488, height: 286 }],
      ['bribe', { x: 80, y: 24, width: 480, height: 312 }],
      ['jail', { x: 64, y: 12, width: 512, height: 336 }],
      ['court', COURT_SCREEN_PANEL],
    ];
    for (const [name, rect] of frames) {
      expect(isWithinCanvas(rect), name).toBe(true);
    }
    expect(isWithinCanvas({ x: 0, y: 0, width: 641, height: 360 })).toBe(false);
    expect(isWithinCanvas({ x: -1, y: 0, width: 10, height: 10 })).toBe(false);
  });

  it('fits all nine pause-menu buttons inside the pause panel without overlap', () => {
    expect(PAUSE_MENU_BUTTON_COUNT).toBe(9);
    expect(PAUSE_MENU_PANEL).toEqual({ x: 170, y: 34, width: 300, height: 292 });
    expect(isWithinCanvas(PAUSE_MENU_PANEL)).toBe(true);
    let previousBottom = PAUSE_MENU_PANEL.y;
    for (let index = 0; index < PAUSE_MENU_BUTTON_COUNT; index += 1) {
      const rect = getPauseMenuButtonRect(index);
      expect(rect.x).toBeGreaterThanOrEqual(PAUSE_MENU_PANEL.x);
      expect(rect.y).toBeGreaterThanOrEqual(PAUSE_MENU_PANEL.y);
      expect(rect.x + rect.width).toBeLessThanOrEqual(
        PAUSE_MENU_PANEL.x + PAUSE_MENU_PANEL.width,
      );
      expect(rect.y + rect.height).toBeLessThanOrEqual(
        PAUSE_MENU_PANEL.y + PAUSE_MENU_PANEL.height - 24,
      );
      expect(rect.y).toBeGreaterThanOrEqual(previousBottom);
      previousBottom = rect.y + rect.height;
    }
    expect(() => getPauseMenuButtonRect(-1)).toThrow();
    expect(() => getPauseMenuButtonRect(PAUSE_MENU_BUTTON_COUNT)).toThrow();
  });

  it('defines the required theme palette tokens', () => {
    expect(colorToCss(COLORS.focus)).toBe('#ffe066');
    expect(COLORS.overlay).toBe(0x000000);
    expect(COLORS.success).not.toBe(COLORS.danger);
    expect(COLORS.heatBust).not.toBe(COLORS.heatLow);
  });
});
