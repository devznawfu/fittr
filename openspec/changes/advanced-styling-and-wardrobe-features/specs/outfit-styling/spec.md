# Spec Delta

## Purpose

Enables algorithmic outfit synthesis utilizing advanced color harmonies, weather-adaptive multi-tier garment layering, and time-decayed user preference feedback.

## ADDED Requirements

### Requirement: Advanced Color Harmonies
The system SHALL evaluate color pairings using split-complementary, triadic, and monochrome tonal contrast scoring in addition to basic complementary rules.

#### Scenario: Split-complementary outfit match
- **GIVEN** a wardrobe containing an olive top and a rust jacket
- **WHEN** an outfit is synthesized for mild weather
- **THEN** the system SHALL assign an elevated color harmony score exceeding 0.8 to the pairing.

#### Scenario: High-contrast neutral balancing
- **GIVEN** an outfit candidate with a vibrant terracotta top
- **WHEN** paired with charcoal trousers and white sneakers
- **THEN** the system SHALL score the ensemble higher than a combination with three competing non-neutral hues.

### Requirement: Weather-Adaptive Layering Hierarchy
The system SHALL assemble a layered combination including base layer, mid layer, and outerwear whenever ambient temperatures fall below 14 degrees Celsius.

#### Scenario: Cold weather multi-layer assembly
- **WHEN** the weather context specifies a temperature below 12 degrees Celsius
- **THEN** the generated outfit SHALL include both an upperwear base garment and a compatible outerwear garment.

#### Scenario: Warm weather lightweight selection
- **WHEN** the weather context specifies a temperature exceeding 26 degrees Celsius
- **THEN** the generated outfit SHALL omit heavy outerwear and select breathable lightweight garments.

### Requirement: Time-Decayed Feedback Adaptation
The system SHALL apply an exponential time-decay weighting to previous user accept, wear, and rejection signals so recent preferences dominate.

#### Scenario: Recent rejection dampens styling pair
- **GIVEN** a user rejected a specific top and bottom combination within the last 48 hours
- **WHEN** a new outfit is generated for the same occasion
- **THEN** the system SHALL penalize that specific pairing in the scoring ranking.

#### Scenario: Historical acceptance aging
- **GIVEN** a garment combination was accepted 60 days ago and unchosen since
- **WHEN** candidate scores are calculated
- **THEN** its positive reinforcement boost SHALL decay proportionally compared to a freshly accepted combination.

