import pytest
import io
from PIL import Image

def create_test_image(color=(226, 125, 96), size=(300, 300)):
    """Creates in-memory PNG image bytes."""
    buf = io.BytesIO()
    img = Image.new("RGBA", size, color)
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf

def test_item_upload_and_cv_pipeline(client, auth_headers):
    img_buf = create_test_image()
    res = client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={
            "file": (img_buf, "tshirt.png", "image/png"),
            "name": "Terracotta Tee",
            "category": "upperwear",
        },
        content_type="multipart/form-data"
    )
    assert res.status_code == 202
    data = res.get_json()
    assert "job_id" in data
    assert "item_id" in data

    # Poll job status
    job_id = data["job_id"]
    job_res = client.get(f"/api/items/jobs/{job_id}", headers=auth_headers)
    assert job_res.status_code == 200
    job_data = job_res.get_json()
    assert job_data["status"] in ("queued", "processing", "completed")

def test_items_list_and_filter(client, auth_headers):
    img_buf = create_test_image()
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (img_buf, "trousers.png", "image/png"), "name": "Sage Trousers", "category": "lowerwear"},
        content_type="multipart/form-data"
    )

    list_res = client.get("/api/items", headers=auth_headers)
    assert list_res.status_code == 200
    items = list_res.get_json()["items"]
    assert len(items) >= 1

    # Filter by category
    filter_res = client.get("/api/items?category=lowerwear", headers=auth_headers)
    assert filter_res.status_code == 200
    assert len(filter_res.get_json()["items"]) >= 1

def test_idor_protection_on_items(client, auth_headers, make_auth_headers):
    # Create item for User A
    img_buf = create_test_image()
    up_res = client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (img_buf, "shirt.png", "image/png"), "name": "User A Item"},
        content_type="multipart/form-data"
    )
    item_id = up_res.get_json()["item_id"]

    # User B
    headers_b = make_auth_headers(email="userb@fittr.dev", name="User B")

    # User B attempts to access User A's item -> Must return 404 (IDOR prevention)
    idor_res = client.get(f"/api/items/{item_id}", headers=headers_b)
    assert idor_res.status_code == 404

def test_upload_unsupported_media_type(client, auth_headers):
    # Upload text bytes instead of valid image
    fake_file = io.BytesIO(b"Not an image file text")
    res = client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (fake_file, "notes.txt", "text/plain")},
        content_type="multipart/form-data"
    )
    assert res.status_code == 415
    data = res.get_json()
    assert data["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"

def test_upload_payload_too_large(client, auth_headers, monkeypatch):
    # Temporarily set MAX_CONTENT_LENGTH to small value to test 413
    from flask import current_app
    img_buf = create_test_image(size=(300, 300))
    # We patch max_size in validate_image_upload or config
    monkeypatch.setitem(client.application.config, "MAX_CONTENT_LENGTH", 100)
    res = client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (img_buf, "tshirt.png", "image/png")},
        content_type="multipart/form-data"
    )
    assert res.status_code == 413
    data = res.get_json()
    assert data["error"]["code"] == "PAYLOAD_TOO_LARGE"




def test_a_full_closet_refuses_more_uploads(client, auth_headers, app):
    from app.models.user import User
    from tests.conftest import make_item
    app.config["MAX_ITEMS_PER_USER"] = 2
    me = User.query.filter_by(email="testuser@fittr.dev").one()
    make_item(me, "upperwear")
    make_item(me, "lowerwear")
    res = client.post("/api/items", headers={"Authorization": auth_headers["Authorization"]},
                      data={"file": (create_test_image(), "x.png", "image/png")}, content_type="multipart/form-data")
    assert res.status_code == 409
    assert res.get_json()["error"]["code"] == "CLOSET_FULL"


def test_upload_form_hints_are_trimmed_and_checked(client, auth_headers):
    from app.models.item import Item
    res = client.post("/api/items", headers={"Authorization": auth_headers["Authorization"]},
                      data={"file": (create_test_image(), "x.png", "image/png"), "name": "N" * 500,
                            "category": "spaceship", "color": "c" * 200},
                      content_type="multipart/form-data")
    assert res.status_code == 202
    item = Item.query.filter_by(id=res.get_json()["item_id"]).one()
    assert len(item.name) <= 120 and len(item.color) <= 50
    assert item.category != "spaceship"


def _png(w, h):
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (w, h), "white").save(buf, "PNG")
    return buf.getvalue()


@pytest.mark.parametrize("size,word", [((100, 400), "too small"), ((6400, 200), "too large")])
def test_upload_dimension_limits(client, auth_headers, size, word):
    """Section 2.4 upload guard: 150 px minimum, 6000 px maximum, checked from
    the header before any pixels are decoded."""
    resp = client.post("/api/items", headers={"Authorization": auth_headers["Authorization"]},
                       data={"file": (io.BytesIO(_png(*size)), "x.png")}, content_type="multipart/form-data")
    assert resp.status_code == 400
    body = resp.get_json()["error"]
    assert body["code"] == "INVALID_IMAGE" and word in body["message"]
