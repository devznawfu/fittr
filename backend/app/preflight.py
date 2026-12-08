"""`flask preflight`: is this fittr ready for a demo? (Phase 7)

Runs every check from docs/DEMO.md's "30 minutes before" list against the
real services this server is configured for, and prints one line per check:

    PASS  the check works
    WARN  the demo still works, but say so or fix it if there's time
    FAIL  something the demo needs is broken

Exit code 1 when anything fails. It only reads, except one probe file in
storage that it removes again; it never creates an outfit.
"""
import shutil
import time
import uuid
from dataclasses import dataclass
from typing import Callable, List, Optional

import requests
from flask import current_app

PASS, WARN, FAIL = "PASS", "WARN", "FAIL"


@dataclass
class Check:
    status: str
    name: str
    detail: str


def _run(name: str, fn: Callable[[], Check]) -> Check:
    try:
        return fn()
    except Exception as exc:  # a check that crashes is a failed check, never a crash
        return Check(FAIL, name, f"{type(exc).__name__}: {exc}")


def check_config() -> Check:
    cfg = current_app.config
    if not cfg.get("GOOGLE_CLIENT_ID") or not cfg.get("GOOGLE_CLIENT_SECRET"):
        return Check(FAIL, "Settings", "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing: nobody can sign in")
    return Check(PASS, "Settings", f"Google client set; sign-in returns to {cfg.get('GOOGLE_REDIRECT_URI')}")


def check_database() -> Check:
    from app.models.item import Item
    from app.models.user import User
    return Check(PASS, "Database", f"connected ({User.query.count()} accounts, {Item.query.count()} garments)")


def check_storage() -> Check:
    from app.services.s3_service import storage_service
    key = f"preflight/{uuid.uuid4()}.txt"
    started = time.monotonic()
    storage_service.upload_file(b"fittr preflight", key, content_type="text/plain")
    try:
        if storage_service.get_file_bytes(key) != b"fittr preflight":
            return Check(FAIL, "Storage", f"wrote {key} but couldn't read it back")
        url = storage_service.generate_signed_url(key)
        expires = int(url.split("expires=")[1].split("&")[0])
        sig = url.split("sig=")[1]
        if not storage_service.verify_signed_url(key, expires, sig):
            return Check(FAIL, "Storage", "signed photo links don't verify (SECRET_KEY changed between processes?)")
    finally:
        storage_service.delete_file(key)
    ms = (time.monotonic() - started) * 1000
    where = current_app.config.get("S3_STORAGE_MODE", "local")
    detail = f"{where}: write, read, sign and delete in {ms:.0f} ms"
    if where == "local":
        free_gb = shutil.disk_usage(storage_service.local_dir).free / 1e9
        detail += f"; {free_gb:.1f} GB free"
        if free_gb < 1:
            return Check(WARN, "Storage", detail + " (under 1 GB: uploads may fail soon)")
    return Check(PASS, "Storage", detail)


def check_queue() -> Check:
    if not current_app.config.get("USE_CELERY"):
        return Check(PASS, "Queue", "no Celery here: uploads run in the API's own thread pool")
    import redis
    from app.tasks.celery_app import celery_app
    try:
        redis.Redis.from_url(current_app.config["CELERY_BROKER_URL"], socket_timeout=2,
                             socket_connect_timeout=2).ping()
    except Exception as exc:
        return Check(WARN, "Queue", f"Redis unreachable ({exc}); uploads fall back to the API's thread pool")
    workers = celery_app.control.ping(timeout=2) or []
    if not workers:
        return Check(FAIL, "Queue", "Redis is up but no worker answers: uploads would wait in the queue. "
                                    "Start the celery-worker")
    return Check(PASS, "Queue", f"Redis up, {len(workers)} worker(s) answering")


def check_cv(load: bool) -> Check:
    from app.cv import backend
    cfg = current_app.config
    if load:
        started = time.monotonic()
        try:
            backend.get_models(cfg)
        except Exception:
            pass
        status = backend.status(cfg)
        took = f" (loaded in {time.monotonic() - started:.1f} s)"
    else:
        status, took = backend.status(cfg), ""
    if status.get("active") == backend.MODELS:
        return Check(PASS, "AI models", f"SAM2 + OpenFashionCLIP{took}")
    return Check(WARN, "AI models", f"stand-in active: {status.get('reason')}. New uploads get the review "
                                    "sticker; say so in the demo")


def check_weather(lat: float, lon: float, label: str) -> Check:
    from app.services import weather_service
    started = time.monotonic()
    reading = weather_service._fetch(weather_service._provider(), round(lat, 2), round(lon, 2))
    ms = (time.monotonic() - started) * 1000
    return Check(PASS, "Weather", f"{weather_service._provider()} answered in {ms:.0f} ms: "
                                  f"{reading['temperature']} C, {reading['condition']} in {label}")


def _fetch_google_keys():
    from app.core.google_oidc import GOOGLE_JWKS_URL
    return requests.get(GOOGLE_JWKS_URL, timeout=5)


def check_google() -> Check:
    started = time.monotonic()
    res = _fetch_google_keys()
    ms = (time.monotonic() - started) * 1000
    keys = len((res.json() or {}).get("keys", [])) if res.status_code == 200 else 0
    if not keys:
        return Check(FAIL, "Google", f"signing keys unavailable (HTTP {res.status_code}): sign-in can't verify")
    return Check(PASS, "Google", f"signing keys reachable in {ms:.0f} ms ({keys} keys)")


def check_account(email: str) -> List[Check]:
    from app.cv import backend
    from app.models.item import FAILED, PROCESSING, Item
    from app.models.outfit import Outfit
    from app.models.user import User
    from app.services import weather_service
    from app.services.ai_engine import ai_engine

    user = User.query.filter_by(email=email.strip().lower()).first()
    if not user:
        return [Check(FAIL, "Demo account", f"no account {email}: sign in once with Google, then run demo-seed")]
    out = []
    ready = Item.ready_for(user.id).all()
    stuck = Item.query.filter(Item.user_id == user.id, Item.status.in_([PROCESSING, FAILED])).count()
    review = sum(1 for it in ready if it.needs_review)
    stand_in = sum(1 for it in ready if (it.cv_backend or backend.HEURISTIC) == backend.HEURISTIC)
    outfits = Outfit.query.filter_by(user_id=user.id).count()
    detail = f"{len(ready)} garments ({review} to check), {outfits} back issues"
    if not ready:
        out.append(Check(FAIL, "Demo account", detail + ": run demo-seed"))
    elif stuck or stand_in or not outfits:
        notes = [f"{stuck} processing/failed" if stuck else "",
                 f"{stand_in} tagged by the stand-in" if stand_in else "",
                 "no back issues yet" if not outfits else ""]
        out.append(Check(WARN, "Demo account", detail + "; " + ", ".join(n for n in notes if n)))
    else:
        out.append(Check(PASS, "Demo account", detail))

    home = user.home_location or {}
    if not home.get("latitude"):
        out.append(Check(WARN, "Demo city", "no saved city: Today uses the device's location (or asks). "
                                             "Save one on YOU or pass --city to demo-seed"))
        return out
    label = home.get("name") or "saved city"
    out.append(_run("Weather", lambda: check_weather(home["latitude"], home["longitude"], label)))

    def today() -> Check:
        weather = weather_service.get_current_weather(home["latitude"], home["longitude"], label)
        result = ai_engine.generate_outfit(user.id, weather)
        if not result:
            return Check(FAIL, "Today's outfit", "the engine found no top + bottom to dress")
        names = ", ".join(item.name for item, _slot in result["pieces"])
        relaxed = result["metrics"].get("relaxed_slots") or []
        note = f" (relaxed: {', '.join(relaxed)})" if relaxed else ""
        return Check(PASS, "Today's outfit", f"{names}, score {result['score']:.2f}{note}")

    out.append(_run("Today's outfit", today))
    return out


def run_preflight(email: Optional[str], load_models: bool, echo: Callable[[str], None]) -> bool:
    checks = [
        _run("Settings", check_config),
        _run("Database", check_database),
        _run("Storage", check_storage),
        _run("Queue", check_queue),
        _run("AI models", lambda: check_cv(load_models)),
        _run("Google", check_google),
    ]
    if email:
        checks += check_account(email)
    else:
        checks.append(Check(WARN, "Demo account", "not checked: pass --email the demo account"))
    for c in checks:
        echo(f"{c.status}  {c.name:<15} {c.detail}")
    failed = [c for c in checks if c.status == FAIL]
    warned = [c for c in checks if c.status == WARN]
    echo("")
    echo("Ready for the demo." if not failed and not warned else
         f"{len(failed)} failed, {len(warned)} to note. "
         + ("Fix the FAIL lines or switch to Plan B (docs/DEMO.md)." if failed else "The demo works; mention the WARN lines if they come up."))
    return not failed
