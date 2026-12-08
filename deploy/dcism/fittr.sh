#!/usr/bin/env bash
# fittr on the DCISM web server. Step-by-step guide: docs/DEPLOY.md
#
#   fittr.sh setup     first install (asks for the Google keys once), or rebuild
#   fittr.sh models    optional: the real AI models, CPU build (~2 GB download)
#   fittr.sh start | stop | restart | status | logs
#   fittr.sh update    pull the latest code, rebuild, restart
#   fittr.sh cron      keep fittr up: start after a reboot, check every 5 minutes
#   fittr.sh flask ... run a backend command, e.g. fittr.sh flask demo-seed --help
#   fittr.sh preflight [--email YOU@gmail.com]   before a demo: is everything ready?
#   fittr.sh ensure    (cron uses this) start whatever has stopped
#
# The code is this git checkout. Everything that must survive an update lives
# in ~/fittr-data: settings (fittr.env), the SQLite database, garment photos,
# model weights and logs.
#
# How a visit reaches fittr: https://fittr.dcism.org -> the school's Apache
# (HTTPS) -> port FITTR_WEB_PORT (Next.js) -> /api/* -> FITTR_API_PORT (Flask
# under gunicorn, this machine only).
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKEND="$APP_DIR/backend"
FRONTEND="$APP_DIR/frontend"
DATA_DIR="${FITTR_DATA_DIR:-$HOME/fittr-data}"
ENV_FILE="$DATA_DIR/fittr.env"
RUN_DIR="$DATA_DIR/run"
LOG_DIR="$DATA_DIR/logs"
VENV="$BACKEND/.venv"

say() { printf '%s\n' "$*"; }
die() { printf 'fittr: %s\n' "$*" >&2; exit 1; }

load_env() {
  [ -f "$ENV_FILE" ] || die "no settings yet: run '$0 setup' first"
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
  WEB_PORT="${FITTR_WEB_PORT:?FITTR_WEB_PORT missing in $ENV_FILE}"
  API_PORT="${FITTR_API_PORT:?FITTR_API_PORT missing in $ENV_FILE}"
  NODE_BIN="${FITTR_NODE_BIN:-$(command -v node || true)}"
  export INTERNAL_API_URL="http://127.0.0.1:$API_PORT"
  export NEXT_PUBLIC_API_URL=""
}

# One fittr.sh at a time (cron's "ensure" must not start a half-built app).
with_lock() {
  mkdir -p "$RUN_DIR"
  exec 9>"$RUN_DIR/lock"
  if ! flock -w "${1:-600}" 9; then die "another fittr.sh is still running"; fi
}

# PID of our own process listening on a port (ss shows only our processes).
pid_on_port() {
  ss -tlnpH "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2 || true
}
port_in_use() { ss -tlnH "sport = :$1" 2>/dev/null | grep -q .; }

http_code() { curl -s -o /dev/null -m 5 -w '%{http_code}' "$1" 2>/dev/null || true; }

rotate() {  # keep each log under ~10 MB
  local f="$1"
  if [ -f "$f" ] && [ "$(stat -c %s "$f")" -gt 10485760 ]; then mv -f "$f" "$f.1"; fi
}

# ---------------------------------------------------------------- setup

write_env() {
  local url="${FITTR_URL:-https://fittr.dcism.org}"
  local cid="${GOOGLE_CLIENT_ID:-}" csecret="${GOOGLE_CLIENT_SECRET:-}"
  if [ -z "$cid" ] && [ -t 0 ]; then
    say ""
    say "Google sign-in keys (Google Cloud Console > Google Auth Platform > Clients)."
    say "Nothing is shown while you paste the secret. Press Enter to skip; you can"
    say "fill them in later in $ENV_FILE."
    read -r -p "  Client ID:     " cid
    read -r -s -p "  Client secret: " csecret; say ""
  fi
  local secret jwt
  secret="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
  jwt="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
  ( umask 077; cat > "$ENV_FILE" ) <<EOF
# fittr settings on this server. Private (chmod 600); never commit or share.
# After changing anything here: fittr.sh restart (ports: fittr.sh setup again).

# Address and ports. FITTR_WEB_PORT is the port the DCISM panel shows for the
# subdomain; FITTR_API_PORT is private, away from the panel's 203xx range.
FITTR_URL='$url'
FITTR_WEB_PORT='${FITTR_WEB_PORT:-20357}'
FITTR_API_PORT='${FITTR_API_PORT:-38457}'
FITTR_NODE_BIN='$(command -v node || true)'

FLASK_ENV='production'
SECRET_KEY='$secret'
JWT_SECRET_KEY='$jwt'

# Google sign-in. Allowed redirect URI in the Google console: \$FITTR_URL/auth/callback
GOOGLE_CLIENT_ID='$cid'
GOOGLE_CLIENT_SECRET='$csecret'
GOOGLE_REDIRECT_URI='$url/auth/callback'
FRONTEND_URL='$url'
ALLOWED_ORIGINS='$url'

# The no-Docker mode (CLAUDE.md section 4): SQLite, photos on disk behind
# signed links, background jobs in the API process.
DATABASE_URL='sqlite:///$DATA_DIR/fittr.db'
S3_STORAGE_MODE='local'
LOCAL_UPLOAD_DIR='$DATA_DIR/uploads'
USE_CELERY='false'
CACHE_BACKEND='memory'

# Apache appends the visitor's address; Next.js passes it on unchanged.
TRUSTED_PROXY_HOPS='1'

# AI models: auto = SAM2 + OpenFashionCLIP if installed (fittr.sh models), else
# the labelled stand-in.
CV_BACKEND='auto'
CV_DEVICE='cpu'
CV_MODEL_DIR='$DATA_DIR/cv_weights'
EOF
  chmod 600 "$ENV_FILE"
  say "Settings written to $ENV_FILE"
}

make_venv() {
  if [ -x "$VENV/bin/python" ]; then return; fi
  say "Creating the Python environment..."
  if ! python3 -m venv "$VENV" >/dev/null 2>&1; then
    # Debian without python3-venv: make it without pip, then bootstrap pip.
    rm -rf "$VENV"
    python3 -m venv --without-pip "$VENV"
    curl -fsSL https://bootstrap.pypa.io/get-pip.py -o "$RUN_DIR/get-pip.py"
    "$VENV/bin/python" "$RUN_DIR/get-pip.py" -q
    rm -f "$RUN_DIR/get-pip.py"
  fi
}

cmd_setup() {
  command -v python3 >/dev/null || die "python3 not found"
  command -v node >/dev/null || die "node not found"
  mkdir -p "$DATA_DIR" "$RUN_DIR" "$LOG_DIR" "$DATA_DIR/uploads"
  chmod 700 "$DATA_DIR"
  [ -f "$ENV_FILE" ] || write_env
  load_env
  with_lock

  make_venv
  say "Installing the Python packages (a few minutes the first time)..."
  "$VENV/bin/python" -m pip install -q --upgrade pip
  "$VENV/bin/python" -m pip install -q -r "$BACKEND/requirements.txt"

  say "Installing the Node packages..."
  (cd "$FRONTEND" && npm_config_update_notifier=false npm ci --no-audit --no-fund --no-progress --loglevel=error)
  say "Building the frontend (1-3 minutes)..."
  (cd "$FRONTEND" && NODE_ENV=production "$NODE_BIN" node_modules/next/dist/bin/next build >"$LOG_DIR/build.log" 2>&1) \
    || { tail -n 30 "$LOG_DIR/build.log"; die "frontend build failed (full log: $LOG_DIR/build.log)"; }

  say "Setup done. Next: $0 start"
  if [ -z "${GOOGLE_CLIENT_ID:-}" ]; then
    say "Note: no Google keys yet. Sign-in stays off until you add them to $ENV_FILE and restart."
  fi
}

cmd_models() {
  load_env
  [ -x "$VENV/bin/python" ] || die "run '$0 setup' first"
  say "Installing torch (CPU build) and the model libraries..."
  "$VENV/bin/python" -m pip install -q torch==2.14.1 torchvision==0.29.1 --index-url https://download.pytorch.org/whl/cpu
  "$VENV/bin/python" -m pip install -q -r "$BACKEND/requirements-cv.txt"
  say "Downloading SAM2 + OpenFashionCLIP weights (~2 GB) into $CV_MODEL_DIR..."
  (cd "$BACKEND" && "$VENV/bin/flask" --app run cv-download)
  (cd "$BACKEND" && "$VENV/bin/flask" --app run cv-status --load)
  say "Models installed. Run '$0 restart' to use them."
}

# ---------------------------------------------------------------- run

# start_api / start_web return 0 = started, 10 = already running, other = failed.
start_api() {
  [ -n "$(pid_on_port "$API_PORT")" ] && return 10
  if port_in_use "$API_PORT"; then
    say "port $API_PORT is taken by another account: set another FITTR_API_PORT in $ENV_FILE, then '$0 setup'" >&2
    return 2
  fi
  rotate "$LOG_DIR/api.log"
  # No fittr process holds the port, so an old pid file is stale (gunicorn
  # would refuse to start if that pid was reused). 9>&-: the app must not
  # inherit this script's lock, or every later fittr.sh would wait on it.
  rm -f "$RUN_DIR/api.pid"
  (cd "$BACKEND" && "$VENV/bin/gunicorn" --bind "127.0.0.1:$API_PORT" --workers 1 --threads 8 \
      --timeout 120 --graceful-timeout 10 --daemon --pid "$RUN_DIR/api.pid" \
      --error-logfile "$LOG_DIR/api.log" --capture-output run:app 9>&-) || return 2
}

start_web() {
  [ -n "$(pid_on_port "$WEB_PORT")" ] && return 10
  if port_in_use "$WEB_PORT"; then
    say "port $WEB_PORT is taken by another account: check the port in the DCISM panel" >&2
    return 2
  fi
  if [ ! -d "$FRONTEND/.next" ]; then say "frontend not built: run '$0 setup'" >&2; return 2; fi
  rotate "$LOG_DIR/web.log"
  cd "$FRONTEND" || return 2
  NODE_ENV=production nohup "$NODE_BIN" node_modules/next/dist/bin/next start \
      -H 127.0.0.1 -p "$WEB_PORT" >>"$LOG_DIR/web.log" 2>&1 </dev/null 9>&- &
  echo $! >"$RUN_DIR/web.pid"
  cd "$APP_DIR"
}

# Runs start_<name> and reports the result: start_one api
start_one() {
  local rc=0
  "start_$1" || rc=$?
  case "$rc" in
    0)  say "  $1: starting" ;;
    10) say "  $1: already running" ;;
    *)  say "  $1: failed to start (see '$0 logs')"; return 1 ;;
  esac
}

wait_up() {  # $1 name, $2 url
  local i code
  for i in $(seq 1 60); do
    code="$(http_code "$2")"
    if [ "$code" = "200" ]; then say "  $1: up"; return 0; fi
    sleep 1
  done
  say "  $1: not answering after 60 s (see '$0 logs')"
  return 1
}

pids_on_port() {
  ss -tlnpH "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u || true
}

# Everything that belongs to a service: the pid file's process, our processes
# on the port, their parent (gunicorn's master, if the pid file is gone) and
# children (its worker). Stopping only a worker makes the master start a new one.
service_pids() {  # $1 port, $2 pid file
  local p pp
  {
    p="$(cat "$2" 2>/dev/null || true)"
    [ -n "$p" ] && kill -0 "$p" 2>/dev/null && echo "$p"
    for p in $(pids_on_port "$1"); do
      echo "$p"
      pp="$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' ')"
      if [ -n "$pp" ] && [ "$pp" != 1 ] && ps -o args= -p "$pp" 2>/dev/null | grep -q gunicorn; then echo "$pp"; fi
    done
    true  # set -o pipefail: a lookup that finds nothing is not a failure
  } | sort -u | while read -r p; do echo "$p"; pgrep -P "$p" 2>/dev/null || true; done | sort -u
}

alive() { local p; for p in "$@"; do kill -0 "$p" 2>/dev/null && return 0; done; return 1; }

# Wait until the processes are really gone (not just the port free), so a
# restart never holds two copies of the models in memory.
stop_port() {  # $1 name, $2 port, $3 pid file
  local i pids
  pids="$(service_pids "$2" "$3")"
  if [ -z "$pids" ]; then rm -f "$3"; return 0; fi
  # shellcheck disable=SC2086
  kill $pids 2>/dev/null || true
  for i in $(seq 1 30); do
    alive $pids || break
    sleep 0.5
  done
  # shellcheck disable=SC2086
  alive $pids && kill -9 $pids 2>/dev/null || true
  rm -f "$3"
  say "  $1: stopped"
}

cmd_start() {
  load_env; with_lock 30
  say "Starting fittr..."
  start_one api || true
  start_one web || true
  wait_up api "http://127.0.0.1:$API_PORT/api/health" || true
  wait_up web "http://127.0.0.1:$WEB_PORT/" || true
  say "Live at $FITTR_URL"
}

cmd_stop() {
  load_env; with_lock 30
  stop_port web "$WEB_PORT" "$RUN_DIR/web.pid"
  stop_port api "$API_PORT" "$RUN_DIR/api.pid"
}

cmd_ensure() {
  load_env
  exec 9>"$RUN_DIR/lock"
  flock -n 9 || exit 0   # setup/update/start in progress: leave it alone
  local name out
  for name in api web; do
    out="$(start_one "$name" 2>&1)" || true
    case "$out" in *"already running"*) ;; *) say "$(date '+%F %T') $name was down: $out" >>"$LOG_DIR/ensure.log" ;; esac
  done
}

cmd_status() {
  load_env
  local api web pub
  api="$(http_code "http://127.0.0.1:$API_PORT/api/health")"
  web="$(http_code "http://127.0.0.1:$WEB_PORT/")"
  pub="$(http_code "$FITTR_URL/api/health")"
  say "api  (127.0.0.1:$API_PORT)  pid $(pid_on_port "$API_PORT")  health $api"
  say "web  (127.0.0.1:$WEB_PORT)  pid $(pid_on_port "$WEB_PORT")  page $web"
  say "site ($FITTR_URL)  health $pub"
  if [ "$api" = "200" ]; then
    curl -s -m 5 "http://127.0.0.1:$API_PORT/api/health" | "$VENV/bin/python" -c \
      'import json,sys; d=json.load(sys.stdin); cv=d.get("cv") or {}; print("models:", cv.get("active"), "-", cv.get("reason") or "")' 2>/dev/null || true
  fi
  crontab -l 2>/dev/null | grep -q "fittr.sh ensure" && say "kept alive by cron: yes" || say "kept alive by cron: no (run '$0 cron')"
}

cmd_logs() {
  local f
  for f in api web ensure; do
    [ -f "$LOG_DIR/$f.log" ] || continue
    say "===== $f.log (last ${1:-30} lines)"
    tail -n "${1:-30}" "$LOG_DIR/$f.log"
  done
}

cmd_update() {
  say "Pulling the latest code..."
  git -C "$APP_DIR" pull --ff-only
  # Continue in the freshly pulled script, so its fixes apply right away.
  exec "$APP_DIR/deploy/dcism/fittr.sh" rebuild
}

cmd_rebuild() {
  cmd_stop
  cmd_setup
  cmd_start
}

cmd_cron() {
  local me="$APP_DIR/deploy/dcism/fittr.sh"
  local lines="@reboot $me ensure >>$LOG_DIR/cron.log 2>&1
*/5 * * * * $me ensure >>$LOG_DIR/cron.log 2>&1"
  { crontab -l 2>/dev/null | grep -v "fittr.sh ensure" || true; printf '%s\n' "$lines"; } | crontab -
  say "Cron set: fittr starts after a reboot and is checked every 5 minutes."
  crontab -l | grep "fittr.sh"
}

cmd_flask() {
  load_env
  cd "$BACKEND" && exec "$VENV/bin/flask" --app run "$@"
}

cmd_preflight() {
  # The site from outside first, then every service the API depends on
  # (docs/DEMO.md, "30 minutes before").
  cmd_status
  say ""
  load_env
  cd "$BACKEND" && "$VENV/bin/flask" --app run preflight "$@"
}

case "${1:-}" in
  setup)   cmd_setup ;;
  models)  cmd_models ;;
  start)   cmd_start ;;
  stop)    cmd_stop ;;
  restart) cmd_stop; cmd_start ;;
  status)  cmd_status ;;
  logs)    cmd_logs "${2:-30}" ;;
  update)  cmd_update ;;
  rebuild) cmd_rebuild ;;
  cron)    cmd_cron ;;
  ensure)  cmd_ensure ;;
  flask)   shift; cmd_flask "$@" ;;
  preflight) shift; cmd_preflight "$@" ;;
  *) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
