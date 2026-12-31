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

function drawPlaceholderTileset(textures: Phaser.Textures.TextureManager): void {
  const texture = getOrCreateCanvas(
    textures,
    TILESET_KEY,
    TILESET_IMAGE_SIZE,
    TILESET_IMAGE_SIZE,
  );
  const ctx = texture.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, TILESET_IMAGE_SIZE, TILESET_IMAGE_SIZE);

  const palette = [
    '#4b3b63',
    '#5d4a7a',
    '#7b5d8f',
    '#3a2e4a',
    '#c9a7d8',
    '#f4a7c3',
    '#6f8f72',
    '#476a5a',
  ];

  for (let index = 0; index < TILESET_TILE_COUNT; index += 1) {
    const column = index % TILESET_COLUMNS;
    const row = Math.floor(index / TILESET_COLUMNS);
    const x = column * TILE_SIZE;
    const y = row * TILE_SIZE;
    const baseColor = palette[index % palette.length] ?? '#4b3b63';
    ctx.fillStyle = baseColor;
    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

    // Checker/speckle pixels keep each placeholder tile readable at 2x zoom.
    ctx.fillStyle = index % 2 === 0 ? '#2a1d3d' : '#8f6da3';
    ctx.fillRect(x + 1, y + 1, 2, 2);
    ctx.fillRect(x + TILE_SIZE - 3, y + TILE_SIZE - 3, 2, 2);
    ctx.fillRect(x + 6, y + 7, 4, 2);
    ctx.strokeStyle = '#1a1028';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

    if (index === 1) {
      // Sidewalk tile used by the shipped ground layer.
      ctx.fillStyle = '#e8d7ef';
      ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.fillStyle = '#b79bc9';
      ctx.fillRect(x + 7, y + 2, 2, TILE_SIZE - 4);
    }
  }

  texture.update();
  texture.refresh();
}

function drawCharacterTexture(
  textures: Phaser.Textures.TextureManager,
  key: string,
  bodyColor: string,
  accentColor: string,
  kind: 'person' | 'supplier' | 'charity',
): void {
  const texture = getOrCreateCanvas(
    textures,
    key,
    CHARACTER_TEXTURE_SIZE,
    CHARACTER_TEXTURE_SIZE,
  );
  const ctx = texture.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, CHARACTER_TEXTURE_SIZE, CHARACTER_TEXTURE_SIZE);

  if (kind === 'person') {
    // Head, torso, and feet anchored around the bottom-center sprite origin.
    ctx.fillStyle = '#f8d9c9';
    ctx.fillRect(5, 1, 6, 5);
    ctx.fillStyle = accentColor;
    ctx.fillRect(4, 0, 8, 2);
    ctx.fillStyle = bodyColor;
    ctx.fillRect(3, 6, 10, 6);
    ctx.fillStyle = accentColor;
    ctx.fillRect(3, 5, 10, 2);
    ctx.fillStyle = '#2a1d3d';
    ctx.fillRect(4, 12, 3, 4);
    ctx.fillRect(9, 12, 3, 4);
  } else if (kind === 'supplier') {
    ctx.fillStyle = '#8f6da3';
    ctx.fillRect(2, 3, 12, 3);
    ctx.fillStyle = accentColor;
    ctx.fillRect(2, 1, 12, 3);
    ctx.fillStyle = bodyColor;
    ctx.fillRect(3, 6, 10, 9);
    ctx.fillStyle = '#2a1d3d';
    ctx.fillRect(5, 7, 2, 2);
    ctx.fillRect(9, 7, 2, 2);
    ctx.fillStyle = '#fff0f6';
    ctx.fillRect(5, 11, 6, 2);
  } else {
    ctx.fillStyle = accentColor;
    ctx.fillRect(3, 4, 10, 10);
    ctx.fillStyle = bodyColor;
    ctx.fillRect(5, 2, 6, 4);
    ctx.fillRect(4, 6, 2, 4);
    ctx.fillRect(10, 6, 2, 4);
    ctx.fillStyle = '#fff0f6';
    ctx.fillRect(7, 7, 2, 5);
    ctx.fillRect(5, 9, 6, 2);
  }

  texture.update();
  texture.refresh();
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
  drawCharacterTexture(textures, PLAYER_TEXTURE_KEY, '#f4a7c3', '#6b3e70', 'person');
  drawCharacterTexture(textures, NPC_FALLBACK_TEXTURE_KEY, '#7ab8e8', '#3b5b8c', 'person');
  drawCharacterTexture(textures, SUPPLIER_TEXTURE_KEY, '#f1c27d', '#8a5a2b', 'supplier');
  drawCharacterTexture(textures, CHARITY_TEXTURE_KEY, '#f4a7c3', '#d45f8a', 'charity');

  for (const spriteKey of npcSpriteKeys) {
    if (!spriteKey || spriteKey === NPC_FALLBACK_TEXTURE_KEY) continue;
    if (textures.exists(spriteKey)) continue;
    drawCharacterTexture(textures, spriteKey, '#7ab8e8', '#3b5b8c', 'person');
  }
}
