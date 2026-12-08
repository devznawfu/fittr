# Proposal

## Why

The team locked sign-in to **Google only** (CLAUDE.md section 3, item 1), but the scaffold still ships email/password auth and a dev "mock Google" shortcut. Together they cause four of the known problems in COLLABORATORS.md section 7:

- #1 email/password endpoints exist, against the spec
- #2 the mock shortcut lets anyone sign in as any email (account takeover)
- #3 forgot-password returns the reset token in the response
- #4 reset-password crashes (`secrets.time` does not exist)
- #5 Google's ID token is never verified; the userinfo endpoint is trusted instead
- #12 hard-coded fallback secrets in config and docker-compose

External API #1 (Google Identity) is one of the four things we defend, so it has to work the way CLAUDE.md sections 2.2, 6 and 7.1 describe.

## What Changes

- **Verify the ID token** returned by Google's token endpoint: RS256 signature against Google's published JWKS, `aud == GOOGLE_CLIENT_ID`, `iss` in {`accounts.google.com`, `https://accounts.google.com`}, `exp` in the future, and `email_verified == true`. The userinfo call is removed.
- **Apply the section 7.1 data mapping** when upserting the user: match on `sub` first, then link by verified email; lowercase the email; default the name to the email's local part; copy `picture` only if the user has no avatar.
- **Remove** `/api/auth/register`, `/login`, `/forgot-password`, `/reset-password`, their schemas, password hashing, `users.password_hash` and the `bcrypt` dependency.
- **Remove the mock bypass.** With no Google credentials configured, `/api/auth/google` returns `503 GOOGLE_NOT_CONFIGURED` instead of faking a sign-in.
- **HMAC-sign the OAuth `state`** with `hmac` + SHA-256 (was a plain hash of `raw:secret`).
- **Secrets:** in production (`FLASK_ENV=production`) the app refuses to start without `SECRET_KEY` and `JWT_SECRET_KEY`. Local dev keeps a clearly labelled dev-only fallback. docker-compose reads secrets and Google credentials from the root `.env`.
- **Frontend:** the login page becomes a single "Sign in with Google" button. Register, forgot-password, "Email Login" and the demo-student shortcut are removed.

## Out of scope

- Server-side refresh-token revocation (a denylist or token version). Logout still clears the cookie only. Tracked as a follow-up.
- The Thrift Zine restyle of the sign-in screen (Phase 4c).

## Impact

- **Backend:** `app/api/auth.py`, `app/core/security.py`, `app/config.py`, `app/schemas/auth.py`, `app/models/user.py`, `requirements.txt` (adds `cryptography` for RS256, drops `bcrypt`), tests.
- **Frontend:** `pages/login.js`, `pages/auth/callback.js`, `pages/index.js`, `pages/account.js`, `components/Layout.js`, `lib/api.js`, `store/authContext.js`.
- **API contract:** four endpoints removed (frontend updated in the same PR). `GET /api/auth/google` no longer returns `mode: "dev_mock"`. `GET /api/users/me` no longer returns `has_password`.
- **Local dev:** signing in now needs a Google OAuth client ID and secret in `backend/.env` (free; steps in `.env.example`).
