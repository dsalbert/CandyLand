import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const TILE_SIZE = 16;
const TILESET = {
  firstgid: 1,
  name: 'tileset-16',
  tilewidth: 16,
  tileheight: 16,
  margin: 0,
  spacing: 0,
  tilecount: 64,
  columns: 8,
  image: 'assets/tilesets/tileset-16.png',
  imagewidth: 128,
  imageheight: 128,
};

const G = {
  street: 1,
  sidewalk: 2,
  crosswalkH: 3,
  manhole: 4,
  stormDrain: 5,
  puddle: 6,
  candyWrap: 7,
  curb: 8,
  sidewalkCrack: 9,
  sidewalkDrain: 10,
  sidewalkHeart: 11,
  grass: 12,
  flowerGrass: 13,
  flowerbed: 14,
  hedge: 15,
  water: 16,
  brick: 17,
  brickWindow: 18,
  brickDoor: 19,
  storefront: 20,
  awning: 21,
  sign: 22,
  roof: 23,
  chimney: 24,
  checkerFloor: 25,
  woodFloor: 26,
  carpet: 27,
  wallpaper: 28,
  counter: 29,
  candyShelf: 30,
  crate: 31,
  barrel: 32,
  parkPath: 33,
  bench: 34,
  fence: 35,
  berryBush: 36,
  treeTrunk: 37,
  treeCanopy: 38,
  streetLamp: 39,
  trashBin: 40,
  marble: 41,
  goldTrim: 42,
  fountain: 43,
  neonHeart: 44,
  banner: 45,
  marbleHeart: 46,
  archedWindow: 47,
  candyFloor: 48,
  alley: 49,
  chainlink: 50,
  dumpster: 51,
  pipeWall: 52,
  hazard: 53,
  crateStack: 54,
  graffiti: 55,
  alleyPuddle: 56,
  roadArrow: 57,
  crosswalkV: 58,
  star: 59,
  heart: 60,
  gift: 61,
  candySwirl: 62,
  clock: 63,
};

function createCanvas(width, height, markers) {
  const ground = new Array(width * height).fill(G.street);
  const collision = new Array(width * height).fill(0);
  const index = (x, y) => y * width + x;
  return {
    width,
    height,
    ground,
    collision,
    markers,
    inBounds(x, y) {
      return x >= 0 && y >= 0 && x < width && y < height;
    },
    setTile(x, y, gid, solid = false) {
      if (!this.inBounds(x, y)) return;
      this.ground[index(x, y)] = gid;
      this.collision[index(x, y)] = solid ? 1 : 0;
    },
    setGround(x, y, gid) {
      if (!this.inBounds(x, y)) return;
      this.ground[index(x, y)] = gid;
    },
    setSolid(x, y, solid = true) {
      if (!this.inBounds(x, y)) return;
      this.collision[index(x, y)] = solid ? 1 : 0;
    },
    fill(x0, y0, x1, y1, gid, solid = false) {
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          this.setTile(x, y, gid, solid);
        }
      }
    },
    prop(x, y, gid, solid = true) {
      this.setTile(x, y, gid, solid);
    },
  };
}

function decorateSidewalkBlock(canvas, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      let gid = G.sidewalk;
      if ((x * 13 + y * 17) % 53 === 0) gid = G.sidewalkCrack;
      else if ((x * 7 + y * 11) % 71 === 0) gid = G.sidewalkDrain;
      else if ((x * 5 + y * 3) % 61 === 0) gid = G.sidewalkHeart;
      canvas.setTile(x, y, gid, false);
    }
  }
}

function paintBuilding(canvas, options) {
  const { x, y, w, h, style = 'brick', doorOffset = Math.floor(w / 2) } = options;
  if (w < 3 || h < 3) throw new Error('Building must be at least 3x3 tiles.');
  const roofRows = h - 2;
  for (let ty = 0; ty < h; ty += 1) {
    for (let tx = 0; tx < w; tx += 1) {
      let gid;
      if (ty < roofRows) {
        if (style === 'marble') {
          gid =
            ty === 0 || tx === 0 || tx === w - 1
              ? G.goldTrim
              : G.marble;
        } else if (style === 'shop' && ty === 0 && tx === w - 1) {
          gid = G.chimney;
        } else if (ty === 0 && tx === 0 && w >= 5) {
          gid = G.chimney;
        } else {
          gid = G.roof;
        }
      } else if (ty === roofRows) {
        if (style === 'marble') {
          gid = tx % 2 === 0 ? G.archedWindow : G.goldTrim;
        } else if (style === 'shop') {
          gid = tx === doorOffset ? G.sign : G.awning;
        } else if (style === 'civic') {
          gid = tx % 2 === 0 ? G.banner : G.brickWindow;
        } else if (style === 'warehouse') {
          gid = tx % 3 === 0 ? G.pipeWall : G.brickWindow;
        } else {
          gid = tx % 2 === 0 ? G.brickWindow : G.brick;
        }
      } else {
        if (tx === doorOffset) {
          gid = G.brickDoor;
        } else if (style === 'shop' || style === 'civic') {
          gid = G.storefront;
        } else if (style === 'marble') {
          gid = tx % 2 === 0 ? G.archedWindow : G.goldTrim;
        } else if (style === 'warehouse') {
          gid = tx % 3 === 0 ? G.hazard : G.pipeWall;
        } else {
          gid = G.brick;
        }
      }
      canvas.setTile(x + tx, y + ty, gid, true);
    }
  }
  if (style === 'marble' && w >= 5) {
    canvas.setTile(x + Math.floor(w / 2), y, G.marbleHeart, true);
  }
}

function createInterior(width, height, options) {
  const { floor, wall, accent, doorX, decorate } = options;
  const canvas = createCanvas(width, height, []);
  canvas.fill(0, 0, width - 1, height - 1, wall, true);
  canvas.fill(1, 1, width - 2, height - 2, floor, false);
  for (let x = 1; x <= width - 2; x += 1) {
    canvas.setGround(x, 1, accent);
    canvas.setGround(x, height - 2, accent);
  }
  for (let y = 1; y <= height - 2; y += 1) {
    canvas.setGround(1, y, accent);
    canvas.setGround(width - 2, y, accent);
  }
  canvas.setTile(doorX, height - 1, G.brickDoor, true);
  decorate?.(canvas);
  return canvas;
}

function buildSweetSpotInterior() {
  return createInterior(10, 7, {
    floor: G.checkerFloor,
    wall: G.brick,
    accent: G.goldTrim,
    doorX: 5,
    decorate(canvas) {
      for (const [x, y] of [
        [2, 2],
        [3, 2],
        [6, 2],
        [7, 2],
      ]) {
        canvas.prop(x, y, G.candyShelf, true);
      }
      for (const [x, y] of [
        [2, 4],
        [3, 4],
        [6, 4],
        [7, 4],
      ]) {
        canvas.prop(x, y, G.counter, true);
      }
      canvas.setGround(5, 2, G.carpet);
      canvas.setGround(5, 4, G.carpet);
    },
  });
}

function buildDowntownCivicHallInterior() {
  return createInterior(12, 8, {
    floor: G.checkerFloor,
    wall: G.marble,
    accent: G.goldTrim,
    doorX: 6,
    decorate(canvas) {
      for (let y = 1; y <= 6; y += 1) {
        canvas.setGround(6, y, G.carpet);
      }
      for (const [x, y] of [
        [2, 2],
        [9, 2],
        [2, 5],
        [9, 5],
      ]) {
        canvas.prop(x, y, G.goldTrim, true);
      }
      canvas.prop(3, 2, G.bench, true);
      canvas.prop(8, 2, G.bench, true);
      canvas.prop(3, 5, G.banner, true);
      canvas.prop(8, 5, G.banner, true);
    },
  });
}

function buildUptownConfectioneryInterior() {
  return createInterior(10, 8, {
    floor: G.candyFloor,
    wall: G.marble,
    accent: G.goldTrim,
    doorX: 5,
    decorate(canvas) {
      for (const [x, y] of [
        [2, 2],
        [3, 2],
        [6, 2],
        [7, 2],
      ]) {
        canvas.prop(x, y, G.candyShelf, true);
      }
      for (const [x, y] of [
        [2, 5],
        [3, 5],
        [6, 5],
        [7, 5],
      ]) {
        canvas.prop(x, y, G.counter, true);
      }
      canvas.setGround(5, 4, G.marbleHeart);
      canvas.setGround(5, 6, G.carpet);
    },
  });
}

function buildUptownMarbleGalleryInterior() {
  return createInterior(12, 7, {
    floor: G.marble,
    wall: G.goldTrim,
    accent: G.goldTrim,
    doorX: 6,
    decorate(canvas) {
      for (const [x, y] of [
        [2, 2],
        [3, 2],
        [8, 2],
        [9, 2],
      ]) {
        canvas.prop(x, y, G.marbleHeart, true);
      }
      for (const [x, y] of [
        [2, 4],
        [9, 4],
      ]) {
        canvas.prop(x, y, G.star, true);
      }
      canvas.setGround(6, 1, G.carpet);
      canvas.setGround(6, 2, G.carpet);
      canvas.setGround(6, 3, G.carpet);
      canvas.setGround(6, 4, G.carpet);
    },
  });
}

function decorateRoads(canvas, { horizontalRoads, verticalRoads }) {
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const idx = y * canvas.width + x;
      if (canvas.ground[idx] !== G.street) continue;
      const hash = (x * 7 + y * 13) % 37;
      if (hash === 0) canvas.ground[idx] = G.manhole;
      else if ((x * 11 + y * 5) % 43 === 0) canvas.ground[idx] = G.puddle;
      else if ((x * 3 + y * 17) % 67 === 0) canvas.ground[idx] = G.stormDrain;
      else if ((x * 5 + y * 7) % 59 === 0) canvas.ground[idx] = G.candyWrap;
    }
  }
  for (const { y0 } of horizontalRoads) {
    for (let x = 2; x < canvas.width - 2; x += 8) {
      canvas.setGround(x, y0, G.roadArrow);
      canvas.setGround(x + 4, y0 + 1, G.roadArrow);
    }
  }
  for (const { x0 } of verticalRoads) {
    for (let y = 2; y < canvas.height - 2; y += 8) {
      canvas.setGround(x0, y, G.crosswalkV);
      canvas.setGround(x0 + 1, y + 4, G.crosswalkV);
    }
  }
}

function makeMapObject(id, name, type, x, y, contentId) {
  return {
    id,
    name,
    type,
    x,
    y,
    width: 0,
    height: 0,
    properties: [{ name: 'contentId', type: 'string', value: contentId }],
  };
}

function toTiledMap(canvas) {
  return {
    compressionlevel: -1,
    height: canvas.height,
    infinite: false,
    layers: [
      {
        data: canvas.ground,
        height: canvas.height,
        id: 1,
        name: 'ground',
        opacity: 1,
        type: 'tilelayer',
        visible: true,
        width: canvas.width,
        x: 0,
        y: 0,
      },
      {
        data: canvas.collision,
        height: canvas.height,
        id: 2,
        name: 'collision',
        opacity: 1,
        type: 'tilelayer',
        visible: true,
        width: canvas.width,
        x: 0,
        y: 0,
      },
      {
        draworder: 'topdown',
        id: 3,
        name: 'objects',
        objects: canvas.markers,
        opacity: 1,
        type: 'objectgroup',
        visible: true,
        x: 0,
        y: 0,
      },
    ],
    nextlayerid: 4,
    nextobjectid: canvas.markers.length + 1,
    orientation: 'orthogonal',
    renderorder: 'right-down',
    tiledversion: '1.11.2',
    tileheight: TILE_SIZE,
    tilesets: [TILESET],
    tilewidth: TILE_SIZE,
    type: 'map',
    version: '1.10',
    width: canvas.width,
  };
}

function toContractMap(canvas) {
  const tiled = toTiledMap(canvas);
  return {
    type: tiled.type,
    orientation: tiled.orientation,
    infinite: tiled.infinite,
    renderorder: tiled.renderorder,
    width: tiled.width,
    height: tiled.height,
    tilewidth: tiled.tilewidth,
    tileheight: tiled.tileheight,
    layers: tiled.layers.map((layer) => ({
      id: layer.id,
      name: layer.name,
      type: layer.type,
      ...(layer.width !== undefined ? { width: layer.width } : {}),
      ...(layer.height !== undefined ? { height: layer.height } : {}),
      ...(layer.data !== undefined ? { data: layer.data } : {}),
      ...(layer.objects !== undefined ? { objects: layer.objects } : {}),
      visible: layer.visible,
    })),
    tilesets: tiled.tilesets,
  };
}

function buildDowntown() {
  const width = 44;
  const height = 26;
  const canvas = createCanvas(width, height, [
    makeMapObject(1, 'spawn', 'spawn', 80, 96, 'downtown'),
    makeMapObject(2, 'mara', 'npc', 112, 96, 'mara'),
    makeMapObject(3, 'candy-wholesaler', 'supplier', 160, 96, 'candy-wholesaler'),
    makeMapObject(4, 'city-charity', 'charity', 208, 96, 'city-charity'),
    makeMapObject(
      5,
      'downtown-plaza-bench',
      'object',
      18 * TILE_SIZE + 8,
      14 * TILE_SIZE + 8,
      'downtown-plaza-bench',
    ),
    makeMapObject(
      6,
      'downtown-park-bench',
      'object',
      9 * TILE_SIZE + 8,
      23 * TILE_SIZE + 8,
      'downtown-park-bench',
    ),
    makeMapObject(
      7,
      'downtown-plaza-fountain',
      'object',
      23 * TILE_SIZE + 8,
      12 * TILE_SIZE + 8,
      'downtown-plaza-fountain',
    ),
    makeMapObject(
      8,
      'downtown-plaza-clock',
      'object',
      23 * TILE_SIZE + 8,
      10 * TILE_SIZE + 8,
      'downtown-plaza-clock',
    ),
    makeMapObject(
      9,
      'downtown-sweet-spot',
      'building',
      6 * TILE_SIZE + 8,
      5 * TILE_SIZE + 8,
      'downtown-sweet-spot',
    ),
    makeMapObject(
      10,
      'downtown-civic-hall',
      'building',
      37 * TILE_SIZE + 8,
      22 * TILE_SIZE + 8,
      'downtown-civic-hall',
    ),
  ]);

  const colBlocks = [
    [1, 14],
    [17, 29],
    [32, 42],
  ];
  const rowBlocks = [
    [1, 6],
    [9, 15],
    [18, 24],
  ];
  for (const [y0, y1] of rowBlocks) {
    for (const [x0, x1] of colBlocks) {
      decorateSidewalkBlock(canvas, x0, y0, x1, y1);
    }
  }

  // Row A / block 1: shop row around the starting plaza.
  canvas.prop(1, 1, G.treeCanopy, true);
  canvas.prop(1, 5, G.berryBush, true);
  paintBuilding(canvas, { x: 3, y: 1, w: 8, h: 4, style: 'shop', doorOffset: 3 });
  paintBuilding(canvas, { x: 12, y: 1, w: 3, h: 4, style: 'brick', doorOffset: 1 });
  canvas.prop(11, 5, G.streetLamp, true);
  canvas.prop(2, 5, G.flowerbed, true);

  // Row A / block 2: commercial block.
  paintBuilding(canvas, { x: 18, y: 1, w: 5, h: 4, style: 'shop', doorOffset: 2 });
  paintBuilding(canvas, { x: 24, y: 1, w: 5, h: 4, style: 'brick', doorOffset: 2 });
  canvas.prop(17, 1, G.treeCanopy, true);
  canvas.prop(29, 1, G.streetLamp, true);
  canvas.prop(19, 5, G.bench, true);
  canvas.prop(27, 5, G.trashBin, true);

  // Row A / block 3: apartments and corner shops.
  paintBuilding(canvas, { x: 33, y: 1, w: 4, h: 4, style: 'brick', doorOffset: 2 });
  paintBuilding(canvas, { x: 38, y: 1, w: 4, h: 4, style: 'shop', doorOffset: 1 });
  canvas.prop(32, 1, G.treeCanopy, true);
  canvas.prop(42, 1, G.streetLamp, true);
  canvas.prop(34, 5, G.flowerbed, true);
  canvas.prop(41, 5, G.berryBush, true);

  // Row B / block 1: warehouse yard with an alley strip.
  canvas.fill(1, 13, 14, 15, G.alley, false);
  paintBuilding(canvas, { x: 2, y: 9, w: 5, h: 4, style: 'warehouse', doorOffset: 2 });
  paintBuilding(canvas, { x: 8, y: 9, w: 5, h: 4, style: 'brick', doorOffset: 1 });
  canvas.prop(1, 13, G.dumpster, true);
  canvas.prop(14, 14, G.dumpster, true);
  canvas.prop(2, 14, G.crateStack, true);
  canvas.prop(12, 13, G.crate, true);
  canvas.prop(4, 15, G.alleyPuddle, false);
  canvas.prop(10, 15, G.graffiti, true);
  canvas.prop(13, 13, G.trashBin, true);

  // Row B / block 2: central marble plaza and fountain.
  canvas.fill(18, 10, 28, 14, G.marble, false);
  for (let x = 18; x <= 28; x += 1) {
    canvas.setGround(x, 10, G.goldTrim);
    canvas.setGround(x, 14, G.goldTrim);
  }
  for (let y = 10; y <= 14; y += 1) {
    canvas.setGround(18, y, G.goldTrim);
    canvas.setGround(28, y, G.goldTrim);
  }
  canvas.prop(23, 12, G.fountain, true);
  canvas.prop(18, 10, G.flowerbed, true); // keeps tile (18,10) solid/landmark
  canvas.prop(28, 10, G.flowerbed, true);
  canvas.prop(18, 14, G.bench, true);
  canvas.prop(28, 14, G.bench, true);
  canvas.prop(20, 12, G.marbleHeart, false);
  canvas.prop(26, 12, G.marbleHeart, false);
  canvas.prop(23, 10, G.clock, true);
  canvas.prop(19, 9, G.streetLamp, true);
  canvas.prop(27, 15, G.streetLamp, true);

  // Row B / block 3: mixed storefronts and green frontage.
  paintBuilding(canvas, { x: 33, y: 9, w: 4, h: 4, style: 'brick', doorOffset: 2 });
  paintBuilding(canvas, { x: 38, y: 9, w: 4, h: 4, style: 'shop', doorOffset: 2 });
  canvas.prop(32, 9, G.treeCanopy, true);
  canvas.prop(42, 9, G.treeCanopy, true);
  canvas.prop(34, 14, G.bench, true);
  canvas.prop(40, 14, G.bench, true);
  canvas.prop(37, 15, G.flowerbed, true);
  canvas.prop(42, 13, G.streetLamp, true);

  // Row C / block 1: neighborhood park with a pond and crossing paths.
  canvas.fill(1, 18, 14, 24, G.grass, false);
  for (let x = 1; x <= 14; x += 1) {
    canvas.setGround(x, 21, G.parkPath);
    canvas.setGround(x, 22, G.parkPath);
  }
  for (let y = 18; y <= 24; y += 1) {
    canvas.setGround(7, y, G.parkPath);
    canvas.setGround(8, y, G.parkPath);
  }
  canvas.fill(2, 19, 5, 20, G.water, true);
  for (const [x, y] of [
    [2, 18],
    [4, 18],
    [11, 18],
    [13, 18],
    [2, 24],
    [11, 24],
    [13, 24],
  ]) {
    canvas.prop(x, y, G.treeCanopy, true);
  }
  for (const [x, y] of [
    [1, 23],
    [14, 19],
    [10, 23],
    [12, 22],
  ]) {
    canvas.prop(x, y, G.berryBush, true);
  }
  for (const [x, y] of [
    [6, 20],
    [9, 20],
    [6, 23],
    [9, 23],
  ]) {
    canvas.prop(x, y, G.bench, true);
  }
  canvas.prop(1, 21, G.flowerbed, true);
  canvas.prop(14, 21, G.flowerbed, true);
  canvas.prop(4, 22, G.flowerGrass, false);
  canvas.prop(11, 20, G.flowerGrass, false);

  // Row C / block 2: industrial block and loading yard.
  canvas.fill(17, 22, 29, 24, G.alley, false);
  paintBuilding(canvas, { x: 18, y: 18, w: 5, h: 4, style: 'warehouse', doorOffset: 2 });
  paintBuilding(canvas, { x: 24, y: 18, w: 5, h: 4, style: 'brick', doorOffset: 2 });
  canvas.prop(18, 23, G.dumpster, true);
  canvas.prop(28, 23, G.crateStack, true);
  canvas.prop(22, 23, G.hazard, true);
  canvas.prop(20, 24, G.crate, true);
  canvas.prop(26, 22, G.graffiti, true);
  canvas.prop(25, 24, G.alleyPuddle, false);

  // Row C / block 3: civic hall and small forecourt.
  paintBuilding(canvas, { x: 34, y: 18, w: 7, h: 4, style: 'civic', doorOffset: 3 });
  canvas.prop(32, 18, G.treeCanopy, true);
  canvas.prop(42, 18, G.treeCanopy, true);
  canvas.prop(33, 23, G.bench, true);
  canvas.prop(41, 23, G.bench, true);
  canvas.prop(37, 23, G.fountain, true);
  canvas.prop(32, 24, G.flowerbed, true);
  canvas.prop(42, 24, G.flowerbed, true);

  decorateRoads(canvas, {
    horizontalRoads: [{ y0: 7 }, { y0: 16 }],
    verticalRoads: [{ x0: 15 }, { x0: 30 }],
  });
  return canvas;
}

function buildUptown() {
  const width = 52;
  const height = 30;
  const canvas = createCanvas(width, height, [
    makeMapObject(1, 'spawn', 'spawn', 96, 112, 'uptown'),
    makeMapObject(2, 'jules', 'npc', 128, 112, 'jules'),
    makeMapObject(3, 'uptown-supplier', 'supplier', 176, 112, 'uptown-supplier'),
    makeMapObject(4, 'uptown-charity', 'charity', 224, 112, 'uptown-charity'),
    makeMapObject(
      5,
      'uptown-garden-bench',
      'object',
      6 * TILE_SIZE + 8,
      17 * TILE_SIZE + 8,
      'uptown-garden-bench',
    ),
    makeMapObject(
      6,
      'uptown-pond-bench',
      'object',
      44 * TILE_SIZE + 8,
      16 * TILE_SIZE + 8,
      'uptown-pond-bench',
    ),
    makeMapObject(
      7,
      'uptown-garden-fountain',
      'object',
      8 * TILE_SIZE + 8,
      14 * TILE_SIZE + 8,
      'uptown-garden-fountain',
    ),
    makeMapObject(
      8,
      'uptown-civic-clock',
      'object',
      26 * TILE_SIZE + 8,
      27 * TILE_SIZE + 8,
      'uptown-civic-clock',
    ),
    makeMapObject(
      9,
      'uptown-confectionery',
      'building',
      30 * TILE_SIZE + 8,
      16 * TILE_SIZE + 8,
      'uptown-confectionery',
    ),
    makeMapObject(
      10,
      'uptown-marble-gallery',
      'building',
      4 * TILE_SIZE + 8,
      26 * TILE_SIZE + 8,
      'uptown-marble-gallery',
    ),
  ]);

  const colBlocks = [
    [1, 16],
    [19, 33],
    [36, 50],
  ];
  const rowBlocks = [
    [1, 8],
    [11, 18],
    [21, 28],
  ];
  for (const [y0, y1] of rowBlocks) {
    for (const [x0, x1] of colBlocks) {
      decorateSidewalkBlock(canvas, x0, y0, x1, y1);
    }
  }

  // Row A / block 1: upscale storefront row around the Uptown spawn.
  canvas.prop(1, 1, G.treeCanopy, true);
  paintBuilding(canvas, { x: 2, y: 1, w: 5, h: 5, style: 'marble', doorOffset: 2 });
  paintBuilding(canvas, { x: 8, y: 1, w: 4, h: 5, style: 'shop', doorOffset: 1 });
  paintBuilding(canvas, { x: 13, y: 1, w: 3, h: 5, style: 'marble', doorOffset: 1 });
  canvas.prop(16, 1, G.treeCanopy, true);
  canvas.prop(1, 7, G.streetLamp, true);
  canvas.prop(16, 6, G.flowerbed, true);
  canvas.prop(16, 8, G.flowerbed, true);

  // Row A / block 2: boutique block and promenade.
  paintBuilding(canvas, { x: 20, y: 1, w: 6, h: 5, style: 'marble', doorOffset: 3 });
  paintBuilding(canvas, { x: 27, y: 1, w: 5, h: 5, style: 'shop', doorOffset: 2 });
  canvas.prop(19, 1, G.treeCanopy, true);
  canvas.prop(33, 1, G.treeCanopy, true);
  canvas.prop(21, 7, G.bench, true);
  canvas.prop(31, 7, G.bench, true);
  canvas.prop(26, 8, G.flowerbed, true);

  // Row A / block 3: grand apartments and corner garden.
  paintBuilding(canvas, { x: 37, y: 1, w: 6, h: 5, style: 'marble', doorOffset: 3 });
  paintBuilding(canvas, { x: 44, y: 1, w: 5, h: 5, style: 'brick', doorOffset: 2 });
  canvas.prop(36, 1, G.treeCanopy, true);
  canvas.prop(50, 1, G.treeCanopy, true);
  canvas.prop(38, 7, G.flowerbed, true);
  canvas.prop(48, 7, G.flowerbed, true);
  canvas.prop(43, 7, G.bench, true);

  // Row B / block 1: marble garden plaza with fountain.
  canvas.fill(1, 11, 16, 18, G.grass, false);
  canvas.fill(4, 12, 12, 17, G.marble, false);
  for (let x = 4; x <= 12; x += 1) {
    canvas.setGround(x, 12, G.goldTrim);
    canvas.setGround(x, 17, G.goldTrim);
  }
  for (let y = 12; y <= 17; y += 1) {
    canvas.setGround(4, y, G.goldTrim);
    canvas.setGround(12, y, G.goldTrim);
  }
  canvas.prop(8, 14, G.fountain, true);
  canvas.prop(6, 13, G.marbleHeart, false);
  canvas.prop(10, 16, G.marbleHeart, false);
  for (const [x, y] of [
    [1, 11],
    [16, 11],
    [1, 18],
    [16, 18],
    [2, 15],
    [14, 13],
  ]) {
    canvas.prop(x, y, G.treeCanopy, true);
  }
  canvas.prop(6, 17, G.bench, true);
  canvas.prop(10, 12, G.bench, true);
  canvas.prop(13, 15, G.flowerbed, true);

  // Row B / block 2: candy promenade with storefronts.
  canvas.fill(19, 17, 33, 18, G.candyFloor, false);
  paintBuilding(canvas, { x: 20, y: 11, w: 6, h: 5, style: 'marble', doorOffset: 3 });
  paintBuilding(canvas, { x: 27, y: 11, w: 6, h: 5, style: 'shop', doorOffset: 3 });
  canvas.prop(19, 11, G.treeCanopy, true);
  canvas.prop(33, 11, G.treeCanopy, true);
  canvas.prop(22, 17, G.bench, true);
  canvas.prop(30, 17, G.bench, true);
  canvas.prop(26, 17, G.streetLamp, true);
  canvas.prop(20, 18, G.flowerbed, true);
  canvas.prop(32, 18, G.flowerbed, true);

  // Row B / block 3: uptown park with pond.
  canvas.fill(36, 11, 50, 18, G.grass, false);
  for (let x = 36; x <= 50; x += 1) {
    canvas.setGround(x, 14, G.parkPath);
    canvas.setGround(x, 15, G.parkPath);
  }
  for (let y = 11; y <= 18; y += 1) {
    canvas.setGround(42, y, G.parkPath);
    canvas.setGround(43, y, G.parkPath);
  }
  canvas.fill(46, 12, 49, 13, G.water, true);
  canvas.fill(37, 16, 40, 17, G.water, true);
  for (const [x, y] of [
    [36, 11],
    [38, 11],
    [50, 11],
    [36, 18],
    [50, 18],
    [48, 17],
    [45, 12],
  ]) {
    if (canvas.collision[y * width + x] === 1) continue;
    canvas.prop(x, y, G.treeCanopy, true);
  }
  for (const [x, y] of [
    [40, 12],
    [44, 16],
    [37, 14],
    [49, 14],
  ]) {
    canvas.prop(x, y, G.flowerbed, true);
  }
  canvas.prop(41, 13, G.bench, true);
  canvas.prop(44, 16, G.bench, true);

  // Row C / block 1: marble hall and residences.
  paintBuilding(canvas, { x: 2, y: 21, w: 5, h: 5, style: 'marble', doorOffset: 2 });
  paintBuilding(canvas, { x: 9, y: 21, w: 5, h: 5, style: 'brick', doorOffset: 2 });
  canvas.prop(1, 21, G.treeCanopy, true);
  canvas.prop(16, 21, G.treeCanopy, true);
  canvas.prop(4, 27, G.bench, true);
  canvas.prop(12, 27, G.bench, true);
  canvas.prop(8, 28, G.flowerbed, true);

  // Row C / block 2: civic/judicial hall and forecourt.
  paintBuilding(canvas, { x: 21, y: 21, w: 11, h: 5, style: 'marble', doorOffset: 5 });
  canvas.setTile(24, 22, G.neonHeart, true);
  canvas.setTile(28, 22, G.star, true);
  canvas.prop(19, 21, G.treeCanopy, true);
  canvas.prop(33, 21, G.treeCanopy, true);
  canvas.prop(23, 28, G.bench, true);
  canvas.prop(29, 28, G.bench, true);
  canvas.prop(26, 27, G.clock, true);
  canvas.prop(20, 27, G.flowerbed, true);
  canvas.prop(32, 27, G.flowerbed, true);

  // Row C / block 3: market block and service alley.
  canvas.fill(36, 26, 50, 28, G.alley, false);
  paintBuilding(canvas, { x: 37, y: 21, w: 5, h: 5, style: 'shop', doorOffset: 2 });
  paintBuilding(canvas, { x: 44, y: 21, w: 5, h: 5, style: 'marble', doorOffset: 2 });
  canvas.prop(36, 21, G.treeCanopy, true);
  canvas.prop(50, 21, G.treeCanopy, true);
  canvas.prop(38, 27, G.dumpster, true);
  canvas.prop(48, 27, G.crateStack, true);
  canvas.prop(42, 27, G.hazard, true);
  canvas.prop(44, 28, G.crate, true);
  canvas.prop(46, 26, G.graffiti, true);
  canvas.prop(41, 28, G.alleyPuddle, false);

  decorateRoads(canvas, {
    horizontalRoads: [{ y0: 9 }, { y0: 19 }],
    verticalRoads: [{ x0: 17 }, { x0: 34 }],
  });
  return canvas;
}

function writeOutputs() {
  const mapsDir = resolve(process.cwd(), 'public/assets/maps');
  mkdirSync(mapsDir, { recursive: true });
  const downtown = buildDowntown();
  const uptown = buildUptown();
  const interiors = [
    {
      key: 'sweet-spot-candy-shop-interior',
      exportName: 'sweetSpotCandyShopInteriorMapContract',
      canvas: buildSweetSpotInterior(),
    },
    {
      key: 'downtown-civic-hall-interior',
      exportName: 'downtownCivicHallInteriorMapContract',
      canvas: buildDowntownCivicHallInterior(),
    },
    {
      key: 'uptown-confectionery-interior',
      exportName: 'uptownConfectioneryInteriorMapContract',
      canvas: buildUptownConfectioneryInterior(),
    },
    {
      key: 'uptown-marble-gallery-interior',
      exportName: 'uptownMarbleGalleryInteriorMapContract',
      canvas: buildUptownMarbleGalleryInterior(),
    },
  ];
  writeFileSync(
    resolve(mapsDir, 'downtown.tmj'),
    `${JSON.stringify(toTiledMap(downtown), null, 2)}\n`,
  );
  writeFileSync(
    resolve(mapsDir, 'uptown.tmj'),
    `${JSON.stringify(toTiledMap(uptown), null, 2)}\n`,
  );
  for (const interior of interiors) {
    writeFileSync(
      resolve(mapsDir, `${interior.key}.tmj`),
      `${JSON.stringify(toTiledMap(interior.canvas), null, 2)}\n`,
    );
  }
  const ts = `import type { TiledMapContract } from '@core/content/content-schemas';

export const downtownMapContract: TiledMapContract = ${JSON.stringify(
    toContractMap(downtown),
    null,
    2,
  )};

export const uptownMapContract: TiledMapContract = ${JSON.stringify(
    toContractMap(uptown),
    null,
    2,
  )};
`;
  writeFileSync(resolve(process.cwd(), 'src/content/district-maps.ts'), ts);
  const interiorTs = `import type { TiledMapContract } from '@core/content/content-schemas';

${interiors
  .map(
    (interior) =>
      `export const ${interior.exportName}: TiledMapContract = ${JSON.stringify(
        toContractMap(interior.canvas),
        null,
        2,
      )};`,
  )
  .join('\n\n')}

export const buildingMapContracts: Record<string, TiledMapContract> = {
${interiors
  .map((interior) => `  '${interior.key}': ${interior.exportName},`)
  .join('\n')}
};
`;
  writeFileSync(resolve(process.cwd(), 'src/content/building-maps.ts'), interiorTs);
  console.log(
    `Generated maps: downtown ${downtown.width}x${downtown.height}, uptown ${uptown.width}x${uptown.height}, interiors ${interiors
      .map((interior) => `${interior.key} ${interior.canvas.width}x${interior.canvas.height}`)
      .join(', ')}`,
  );
}

writeOutputs();
