import type {
  BalanceConfig,
  BuildingDefinition,
  CandyDefinition,
  CharityDefinition,
  CityObjectDefinition,
  ContentDataset,
  DialogueTreeDefinition,
  DistrictDefinition,
  ItemDefinition,
  NpcDefinition,
  SalesChannelDefinition,
  SkillDefinition,
  SupplierDefinition,
  TiledMapContract,
  TrialApproachDefinition,
  MapLayerContract,
} from '@core/content/content-schemas';
import type {
  BuildingId,
  ChannelId,
  CityObjectId,
  DialogueTreeId,
  DistrictId,
  InteractionId,
  ItemId,
  NpcId,
  SkillId,
} from '@core/types/ids';
import { ContentNotFoundError } from '@core/content/content-errors';
import { assertValidContent } from '@core/content/validate-content';
import { MAP_TILE_SIZE } from '@core/content/content-schemas';

interface CollisionGrid {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  data: readonly number[];
}

export class ContentRegistry {
  readonly version: string;
  readonly balance: BalanceConfig;

  private readonly itemsById: ReadonlyMap<ItemId, ItemDefinition>;
  private readonly skillsById: ReadonlyMap<SkillId, SkillDefinition>;
  private readonly districtsById: ReadonlyMap<DistrictId, DistrictDefinition>;
  private readonly npcsById: ReadonlyMap<NpcId, NpcDefinition>;
  private readonly channelsById: ReadonlyMap<ChannelId, SalesChannelDefinition>;
  private readonly dialogueTreesById: ReadonlyMap<DialogueTreeId, DialogueTreeDefinition>;
  private readonly charitiesById: ReadonlyMap<InteractionId, CharityDefinition>;
  private readonly suppliersById: ReadonlyMap<InteractionId, SupplierDefinition>;
  private readonly trialApproachesById: ReadonlyMap<string, TrialApproachDefinition>;
  private readonly cityObjectsById: ReadonlyMap<CityObjectId, CityObjectDefinition>;
  private readonly buildingsById: ReadonlyMap<BuildingId, BuildingDefinition>;
  private readonly collisionByTilemapKey: ReadonlyMap<string, CollisionGrid>;
  private readonly mapsByTilemapKey: ReadonlyMap<string, TiledMapContract>;

  constructor(dataset: ContentDataset) {
    assertValidContent(dataset);
    this.version = dataset.contentVersion;
    this.balance = dataset.balance;
    this.itemsById = new Map(dataset.items.map((item) => [item.id, item]));
    this.skillsById = new Map(dataset.skills.map((skill) => [skill.id, skill]));
    this.districtsById = new Map(dataset.districts.map((district) => [district.id, district]));
    this.npcsById = new Map(dataset.npcs.map((npc) => [npc.id, npc]));
    this.channelsById = new Map(dataset.channels.map((channel) => [channel.id, channel]));
    this.dialogueTreesById = new Map(
      dataset.dialogueTrees.map((tree) => [tree.id, tree]),
    );
    this.charitiesById = new Map(dataset.charities.map((charity) => [charity.id, charity]));
    this.suppliersById = new Map(dataset.suppliers.map((supplier) => [supplier.id, supplier]));
    this.trialApproachesById = new Map(
      dataset.trialApproaches.map((approach) => [approach.id, approach]),
    );
    this.cityObjectsById = new Map(
      dataset.cityObjects.map((cityObject) => [cityObject.id, cityObject]),
    );
    this.buildingsById = new Map(
      dataset.buildings.map((building) => [building.id, building]),
    );
    this.mapsByTilemapKey = new Map(Object.entries(dataset.maps));
    const collision = new Map<string, CollisionGrid>();
    for (const [key, map] of this.mapsByTilemapKey) {
      const collisionData = findCollisionData(map);
      if (collisionData && map.width && map.height) {
        collision.set(key, {
          width: map.width,
          height: map.height,
          tileWidth: map.tilewidth ?? MAP_TILE_SIZE,
          tileHeight: map.tileheight ?? MAP_TILE_SIZE,
          data: collisionData,
        });
      }
    }
    this.collisionByTilemapKey = collision;
  }

  getDistrict(id: DistrictId): DistrictDefinition {
    const value = this.districtsById.get(id);
    if (!value) throw new ContentNotFoundError('district', id);
    return value;
  }

  getNpc(id: NpcId): NpcDefinition {
    const value = this.npcsById.get(id);
    if (!value) throw new ContentNotFoundError('NPC', id);
    return value;
  }

  getItem(id: ItemId): ItemDefinition {
    const value = this.itemsById.get(id);
    if (!value) throw new ContentNotFoundError('item', id);
    return value;
  }

  getCandy(id: ItemId): CandyDefinition {
    const item = this.getItem(id);
    if (item.kind !== 'candy') {
      throw new ContentNotFoundError('candy', id);
    }
    return item as CandyDefinition;
  }

  getChannel(id: ChannelId): SalesChannelDefinition {
    const value = this.channelsById.get(id);
    if (!value) throw new ContentNotFoundError('channel', id);
    return value;
  }

  getSkill(id: SkillId): SkillDefinition {
    const value = this.skillsById.get(id);
    if (!value) throw new ContentNotFoundError('skill', id);
    return value;
  }

  getDialogueTree(id: DialogueTreeId): DialogueTreeDefinition {
    const value = this.dialogueTreesById.get(id);
    if (!value) throw new ContentNotFoundError('dialogue tree', id);
    return value;
  }

  getCharity(id: InteractionId): CharityDefinition {
    const value = this.charitiesById.get(id);
    if (!value) throw new ContentNotFoundError('charity', id);
    return value;
  }

  getSupplier(id: InteractionId): SupplierDefinition {
    const value = this.suppliersById.get(id);
    if (!value) throw new ContentNotFoundError('supplier', id);
    return value;
  }

  getTrialApproach(id: string): TrialApproachDefinition {
    const value = this.trialApproachesById.get(id);
    if (!value) throw new ContentNotFoundError('trial approach', id);
    return value;
  }

  getCityObject(id: CityObjectId): CityObjectDefinition {
    const value = this.cityObjectsById.get(id);
    if (!value) throw new ContentNotFoundError('city object', id);
    return value;
  }

  getBuilding(id: BuildingId): BuildingDefinition {
    const value = this.buildingsById.get(id);
    if (!value) throw new ContentNotFoundError('building', id);
    return value;
  }

  hasItem(id: string): boolean {
    return this.itemsById.has(id as ItemId);
  }

  hasCandy(id: string): boolean {
    const item = this.itemsById.get(id as ItemId);
    return item !== undefined && item.kind === 'candy';
  }

  hasDistrict(id: string): boolean {
    return this.districtsById.has(id as DistrictId);
  }

  hasNpc(id: string): boolean {
    return this.npcsById.has(id as NpcId);
  }

  hasChannel(id: string): boolean {
    return this.channelsById.has(id as ChannelId);
  }

  hasSkill(id: string): boolean {
    return this.skillsById.has(id as SkillId);
  }

  hasCharity(id: string): boolean {
    return this.charitiesById.has(id as InteractionId);
  }

  hasSupplier(id: string): boolean {
    return this.suppliersById.has(id as InteractionId);
  }

  hasTrialApproach(id: string): boolean {
    return this.trialApproachesById.has(id);
  }

  hasCityObject(id: string): boolean {
    return this.cityObjectsById.has(id as CityObjectId);
  }

  hasBuilding(id: string): boolean {
    return this.buildingsById.has(id as BuildingId);
  }

  hasInteraction(id: string): boolean {
    return this.charitiesById.has(id as InteractionId) || this.suppliersById.has(id as InteractionId);
  }

  listDistricts(): readonly DistrictDefinition[] {
    return [...this.districtsById.values()];
  }

  listNpcs(): readonly NpcDefinition[] {
    return [...this.npcsById.values()];
  }

  listItems(): readonly ItemDefinition[] {
    return [...this.itemsById.values()];
  }

  listSkills(): readonly SkillDefinition[] {
    return [...this.skillsById.values()];
  }

  listChannels(): readonly SalesChannelDefinition[] {
    return [...this.channelsById.values()];
  }

  listCharities(): readonly CharityDefinition[] {
    return [...this.charitiesById.values()];
  }

  listSuppliers(): readonly SupplierDefinition[] {
    return [...this.suppliersById.values()];
  }

  listTrialApproaches(): readonly TrialApproachDefinition[] {
    return [...this.trialApproachesById.values()];
  }

  listCityObjects(): readonly CityObjectDefinition[] {
    return [...this.cityObjectsById.values()];
  }

  listBuildings(): readonly BuildingDefinition[] {
    return [...this.buildingsById.values()];
  }

  listDialogueTrees(): readonly DialogueTreeDefinition[] {
    return [...this.dialogueTreesById.values()];
  }

  getMap(tilemapKey: string): TiledMapContract | undefined {
    return this.mapsByTilemapKey.get(tilemapKey);
  }

  /** Backed by the validated Tiled collision layer for the district. */
  isWalkable(districtId: DistrictId, x: number, y: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const district = this.districtsById.get(districtId);
    if (!district) return false;
    return this.isWalkableOnTilemap(
      district.tilemapKey,
      district.bounds.widthPx,
      district.bounds.heightPx,
      x,
      y,
    );
  }

  /** Backed by the validated Tiled collision layer for an interior map. */
  isWalkableInBuilding(buildingId: BuildingId, x: number, y: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const building = this.buildingsById.get(buildingId);
    if (!building) return false;
    return this.isWalkableOnTilemap(
      building.interiorTilemapKey,
      building.interiorBounds.widthPx,
      building.interiorBounds.heightPx,
      x,
      y,
    );
  }

  private isWalkableOnTilemap(
    tilemapKey: string,
    widthPx: number,
    heightPx: number,
    x: number,
    y: number,
  ): boolean {
    if (x < 0 || y < 0 || x >= widthPx || y >= heightPx) return false;
    const grid = this.collisionByTilemapKey.get(tilemapKey);
    if (!grid) return false;
    if (x >= grid.width * grid.tileWidth || y >= grid.height * grid.tileHeight) {
      return false;
    }
    const tileX = Math.floor(x / grid.tileWidth);
    const tileY = Math.floor(y / grid.tileHeight);
    if (tileX < 0 || tileY < 0 || tileX >= grid.width || tileY >= grid.height) {
      return false;
    }
    return grid.data[tileY * grid.width + tileX] === 0;
  }
}

function findCollisionData(map: TiledMapContract): number[] | undefined {
  const layers: readonly MapLayerContract[] | undefined = map.layers;
  if (!layers) return undefined;
  const collision = layers.find((layer) => layer.name === 'collision');
  return collision?.data;
}

export function createContentRegistry(dataset: ContentDataset): ContentRegistry {
  return new ContentRegistry(dataset);
}
