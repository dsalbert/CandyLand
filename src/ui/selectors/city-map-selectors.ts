import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { DistrictId } from '@core/types/ids';

export function formatTravelTime(minutes: number): string {
  return `${minutes} min`;
}

export interface CityMapDistrictView {
  id: DistrictId;
  name: string;
  isCurrent: boolean;
  visited: boolean;
  canTravel: boolean;
  travelTimeMinutes: number;
  travelTimeText: string;
}

export interface CityMapView {
  districts: CityMapDistrictView[];
  currentDistrictId: DistrictId;
  currentDistrictName: string;
  travelTimeMinutes: number;
  travelTimeText: string;
}

/**
 * City Map view-model: district order from content, current/visited flags,
 * travel availability, and formatted travel time. Excludes unrelated state
 * (money, heat, clock, position) so HUD/unrelated updates stay stable.
 */
export function selectInitialCityMapIndex(view: CityMapView): number {
  const firstTravelable = view.districts.findIndex(
    (district) => district.canTravel,
  );
  return firstTravelable >= 0 ? firstTravelable : 0;
}

export function canTravelFromCityMap(
  view: CityMapView,
  selectedIndex: number,
): boolean {
  return view.districts[selectedIndex]?.canTravel === true;
}

export function selectCityMapView(
  state: Pick<GameState, 'player' | 'districts'>,
  content: ContentRegistry,
): CityMapView {
  const travelTimeMinutes = content.balance.travelTimeCostMinutes;
  const travelTimeText = formatTravelTime(travelTimeMinutes);
  const currentDistrictId = state.player.districtId;
  const currentDistrictName = content.hasDistrict(currentDistrictId)
    ? content.getDistrict(currentDistrictId).name
    : String(currentDistrictId);
  const districts = content.listDistricts().map((district) => {
    const isCurrent = district.id === currentDistrictId;
    return {
      id: district.id,
      name: district.name,
      isCurrent,
      visited: state.districts[district.id]?.visited === true,
      canTravel: !isCurrent,
      travelTimeMinutes,
      travelTimeText,
    };
  });
  return {
    districts,
    currentDistrictId,
    currentDistrictName,
    travelTimeMinutes,
    travelTimeText,
  };
}
