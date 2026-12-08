# google-auth

## ADDED Requirements

### Requirement: Google is the only sign-in method
The API SHALL NOT expose password registration, password login, forgot-password or reset-password endpoints.

#### Scenario: Removed endpoint
- **WHEN** a client calls `POST /api/auth/login`
- **THEN** the API responds `404`

### Requirement: The ID token is verified before any user is created or signed in
The API SHALL verify the ID token's RS256 signature against Google's keys, and that `aud` equals the configured client ID, `iss` is a Google issuer, `exp` is in the future, and `email_verified` is true.

#### Scenario: Valid token
- **WHEN** Google returns a valid ID token for a verified email
- **THEN** the API upserts the user and returns `200` with `access_token` and `user`, and sets the refresh cookie

#### Scenario: Wrong audience
- **WHEN** the ID token's `aud` is another app's client ID
- **THEN** the API responds `401 INVALID_ID_TOKEN` and creates no user

#### Scenario: Unverified email
- **WHEN** `email_verified` is false
- **THEN** the API responds `403 EMAIL_NOT_VERIFIED` and creates no user

### Requirement: No sign-in without Google credentials
When `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` is missing, the API SHALL refuse to start a sign-in instead of simulating one.

#### Scenario: Not configured
- **WHEN** `GET /api/auth/google` is called with no client ID configured
- **THEN** the API responds `503 GOOGLE_NOT_CONFIGURED`

### Requirement: Claims map to users per CLAUDE.md section 7.1
#### Scenario: User-edited avatar wins
- **WHEN** an existing user with an avatar signs in and Google sends a different `picture`
- **THEN** the stored `avatar_url` is unchanged
