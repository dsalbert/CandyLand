# Spec Delta

## MODIFIED Requirements

### Requirement: Resolve an encounter with a bribe

`OFFER_BRIBE` SHALL be valid only during `policeEncounter` and when money is at least the bribe cost; it consumes exactly one RNG draw and advances configured time. Success MUST deduct the cost, reduce heat by `heatReduction` so post-bribe heat is below 100, clear the encounter, return to `playing`, and emit `BribeAccepted`. Failure MUST NOT deduct a fee and MUST book `jailed` with jail terms, confiscation, and heat reset, emitting `BribeRejected`, `PlayerArrested`, and booking events.

#### Scenario: Successful bribe

- **GIVEN** a police encounter is active, money is 30, bribe cost is 25, heat is 100, heat reduction is 60, and the deterministic outcome is success
- **WHEN** the player offers the bribe
- **THEN** money becomes 5, heat becomes 40, the encounter clears, status becomes `playing`, and time advances

#### Scenario: Failed bribe keeps money

- **GIVEN** a police encounter is active, money is 30, jail money confiscation is `0%`, and the deterministic bribe outcome is failure
- **WHEN** the player offers the bribe
- **THEN** no bribe fee is deducted so money remains 30, status becomes `jailed` with booking terms, and `BribeRejected`, `PlayerArrested`, and `JailBooked` are emitted

#### Scenario: Unaffordable bribe is unavailable

- **GIVEN** a police encounter is active and money is less than the bribe cost
- **WHEN** the player attempts to offer the bribe
- **THEN** the command is rejected without consuming RNG or changing state, and `ACCEPT_ARREST` remains available

#### Scenario: Successful bribe leaves heat below threshold

- **GIVEN** a police encounter is active at heat 100 with a valid bribe configuration
- **WHEN** a bribe succeeds
- **THEN** resulting heat is at most 99

### Requirement: Accept arrest explicitly

`ACCEPT_ARREST` SHALL always be valid during `policeEncounter` and MUST book the non-terminal `jailed` state with deterministic bail/sentence terms, money and candy confiscation, and booking heat reset, emitting `PlayerArrested` and `JailBooked` plus booking events. It MUST consume no RNG draw, no bribe fee, and no clock advance.

#### Scenario: Surrender during an encounter

- **GIVEN** a police encounter is active and the player has enough money for a bribe
- **WHEN** the player chooses `ACCEPT_ARREST`
- **THEN** status becomes `jailed`, booking terms/confiscation/heat reset apply, RNG and clock remain unchanged, and `PlayerArrested` plus `JailBooked` are emitted

## REMOVED Requirements

- `### Requirement: Arrested state is terminal for the run`
- `### Requirement: Display arrest screen`
