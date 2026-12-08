from flask import Blueprint, request, jsonify, g
from app.core.middleware import jwt_required
from app.services.analytics_service import analytics_service

analytics_bp = Blueprint("analytics", __name__, url_prefix="/api/analytics")

@analytics_bp.route("/wardrobe", methods=["GET"])
@jwt_required
def get_wardrobe_analytics():
    """
    Returns wardrobe utilization rates, wear ranking, dormant pieces,
    and category/color distribution metrics for the authenticated user.
    """
    window_arg = request.args.get("window", default="30")
    try:
        window_days = int(window_arg)
    except (ValueError, TypeError):
        window_days = 30
    window_days = max(1, min(window_days, 365))  # a huge window overflowed the date maths (500)

    data = analytics_service.get_wardrobe_analytics(user_id=g.user_id, days_window=window_days)
    return jsonify({
        "analytics": data
    }), 200

