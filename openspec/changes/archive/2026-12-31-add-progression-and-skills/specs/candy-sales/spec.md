# Spec Delta

## MODIFIED Requirements

### Requirement: Complete a successful sale

A valid sale SHALL resolve all-or-nothing with exactly one seeded RNG draw and MUST increment `npc.interactions` by 1 on every valid attempt. On success it MUST remove candy, add integer proceeds, add clamped risk to heat (possibly triggering police), raise `npc.relationship` by 1 (max 100), update sale/channel statistics, set `flags.firstSaleCompleted`, award `xpPerSuccessfulSale` XP with level-ups (see progression-and-skills), advance time, and emit `SaleCompleted` plus progression events.

#### Scenario: Successful one-candy sale

- **GIVEN** default content, heat 0, one candy owned, seed `candyland`, and an NPC with `interactions` 0 and `relationship` 0
- **WHEN** the player sells one candy
- **THEN** inventory decreases by 1, money increases by 7, heat increases by 2, time advances by 10 minutes, `npc.interactions` becomes 1, `npc.relationship` becomes 1, `stats.salesCompleted` becomes 1, `stats.totalEarned` increases by 7, the street channel's `salesCompleted` becomes 1, `flags.firstSaleCompleted` becomes true, `player.xp` increases by 20, and `SaleCompleted` plus `XpGained` are emitted

#### Scenario: Bulk sale uses one draw

- **GIVEN** default content, heat 0, ten candies owned, and a seed whose first roll succeeds
- **WHEN** the player sells all ten candies
- **THEN** inventory decreases by 10, money increases by 70, heat increases by 11, exactly one RNG draw is consumed, XP increases once by the flat per-sale award, and time advances by 10 minutes

#### Scenario: Successful sale triggers a level-up

- **GIVEN** a character at level `1` with `90` XP and default `xpPerLevel` `100`
- **WHEN** a successful sale awards `20` XP
- **THEN** the character reaches level `2` with `10` XP, gains one skill point, and `LevelUp` is emitted

#### Scenario: Rejected sale awards no XP

- **GIVEN** a character with a known XP and level and a sale that resolves as rejected
- **WHEN** the sale resolves
- **THEN** XP and level remain unchanged and no `XpGained` or `LevelUp` event is emitted
