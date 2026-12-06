from sqlalchemy import create_engine, inspect, text

from app import _add_missing_columns
from app.models.base import db

CEBU = {"name": "Cebu City", "country": "Philippines", "admin1": "Central Visayas",
        "latitude": 10.31672, "longitude": 123.89071}


def test_save_and_clear_home_location(client, auth_headers):
    res = client.patch("/api/users/me", headers=auth_headers, json={"home_location": CEBU})
    assert res.status_code == 200
    assert res.get_json()["user"]["home_location"]["name"] == "Cebu City"

    # Updating another field leaves the saved city alone.
    res = client.patch("/api/users/me", headers=auth_headers, json={"name": "Alex"})
    assert res.get_json()["user"]["home_location"]["name"] == "Cebu City"

    # Explicit null clears it.
    res = client.patch("/api/users/me", headers=auth_headers, json={"home_location": None})
    assert res.get_json()["user"]["home_location"] is None


def test_home_location_is_validated(client, auth_headers):
    bad = dict(CEBU, latitude=123.0)
    res = client.patch("/api/users/me", headers=auth_headers, json={"home_location": bad})
    assert res.status_code == 422


def test_missing_nullable_columns_are_added(app, tmp_path):
    """An old database without users.home_location gets the column on startup."""
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE users (id VARCHAR(36) PRIMARY KEY, email VARCHAR(255) NOT NULL)"))
        _add_missing_columns(conn, app.logger)
    cols = {c["name"] for c in inspect(engine).get_columns("users")}
    assert "home_location" in cols            # nullable: added
    assert "onboarding_completed" not in cols  # NOT NULL: skipped, needs a real migration
