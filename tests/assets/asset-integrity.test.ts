import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import {
  CHARACTER_TEXTURE_SIZE,
  CHARITY_TEXTURE_KEY,
  NPC_FALLBACK_TEXTURE_KEY,
  PLAYER_TEXTURE_KEY,
  SUPPLIER_TEXTURE_KEY,
  createPlaceholderTextures,
} from '@game/world/placeholder-textures';
import {
  TILESET_COLUMNS,
  TILESET_IMAGE_SIZE,
  TILESET_KEY,
  TILESET_TILE_COUNT,
  TILE_SIZE,
} from '@game/world/tileset-contract';

interface DecodedPng {
  width: number;
  height: number;
  data: Uint8Array;
}

function decodePng(buffer: Buffer): DecodedPng {
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('Invalid PNG signature.');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  const idatChunks: Buffer[] = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      expect(chunk[8], 'PNG bit depth').toBe(8);
      expect(chunk[9], 'PNG color type').toBe(6);
      expect(chunk[12], 'PNG interlace method').toBe(0);
    } else if (type === 'IDAT') {
      idatChunks.push(chunk);
    }
    offset += 12 + length;
  }
  expect(width).toBeGreaterThan(0);
  expect(height).toBeGreaterThan(0);

  const raw = inflateSync(Buffer.concat(idatChunks));
  const bytesPerPixel = 4;
  const stride = width * bytesPerPixel;
  expect(raw.length).toBe((stride + 1) * height);
  const data = new Uint8Array(width * height * bytesPerPixel);
  let previous = new Uint8Array(stride);
  let cursor = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[cursor] ?? 0;
    cursor += 1;
    const line = new Uint8Array(stride);
    for (let x = 0; x < stride; x += 1) {
      line[x] = raw[cursor + x] ?? 0;
    }
    cursor += stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= bytesPerPixel ? (line[x - bytesPerPixel] ?? 0) : 0;
      const up = previous[x] ?? 0;
      const upLeft = x >= bytesPerPixel ? (previous[x - bytesPerPixel] ?? 0) : 0;
      let predictor = 0;
      if (filter === 1) {
        predictor = left;
      } else if (filter === 2) {
        predictor = up;
      } else if (filter === 3) {
        predictor = (left + up) >> 1;
      } else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else if (filter !== 0) {
        throw new Error(`Unsupported PNG filter type ${filter}.`);
      }
      line[x] = ((line[x] ?? 0) + predictor) & 0xff;
    }
    data.set(line, y * stride);
    previous = line;
  }
  return { width, height, data };
}

class FakeImageData {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}

class FakeContext {
  imageSmoothingEnabled = true;
  pixels: Uint8Array | undefined;

  createImageData(width: number, height: number): FakeImageData {
    return new FakeImageData(width, height);
  }

  putImageData(image: FakeImageData): void {
    this.pixels = new Uint8Array(image.data);
  }
}

class FakeTexture {
  readonly context = new FakeContext();
  updateCount = 0;
  refreshCount = 0;

  constructor(
    readonly key: string,
    readonly width: number,
    readonly height: number,
  ) {}

  getContext(): FakeContext {
    return this.context;
  }

  update(): void {
    this.updateCount += 1;
  }

  refresh(): void {
    this.refreshCount += 1;
  }
}

class FakeTextureManager {
  readonly textures = new Map<string, FakeTexture>();

  exists(key: string): boolean {
    return this.textures.has(key);
  }

  createCanvas(key: string, width: number, height: number): FakeTexture {
    const texture = new FakeTexture(key, width, height);
    this.textures.set(key, texture);
    return texture;
  }

  get(key: string): FakeTexture {
    const texture = this.textures.get(key);
    if (!texture) throw new Error(`Missing fake texture '${key}'.`);
    return texture;
  }
}

function renderPlaceholderTextures(): FakeTextureManager {
  const textures = new FakeTextureManager();
  createPlaceholderTextures(
    { textures } as unknown as Phaser.Scene,
    ['npc-mara'],
  );
  return textures;
}

function alphaAt(pixels: Uint8Array, width: number, x: number, y: number): number {
  return pixels[(y * width + x) * 4 + 3] ?? 0;
}

function averageLuminance(
  pixels: Uint8Array,
  atlasWidth: number,
  originX: number,
  originY: number,
): number {
  let total = 0;
  let count = 0;
  for (let y = 0; y < TILE_SIZE; y += 1) {
    for (let x = 0; x < TILE_SIZE; x += 1) {
      const offset = ((originY + y) * atlasWidth + originX + x) * 4;
      const r = pixels[offset] ?? 0;
      const g = pixels[offset + 1] ?? 0;
      const b = pixels[offset + 2] ?? 0;
      total += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      count += 1;
    }
  }
  return total / count;
}

describe('runtime placeholder textures', () => {
  it('renders the tileset and character sprites at contract dimensions', () => {
    const textures = renderPlaceholderTextures();
    const expectedKeys = [
      TILESET_KEY,
      PLAYER_TEXTURE_KEY,
      NPC_FALLBACK_TEXTURE_KEY,
      SUPPLIER_TEXTURE_KEY,
      CHARITY_TEXTURE_KEY,
      'npc-mara',
    ].sort();
    expect([...textures.textures.keys()].sort()).toEqual(expectedKeys);

    for (const texture of textures.textures.values()) {
      expect(texture.updateCount, `${texture.key} update`).toBe(1);
      expect(texture.refreshCount, `${texture.key} refresh`).toBe(1);
      expect(texture.context.pixels, `${texture.key} pixels`).toBeDefined();
      expect(texture.context.imageSmoothingEnabled).toBe(false);
    }

    const tileset = textures.get(TILESET_KEY);
    expect(tileset.width).toBe(TILESET_IMAGE_SIZE);
    expect(tileset.height).toBe(TILESET_IMAGE_SIZE);
    const tilePixels = tileset.context.pixels;
    expect(tilePixels).toBeDefined();
    if (!tilePixels) throw new Error('Missing tileset pixels.');

    const tileSignatures = new Set<string>();
    for (let index = 0; index < TILESET_TILE_COUNT; index += 1) {
      const originX = (index % TILESET_COLUMNS) * TILE_SIZE;
      const originY = Math.floor(index / TILESET_COLUMNS) * TILE_SIZE;
      const colors = new Set<string>();
      let signature = '';
      for (let y = 0; y < TILE_SIZE; y += 1) {
        for (let x = 0; x < TILE_SIZE; x += 1) {
          const offset = ((originY + y) * TILESET_IMAGE_SIZE + originX + x) * 4;
          expect(tilePixels[offset + 3], `tile ${index} opacity`).toBe(255);
          const pixel = `${tilePixels[offset]},${tilePixels[offset + 1]},${tilePixels[offset + 2]}`;
          colors.add(pixel);
          signature += `${pixel};`;
        }
      }
      expect(colors.size, `tile ${index} color variety`).toBeGreaterThan(1);
      tileSignatures.add(signature);
    }
    expect(tileSignatures.size).toBe(TILESET_TILE_COUNT);

    const streetLuminance = averageLuminance(tilePixels, TILESET_IMAGE_SIZE, 0, 0);
    const sidewalkLuminance = averageLuminance(
      tilePixels,
      TILESET_IMAGE_SIZE,
      TILE_SIZE,
      0,
    );
    expect(sidewalkLuminance).toBeGreaterThan(streetLuminance + 80);

    for (const key of [
      PLAYER_TEXTURE_KEY,
      NPC_FALLBACK_TEXTURE_KEY,
      SUPPLIER_TEXTURE_KEY,
      CHARITY_TEXTURE_KEY,
      'npc-mara',
    ]) {
      const sprite = textures.get(key);
      expect(sprite.width, `${key} width`).toBe(CHARACTER_TEXTURE_SIZE);
      expect(sprite.height, `${key} height`).toBe(CHARACTER_TEXTURE_SIZE);
      const pixels = sprite.context.pixels;
      expect(pixels, `${key} pixels`).toBeDefined();
      if (!pixels) continue;
      expect(alphaAt(pixels, CHARACTER_TEXTURE_SIZE, 0, 0), `${key} top-left`).toBe(0);
      expect(
        alphaAt(pixels, CHARACTER_TEXTURE_SIZE, CHARACTER_TEXTURE_SIZE - 1, 0),
        `${key} top-right`,
      ).toBe(0);
      let opaque = 0;
      let transparent = 0;
      for (let offset = 3; offset < pixels.length; offset += 4) {
        if ((pixels[offset] ?? 0) > 0) opaque += 1;
        else transparent += 1;
      }
      expect(opaque, `${key} opaque pixels`).toBeGreaterThan(60);
      expect(transparent, `${key} transparent pixels`).toBeGreaterThan(60);
      let bottomRowOpaque = 0;
      for (let x = 0; x < CHARACTER_TEXTURE_SIZE; x += 1) {
        if (alphaAt(pixels, CHARACTER_TEXTURE_SIZE, x, CHARACTER_TEXTURE_SIZE - 1) > 0) {
          bottomRowOpaque += 1;
        }
      }
      expect(bottomRowOpaque, `${key} feet/base on bottom row`).toBeGreaterThan(0);
    }

    expect(textures.get('npc-mara').context.pixels).not.toEqual(
      textures.get(NPC_FALLBACK_TEXTURE_KEY).context.pixels,
    );
  });

  it('keeps the static tileset PNG in sync with the runtime tileset texture', () => {
    const textures = renderPlaceholderTextures();
    const runtimePixels = textures.get(TILESET_KEY).context.pixels;
    expect(runtimePixels).toBeDefined();
    if (!runtimePixels) throw new Error('Missing runtime tileset pixels.');

    const staticPath = resolve(
      process.cwd(),
      'public/assets/tilesets/tileset-16.png',
    );
    expect(existsSync(staticPath)).toBe(true);
    const decoded = decodePng(readFileSync(staticPath));
    expect(decoded.width).toBe(TILESET_IMAGE_SIZE);
    expect(decoded.height).toBe(TILESET_IMAGE_SIZE);
    expect(Buffer.compare(Buffer.from(runtimePixels), Buffer.from(decoded.data))).toBe(0);

    const map = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/assets/maps/downtown.tmj'), 'utf8'),
    ) as { tilesets?: Array<{ image?: string }> };
    const imageUrl = map.tilesets?.[0]?.image;
    expect(imageUrl).toBe('assets/tilesets/tileset-16.png');
    expect(imageUrl?.startsWith('/')).toBe(false);
    expect(imageUrl?.includes('://')).toBe(false);
    expect(existsSync(resolve(process.cwd(), 'public', imageUrl ?? ''))).toBe(true);
  });
});

describe('bitmap font atlas integrity', () => {
  it('provides a complete, distinct, in-bounds 5x7 glyph for every printable ASCII code', () => {
    const fnt = readFileSync(
      resolve(process.cwd(), 'public/assets/fonts/candyland.fnt'),
      'utf8',
    );
    const png = decodePng(
      readFileSync(resolve(process.cwd(), 'public/assets/fonts/candyland.png')),
    );
    expect(png.width).toBe(96);
    expect(png.height).toBe(54);

    const charEntries = new Map<
      number,
      {
        x: number;
        y: number;
        width: number;
        height: number;
        xadvance: number;
      }
    >();
    const charPattern =
      /<char id="(\d+)" x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" xoffset="(\d+)" yoffset="(\d+)" xadvance="(\d+)" page="(\d+)" chnl="(\d+)"\/>/g;
    for (const match of fnt.matchAll(charPattern)) {
      const id = Number(match[1]);
      charEntries.set(id, {
        x: Number(match[2]),
        y: Number(match[3]),
        width: Number(match[4]),
        height: Number(match[5]),
        xadvance: Number(match[8]),
      });
    }
    expect(charEntries.size).toBe(95);

    const patterns = new Set<string>();
    for (let id = 32; id <= 126; id += 1) {
      const entry = charEntries.get(id);
      expect(entry, `char ${id} metadata`).toBeDefined();
      if (!entry) continue;
      const index = id - 32;
      const column = index % 16;
      const row = Math.floor(index / 16);
      expect(entry.x, `char ${id} x`).toBe(column * 6);
      expect(entry.y, `char ${id} y`).toBe(row * 9);
      expect(entry.width, `char ${id} width`).toBe(id === 32 ? 0 : 5);
      expect(entry.height, `char ${id} height`).toBe(id === 32 ? 0 : 7);
      expect(entry.xadvance, `char ${id} advance`).toBe(id === 32 ? 4 : 6);

      const bits: string[] = [];
      let ink = 0;
      for (let cellY = 0; cellY < 9; cellY += 1) {
        for (let cellX = 0; cellX < 6; cellX += 1) {
          const offset =
            ((entry.y + cellY) * png.width + entry.x + cellX) * 4;
          const alpha = png.data[offset + 3] ?? 0;
          expect([0, 255], `char ${id} alpha`).toContain(alpha);
          if (alpha === 255) {
            expect(png.data[offset], `char ${id} red`).toBe(255);
            expect(png.data[offset + 1], `char ${id} green`).toBe(255);
            expect(png.data[offset + 2], `char ${id} blue`).toBe(255);
            expect(cellX, `char ${id} inked gutter`).toBeLessThan(5);
            expect(cellY, `char ${id} inked baseline/padding`).toBeLessThan(7);
            ink += 1;
            bits.push(`${cellX},${cellY}`);
          }
        }
      }
      if (id === 32) {
        expect(ink, 'space glyph ink').toBe(0);
      } else {
        expect(ink, `char ${id} ink`).toBeGreaterThan(0);
        const pattern = bits.join('|');
        expect(patterns.has(pattern), `char ${id} unique glyph`).toBe(false);
        patterns.add(pattern);
      }
    }
  });
});
