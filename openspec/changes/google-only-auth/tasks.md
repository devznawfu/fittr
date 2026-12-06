# Tasks

## 1. Backend

- [ ] 1.1 Test fixtures create users directly instead of calling `/api/auth/register`
- [ ] 1.2 Remove register / login / forgot-password / reset-password, password hashing, `password_hash`, `bcrypt`
- [ ] 1.3 Verify the Google ID token (signature, aud, iss, exp, email_verified); drop the userinfo call
- [ ] 1.4 Section 7.1 mapping in the user upsert; `ACCOUNT_CONFLICT` on a linked email
- [ ] 1.5 Remove the mock bypass; `503 GOOGLE_NOT_CONFIGURED` when credentials are missing
- [ ] 1.6 HMAC-SHA256 OAuth state
- [ ] 1.7 Production refuses to start without secrets; docker-compose reads secrets and Google credentials from `.env`

## 2. Frontend

- [ ] 2.1 Google-only sign-in page; remove register / forgot / demo / email-login entry points
- [ ] 2.2 Remove dead `authApi` calls and the mock params; readable callback errors
- [ ] 2.3 `/account` shows the Google connection without a password fallback

## 3. Verification and docs

- [ ] 3.1 `pytest` green; `npm run build` green
- [ ] 3.2 Update COLLABORATORS.md status, README, `.env.example`
