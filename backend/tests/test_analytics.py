from datetime import datetime, timedelta, timezone
from app.models.item import Item
from app.models.user import User
from app.models.base import db

def test_closet_utilization_and_analytics_endpoint(app, client, auth_headers):
    # Retrieve test user
    with app.app_context():
        user = User.query.filter_by(email="testuser@fittr.dev").first()
        assert user is not None

        now = datetime.now(timezone.utc)
        twenty_days_ago = now - timedelta(days=20)
        seventy_days_ago = now - timedelta(days=70)

        # 10 items worn recently (within last 30 days)
        for i in range(10):
            item = Item(
                user_id=user.id,
                name=f"Worn Top {i}",
                category="upperwear",
                color="cream" if i % 2 == 0 else "terracotta",
                raw_image_key="test_raw_key.png",
                wear_count=5,
                last_worn_at=twenty_days_ago
            )
            db.session.add(item)

        # 10 items not worn recently (worn 70 days ago with wear_count 0)
        for j in range(10):
            item = Item(
                user_id=user.id,
                name=f"Dormant Bottom {j}",
                category="lowerwear",
                color="black" if j % 2 == 0 else "denim",
                raw_image_key="test_raw_key.png",
                wear_count=0,
                last_worn_at=seventy_days_ago
            )
            db.session.add(item)

        db.session.commit()

    # Query GET /api/analytics/wardrobe?window=30
    res = client.get("/api/analytics/wardrobe?window=30", headers=auth_headers)
    assert res.status_code == 200
    analytics = res.get_json()["analytics"]

    # Spec scenario: 20 garments where 10 have logged wear events in last 30 days -> 50% utilization rate
    assert analytics["total_items"] == 20
    assert analytics["worn_items_count"] == 10
    assert analytics["utilization_rate"] == 50.0

    # Verify wear ranking: most worn items have wear_count 5 and last_worn_at
    assert len(analytics["most_worn"]) >= 10
    assert analytics["most_worn"][0]["wear_count"] == 5
    assert analytics["most_worn"][0]["last_worn_at"] is not None

    # Verify least worn items have wear_count 0
    assert len(analytics["least_worn"]) >= 10
    assert analytics["least_worn"][0]["wear_count"] == 0

    # Verify dormant discovery: 10 dormant garments with styling prompts
    assert analytics["dormant_count"] == 10
    assert len(analytics["dormant_items"]) == 10
    assert "styling_prompt" in analytics["dormant_items"][0]
    assert len(analytics["dormant_items"][0]["styling_prompt"]) > 5

    # Verify category and color distribution
    cat_dist = analytics["category_distribution"]
    assert any(c["category"] == "upperwear" and c["count"] == 10 for c in cat_dist)
    assert any(c["category"] == "lowerwear" and c["count"] == 10 for c in cat_dist)

    col_dist = analytics["color_distribution"]
    assert len(col_dist) >= 2


def test_analytics_image_links_are_signed_and_load(client, auth_headers):
    """The media endpoint only serves signed links, so analytics must hand out signed ones."""
    from tests.test_outfits import create_test_image
    up = client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image(), "top.png", "image/png"), "name": "Top", "category": "upperwear"},
        content_type="multipart/form-data",
    )
    assert up.status_code == 202
    data = client.get("/api/analytics/wardrobe?window=30", headers=auth_headers).get_json()["analytics"]
    url = data["least_worn"][0]["image_url"]
    assert "sig=" in url and "expires=" in url
    assert client.get(url).status_code == 200


def test_styling_prompt_never_says_new_garment():
    from app.services.analytics_service import WardrobeAnalyticsService
    item = Item(name="New Garment", category="footwear", subcategory="sneakers", color="white")
    prompt = WardrobeAnalyticsService._generate_styling_prompt(item)
    assert "New Garment" not in prompt and "sneakers" in prompt
    named = Item(name="Lucky Jacket", category="outerwear", subcategory="jacket", color="olive")
    assert "Lucky Jacket" in WardrobeAnalyticsService._generate_styling_prompt(named)


def test_an_out_of_range_window_is_clamped(client, auth_headers):
    for window in ("999999999999", "-5", "abc"):
        assert client.get(f"/api/analytics/wardrobe?window={window}", headers=auth_headers).status_code == 200


def test_tips_name_the_color_once(app):
    """Known problem #22: automatic names already carry the color
    ("Cream jacket"), so the tip read "Layer this cream Cream jacket"."""
    from app.models.item import Item
    from app.services.analytics_service import WardrobeAnalyticsService as S
    auto = Item(name="Cream jacket", category="outerwear", subcategory="jacket", color="cream")
    assert S._generate_styling_prompt(auto) == "Layer this cream jacket during cool weather evenings."
    typed = Item(name="Dad's Barbour", category="outerwear", subcategory="jacket", color="olive")
    assert S._generate_styling_prompt(typed) == "Layer this olive Dad's Barbour during cool weather evenings."
    top = Item(name="Navy t-shirt", category="upperwear", subcategory="t-shirt", color="navy")
    assert S._generate_styling_prompt(top).startswith("Pair this navy t-shirt with")
