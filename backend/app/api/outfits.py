from flask import Blueprint, request, jsonify, g
from sqlalchemy.exc import IntegrityError
from app.services.weather_service import WeatherError, get_current_weather, resolve_location
from app.models.base import db
from app.models.item import PROCESSING, READY, Item
from app.models.outfit import ACTION_TO_STATUS, Outfit, OutfitFeedback, OutfitItem, slot_for_category
from app.models.capsule import Capsule
from app.core.middleware import jwt_required, validate_request, audit_log, rate_limit
from app.schemas.outfit import (OutfitGenerateSchema, OutfitFeedbackSchema, OutfitFavoriteSchema, OutfitRenameSchema,
                                OutfitScoreSchema, CapsuleGenerateSchema)
from app.services.ai_engine import ai_engine
from app.services.capsule_engine import capsule_engine
from app.services.s3_service import storage_service
from app.tasks.preference import dispatch_preference_update

outfits_bp = Blueprint("outfits", __name__, url_prefix="/api/outfits")

def build_items_lookup(item_ids, user_id):
    """Fetches items by ID belonging to user and produces a dictionary of dict representation."""
    if not item_ids:
        return {}
    items = Item.query.filter(Item.id.in_(item_ids), Item.user_id == user_id).all()
    return {it.id: it.to_dict(get_signed_url_fn=storage_service.generate_signed_url) for it in items}

def resolve_line(slots_to_ids, user_id):
    """slot -> item id from the client, resolved to the user's own items.
    Returns (slot -> Item or None, None) or (None, error response). Every id
    is looked up by id AND owner (IDOR): someone else's item is a 404, the
    same as a missing one. A piece must belong in the slot it's sent for."""
    resolved = {}
    for slot, item_id in (slots_to_ids or {}).items():
        if item_id is None:
            if slot in ("top", "bottom"):
                return None, (jsonify({"error": {"code": "VALIDATION_ERROR",
                                                 "message": f"Every look needs a {slot}."}}), 400)
            resolved[slot] = None
            continue
        item = Item.query.filter_by(id=item_id, user_id=user_id).first()
        if not item:
            return None, (jsonify({"error": {"code": "ITEM_NOT_FOUND", "message": "Item not found."}}), 404)
        if (item.status or READY) != READY:
            state = "is still being processed" if item.status == PROCESSING else "couldn't be processed"
            return None, (jsonify({"error": {"code": "VALIDATION_ERROR",
                                             "message": f"{item.name} {state}."}}), 400)
        if slot_for_category(item.category) != slot:
            return None, (jsonify({"error": {"code": "VALIDATION_ERROR",
                                             "message": f"{item.name} doesn't go in the {slot} slot."}}), 400)
        resolved[slot] = item
    return resolved, None


def weather_for(validated_data):
    """(weather dict, None) or (None, error response); the hub fetches it."""
    try:
        lat, lon, label = resolve_location(validated_data.lat, validated_data.lon, g.current_user)
        return get_current_weather(lat, lon, label), None
    except WeatherError as exc:
        return None, (jsonify({"error": {"code": exc.code, "message": exc.message}}), exc.status)


@outfits_bp.route("/generate", methods=["POST"])
@jwt_required
@rate_limit(max_requests=30, window_seconds=60)
@validate_request(OutfitGenerateSchema)
def generate_outfit(validated_data: OutfitGenerateSchema):
    """
    Outfit roulette (CLAUDE.md section 8): weather filter -> pgvector candidates
    -> color / weather / preference score -> best combination with its breakdown.
    """
    locked, error = resolve_line(validated_data.locked, g.user_id)
    if error:
        return error

    # Weather comes from the hub's weather service, never from the client.
    weather_dict, error = weather_for(validated_data)
    if error:
        return error

    result = ai_engine.generate_outfit(
        user_id=g.user_id,
        weather=weather_dict,
        occasion=validated_data.occasion or "casual",
        locked=locked,
    )

    if not result:
        return jsonify({
            "error": {
                "code": "INSUFFICIENT_ITEMS",
                "message": "You need to upload at least a top and a bottom to generate an outfit."
            }
        }), 400

    outfit = Outfit(
        user_id=g.user_id,
        name=result["name"],
        weather_context=weather_dict,
        occasion=result["occasion"],
        status="generated",
        score=result["score"],
        metrics=result["metrics"],
    )
    for item, slot in result["pieces"]:
        outfit.pieces.append(OutfitItem(item_id=item.id, slot=slot))
    db.session.add(outfit)
    db.session.commit()

    audit_log("outfit_generated", g.user_id, {"outfit_id": outfit.id, "metrics": result["metrics"]})

    items_lookup = build_items_lookup(outfit.item_ids, g.user_id)
    outfit_dict = outfit.to_dict(items_lookup=items_lookup)

    return jsonify({
        "message": "Outfit generated successfully.",
        "outfit": outfit_dict,
        # The issue reels: per slot, every piece best first (the next-best swap next).
        "reels": result["reels"],
    }), 201


@outfits_bp.route("/score", methods=["POST"])
@jwt_required
@rate_limit(max_requests=120, window_seconds=60)
@validate_request(OutfitScoreSchema)
def score_outfit(validated_data: OutfitScoreSchema):
    """
    Live score for a look built on the reels: the same section 8 formula and
    breakdown as /generate, against today's weather. Read only: nothing is
    written, so it is safe to call after every swipe.
    """
    line, error = resolve_line(validated_data.items, g.user_id)
    if error:
        return error
    weather_dict, error = weather_for(validated_data)
    if error:
        return error
    metrics = ai_engine.score_line(g.user_id, weather_dict, list(line.values()))
    return jsonify({"score": metrics["score"], "metrics": metrics}), 200

@outfits_bp.route("/capsule", methods=["POST"])
@jwt_required
@rate_limit(max_requests=10, window_seconds=60)
@validate_request(CapsuleGenerateSchema)
def generate_capsule_route(validated_data: CapsuleGenerateSchema):
    """
    Synthesizes a minimal interchangeable multi-day wardrobe capsule.
    Optimized for travel itinerary, packing efficiency, and multi-day weather.
    """
    forecast_dicts = [f.model_dump() for f in validated_data.forecast] if validated_data.forecast else None
    result = capsule_engine.generate_capsule(
        user_id=g.user_id,
        days=validated_data.days,
        occasion=validated_data.occasion or "casual",
        forecast=forecast_dicts
    )

    if not result:
        return jsonify({
            "error": {
                "code": "INSUFFICIENT_ITEMS",
                "message": "You need to upload at least a top and a bottom to generate a capsule wardrobe."
            }
        }), 400

    capsule = Capsule(
        user_id=g.user_id,
        name=result.get("name", "Capsule Wardrobe"),
        days=result.get("days", validated_data.days),
        occasion=result.get("occasion", validated_data.occasion),
        item_ids=result.get("item_ids", []),
        schedule=result.get("schedule", []),
        manifest=result.get("packing_manifest", []),
        metrics=result.get("metrics", {})
    )
    db.session.add(capsule)
    db.session.commit()

    audit_log("capsule_generated", g.user_id, {
        "capsule_id": capsule.id,
        "days": capsule.days,
        "item_count": len(capsule.item_ids)
    })

    items_lookup = build_items_lookup(capsule.item_ids, g.user_id)
    return jsonify({
        "message": "Capsule wardrobe generated successfully.",
        "capsule": capsule.to_dict(items_lookup=items_lookup)
    }), 201

@outfits_bp.route("/capsule/<capsule_id>", methods=["GET"])
@jwt_required
def get_capsule(capsule_id: str):
    """
    Retrieves specific capsule details including packing manifest and daily schedule.
    Protected by user isolation.
    """
    capsule = Capsule.query.filter_by(id=capsule_id, user_id=g.user_id).first()
    if not capsule:
        return jsonify({
            "error": {
                "code": "CAPSULE_NOT_FOUND",
                "message": "Capsule record not found."
            }
        }), 404

    items_lookup = build_items_lookup(capsule.item_ids, g.user_id)
    return jsonify({
        "capsule": capsule.to_dict(items_lookup=items_lookup)
    }), 200

@outfits_bp.route("/<outfit_id>", methods=["GET"])
@jwt_required
def get_outfit(outfit_id: str):
    """
    Retrieves specific outfit details with resolved item cards.
    Protected by IDOR check.
    """
    outfit = Outfit.query.filter_by(id=outfit_id, user_id=g.user_id).first()
    if not outfit:
        return jsonify({
            "error": {
                "code": "OUTFIT_NOT_FOUND",
                "message": "Outfit record not found."
            }
        }), 404

    items_lookup = build_items_lookup(outfit.item_ids, g.user_id)
    return jsonify({
        "outfit": outfit.to_dict(items_lookup=items_lookup)
    }), 200

@outfits_bp.route("/<outfit_id>", methods=["PATCH"])
@jwt_required
@rate_limit(max_requests=30, window_seconds=60)
@validate_request(OutfitRenameSchema)
def rename_outfit(outfit_id: str, validated_data: OutfitRenameSchema):
    """
    Gives an outfit the user's own name ({custom_name}, up to 60 characters;
    blank or null clears it). Idempotent: sending the same name again changes
    nothing. Protected by IDOR check.
    """
    outfit = Outfit.query.filter_by(id=outfit_id, user_id=g.user_id).first()
    if not outfit:
        return jsonify({"error": {"code": "OUTFIT_NOT_FOUND", "message": "Outfit record not found."}}), 404

    name = " ".join((validated_data.custom_name or "").split())  # trim, collapse runs of spaces
    outfit.custom_name = name or None
    db.session.commit()
    audit_log("outfit_renamed", g.user_id, {"outfit_id": outfit.id, "cleared": outfit.custom_name is None})

    return jsonify({
        "outfit": outfit.to_dict(items_lookup=build_items_lookup(outfit.item_ids, g.user_id))
    }), 200

@outfits_bp.route("/<outfit_id>/feedback", methods=["POST"])
@jwt_required
@rate_limit(max_requests=60, window_seconds=60)
@validate_request(OutfitFeedbackSchema)
def submit_feedback(outfit_id: str, validated_data: OutfitFeedbackSchema):
    """
    Appends accept / reject / worn to the outfit_feedback log. Idempotent per
    (outfit, action): a retry changes nothing. Accept and worn queue an async
    preference-vector update; reject only feeds the rejected-pair penalty.
    """
    outfit = Outfit.query.filter_by(id=outfit_id, user_id=g.user_id).first()
    if not outfit:
        return jsonify({"error": {"code": "OUTFIT_NOT_FOUND", "message": "Outfit record not found."}}), 404

    action = validated_data.action
    db.session.add(OutfitFeedback(outfit_id=outfit.id, user_id=g.user_id, action=action))
    try:
        db.session.flush()
    except IntegrityError:
        # Already recorded (network retry or double tap): a no-op.
        db.session.rollback()
        outfit = Outfit.query.filter_by(id=outfit_id, user_id=g.user_id).first()
        return jsonify({
            "message": f"Outfit already marked as {ACTION_TO_STATUS[action]}.",
            "duplicate": True,
            "outfit": outfit.to_dict(items_lookup=build_items_lookup(outfit.item_ids, g.user_id)),
        }), 200

    outfit.status = ACTION_TO_STATUS[action]
    if validated_data.feedback_notes:
        outfit.feedback_notes = validated_data.feedback_notes

    if action == "worn" and outfit.item_ids:
        from datetime import datetime, timezone
        now_ts = datetime.now(timezone.utc)
        for itm in Item.query.filter(Item.id.in_(outfit.item_ids), Item.user_id == g.user_id).all():
            itm.wear_count = (itm.wear_count or 0) + 1
            itm.last_worn_at = now_ts

    db.session.commit()
    audit_log("outfit_feedback_recorded", g.user_id, {
        "outfit_id": outfit.id, "action": action, "items": outfit.item_ids,
    })
    if action in ("accept", "worn"):
        dispatch_preference_update(g.user_id)

    return jsonify({
        "message": f"Outfit marked as {outfit.status}.",
        "duplicate": False,
        "outfit": outfit.to_dict(items_lookup=build_items_lookup(outfit.item_ids, g.user_id)),
    }), 200

@outfits_bp.route("/favorites", methods=["GET"])
@jwt_required
def list_favorites():
    """Lists user's saved favorite outfits."""
    favs = Outfit.query.filter_by(user_id=g.user_id, is_favorite=True).order_by(Outfit.updated_at.desc()).all()

    # Collect all item ids
    all_item_ids = []
    for f in favs:
        all_item_ids.extend(f.item_ids or [])
    items_lookup = build_items_lookup(list(set(all_item_ids)), g.user_id)

    return jsonify({
        "favorites": [f.to_dict(items_lookup=items_lookup) for f in favs],
        "count": len(favs)
    }), 200

@outfits_bp.route("/favorites", methods=["POST"])
@jwt_required
def toggle_favorite():
    """Toggles or sets the is_favorite boolean on an outfit."""
    body = request.get_json(silent=True) or {}
    outfit_id = body.get("outfit_id")
    if not outfit_id:
        return jsonify({"error": {"code": "MISSING_OUTFIT_ID", "message": "outfit_id is required."}}), 400

    outfit = Outfit.query.filter_by(id=outfit_id, user_id=g.user_id).first()
    if not outfit:
        return jsonify({"error": {"code": "OUTFIT_NOT_FOUND", "message": "Outfit not found."}}), 404

    target_state = body.get("is_favorite")
    if target_state is not None and not isinstance(target_state, bool):
        return jsonify({"error": {"code": "VALIDATION_ERROR",
                                  "message": "is_favorite must be true or false."}}), 400
    if target_state is None:
        outfit.is_favorite = not outfit.is_favorite
    else:
        outfit.is_favorite = bool(target_state)

    db.session.commit()
    audit_log("outfit_favorite_toggled", g.user_id, {"outfit_id": outfit.id, "is_favorite": outfit.is_favorite})

    items_lookup = build_items_lookup(outfit.item_ids, g.user_id)
    return jsonify({
        "message": "Favorite updated.",
        "outfit": outfit.to_dict(items_lookup=items_lookup)
    }), 200

@outfits_bp.route("/history", methods=["GET"])
@jwt_required
def list_history():
    """Retrieves outfit generation and wear log."""
    outfits = Outfit.query.filter_by(user_id=g.user_id).order_by(Outfit.created_at.desc()).limit(50).all()

    all_item_ids = []
    for o in outfits:
        all_item_ids.extend(o.item_ids or [])
    items_lookup = build_items_lookup(list(set(all_item_ids)), g.user_id)

    return jsonify({
        "history": [o.to_dict(items_lookup=items_lookup) for o in outfits],
        "count": len(outfits)
    }), 200
