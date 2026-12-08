"""Load test for the fittr API (Phase 7). Never point it at the school server.

    # 1. In backend/, with the SAME settings as the server under test
    #    (DATABASE_URL, LOCAL_UPLOAD_DIR / S3, SECRET_KEY, JWT_SECRET_KEY):
    python scripts/loadtest.py setup --source demo@example.com --users 20 --tokens lt_tokens.txt
    # 2. Against that server:
    python scripts/loadtest.py run --base http://127.0.0.1:5059 --tokens lt_tokens.txt --seconds 60
    # 3. Afterwards:
    python scripts/loadtest.py cleanup

`setup` clones a seeded account's ready garments (rows, embeddings and their
photos, copied under each clone's own storage prefix) into `loadtest-N@fittr.test`
accounts and writes one access token per account. `run` gives each account
one simulated person who opens Today, spins, builds a look, browses the closet
and back issues and loads a photo, with a short pause between taps, and
reports latency per endpoint. `cleanup` deletes the loadtest accounts.
It refuses to run setup or cleanup with FLASK_ENV=production.
"""
import argparse
import os
import random
import statistics
import sys
import threading
import time
from collections import defaultdict
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

DOMAIN = "fittr.test"


def _app():
    if os.getenv("FLASK_ENV") == "production":
        sys.exit("Refusing: FLASK_ENV=production. Load-test a throwaway copy, never the live site.")
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    from app import create_app
    return create_app()


def setup(args):
    import uuid
    from app.core.security import create_access_token
    from app.models.base import db
    from app.models.item import Item
    from app.models.user import User
    from app.services.s3_service import storage_service

    app = _app()
    with app.app_context():
        source = User.query.filter_by(email=args.source.strip().lower()).first()
        if not source:
            sys.exit(f"No account {args.source}. Seed one first (flask demo-seed).")
        pieces = Item.ready_for(source.id).all()
        if not pieces:
            sys.exit(f"{args.source} has no ready garments to clone.")
        tokens = []
        for n in range(args.users):
            email = f"loadtest-{n}@{DOMAIN}"
            user = User.query.filter_by(email=email).first()
            if not user:
                user = User(google_id=f"loadtest-{n}", email=email, name=f"Load test {n}",
                            onboarding_completed=True, style_preference=source.style_preference,
                            home_location=source.home_location)
                db.session.add(user)
                db.session.commit()
                for it in pieces:
                    new_id = str(uuid.uuid4())
                    keys = {}
                    for kind, key in (("raw", it.raw_image_key), ("processed", it.processed_image_key)):
                        if key:
                            data = storage_service.get_file_bytes(key)
                            ext = key.rsplit(".", 1)[-1]
                            keys[kind] = f"{kind}/{user.id}/{new_id}.{ext}"
                            if data:
                                storage_service.upload_file(data, keys[kind], content_type=f"image/{ext}")
                    db.session.add(Item(
                        id=new_id, user_id=user.id, name=it.name, category=it.category,
                        subcategory=it.subcategory, color=it.color, secondary_color=it.secondary_color,
                        style_tags=it.style_tags, weather_suitability=it.weather_suitability,
                        raw_image_key=keys.get("raw", it.raw_image_key), processed_image_key=keys.get("processed"),
                        embedding=it.embedding, cv_backend=it.cv_backend, capture_type=it.capture_type,
                        needs_review=it.needs_review, status="ready",
                    ))
                db.session.commit()
            tokens.append(create_access_token(user.id, user.email, expires_delta=timedelta(hours=8)))
        Path(args.tokens).write_text("\n".join(tokens) + "\n")
        print(f"{len(tokens)} accounts with {len(pieces)} garments each; tokens in {args.tokens}")


def cleanup(args):
    from app.models.user import User
    app = _app()
    with app.app_context():
        users = User.query.filter(User.email.like(f"loadtest-%@{DOMAIN}")).all()
        client = app.test_client()
        from app.core.security import create_access_token
        for user in users:
            token = create_access_token(user.id, user.email)
            client.delete("/api/users/me", headers={"Authorization": f"Bearer {token}"})
        print(f"Deleted {len(users)} loadtest accounts (rows and photos).")


def run(args):
    import requests

    tokens = [t.strip() for t in Path(args.tokens).read_text().splitlines() if t.strip()]
    base = args.base.rstrip("/")
    stats = defaultdict(list)
    errors = defaultdict(lambda: defaultdict(int))
    lock = threading.Lock()
    deadline = time.monotonic() + args.seconds

    def call(session, name, method, path, **kw):
        t = time.monotonic()
        try:
            r = session.request(method, base + path, timeout=30, **kw)
            code = r.status_code
        except requests.RequestException as exc:
            r, code = None, type(exc).__name__
        ms = (time.monotonic() - t) * 1000
        with lock:
            stats[name].append(ms)
            if r is None or code >= 400:
                errors[name][code] += 1
        return r if r is not None and code < 400 else None

    def person(token, seed):
        rnd = random.Random(seed)
        s = requests.Session()
        s.headers["Authorization"] = f"Bearer {token}"
        time.sleep(rnd.uniform(0, args.think))  # don't all start on the same tick
        me = call(s, "GET /users/me", "GET", "/api/users/me")
        home = ((me.json().get("user") or {}).get("home_location") or {}) if me is not None else {}
        weather = {"lat": home.get("latitude"), "lon": home.get("longitude")}
        while time.monotonic() < deadline:
            call(s, "GET /weather", "GET", "/api/weather", params=weather)
            out = call(s, "POST /outfits/generate", "POST", "/api/outfits/generate", json={"occasion": "casual"})
            if out is not None:
                body = out.json()
                pieces = {p.get("slot"): p.get("id") for p in body["outfit"].get("items", []) if p.get("slot")}
                call(s, "POST /outfits/score", "POST", "/api/outfits/score", json={"items": pieces})
                img = next((p.get("display_image_url") for p in body["outfit"]["items"] if p.get("display_image_url")), None)
                if img:
                    call(s, "GET /items/media (photo)", "GET", img)
            call(s, "GET /items (closet)", "GET", "/api/items")
            call(s, "GET /outfits/history", "GET", "/api/outfits/history")
            time.sleep(rnd.uniform(args.think / 2, args.think * 1.5))

    threads = [threading.Thread(target=person, args=(tok, i)) for i, tok in enumerate(tokens)]
    started = time.monotonic()
    for th in threads:
        th.start()
    for th in threads:
        th.join()
    elapsed = time.monotonic() - started

    total = sum(len(v) for v in stats.values())
    print(f"\n{len(tokens)} people, {elapsed:.0f} s, {total} requests ({total / elapsed:.1f}/s), "
          f"think time ~{args.think:.0f} s\n")
    print(f"{'endpoint':<28}{'n':>6}{'p50 ms':>9}{'p95 ms':>9}{'max ms':>9}  errors")
    for name in sorted(stats):
        v = sorted(stats[name])
        p95 = v[max(0, int(len(v) * 0.95) - 1)]
        errs = ", ".join(f"{k}x{c}" for k, c in errors[name].items()) or "-"
        print(f"{name:<28}{len(v):>6}{statistics.median(v):>9.0f}{p95:>9.0f}{v[-1]:>9.0f}  {errs}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("setup")
    p.add_argument("--source", required=True)
    p.add_argument("--users", type=int, default=20)
    p.add_argument("--tokens", default="lt_tokens.txt")
    p = sub.add_parser("run")
    p.add_argument("--base", required=True)
    p.add_argument("--tokens", default="lt_tokens.txt")
    p.add_argument("--seconds", type=int, default=60)
    p.add_argument("--think", type=float, default=3.0, help="Seconds a person pauses between rounds.")
    sub.add_parser("cleanup")
    args = parser.parse_args()
    {"setup": setup, "run": run, "cleanup": cleanup}[args.cmd](args)


if __name__ == "__main__":
    main()
