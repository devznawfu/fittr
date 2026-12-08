# Deploying fittr to fittr.dcism.org

fittr runs on the DCISM web server from your own account, with no admin rights
and no Docker. One script does everything: `deploy/dcism/fittr.sh`.

```
https://fittr.dcism.org --> school Apache (HTTPS) --> port 20357: Next.js
                                                        |  /api/*
                                                        v
                                         127.0.0.1:38457: Flask API (gunicorn)
                                         ~/fittr-data: settings, SQLite, photos, logs
```

It runs fittr's no-Docker mode (CLAUDE.md section 4): SQLite, photos on disk
behind signed links, background jobs inside the API. Same API as the Docker
stack. Your data lives in `~/fittr-data`, so updating the code never touches it.

## Before you start (once)

1. **DCISM panel → Subdomains → fittr:** hosting = Custom app, port **20357**,
   **Force TLS on**.
2. **Google Cloud Console → Google Auth Platform:**
   - Clients → your web client → Authorized redirect URIs → add
     `https://fittr.dcism.org/auth/callback`
   - Audience → **Publish app** (so anyone can sign in), or add each person
     under Test users.

## Install (about 5 minutes)

Log in: `ssh -p 22072 s22102131@ver.dcism.org`, then:

```bash
git clone -b main https://github.com/devznawfu/fittr.git ~/fittr
~/fittr/deploy/dcism/fittr.sh setup     # asks for the Google client ID and secret
~/fittr/deploy/dcism/fittr.sh start
~/fittr/deploy/dcism/fittr.sh cron      # restarts fittr after a reboot or crash
```

Open https://fittr.dcism.org and sign in.

`setup` writes `~/fittr-data/fittr.env` (private, with generated secrets). To
change a setting later, edit it with `nano ~/fittr-data/fittr.env`, then
`fittr.sh restart`.

## The AI models (optional, about 10 minutes)

Without them, uploads are tagged by the labelled stand-in (and get the review
dot). With them, SAM2 + OpenFashionCLIP tag each garment in about 2 s on CPU.

```bash
~/fittr/deploy/dcism/fittr.sh models    # ~2 GB download
~/fittr/deploy/dcism/fittr.sh restart
```

They use about 2 GB of the server's shared memory. If the server is short on
memory, skip this step.

## Demo account

1. Sign in once on the site with the Google account you'll demo with.
2. From your laptop (PowerShell, in the repo folder), copy the demo photos up:
   `scp -P 22072 -r backend/demo_photos s22102131@ver.dcism.org:fittr-data/`
3. On the server:
   ```bash
   ~/fittr/deploy/dcism/fittr.sh flask demo-seed --email YOU@gmail.com --photos ~/fittr-data/demo_photos --city "Cebu City"
   ```

## Day to day

| Command | Does |
|---|---|
| `fittr.sh status` | Is it up? Health of the API, the site and the models |
| `fittr.sh preflight --email YOU@gmail.com` | Before a demo: every service, the demo account and a dry run of today's outfit (PASS / WARN / FAIL) |
| `fittr.sh logs` | Last lines of the API, web and restart logs |
| `fittr.sh restart` | Restart both parts (after changing settings) |
| `fittr.sh update` | Pull the latest code from GitHub, rebuild, restart |
| `fittr.sh stop` | Take the site down |

(`fittr.sh` = `~/fittr/deploy/dcism/fittr.sh`.)

## If something is wrong

| You see | Do |
|---|---|
| Site shows "Service Unavailable" | `fittr.sh status`, then `fittr.sh logs`. `fittr.sh start` if it's down |
| Google says `redirect_uri_mismatch` | The redirect URI in the Google console must be exactly `https://fittr.dcism.org/auth/callback` |
| Google says "Access blocked" | Publish the app, or add that email as a test user |
| `port ... is taken by another account` | Pick another `FITTR_API_PORT` in `fittr.env` (not 203xx), then `fittr.sh setup` and `fittr.sh restart` |
| `frontend build failed` | Read `~/fittr-data/logs/build.log` |
| Sign-in says it can't verify | `fittr.sh logs`: the `AUDIT_EVENT` line has the reason |

## Moving to Postgres later

If the admin installs pgvector in `s22102131_fittr`, set
`DATABASE_URL='postgresql://s22102131_fittr:PASSWORD@localhost:5432/s22102131_fittr'`
in `fittr.env`, `fittr.sh restart`, sign in again and re-run `demo-seed`.
