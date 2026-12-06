# weather

## ADDED Requirements

### Requirement: Weather is never invented
The API SHALL NOT return default or made-up weather. Without a location it SHALL respond `400 LOCATION_REQUIRED`; when the provider fails it SHALL return the last-known value with `is_stale: true`, otherwise `502 WEATHER_UNAVAILABLE`.

#### Scenario: Location denied and no saved city
- **WHEN** `GET /api/weather` is called with no coordinates by a user with no saved city
- **THEN** the API responds `400 LOCATION_REQUIRED`

#### Scenario: Provider down, earlier reading cached
- **WHEN** Open-Meteo times out and a reading for those coordinates exists from the last 24 h
- **THEN** the API returns it with `is_stale: true`

### Requirement: One WeatherContext end to end
`/api/weather`, `/api/outfits/generate` and the engine SHALL use the same WeatherContext fields; the engine SHALL decide rain from `is_raining`.

#### Scenario: Drizzle reaches the engine
- **WHEN** Open-Meteo reports weather code 53 with 0 mm precipitation
- **THEN** `condition` is "Drizzle" and `is_raining` is true in both the weather response and the generated outfit's `weather_context`

### Requirement: The client cannot supply weather to the generator
#### Scenario: Fake weather in the request body
- **WHEN** the client posts `{"weather": {"temperature": 40}}` to `/api/outfits/generate`
- **THEN** the server ignores it and uses the weather it fetched itself

### Requirement: Responses are cached per rounded coordinate
#### Scenario: Two nearby requests
- **WHEN** two requests within 10 minutes round to the same 2-decimal coordinates
- **THEN** Open-Meteo is called once
