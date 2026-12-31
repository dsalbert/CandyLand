import type Phaser from 'phaser';
import {
  TILE_SIZE,
  TILESET_COLUMNS,
  TILESET_IMAGE_SIZE,
  TILESET_KEY,
  TILESET_TILE_COUNT,
} from './tileset-contract';

export const PLAYER_TEXTURE_KEY = 'player';
export const NPC_FALLBACK_TEXTURE_KEY = 'npc';
export const SUPPLIER_TEXTURE_KEY = 'supplier';
export const CHARITY_TEXTURE_KEY = 'charity';
export const CHARACTER_TEXTURE_SIZE = 16;

const TILE_ROWS = TILESET_TILE_COUNT / TILESET_COLUMNS;

if (TILESET_IMAGE_SIZE !== TILESET_COLUMNS * TILE_SIZE) {
  throw new Error('Tileset contract mismatch: image size must equal columns * tile size.');
}
if (!Number.isInteger(TILE_ROWS) || TILE_ROWS * TILESET_COLUMNS !== TILESET_TILE_COUNT) {
  throw new Error('Tileset contract mismatch: tile count must equal columns * rows.');
}

const COLORS = {
  ink: '#1a1028',
  inkSoft: '#2a1d3d',
  night: '#241a35',
  street: '#3a2e4a',
  streetShade: '#2f2540',
  streetHighlight: '#49395f',
  streetSpeckle: '#5d4a7a',
  sidewalk: '#e8d7ef',
  sidewalkLight: '#f8effb',
  sidewalkShade: '#cdb6dc',
  sidewalkJoint: '#9f84b4',
  cream: '#fff0d9',
  white: '#fff7fb',
  pink: '#f4a7c3',
  pinkLight: '#ffd9e8',
  pinkShade: '#d45f8a',
  pinkDeep: '#b74775',
  rose: '#8f3f6d',
  gold: '#ffe066',
  goldShade: '#d9a441',
  wood: '#a86b3c',
  woodDark: '#6b4226',
  woodLight: '#c98d57',
  grass: '#3f7355',
  grassLight: '#5c9a70',
  grassHighlight: '#86c98b',
  grassDark: '#2e5741',
  water: '#2f6684',
  waterLight: '#5fa8c7',
  waterHighlight: '#a6e0ef',
  brick: '#6a356f',
  brickLight: '#8c4b91',
  brickDark: '#4a2452',
  wall: '#4d2c5e',
  roof: '#3d6a61',
  roofLight: '#5c9387',
  roofDark: '#2a4a45',
  metal: '#8a8fa8',
  metalLight: '#c6cbdd',
  metalDark: '#4f546c',
  alley: '#2d2938',
  alleyLight: '#40394f',
  alleyShade: '#211d2c',
  teal: '#4f9e9e',
  tealLight: '#8cd8d0',
  window: '#ffe9a8',
  windowShade: '#e9b96e',
  marble: '#efe6f5',
  marbleShade: '#d0bede',
  path: '#c8a98d',
  pathLight: '#e3cbb2',
  pathShade: '#9d7f69',
  soil: '#4b3040',
  soilLight: '#6a4552',
  pinkPale: '#f7cfe0',
  void: '#150d23',
} as const;

interface PixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

type Rgba = readonly [number, number, number, number];
type PixelPut = (x: number, y: number, color: string) => void;
type TileRect = (x: number, y: number, width: number, height: number, color: string) => void;
type TilePixel = (x: number, y: number, color: string) => void;

const colorCache = new Map<string, Rgba>();

function parseColor(color: string): Rgba {
  const cached = colorCache.get(color);
  if (cached) return cached;
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
    throw new Error(`Unsupported placeholder texture color '${color}'.`);
  }
  const value = Number.parseInt(color.slice(1), 16);
  const parsed: Rgba = [
    (value >> 16) & 0xff,
    (value >> 8) & 0xff,
    value & 0xff,
    0xff,
  ];
  colorCache.set(color, parsed);
  return parsed;
}

function createPixelBuffer(width: number, height: number): PixelBuffer {
  return {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  };
}

function drawRect(
  buffer: PixelBuffer,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
): void {
  if (width <= 0 || height <= 0) return;
  const [r, g, b, a] = parseColor(color);
  const startX = Math.max(0, Math.floor(x));
  const startY = Math.max(0, Math.floor(y));
  const endX = Math.min(buffer.width, Math.floor(x + width));
  const endY = Math.min(buffer.height, Math.floor(y + height));
  for (let py = startY; py < endY; py += 1) {
    let offset = (py * buffer.width + startX) * 4;
    for (let px = startX; px < endX; px += 1) {
      buffer.data[offset] = r;
      buffer.data[offset + 1] = g;
      buffer.data[offset + 2] = b;
      buffer.data[offset + 3] = a;
      offset += 4;
    }
  }
}

function drawPixel(buffer: PixelBuffer, x: number, y: number, color: string): void {
  drawRect(buffer, x, y, 1, 1, color);
}

function stampPattern(
  putPixel: PixelPut,
  rows: readonly string[],
  palette: Readonly<Record<string, string>>,
  originX = 0,
  originY = 0,
): void {
  for (let y = 0; y < rows.length; y += 1) {
    const row = rows[y] ?? '';
    for (let x = 0; x < row.length; x += 1) {
      const key = row[x];
      if (!key || key === '.') continue;
      const color = palette[key];
      if (!color) {
        throw new Error(`Unknown placeholder pixel palette key '${key}'.`);
      }
      putPixel(originX + x, originY + y, color);
    }
  }
}

function getOrCreateCanvas(
  textures: Phaser.Textures.TextureManager,
  key: string,
  width: number,
  height: number,
): Phaser.Textures.CanvasTexture {
  if (textures.exists(key)) {
    return textures.get(key) as Phaser.Textures.CanvasTexture;
  }
  const canvasTexture = textures.createCanvas(key, width, height);
  if (!canvasTexture) {
    throw new Error(`Unable to create placeholder texture '${key}'.`);
  }
  return canvasTexture;
}

function paintBufferToCanvasTexture(
  texture: Phaser.Textures.CanvasTexture,
  buffer: PixelBuffer,
): void {
  const ctx = texture.getContext();
  ctx.imageSmoothingEnabled = false;
  const imageData = ctx.createImageData(buffer.width, buffer.height);
  imageData.data.set(buffer.data);
  ctx.putImageData(imageData, 0, 0);
  texture.update();
  texture.refresh();
}

// --- Tileset ---------------------------------------------------------------

function drawStreetBase(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.street);
  rect(0, 7, 16, 1, COLORS.streetShade);
  rect(0, 15, 16, 1, COLORS.streetShade);
  rect(7, 0, 1, 7, COLORS.streetShade);
  rect(15, 0, 1, 7, COLORS.streetShade);
  rect(3, 8, 1, 7, COLORS.streetShade);
  rect(11, 8, 1, 7, COLORS.streetShade);
  rect(1, 1, 5, 1, COLORS.streetHighlight);
  rect(9, 1, 5, 1, COLORS.streetHighlight);
  rect(5, 9, 5, 1, COLORS.streetHighlight);
  rect(13, 9, 2, 1, COLORS.streetHighlight);
  pixel(3, 4, COLORS.streetSpeckle);
  pixel(11, 5, COLORS.streetSpeckle);
  pixel(1, 12, COLORS.streetSpeckle);
  pixel(8, 13, COLORS.streetSpeckle);
}

function drawSidewalkBase(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.sidewalk);
  rect(0, 0, 16, 1, COLORS.sidewalkJoint);
  rect(0, 8, 16, 1, COLORS.sidewalkJoint);
  rect(0, 0, 1, 16, COLORS.sidewalkJoint);
  rect(8, 0, 1, 16, COLORS.sidewalkJoint);
  rect(1, 1, 7, 1, COLORS.sidewalkLight);
  rect(9, 1, 7, 1, COLORS.sidewalkLight);
  rect(1, 9, 7, 1, COLORS.sidewalkLight);
  rect(9, 9, 7, 1, COLORS.sidewalkLight);
  rect(1, 7, 7, 1, COLORS.sidewalkShade);
  rect(9, 7, 7, 1, COLORS.sidewalkShade);
  rect(7, 1, 1, 7, COLORS.sidewalkShade);
  rect(15, 1, 1, 7, COLORS.sidewalkShade);
  rect(7, 9, 1, 7, COLORS.sidewalkShade);
  rect(15, 9, 1, 7, COLORS.sidewalkShade);
  pixel(3, 4, COLORS.white);
  pixel(11, 4, COLORS.sidewalkShade);
  pixel(4, 11, COLORS.sidewalkShade);
  pixel(12, 12, COLORS.white);
}

const SMALL_HEART = [
  '.hh.hh.',
  'hhhhhhh',
  '.hhhhh.',
  '..hhh..',
  '...h...',
] as const;

function drawStreetTile(index: number, rect: TileRect, pixel: TilePixel): void {
  drawStreetBase(rect, pixel);
  if (index === 2) {
    // Crosswalk bars.
    rect(1, 2, 14, 3, COLORS.cream);
    rect(1, 10, 14, 3, COLORS.cream);
    pixel(4, 3, COLORS.sidewalkShade);
    pixel(11, 4, COLORS.sidewalkShade);
    pixel(7, 11, COLORS.sidewalkShade);
    pixel(13, 12, COLORS.sidewalkShade);
  } else if (index === 3) {
    // Manhole cover.
    rect(5, 2, 6, 1, COLORS.metalDark);
    rect(4, 3, 8, 10, COLORS.metalDark);
    rect(3, 5, 10, 6, COLORS.metalDark);
    rect(5, 3, 6, 10, COLORS.metal);
    rect(4, 5, 8, 6, COLORS.metal);
    rect(5, 4, 6, 1, COLORS.metalLight);
    rect(5, 7, 6, 1, COLORS.metalDark);
    rect(5, 10, 6, 1, COLORS.metalDark);
    rect(7, 5, 2, 6, COLORS.metalDark);
  } else if (index === 4) {
    // Storm drain grate.
    rect(2, 4, 12, 8, COLORS.ink);
    rect(3, 5, 10, 6, COLORS.metal);
    for (let x = 4; x < 12; x += 2) {
      rect(x, 5, 1, 6, COLORS.ink);
    }
    rect(3, 5, 10, 1, COLORS.metalLight);
  } else if (index === 5) {
    // Rain puddle.
    rect(4, 4, 6, 2, COLORS.water);
    rect(3, 6, 10, 5, COLORS.water);
    rect(5, 11, 6, 2, COLORS.water);
    rect(6, 3, 3, 1, COLORS.water);
    rect(5, 6, 5, 1, COLORS.waterLight);
    rect(4, 8, 6, 1, COLORS.waterLight);
    pixel(6, 9, COLORS.waterHighlight);
    pixel(10, 7, COLORS.waterHighlight);
  } else if (index === 6) {
    // Discarded wrapped candy.
    rect(6, 7, 4, 3, COLORS.pink);
    rect(5, 8, 6, 2, COLORS.pink);
    rect(4, 7, 2, 1, COLORS.pinkShade);
    rect(4, 9, 2, 1, COLORS.pinkShade);
    rect(10, 7, 2, 1, COLORS.pinkShade);
    rect(10, 9, 2, 1, COLORS.pinkShade);
    pixel(5, 8, COLORS.pinkDeep);
    pixel(10, 8, COLORS.pinkDeep);
    rect(7, 7, 2, 3, COLORS.white);
  } else if (index === 7) {
    // Curb edge between street and sidewalk.
    rect(0, 10, 16, 6, COLORS.sidewalk);
    rect(0, 9, 16, 1, COLORS.sidewalkLight);
    rect(0, 10, 16, 1, COLORS.sidewalkShade);
    rect(7, 11, 1, 5, COLORS.sidewalkJoint);
    rect(15, 11, 1, 5, COLORS.sidewalkJoint);
    rect(1, 11, 6, 1, COLORS.sidewalkLight);
    rect(9, 11, 6, 1, COLORS.sidewalkLight);
  }
}

function drawSidewalkTile(index: number, rect: TileRect, pixel: TilePixel): void {
  drawSidewalkBase(rect, pixel);
  if (index === 8) {
    const crack: ReadonlyArray<readonly [number, number]> = [
      [4, 2],
      [5, 3],
      [5, 4],
      [6, 5],
      [6, 6],
      [7, 7],
      [7, 8],
      [8, 9],
      [8, 10],
      [9, 11],
      [9, 12],
      [10, 13],
    ];
    for (const [x, y] of crack) pixel(x, y, COLORS.sidewalkJoint);
    pixel(6, 4, COLORS.white);
    pixel(8, 8, COLORS.white);
  } else if (index === 9) {
    // Sidewalk drain cover.
    rect(4, 5, 8, 6, COLORS.metalDark);
    rect(5, 6, 6, 4, COLORS.metal);
    for (let x = 6; x < 11; x += 2) {
      rect(x, 6, 1, 4, COLORS.metalDark);
    }
    rect(5, 6, 6, 1, COLORS.metalLight);
  } else if (index === 10) {
    // Pink sidewalk mosaic.
    stampPattern(pixel, SMALL_HEART, { h: COLORS.pink }, 4, 5);
    pixel(6, 6, COLORS.pinkLight);
    pixel(9, 9, COLORS.pinkShade);
  }
}

function drawGrassBase(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.grass);
  for (let y = 1; y < 16; y += 4) {
    const start = y % 8 === 1 ? 2 : 6;
    for (let x = start; x < 16; x += 8) {
      pixel(x, y, COLORS.grassLight);
      pixel(x + 1, y + 1, COLORS.grassHighlight);
      pixel(x, y + 1, COLORS.grassDark);
    }
  }
  pixel(5, 13, COLORS.grassLight);
  pixel(12, 14, COLORS.grassLight);
}

function drawFlower(pixel: TilePixel, x: number, y: number, petal: string, center: string): void {
  pixel(x + 1, y, petal);
  pixel(x, y + 1, petal);
  pixel(x + 2, y + 1, petal);
  pixel(x + 1, y + 2, petal);
  pixel(x + 1, y + 1, center);
  pixel(x + 1, y + 3, COLORS.grassDark);
}

function drawFlowerTile(rect: TileRect, pixel: TilePixel): void {
  drawGrassBase(rect, pixel);
  drawFlower(pixel, 2, 2, COLORS.pink, COLORS.gold);
  drawFlower(pixel, 9, 1, COLORS.white, COLORS.gold);
  drawFlower(pixel, 5, 8, COLORS.pinkLight, COLORS.gold);
  drawFlower(pixel, 11, 9, COLORS.gold, COLORS.pinkShade);
}

function drawFlowerbedTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.soil);
  rect(0, 0, 16, 1, COLORS.woodDark);
  rect(0, 15, 16, 1, COLORS.woodDark);
  rect(1, 2, 3, 1, COLORS.soilLight);
  rect(9, 5, 4, 1, COLORS.soilLight);
  rect(3, 12, 4, 1, COLORS.soilLight);
  drawFlower(pixel, 1, 3, COLORS.pink, COLORS.gold);
  drawFlower(pixel, 7, 2, COLORS.white, COLORS.gold);
  drawFlower(pixel, 11, 4, COLORS.pinkLight, COLORS.gold);
  drawFlower(pixel, 4, 9, COLORS.gold, COLORS.pinkShade);
  drawFlower(pixel, 10, 10, COLORS.pink, COLORS.gold);
}

function drawHedgeTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.grassDark);
  rect(1, 1, 14, 14, COLORS.grass);
  rect(2, 2, 5, 2, COLORS.grassLight);
  rect(9, 2, 5, 2, COLORS.grassLight);
  rect(2, 8, 4, 2, COLORS.grassLight);
  rect(9, 9, 5, 2, COLORS.grassLight);
  pixel(4, 3, COLORS.grassHighlight);
  pixel(11, 3, COLORS.grassHighlight);
  pixel(3, 10, COLORS.grassHighlight);
  pixel(11, 11, COLORS.grassHighlight);
  pixel(7, 6, COLORS.grassDark);
  pixel(6, 12, COLORS.grassDark);
  pixel(13, 6, COLORS.grassDark);
}

function drawWaterTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.water);
  rect(2, 2, 6, 1, COLORS.waterLight);
  rect(9, 4, 5, 1, COLORS.waterLight);
  rect(1, 7, 4, 1, COLORS.waterLight);
  rect(7, 9, 6, 1, COLORS.waterLight);
  rect(3, 12, 5, 1, COLORS.waterLight);
  pixel(5, 2, COLORS.waterHighlight);
  pixel(12, 4, COLORS.waterHighlight);
  pixel(9, 9, COLORS.waterHighlight);
  pixel(13, 13, COLORS.waterLight);
  pixel(4, 5, COLORS.water);
}

function drawBrickBase(rect: TileRect): void {
  rect(0, 0, 16, 16, COLORS.brick);
  for (let row = 0; row < 4; row += 1) {
    const y = row * 4;
    const offset = row % 2 === 0 ? 7 : 3;
    rect(0, y, 16, 1, COLORS.brickLight);
    rect(offset, y, 1, 3, COLORS.brickDark);
    rect(offset + 8, y, 1, 3, COLORS.brickDark);
    rect(0, y + 3, 16, 1, COLORS.brickDark);
  }
}

function drawWindow(rect: TileRect): void {
  rect(2, 2, 12, 12, COLORS.ink);
  rect(3, 3, 10, 10, COLORS.woodDark);
  rect(4, 4, 8, 8, COLORS.window);
  rect(4, 4, 3, 2, COLORS.white);
  rect(4, 4, 2, 3, COLORS.pink);
  rect(10, 4, 2, 3, COLORS.pink);
  rect(7, 4, 2, 8, COLORS.woodDark);
  rect(4, 7, 8, 1, COLORS.woodDark);
  rect(2, 13, 12, 2, COLORS.wood);
  rect(2, 13, 12, 1, COLORS.woodLight);
}

function drawDoorTile(rect: TileRect, pixel: TilePixel): void {
  rect(3, 2, 10, 14, COLORS.ink);
  rect(4, 3, 8, 13, COLORS.woodDark);
  rect(5, 4, 6, 12, COLORS.wood);
  rect(6, 5, 4, 3, COLORS.window);
  rect(7, 5, 2, 3, COLORS.woodDark);
  rect(6, 9, 4, 2, COLORS.woodDark);
  rect(6, 12, 4, 3, COLORS.woodDark);
  rect(5, 4, 1, 12, COLORS.woodLight);
  pixel(9, 10, COLORS.gold);
  pixel(9, 11, COLORS.goldShade);
}

function drawStorefrontTile(rect: TileRect, pixel: TilePixel): void {
  drawBrickBase(rect);
  for (let x = 1; x < 15; x += 4) {
    rect(x, 1, 2, 4, COLORS.pink);
  }
  rect(0, 1, 16, 1, COLORS.pinkDeep);
  rect(0, 5, 16, 1, COLORS.pinkDeep);
  rect(1, 1, 1, 4, COLORS.cream);
  rect(15, 1, 1, 4, COLORS.cream);
  rect(2, 6, 12, 9, COLORS.ink);
  rect(3, 7, 10, 7, COLORS.woodDark);
  rect(4, 8, 8, 5, COLORS.window);
  rect(4, 8, 3, 1, COLORS.white);
  rect(7, 8, 1, 5, COLORS.woodDark);
  rect(4, 10, 8, 1, COLORS.woodDark);
  rect(2, 14, 12, 1, COLORS.wood);
  pixel(5, 12, COLORS.pinkLight);
  pixel(10, 9, COLORS.windowShade);
}

function drawAwningTile(rect: TileRect): void {
  rect(0, 0, 16, 16, COLORS.pinkDeep);
  rect(0, 0, 16, 13, COLORS.cream);
  for (let x = 0; x < 16; x += 4) {
    rect(x, 0, 2, 12, COLORS.pink);
    rect(x, 13, 2, 2, COLORS.pink);
  }
  rect(0, 12, 16, 1, COLORS.pinkShade);
  rect(0, 13, 16, 1, COLORS.pinkShade);
  rect(0, 14, 16, 1, COLORS.pinkDeep);
}

function drawSignTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.wall);
  rect(0, 2, 16, 1, COLORS.brickLight);
  rect(0, 12, 16, 1, COLORS.brickDark);
  pixel(4, 1, COLORS.metalLight);
  pixel(11, 1, COLORS.metalLight);
  rect(2, 2, 12, 10, COLORS.ink);
  rect(3, 3, 10, 8, COLORS.cream);
  rect(4, 5, 8, 1, COLORS.pinkDeep);
  rect(4, 7, 5, 1, COLORS.pinkShade);
  rect(4, 9, 3, 1, COLORS.pinkShade);
  pixel(5, 4, COLORS.gold);
  pixel(10, 4, COLORS.goldShade);
}

function drawRoofBase(rect: TileRect): void {
  rect(0, 0, 16, 16, COLORS.roof);
  for (let y = 0; y < 16; y += 4) {
    rect(0, y, 16, 1, COLORS.roofLight);
    rect(0, y + 3, 16, 1, COLORS.roofDark);
    const offset = (y / 4) % 2 === 0 ? 0 : 4;
    for (let x = offset; x < 16; x += 8) {
      rect(x, y + 1, 1, 2, COLORS.roofDark);
    }
  }
}

function drawChimneyTile(rect: TileRect, pixel: TilePixel): void {
  drawRoofBase(rect);
  rect(9, 0, 5, 9, COLORS.ink);
  rect(10, 1, 3, 7, COLORS.brick);
  rect(10, 2, 3, 1, COLORS.brickDark);
  rect(10, 5, 3, 1, COLORS.brickDark);
  rect(8, 0, 7, 2, COLORS.metalDark);
  rect(8, 0, 7, 1, COLORS.metal);
  pixel(11, 3, COLORS.brickLight);
  pixel(12, 6, COLORS.brickLight);
}

function drawCheckerFloor(rect: TileRect, pixel: TilePixel): void {
  for (let y = 0; y < 16; y += 4) {
    for (let x = 0; x < 16; x += 4) {
      const even = (x / 4 + y / 4) % 2 === 0;
      rect(x, y, 4, 4, even ? COLORS.pinkPale : COLORS.cream);
      pixel(x, y, even ? COLORS.white : COLORS.sidewalkLight);
    }
  }
}

function drawWoodFloor(rect: TileRect): void {
  rect(0, 0, 16, 16, COLORS.wood);
  for (let y = 0; y < 16; y += 4) {
    rect(0, y, 16, 1, COLORS.woodLight);
    rect(0, y + 3, 16, 1, COLORS.woodDark);
    const offset = (y / 4) % 2 === 0 ? 4 : 12;
    rect(offset, y, 1, 4, COLORS.woodDark);
  }
}

function drawCarpetTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.goldShade);
  rect(1, 1, 14, 14, COLORS.rose);
  rect(0, 0, 16, 1, COLORS.gold);
  rect(0, 0, 1, 16, COLORS.gold);
  rect(15, 0, 1, 16, COLORS.goldShade);
  rect(0, 15, 16, 1, COLORS.goldShade);
  stampPattern(pixel, SMALL_HEART, { h: COLORS.pink }, 4, 5);
  pixel(5, 6, COLORS.pinkLight);
  pixel(9, 9, COLORS.pinkShade);
}

function drawWallpaperTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.wall);
  rect(0, 0, 16, 1, COLORS.brickLight);
  for (let y = 0; y < 16; y += 8) {
    for (let x = 0; x < 16; x += 8) {
      pixel(x + 4, y + 1, COLORS.pinkShade);
      pixel(x + 3, y + 2, COLORS.pinkShade);
      pixel(x + 5, y + 2, COLORS.pinkShade);
      pixel(x + 4, y + 3, COLORS.pinkShade);
      pixel(x + 4, y + 2, COLORS.goldShade);
    }
  }
}

function drawCounterTile(rect: TileRect): void {
  rect(0, 0, 16, 16, COLORS.woodDark);
  rect(0, 0, 16, 10, COLORS.wood);
  rect(0, 0, 16, 1, COLORS.woodLight);
  rect(0, 3, 16, 1, COLORS.woodLight);
  rect(5, 4, 1, 6, COLORS.woodDark);
  rect(11, 4, 1, 6, COLORS.woodDark);
  rect(0, 9, 16, 1, COLORS.ink);
  rect(0, 10, 16, 1, COLORS.woodLight);
  rect(2, 12, 4, 3, COLORS.wood);
  rect(10, 12, 4, 3, COLORS.wood);
  rect(2, 12, 4, 1, COLORS.woodLight);
  rect(10, 12, 4, 1, COLORS.woodLight);
}

function drawCandyShelfTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.woodDark);
  for (const shelfY of [4, 9, 14]) {
    rect(0, shelfY, 16, 1, COLORS.woodLight);
    rect(0, shelfY + 1, 16, 1, COLORS.ink);
  }
  const jars: ReadonlyArray<readonly [number, number, string]> = [
    [2, 1, COLORS.pink],
    [6, 1, COLORS.gold],
    [10, 1, COLORS.tealLight],
    [13, 1, COLORS.pinkLight],
    [2, 6, COLORS.gold],
    [6, 6, COLORS.pink],
    [10, 6, COLORS.white],
    [13, 6, COLORS.tealLight],
    [2, 11, COLORS.tealLight],
    [6, 11, COLORS.pinkLight],
    [10, 11, COLORS.gold],
    [13, 11, COLORS.pink],
  ];
  for (const [x, y, color] of jars) {
    rect(x, y, 2, 2, color);
    pixel(x, y - 1, COLORS.metalLight);
    pixel(x + 1, y + 2, COLORS.woodDark);
  }
}

function drawCrateTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.alley);
  rect(1, 2, 14, 12, COLORS.ink);
  rect(2, 3, 12, 10, COLORS.wood);
  rect(2, 3, 12, 1, COLORS.woodLight);
  rect(2, 3, 1, 10, COLORS.woodLight);
  rect(2, 12, 12, 1, COLORS.woodDark);
  rect(13, 3, 1, 10, COLORS.woodDark);
  for (let i = 0; i < 7; i += 1) {
    pixel(4 + i, 5 + i, COLORS.woodDark);
    pixel(11 - i, 5 + i, COLORS.woodDark);
  }
  pixel(3, 4, COLORS.gold);
  pixel(12, 4, COLORS.gold);
  pixel(3, 11, COLORS.gold);
  pixel(12, 11, COLORS.gold);
}

function drawBarrelTile(rect: TileRect): void {
  drawWoodFloor(rect);
  rect(4, 2, 8, 12, COLORS.ink);
  rect(3, 4, 10, 8, COLORS.ink);
  rect(5, 3, 6, 10, COLORS.wood);
  rect(4, 5, 8, 6, COLORS.wood);
  rect(5, 3, 2, 10, COLORS.woodLight);
  rect(4, 5, 8, 1, COLORS.metal);
  rect(4, 9, 8, 1, COLORS.metal);
  rect(5, 12, 6, 1, COLORS.metalDark);
  rect(4, 5, 8, 1, COLORS.metalLight);
}

function drawParkPathTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.path);
  rect(0, 3, 16, 1, COLORS.pathShade);
  rect(0, 11, 16, 1, COLORS.pathShade);
  rect(5, 0, 1, 3, COLORS.pathShade);
  rect(12, 0, 1, 3, COLORS.pathShade);
  rect(2, 4, 1, 7, COLORS.pathShade);
  rect(9, 4, 1, 7, COLORS.pathShade);
  rect(14, 4, 1, 7, COLORS.pathShade);
  rect(1, 1, 4, 1, COLORS.pathLight);
  rect(6, 5, 3, 1, COLORS.pathLight);
  rect(10, 12, 4, 1, COLORS.pathLight);
  pixel(3, 14, COLORS.pathShade);
  pixel(13, 8, COLORS.pathLight);
}

function drawBenchTile(rect: TileRect, pixel: TilePixel): void {
  drawGrassBase(rect, pixel);
  rect(2, 4, 12, 3, COLORS.woodDark);
  rect(3, 5, 10, 1, COLORS.woodLight);
  rect(1, 9, 14, 3, COLORS.ink);
  rect(2, 9, 12, 2, COLORS.wood);
  rect(2, 9, 12, 1, COLORS.woodLight);
  rect(1, 7, 2, 3, COLORS.woodDark);
  rect(13, 7, 2, 3, COLORS.woodDark);
  rect(2, 11, 2, 4, COLORS.metalDark);
  rect(12, 11, 2, 4, COLORS.metalDark);
  pixel(3, 13, COLORS.metal);
  pixel(13, 13, COLORS.metal);
}

function drawFenceTile(rect: TileRect, pixel: TilePixel): void {
  drawGrassBase(rect, pixel);
  rect(0, 6, 16, 2, COLORS.ink);
  rect(0, 6, 16, 1, COLORS.cream);
  rect(0, 10, 16, 2, COLORS.ink);
  rect(0, 10, 16, 1, COLORS.cream);
  for (const x of [1, 4, 7, 10, 13]) {
    rect(x, 4, 2, 10, COLORS.ink);
    rect(x, 5, 2, 8, COLORS.cream);
    pixel(x, 3, COLORS.ink);
    pixel(x + 1, 3, COLORS.ink);
    rect(x, 5, 1, 8, COLORS.white);
  }
}

function drawBerryBushTile(rect: TileRect, pixel: TilePixel): void {
  drawGrassBase(rect, pixel);
  rect(2, 5, 12, 8, COLORS.grassDark);
  rect(1, 7, 14, 4, COLORS.grassDark);
  rect(4, 4, 8, 1, COLORS.grassDark);
  rect(3, 6, 4, 2, COLORS.grassLight);
  rect(9, 6, 4, 2, COLORS.grassLight);
  rect(5, 9, 3, 2, COLORS.grassLight);
  pixel(5, 3, COLORS.grassDark);
  pixel(10, 3, COLORS.grassDark);
  rect(3, 8, 2, 2, COLORS.pink);
  rect(8, 5, 2, 2, COLORS.pinkShade);
  rect(11, 9, 2, 2, COLORS.pink);
  rect(6, 11, 2, 2, COLORS.pinkShade);
  pixel(4, 8, COLORS.pinkLight);
  pixel(12, 9, COLORS.pinkLight);
}

function drawTreeTrunkTile(rect: TileRect, pixel: TilePixel): void {
  drawGrassBase(rect, pixel);
  rect(4, 0, 8, 3, COLORS.grassDark);
  rect(6, 3, 4, 12, COLORS.woodDark);
  rect(7, 3, 2, 12, COLORS.wood);
  rect(7, 4, 1, 8, COLORS.woodLight);
  rect(5, 13, 3, 2, COLORS.woodDark);
  rect(8, 13, 3, 2, COLORS.woodDark);
  rect(5, 15, 6, 1, COLORS.grassDark);
  pixel(6, 7, COLORS.woodDark);
  pixel(9, 10, COLORS.woodDark);
}

function drawTreeCanopyTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.grassDark);
  rect(1, 1, 14, 14, COLORS.grass);
  rect(2, 2, 5, 2, COLORS.grassLight);
  rect(9, 2, 5, 2, COLORS.grassLight);
  rect(1, 7, 4, 2, COLORS.grassLight);
  rect(11, 7, 4, 2, COLORS.grassLight);
  rect(4, 11, 8, 2, COLORS.grassLight);
  pixel(4, 3, COLORS.grassHighlight);
  pixel(11, 3, COLORS.grassHighlight);
  pixel(3, 8, COLORS.grassHighlight);
  pixel(12, 8, COLORS.grassHighlight);
  pixel(7, 6, COLORS.grassDark);
  pixel(8, 10, COLORS.grassDark);
  pixel(6, 13, COLORS.grassDark);
  pixel(13, 12, COLORS.grassDark);
}

function drawStreetLampTile(rect: TileRect, pixel: TilePixel): void {
  drawStreetBase(rect, pixel);
  rect(5, 0, 6, 1, COLORS.metalDark);
  rect(6, 1, 4, 4, COLORS.ink);
  rect(7, 2, 2, 2, COLORS.window);
  pixel(7, 2, COLORS.white);
  rect(5, 5, 6, 1, COLORS.metalDark);
  rect(7, 6, 2, 8, COLORS.metalDark);
  rect(7, 6, 1, 8, COLORS.metal);
  rect(5, 14, 6, 2, COLORS.metalDark);
  rect(6, 14, 4, 1, COLORS.metal);
  pixel(6, 3, COLORS.windowShade);
  pixel(9, 3, COLORS.windowShade);
}

function drawTrashBinTile(rect: TileRect, pixel: TilePixel): void {
  drawStreetBase(rect, pixel);
  rect(4, 5, 8, 10, COLORS.ink);
  rect(5, 6, 6, 8, COLORS.metalDark);
  rect(6, 7, 4, 6, COLORS.metal);
  rect(7, 7, 1, 6, COLORS.metalLight);
  rect(3, 4, 10, 2, COLORS.ink);
  rect(4, 4, 8, 1, COLORS.metalDark);
  rect(6, 3, 4, 1, COLORS.metalDark);
  pixel(5, 9, COLORS.metalDark);
  pixel(10, 11, COLORS.metalDark);
}

function drawMarbleBase(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.marble);
  const veins: ReadonlyArray<readonly [number, number]> = [
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 4],
    [8, 1],
    [9, 2],
    [10, 3],
    [11, 3],
    [13, 6],
    [12, 7],
    [11, 8],
    [5, 10],
    [6, 11],
    [7, 12],
    [8, 13],
    [2, 12],
    [3, 13],
    [14, 10],
    [14, 11],
  ];
  for (const [x, y] of veins) pixel(x, y, COLORS.marbleShade);
  pixel(6, 2, COLORS.white);
  pixel(12, 12, COLORS.white);
}

function drawGoldTrimTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.goldShade);
  rect(1, 1, 14, 14, COLORS.wall);
  rect(1, 1, 14, 1, COLORS.gold);
  rect(1, 1, 1, 14, COLORS.gold);
  rect(14, 1, 1, 14, COLORS.goldShade);
  rect(1, 14, 14, 1, COLORS.goldShade);
  rect(5, 5, 6, 6, COLORS.rose);
  pixel(7, 4, COLORS.gold);
  pixel(4, 7, COLORS.gold);
  pixel(10, 7, COLORS.gold);
  pixel(7, 10, COLORS.gold);
  rect(7, 7, 2, 2, COLORS.pink);
}

function drawFountainTile(rect: TileRect, pixel: TilePixel): void {
  drawMarbleBase(rect, pixel);
  rect(4, 1, 8, 14, COLORS.metalDark);
  rect(2, 3, 12, 10, COLORS.metalDark);
  rect(4, 2, 8, 12, COLORS.metal);
  rect(3, 4, 10, 8, COLORS.metal);
  rect(5, 4, 6, 8, COLORS.water);
  rect(4, 6, 8, 4, COLORS.water);
  rect(5, 4, 6, 1, COLORS.waterLight);
  rect(6, 5, 4, 1, COLORS.waterLight);
  pixel(6, 9, COLORS.waterHighlight);
  pixel(9, 7, COLORS.waterHighlight);
  pixel(7, 3, COLORS.gold);
  pixel(8, 3, COLORS.goldShade);
  pixel(5, 2, COLORS.metalLight);
}

function drawNeonHeartTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.night);
  rect(1, 1, 14, 14, COLORS.wall);
  rect(2, 2, 12, 12, COLORS.ink);
  stampPattern(pixel, SMALL_HEART, { h: COLORS.teal }, 4, 5);
  stampPattern(pixel, SMALL_HEART, { h: COLORS.pink }, 5, 5);
  pixel(6, 6, COLORS.pinkLight);
}

function drawBannerTile(rect: TileRect, pixel: TilePixel): void {
  drawBrickBase(rect);
  rect(4, 1, 8, 14, COLORS.ink);
  rect(5, 2, 6, 12, COLORS.pink);
  rect(5, 2, 6, 1, COLORS.pinkLight);
  rect(6, 4, 4, 2, COLORS.gold);
  rect(6, 7, 4, 1, COLORS.cream);
  rect(6, 9, 4, 1, COLORS.cream);
  rect(7, 12, 2, 1, COLORS.pinkShade);
  pixel(7, 3, COLORS.cream);
  pixel(8, 3, COLORS.cream);
}

function drawMarbleHeartTile(rect: TileRect, pixel: TilePixel): void {
  const heartPalette = { h: COLORS.pink };
  drawMarbleBase(rect, pixel);
  stampPattern(pixel, SMALL_HEART, heartPalette, 4, 5);
  pixel(6, 6, COLORS.white);
  pixel(9, 9, COLORS.pinkShade);
  pixel(4, 4, COLORS.gold);
  pixel(11, 11, COLORS.gold);
}

function drawArchedWindowTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.marbleShade);
  rect(0, 0, 16, 1, COLORS.marble);
  rect(4, 2, 8, 12, COLORS.ink);
  rect(5, 1, 6, 1, COLORS.ink);
  rect(3, 4, 10, 10, COLORS.ink);
  rect(5, 2, 6, 11, COLORS.window);
  rect(4, 4, 8, 8, COLORS.window);
  rect(7, 2, 2, 11, COLORS.woodDark);
  rect(4, 7, 8, 1, COLORS.woodDark);
  rect(4, 11, 8, 1, COLORS.woodDark);
  rect(3, 14, 10, 2, COLORS.wood);
  rect(3, 14, 10, 1, COLORS.woodLight);
  pixel(5, 3, COLORS.white);
  pixel(10, 8, COLORS.windowShade);
}

function drawCandyFloorTile(rect: TileRect, pixel: TilePixel): void {
  for (let y = 0; y < 16; y += 4) {
    for (let x = 0; x < 16; x += 4) {
      const even = (x / 4 + y / 4) % 2 === 0;
      rect(x, y, 4, 4, even ? COLORS.pinkPale : COLORS.cream);
    }
  }
  stampPattern(pixel, SMALL_HEART, { h: COLORS.pink }, 4, 5);
  pixel(6, 6, COLORS.white);
  pixel(9, 9, COLORS.pinkShade);
}

function drawAlleyBase(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.alley);
  rect(3, 4, 5, 1, COLORS.alleyShade);
  pixel(9, 5, COLORS.alleyShade);
  pixel(10, 6, COLORS.alleyShade);
  rect(10, 11, 4, 1, COLORS.alleyShade);
  pixel(2, 12, COLORS.alleyLight);
  pixel(6, 9, COLORS.alleyLight);
  pixel(13, 2, COLORS.alleyLight);
  pixel(4, 14, COLORS.alleyLight);
}

function drawChainlinkTile(rect: TileRect, pixel: TilePixel): void {
  drawAlleyBase(rect, pixel);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if ((x + y) % 4 === 0 || (x - y + 16) % 4 === 0) {
        pixel(x, y, (x + y) % 8 === 0 ? COLORS.metal : COLORS.metalDark);
      }
    }
  }
  rect(0, 0, 16, 1, COLORS.metalDark);
  rect(0, 15, 16, 1, COLORS.metalDark);
}

function drawDumpsterTile(rect: TileRect, pixel: TilePixel): void {
  drawAlleyBase(rect, pixel);
  rect(1, 4, 14, 10, COLORS.ink);
  rect(2, 5, 12, 8, COLORS.teal);
  rect(2, 5, 12, 1, COLORS.tealLight);
  rect(4, 7, 8, 1, COLORS.inkSoft);
  rect(1, 2, 14, 3, COLORS.ink);
  rect(2, 3, 12, 1, COLORS.roofLight);
  rect(6, 1, 4, 1, COLORS.metalDark);
  pixel(3, 12, COLORS.metalDark);
  pixel(12, 12, COLORS.metalDark);
  pixel(5, 9, COLORS.tealLight);
  pixel(11, 10, COLORS.metal);
}

function drawPipeWallTile(rect: TileRect, pixel: TilePixel): void {
  drawBrickBase(rect);
  rect(2, 6, 12, 4, COLORS.ink);
  rect(3, 7, 10, 2, COLORS.metal);
  rect(3, 7, 10, 1, COLORS.metalLight);
  rect(6, 6, 1, 4, COLORS.metalDark);
  rect(11, 6, 1, 4, COLORS.metalDark);
  pixel(4, 6, COLORS.metalLight);
  pixel(9, 6, COLORS.metalLight);
  pixel(8, 12, COLORS.waterLight);
  pixel(8, 13, COLORS.water);
}

function drawHazardTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.gold);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const stripe = (x - y + 16) % 8;
      if (stripe < 4) {
        pixel(x, y, COLORS.ink);
      } else if (stripe === 4) {
        pixel(x, y, COLORS.goldShade);
      }
    }
  }
}

function drawCrateStackTile(rect: TileRect, pixel: TilePixel): void {
  drawAlleyBase(rect, pixel);
  rect(1, 5, 7, 9, COLORS.ink);
  rect(2, 6, 5, 7, COLORS.wood);
  rect(2, 6, 5, 1, COLORS.woodLight);
  rect(4, 7, 1, 5, COLORS.woodDark);
  pixel(3, 9, COLORS.gold);
  pixel(5, 11, COLORS.gold);
  rect(8, 2, 7, 9, COLORS.ink);
  rect(9, 3, 5, 7, COLORS.wood);
  rect(9, 3, 5, 1, COLORS.woodLight);
  rect(11, 4, 1, 5, COLORS.woodDark);
  pixel(10, 6, COLORS.gold);
  pixel(12, 8, COLORS.gold);
}

function drawGraffitiTile(rect: TileRect, pixel: TilePixel): void {
  drawAlleyBase(rect, pixel);
  rect(0, 0, 16, 4, COLORS.alleyLight);
  rect(1, 2, 4, 1, COLORS.pink);
  rect(4, 3, 3, 1, COLORS.pinkShade);
  rect(8, 2, 5, 2, COLORS.teal);
  rect(9, 1, 3, 1, COLORS.tealLight);
  rect(5, 8, 6, 1, COLORS.pink);
  rect(7, 7, 2, 3, COLORS.pinkDeep);
  rect(10, 9, 2, 1, COLORS.cream);
  pixel(4, 9, COLORS.pinkLight);
  pixel(11, 7, COLORS.tealLight);
}

function drawAlleyPuddleTile(rect: TileRect, pixel: TilePixel): void {
  drawAlleyBase(rect, pixel);
  rect(4, 6, 7, 2, COLORS.water);
  rect(3, 8, 10, 4, COLORS.water);
  rect(6, 12, 5, 1, COLORS.water);
  rect(5, 8, 5, 1, COLORS.waterLight);
  pixel(7, 10, COLORS.waterHighlight);
  pixel(4, 9, COLORS.waterLight);
  rect(2, 4, 2, 2, COLORS.pinkShade);
  pixel(12, 4, COLORS.metalLight);
}

function drawRoadArrowTile(rect: TileRect, pixel: TilePixel): void {
  drawStreetBase(rect, pixel);
  rect(7, 2, 2, 2, COLORS.cream);
  rect(6, 3, 4, 1, COLORS.cream);
  rect(5, 4, 6, 1, COLORS.cream);
  rect(4, 5, 8, 1, COLORS.cream);
  rect(7, 6, 2, 8, COLORS.cream);
  pixel(5, 5, COLORS.sidewalkShade);
  pixel(8, 9, COLORS.sidewalkShade);
  pixel(7, 13, COLORS.sidewalkShade);
}

function drawVerticalCrosswalkTile(rect: TileRect, pixel: TilePixel): void {
  drawStreetBase(rect, pixel);
  rect(2, 1, 2, 14, COLORS.cream);
  rect(7, 1, 2, 14, COLORS.cream);
  rect(12, 1, 2, 14, COLORS.cream);
  pixel(3, 4, COLORS.sidewalkShade);
  pixel(8, 9, COLORS.sidewalkShade);
  pixel(12, 13, COLORS.sidewalkShade);
}

const STAR_8 = [
  '...#....',
  '...#....',
  '########',
  '.######.',
  '..####..',
  '.##..##.',
  '.#....#.',
] as const;

function drawStarTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.night);
  rect(1, 1, 14, 14, COLORS.wall);
  rect(2, 2, 12, 12, COLORS.ink);
  stampPattern(pixel, STAR_8, { '#': COLORS.gold }, 4, 5);
  pixel(7, 6, COLORS.white);
  pixel(8, 9, COLORS.goldShade);
}

const HEART_10 = [
  '..hh..hh..',
  '.hhhhhhhh.',
  'hhhhhhhhhh',
  'hhhhhhhhhh',
  '.hhhhhhhh.',
  '..hhhhhh..',
  '...hhhh...',
  '....hh....',
] as const;

function drawHeartTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.night);
  rect(1, 1, 14, 14, COLORS.wall);
  rect(2, 2, 12, 12, COLORS.ink);
  stampPattern(pixel, HEART_10, { h: COLORS.pink }, 3, 4);
  pixel(5, 6, COLORS.pinkLight);
  pixel(6, 6, COLORS.white);
  pixel(10, 10, COLORS.pinkShade);
}

function drawGiftTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.night);
  rect(1, 1, 14, 14, COLORS.pinkDeep);
  rect(3, 6, 10, 8, COLORS.ink);
  rect(4, 7, 8, 6, COLORS.pink);
  rect(4, 7, 8, 1, COLORS.pinkLight);
  rect(7, 7, 2, 6, COLORS.cream);
  rect(4, 9, 8, 1, COLORS.cream);
  rect(5, 3, 3, 3, COLORS.ink);
  rect(8, 3, 3, 3, COLORS.ink);
  pixel(6, 4, COLORS.gold);
  pixel(9, 4, COLORS.gold);
  pixel(7, 5, COLORS.goldShade);
  pixel(8, 5, COLORS.goldShade);
}

function drawCandySwirlTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.night);
  rect(1, 1, 14, 14, COLORS.wall);
  rect(2, 2, 12, 12, COLORS.ink);
  rect(7, 4, 2, 1, COLORS.tealLight);
  rect(5, 5, 6, 1, COLORS.tealLight);
  rect(4, 6, 8, 4, COLORS.pink);
  rect(5, 10, 6, 1, COLORS.pink);
  rect(6, 11, 4, 1, COLORS.pinkShade);
  rect(7, 7, 2, 2, COLORS.white);
  rect(3, 7, 1, 2, COLORS.tealLight);
  rect(12, 7, 1, 2, COLORS.tealLight);
  pixel(4, 5, COLORS.cream);
  pixel(11, 10, COLORS.cream);
}

function drawClockTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.woodDark);
  rect(0, 0, 16, 2, COLORS.wood);
  rect(0, 0, 16, 1, COLORS.woodLight);
  rect(3, 3, 10, 11, COLORS.ink);
  rect(4, 2, 8, 13, COLORS.ink);
  rect(4, 4, 8, 9, COLORS.cream);
  rect(5, 3, 6, 11, COLORS.cream);
  rect(7, 4, 2, 5, COLORS.ink);
  rect(8, 8, 4, 1, COLORS.ink);
  pixel(7, 8, COLORS.gold);
  pixel(4, 6, COLORS.pinkShade);
  pixel(11, 6, COLORS.pinkShade);
  pixel(7, 12, COLORS.goldShade);
  pixel(8, 12, COLORS.goldShade);
}

function drawVoidTile(rect: TileRect, pixel: TilePixel): void {
  rect(0, 0, 16, 16, COLORS.void);
  pixel(4, 2, COLORS.inkSoft);
  pixel(3, 3, COLORS.inkSoft);
  pixel(5, 3, COLORS.inkSoft);
  pixel(4, 4, COLORS.inkSoft);
  pixel(12, 2, COLORS.inkSoft);
  pixel(11, 3, COLORS.inkSoft);
  pixel(13, 3, COLORS.inkSoft);
  pixel(12, 4, COLORS.inkSoft);
  pixel(4, 10, COLORS.inkSoft);
  pixel(3, 11, COLORS.inkSoft);
  pixel(5, 11, COLORS.inkSoft);
  pixel(4, 12, COLORS.inkSoft);
  pixel(12, 10, COLORS.inkSoft);
  pixel(11, 11, COLORS.inkSoft);
  pixel(13, 11, COLORS.inkSoft);
  pixel(12, 12, COLORS.inkSoft);
  rect(7, 7, 2, 2, COLORS.night);
}

function drawTilesetTile(index: number, rect: TileRect, pixel: TilePixel): void {
  if (index === 0) {
    drawStreetBase(rect, pixel);
  } else if (index === 1) {
    drawSidewalkBase(rect, pixel);
  } else if (index <= 7) {
    drawStreetTile(index, rect, pixel);
  } else if (index <= 10) {
    drawSidewalkTile(index, rect, pixel);
  } else if (index === 11) {
    drawGrassBase(rect, pixel);
  } else if (index === 12) {
    drawFlowerTile(rect, pixel);
  } else if (index === 13) {
    drawFlowerbedTile(rect, pixel);
  } else if (index === 14) {
    drawHedgeTile(rect, pixel);
  } else if (index === 15) {
    drawWaterTile(rect, pixel);
  } else if (index === 16) {
    drawBrickBase(rect);
  } else if (index === 17) {
    drawBrickBase(rect);
    drawWindow(rect);
  } else if (index === 18) {
    drawBrickBase(rect);
    drawDoorTile(rect, pixel);
  } else if (index === 19) {
    drawStorefrontTile(rect, pixel);
  } else if (index === 20) {
    drawAwningTile(rect);
  } else if (index === 21) {
    drawSignTile(rect, pixel);
  } else if (index === 22) {
    drawRoofBase(rect);
  } else if (index === 23) {
    drawChimneyTile(rect, pixel);
  } else if (index === 24) {
    drawCheckerFloor(rect, pixel);
  } else if (index === 25) {
    drawWoodFloor(rect);
  } else if (index === 26) {
    drawCarpetTile(rect, pixel);
  } else if (index === 27) {
    drawWallpaperTile(rect, pixel);
  } else if (index === 28) {
    drawCounterTile(rect);
  } else if (index === 29) {
    drawCandyShelfTile(rect, pixel);
  } else if (index === 30) {
    drawCrateTile(rect, pixel);
  } else if (index === 31) {
    drawBarrelTile(rect);
  } else if (index === 32) {
    drawParkPathTile(rect, pixel);
  } else if (index === 33) {
    drawBenchTile(rect, pixel);
  } else if (index === 34) {
    drawFenceTile(rect, pixel);
  } else if (index === 35) {
    drawBerryBushTile(rect, pixel);
  } else if (index === 36) {
    drawTreeTrunkTile(rect, pixel);
  } else if (index === 37) {
    drawTreeCanopyTile(rect, pixel);
  } else if (index === 38) {
    drawStreetLampTile(rect, pixel);
  } else if (index === 39) {
    drawTrashBinTile(rect, pixel);
  } else if (index === 40) {
    drawMarbleBase(rect, pixel);
  } else if (index === 41) {
    drawGoldTrimTile(rect, pixel);
  } else if (index === 42) {
    drawFountainTile(rect, pixel);
  } else if (index === 43) {
    drawNeonHeartTile(rect, pixel);
  } else if (index === 44) {
    drawBannerTile(rect, pixel);
  } else if (index === 45) {
    drawMarbleHeartTile(rect, pixel);
  } else if (index === 46) {
    drawArchedWindowTile(rect, pixel);
  } else if (index === 47) {
    drawCandyFloorTile(rect, pixel);
  } else if (index === 48) {
    drawAlleyBase(rect, pixel);
  } else if (index === 49) {
    drawChainlinkTile(rect, pixel);
  } else if (index === 50) {
    drawDumpsterTile(rect, pixel);
  } else if (index === 51) {
    drawPipeWallTile(rect, pixel);
  } else if (index === 52) {
    drawHazardTile(rect, pixel);
  } else if (index === 53) {
    drawCrateStackTile(rect, pixel);
  } else if (index === 54) {
    drawGraffitiTile(rect, pixel);
  } else if (index === 55) {
    drawAlleyPuddleTile(rect, pixel);
  } else if (index === 56) {
    drawRoadArrowTile(rect, pixel);
  } else if (index === 57) {
    drawVerticalCrosswalkTile(rect, pixel);
  } else if (index === 58) {
    drawStarTile(rect, pixel);
  } else if (index === 59) {
    drawHeartTile(rect, pixel);
  } else if (index === 60) {
    drawGiftTile(rect, pixel);
  } else if (index === 61) {
    drawCandySwirlTile(rect, pixel);
  } else if (index === 62) {
    drawClockTile(rect, pixel);
  } else {
    drawVoidTile(rect, pixel);
  }
}

function drawPlaceholderTileset(textures: Phaser.Textures.TextureManager): void {
  const buffer = createPixelBuffer(TILESET_IMAGE_SIZE, TILESET_IMAGE_SIZE);
  for (let index = 0; index < TILESET_TILE_COUNT; index += 1) {
    const originX = (index % TILESET_COLUMNS) * TILE_SIZE;
    const originY = Math.floor(index / TILESET_COLUMNS) * TILE_SIZE;
    const rect: TileRect = (x, y, width, height, color) => {
      drawRect(buffer, originX + x, originY + y, width, height, color);
    };
    const pixel: TilePixel = (x, y, color) => {
      drawPixel(buffer, originX + x, originY + y, color);
    };
    drawTilesetTile(index, rect, pixel);
  }

  const texture = getOrCreateCanvas(
    textures,
    TILESET_KEY,
    TILESET_IMAGE_SIZE,
    TILESET_IMAGE_SIZE,
  );
  paintBufferToCanvasTexture(texture, buffer);
}

// --- Characters ------------------------------------------------------------

interface PersonPalette {
  outline: string;
  hair: string;
  hairHighlight: string;
  skin: string;
  skinShade: string;
  eye: string;
  blush: string;
  body: string;
  bodyDark: string;
  accent: string;
  pants: string;
}

const PERSON_ROWS = [
  '................',
  '.....oooooo.....',
  '....ohhhhhho....',
  '...ohhiiiihho...',
  '...ohssssssho...',
  '...ohsessesho...',
  '...ohpsssspho...',
  '....osssssso....',
  '.....okkkko.....',
  '....obbbbbbo....',
  '...obbbbbbbbo...',
  '..oabbbbbbbbao..',
  '..osbbbbbbbbso..',
  '...oddddddddo...',
  '....onno..onno..',
  '....oooo..oooo..',
] as const;

const PLAYER_PALETTE: PersonPalette = {
  outline: '#1a1028',
  hair: '#6b3e70',
  hairHighlight: '#a273b5',
  skin: '#f8d9c9',
  skinShade: '#d9a99d',
  eye: '#2a1d3d',
  blush: '#d45f8a',
  body: '#f4a7c3',
  bodyDark: '#c96a98',
  accent: '#ffe066',
  pants: '#4b3b63',
};

const NPC_PALETTES: readonly PersonPalette[] = [
  {
    outline: '#1a1028',
    hair: '#3b5b8c',
    hairHighlight: '#6f94c9',
    skin: '#f8d9c9',
    skinShade: '#d9a99d',
    eye: '#2a1d3d',
    blush: '#e88aa5',
    body: '#7ab8e8',
    bodyDark: '#4f8dc4',
    accent: '#ffe066',
    pants: '#2f3e5c',
  },
  {
    outline: '#1a1028',
    hair: '#2f5a44',
    hairHighlight: '#6da887',
    skin: '#e6b89c',
    skinShade: '#c79072',
    eye: '#2a1d3d',
    blush: '#d97a8e',
    body: '#8fd3a8',
    bodyDark: '#5a9c74',
    accent: '#f4a7c3',
    pants: '#324d5e',
  },
  {
    outline: '#1a1028',
    hair: '#6b3e2b',
    hairHighlight: '#a66a4c',
    skin: '#f2cfa8',
    skinShade: '#d2a77d',
    eye: '#2a1d3d',
    blush: '#e08f86',
    body: '#f1c27d',
    bodyDark: '#b88445',
    accent: '#7ab8e8',
    pants: '#594152',
  },
  {
    outline: '#1a1028',
    hair: '#5b3b7a',
    hairHighlight: '#8a62a8',
    skin: '#c68b6b',
    skinShade: '#a26a4d',
    eye: '#2a1d3d',
    blush: '#b95d7a',
    body: '#c9a7d8',
    bodyDark: '#9468aa',
    accent: '#ffe066',
    pants: '#3b315e',
  },
];

const SUPPLIER_ROWS = [
  '................',
  '..oooooooooooo..',
  '..opwpwpwpwpwo..',
  '..owpwpwpwpwpo..',
  '..opwpwpwpwpwo..',
  '..oooooooooooo..',
  '..oddddddddddo..',
  '..opypyccypyyo..',
  '..oddddddddddo..',
  '..oypypccpypyo..',
  '..oddddddddddo..',
  '..obbbbbbbbbbo..',
  '..obggggggggbo..',
  '..obbbbbbbbbbo..',
  '..oddddddddddo..',
  '..oooooooooooo..',
] as const;

const SUPPLIER_PALETTE: Readonly<Record<string, string>> = {
  o: COLORS.ink,
  p: COLORS.pink,
  w: COLORS.cream,
  d: COLORS.woodDark,
  b: COLORS.wood,
  y: COLORS.gold,
  c: COLORS.tealLight,
  g: COLORS.goldShade,
};

const CHARITY_ROWS = [
  '................',
  '....ooo..ooo....',
  '...ohhhhhhhho...',
  '..ohhhhhhhhhho..',
  '...ohhhhhhhho...',
  '....ohhhhhho....',
  '.....ohhhho.....',
  '..oooooooooooo..',
  '..oppppppppppo..',
  '..opwwwwwwwwpo..',
  '..opwwwwwwwwpo..',
  '..opwwwwwwwwpo..',
  '..opwwwwwwwwpo..',
  '..opwwwwwwwwpo..',
  '..oppppppppppo..',
  '..oooooooooooo..',
] as const;

const CHARITY_PALETTE: Readonly<Record<string, string>> = {
  o: COLORS.ink,
  h: COLORS.pink,
  p: COLORS.pinkShade,
  w: COLORS.cream,
};

const CHARITY_HEART = [
  'hh..hh',
  'hhhhhh',
  'hhhhhh',
  '.hhhh.',
  '..pp..',
] as const;

function personColorMap(palette: PersonPalette): Readonly<Record<string, string>> {
  return {
    o: palette.outline,
    h: palette.hair,
    i: palette.hairHighlight,
    s: palette.skin,
    k: palette.skinShade,
    e: palette.eye,
    p: palette.blush,
    b: palette.body,
    d: palette.bodyDark,
    a: palette.accent,
    n: palette.pants,
  };
}

function paletteIndexForKey(key: string): number {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  }
  return hash % NPC_PALETTES.length;
}

function renderSpriteTexture(
  textures: Phaser.Textures.TextureManager,
  key: string,
  rows: readonly string[],
  palette: Readonly<Record<string, string>>,
  overlays: ReadonlyArray<{
    rows: readonly string[];
    palette: Readonly<Record<string, string>>;
    x: number;
    y: number;
  }> = [],
): void {
  const buffer = createPixelBuffer(CHARACTER_TEXTURE_SIZE, CHARACTER_TEXTURE_SIZE);
  const putPixel: PixelPut = (x, y, color) => drawPixel(buffer, x, y, color);
  stampPattern(putPixel, rows, palette);
  for (const overlay of overlays) {
    stampPattern(putPixel, overlay.rows, overlay.palette, overlay.x, overlay.y);
  }
  const texture = getOrCreateCanvas(
    textures,
    key,
    CHARACTER_TEXTURE_SIZE,
    CHARACTER_TEXTURE_SIZE,
  );
  paintBufferToCanvasTexture(texture, buffer);
}

function drawPersonTexture(
  textures: Phaser.Textures.TextureManager,
  key: string,
  palette: PersonPalette,
): void {
  renderSpriteTexture(textures, key, PERSON_ROWS, personColorMap(palette));
}

function drawSupplierTexture(
  textures: Phaser.Textures.TextureManager,
  key: string,
): void {
  renderSpriteTexture(textures, key, SUPPLIER_ROWS, SUPPLIER_PALETTE);
}

function drawCharityTexture(
  textures: Phaser.Textures.TextureManager,
  key: string,
): void {
  renderSpriteTexture(textures, key, CHARITY_ROWS, CHARITY_PALETTE, [
    { rows: CHARITY_HEART, palette: { h: COLORS.pink, p: COLORS.pinkShade }, x: 5, y: 9 },
  ]);
}

/**
 * Generates all runtime placeholder textures. Invoked by BootScene, never by
 * Node content tests (which only import tileset-contract.ts).
 */
export function createPlaceholderTextures(
  scene: Phaser.Scene,
  npcSpriteKeys: readonly string[] = [],
): void {
  const textures = scene.textures;
  drawPlaceholderTileset(textures);
  drawPersonTexture(textures, PLAYER_TEXTURE_KEY, PLAYER_PALETTE);
  drawPersonTexture(textures, NPC_FALLBACK_TEXTURE_KEY, NPC_PALETTES[0]!);
  drawSupplierTexture(textures, SUPPLIER_TEXTURE_KEY);
  drawCharityTexture(textures, CHARITY_TEXTURE_KEY);

  for (const spriteKey of npcSpriteKeys) {
    if (!spriteKey || spriteKey === NPC_FALLBACK_TEXTURE_KEY) continue;
    if (textures.exists(spriteKey)) continue;
    const palette = NPC_PALETTES[paletteIndexForKey(spriteKey)] ?? NPC_PALETTES[0]!;
    drawPersonTexture(textures, spriteKey, palette);
  }
}
