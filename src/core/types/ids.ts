export type Brand<TValue, TBrand extends string> = TValue & { readonly __brand: TBrand };

export type ItemId = Brand<string, 'ItemId'>;
export type SkillId = Brand<string, 'SkillId'>;
export type DistrictId = Brand<string, 'DistrictId'>;
export type NpcId = Brand<string, 'NpcId'>;
export type ChannelId = Brand<string, 'ChannelId'>;
export type InteractionId = Brand<string, 'InteractionId'>;
export type DialogueNodeId = Brand<string, 'DialogueNodeId'>;
export type DialogueTreeId = Brand<string, 'DialogueTreeId'>;
export type CityObjectId = Brand<string, 'CityObjectId'>;
export type BuildingId = Brand<string, 'BuildingId'>;

export type SupplierId = InteractionId;
export type CharityId = InteractionId;

export const itemId = (value: string): ItemId => value as ItemId;
export const skillId = (value: string): SkillId => value as SkillId;
export const districtId = (value: string): DistrictId => value as DistrictId;
export const npcId = (value: string): NpcId => value as NpcId;
export const channelId = (value: string): ChannelId => value as ChannelId;
export const interactionId = (value: string): InteractionId => value as InteractionId;
export const dialogueNodeId = (value: string): DialogueNodeId => value as DialogueNodeId;
export const dialogueTreeId = (value: string): DialogueTreeId => value as DialogueTreeId;
export const cityObjectId = (value: string): CityObjectId => value as CityObjectId;
export const buildingId = (value: string): BuildingId => value as BuildingId;
