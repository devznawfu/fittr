# Design

## ID token verification

`app/core/google_oidc.py` holds the whole check, so it can be explained in one place:

1. `POST https://oauth2.googleapis.com/token` with the code, client ID, client secret and redirect URI (10 s timeout).
2. Read `id_token` from the response.
3. Look up the signing key by the token header's `kid` in Google's JWKS (`https://www.googleapis.com/oauth2/v3/certs`), using PyJWT's `PyJWKClient` (keys cached in-process).
4. `jwt.decode(..., algorithms=["RS256"], audience=GOOGLE_CLIENT_ID, issuer=[both Google issuers], options={"require": ["exp", "iat", "iss", "aud", "sub"]})`. This checks signature, `aud`, `iss` and `exp` in one call.
5. Reject if `email_verified` is not `true`.

PyJWT is already a dependency; RS256 needs `cryptography`. This is preferred over `google-auth` because each check is visible in our code, which matters for the defense.

## Error mapping

| Situation | Status | Code |
|---|---|---|
| Google not configured | 503 | `GOOGLE_NOT_CONFIGURED` |
| Bad or expired `state` | 403 | `CSRF_DETECTED` |
| No `code` | 400 | `MISSING_OAUTH_CODE` |
| Google rejects the code (4xx) | 400 | `OAUTH_EXCHANGE_FAILED` |
| Google 5xx / timeout / network error, JWKS unreachable | 502 | `OAUTH_UPSTREAM_ERROR` |
| ID token missing, bad signature, wrong `aud`/`iss`, expired | 401 | `INVALID_ID_TOKEN` |
| `email_verified` false | 403 | `EMAIL_NOT_VERIFIED` |
| Verified email already linked to a different Google account | 409 | `ACCOUNT_CONFLICT` |

## Removing `password_hash`

The column is dropped from the model. Existing SQLite/Postgres databases keep the (nullable) column, which SQLAlchemy ignores, so no migration is needed.

## Tests

Tests generate an RSA key pair, sign their own ID tokens, stub the token endpoint with `monkeypatch`, and point the JWKS lookup at the test public key. No network access.
