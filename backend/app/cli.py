"""Flask CLI commands for the CV models (openspec/changes/archive/2026-12-06-real-cv-models).

    flask --app run cv-download            download SAM2 + OpenFashionCLIP weights
    flask --app run cv-status              which backend uploads will use, and why
    flask --app run cv-wipe-items [--yes]  delete garments tagged by the stand-in
    flask --app run demo-seed --email ... --photos ...   fill a demo account (app/demo_seed.py)
    flask --app run preflight [--email ...] [--load-models]  is this server ready for a demo?
"""
import json
from pathlib import Path

import click
from flask import current_app


def register_cli(app):
    @app.cli.command("demo-seed")
    @click.option("--email", required=True, help="The demo account (must have signed in with Google once).")
    @click.option("--photos", "photos_dir", required=True, type=click.Path(path_type=Path),
                  help="Folder of photos, one subfolder per capture type (top, jacket, pants, shoes, ...).")
    @click.option("--reset", is_flag=True, help="Clear this account's garments and outfits first (asks first).")
    @click.option("--yes", is_flag=True, help="Don't ask before --reset deletes anything.")
    @click.option("--city", default=None, help="Geocode and save this city as the account's weather location.")
    @click.option("--allow-standin", is_flag=True,
                  help="Seed even if the CV models are not available (garments get the labelled stand-in).")
    def demo_seed(email, photos_dir, reset, yes, city, allow_standin):
        """Fill one account with garments and an outfit history, through the real API."""
        from app.demo_seed import seed
        seed(email, photos_dir, reset=reset, allow_standin=allow_standin, city=city, yes=yes)

    @app.cli.command("preflight")
    @click.option("--email", default=None, help="The demo account to check (garments, city, today's outfit).")
    @click.option("--load-models", is_flag=True, help="Load the AI models now (slower, proves they work).")
    def preflight(email, load_models):
        """Check everything a demo needs: settings, database, storage, queue, models, Google, weather."""
        from app.preflight import run_preflight
        if not run_preflight(email, load_models, click.echo):
            raise SystemExit(1)

    @app.cli.command("cv-download")
    def cv_download():
        """Download the SAM2-tiny and OpenFashionCLIP weights into CV_MODEL_DIR."""
        from app.cv.models import download_weights
        download_weights(Path(current_app.config["CV_MODEL_DIR"]), log=click.echo)

    @app.cli.command("cv-status")
    @click.option("--load", is_flag=True, help="Actually load the models (slower, proves they work).")
    def cv_status(load):
        """Print the active CV backend and the reason."""
        from app.cv import backend
        if load:
            backend.warm_up(current_app.config)
        click.echo(json.dumps(backend.status(current_app.config), indent=2, default=str))

    @app.cli.command("cv-wipe-items")
    @click.option("--yes", is_flag=True, help="Really delete (without it, only count).")
    def cv_wipe_items(yes):
        """Delete every garment tagged by the heuristic stand-in (all users), with
        its images, outfit pieces and jobs; outfits left empty go too. Taste
        vectors are rebuilt. Garments tagged by the real models are kept."""
        from sqlalchemy import or_

        from app.cv.backend import HEURISTIC
        from app.models.base import db
        from app.models.item import Item
        from app.models.job import AsyncJob
        from app.models.outfit import Outfit, OutfitFeedback, OutfitItem
        from app.services.s3_service import storage_service
        from app.tasks.preference import recompute_preference_vector

        items = Item.query.filter(or_(Item.cv_backend.is_(None), Item.cv_backend == HEURISTIC)).all()
        users = sorted({it.user_id for it in items})
        click.echo(f"{len(items)} stand-in garment(s) across {len(users)} user(s).")
        if not yes:
            click.echo("Dry run: nothing deleted. Re-run with --yes to delete them.")
            return

        ids = [it.id for it in items]
        for it in items:
            for key in (it.raw_image_key, it.processed_image_key):
                if key:
                    storage_service.delete_file(key)
        if ids:
            OutfitItem.query.filter(OutfitItem.item_id.in_(ids)).delete(synchronize_session=False)
            AsyncJob.query.filter(AsyncJob.item_id.in_(ids)).delete(synchronize_session=False)
            Item.query.filter(Item.id.in_(ids)).delete(synchronize_session=False)
        empty = [o.id for o in Outfit.query.filter(~Outfit.pieces.any()).all()]
        if empty:
            OutfitFeedback.query.filter(OutfitFeedback.outfit_id.in_(empty)).delete(synchronize_session=False)
            Outfit.query.filter(Outfit.id.in_(empty)).delete(synchronize_session=False)
        db.session.commit()
        for user_id in users:
            recompute_preference_vector(user_id)
        click.echo(f"Deleted {len(ids)} garment(s) and {len(empty)} empty outfit(s).")
