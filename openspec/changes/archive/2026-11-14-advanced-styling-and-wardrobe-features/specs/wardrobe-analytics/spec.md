# Spec Delta

## Purpose

Calculates and surfaces wardrobe utilization metrics, item wear frequencies, dormant garment discovery, and palette distribution analytics to optimize clothing usage.

## ADDED Requirements

### Requirement: Closet Utilization Rate
The system SHALL compute the percentage of wardrobe items worn within a selectable rolling time window of 30, 90, or 365 days.

#### Scenario: Computing 30-day utilization
- **GIVEN** a user wardrobe of 20 garments where 10 have logged wear events in the last 30 days
- **WHEN** the analytics summary is requested for a 30-day window
- **THEN** the system SHALL report a closet utilization rate of 50 percent.

### Requirement: Garment Wear Frequency Ranking
The system SHALL maintain wear counts for each garment and return lists of most-worn and least-worn items.

#### Scenario: Listing top worn pieces
- **WHEN** user requests wardrobe wear statistics
- **THEN** the system SHALL return the garments ordered by wear count alongside the date of last wear.

### Requirement: Dormant Garment Discovery
The system SHALL identify garments with zero logged wear events over the preceding 60 days and recommend them for rotation in upcoming outfit generations.

#### Scenario: Flagging dormant garments
- **GIVEN** a garment has not been included in an accepted or worn outfit for over 60 days
- **WHEN** the dormant discovery query is executed
- **THEN** the system SHALL list the garment as underutilized with a styling prompt.

### Requirement: Color and Category Distribution
The system SHALL calculate the distribution of garments across categories and primary color families.

#### Scenario: Visualizing closet palette
- **WHEN** the user views closet analytics
- **THEN** the system SHALL return counts and proportions grouped by category and color family.

