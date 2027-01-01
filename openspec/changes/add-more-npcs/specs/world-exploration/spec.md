# Spec Delta

## MODIFIED Requirements

### Requirement: Render the starting district

The game SHALL render the active Tiled-based district with ground, collision geometry, a player spawn point, all configured district NPCs, suppliers, charities, city objects, and building entrances using relative asset paths from the production build.

#### Scenario: Enter the district

- **GIVEN** a new game starts in the first district
- **WHEN** the world scene finishes loading
- **THEN** the district map, player character, all configured Downtown NPCs (Mara and her three new counterparts), supplier marker, charity marker, city objects, and building entrances are visible at their configured positions

#### Scenario: Load assets from a nested deployment path

- **GIVEN** the production build is served under a nested path such as `/candyland/`
- **WHEN** the world scene loads the map and textures
- **THEN** all map/asset requests resolve relatively with no missing-file errors
