from flask import Blueprint, jsonify, g, make_response
from app.models.base import db
from app.models.outfit import Outfit, OutfitFeedback, OutfitItem
from app.models.preference import UserPreferenceVector
from app.models.item import Item
from app.models.job import AsyncJob
from app.models.capsule import Capsule
from app.services.s3_service import storage_service
from app.core.middleware import jwt_required, validate_request, audit_log
from app.core.security import clear_refresh_cookie
from app.schemas.user import UserUpdateSchema, OnboardingSchema

users_bp = Blueprint("users", __name__, url_prefix="/api/users")

@users_bp.route("/me", methods=["GET"])
@jwt_required
def get_current_user_profile():
    """Returns profile for current authenticated user."""
    return jsonify({
        "user": g.current_user.to_dict(include_sensitive=True)
    }), 200

@users_bp.route("/me", methods=["PATCH"])
@jwt_required
@validate_request(UserUpdateSchema)
def update_current_user_profile(validated_data: UserUpdateSchema):
    """Updates user profile information."""
    user = g.current_user
    updated = []
    if validated_data.name is not None:
        user.name = validated_data.name
        updated.append("name")
    if validated_data.avatar_url is not None:
        user.avatar_url = validated_data.avatar_url
        updated.append("avatar_url")
    if "home_location" in validated_data.model_fields_set:
        # Explicit null clears the saved city.
        loc = validated_data.home_location
        user.home_location = loc.model_dump() if loc else None
        updated.append("home_location")

    db.session.commit()
    audit_log("user_profile_updated", user.id, {"updated_fields": updated})

    return jsonify({
        "message": "Profile updated successfully.",
        "user": user.to_dict(include_sensitive=True)
    }), 200

@users_bp.route("/me/onboarding", methods=["POST"])
@jwt_required
@validate_request(OnboardingSchema)
def save_onboarding(validated_data: OnboardingSchema):
    """
    Saves cold-start intake (body type, style preference, sizing profile).
    Marks onboarding as completed.
    """
    user = g.current_user
    user.body_type = validated_data.body_type
    user.style_preference = validated_data.style_preference
    user.sizes = validated_data.sizes
    user.onboarding_completed = True

    db.session.commit()
    audit_log("onboarding_completed", user.id, {
        "body_type": user.body_type,
        "style_preference": user.style_preference
    })

    return jsonify({
        "message": "Onboarding preferences saved successfully.",
        "user": user.to_dict()
    }), 200

@users_bp.route("/me", methods=["DELETE"])
@jwt_required
def delete_account():
    """Deletes current user account and all associated wardrobe items/outfits."""
    user = g.current_user
    user_id = user.id

    # Every row is deleted explicitly: SQLite (the no-Docker and live mode)
    # does not enforce the FK cascades, and the ORM cascades are passive, so
    # deleting only the user row used to leave the garments, jobs and photos.
    outfit_ids = [row.id for row in Outfit.query.with_entities(Outfit.id).filter_by(user_id=user_id)]
    item_ids = [row.id for row in Item.query.with_entities(Item.id).filter_by(user_id=user_id)]
    if outfit_ids:
        OutfitItem.query.filter(OutfitItem.outfit_id.in_(outfit_ids)).delete(synchronize_session=False)
    if item_ids:
        OutfitItem.query.filter(OutfitItem.item_id.in_(item_ids)).delete(synchronize_session=False)
    OutfitFeedback.query.filter_by(user_id=user_id).delete(synchronize_session=False)
    UserPreferenceVector.query.filter_by(user_id=user_id).delete(synchronize_session=False)
    for model in (Outfit, Item, AsyncJob, Capsule):
        model.query.filter_by(user_id=user_id).delete(synchronize_session=False)
    db.session.delete(user)
    db.session.commit()

    # Then the photos themselves (raw and cut-outs).
    files_removed = storage_service.delete_user_files(user_id)
    audit_log("account_deleted", user_id, {"files_removed": files_removed})

    response = make_response(jsonify({
        "message": "Account and all associated wardrobe data successfully deleted."
    }), 200)
    clear_refresh_cookie(response)
    return response

