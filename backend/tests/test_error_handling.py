"""Unhandled errors always come back in the one JSON error shape (CLAUDE.md
section 2.4 layer 7), never as an HTML page or a stack trace, even when the
server runs in debug mode."""


def _boom_app(app):
    def boom():
        raise RuntimeError("secret internal detail")

    app.add_url_rule("/api/test-boom", "test_boom", boom)
    return app


def test_unhandled_error_is_json(app):
    client = _boom_app(app).test_client()
    res = client.get("/api/test-boom")
    assert res.status_code == 500
    assert res.is_json
    assert res.get_json() == {
        "error": {"code": "INTERNAL_SERVER_ERROR", "message": "An unexpected server error occurred."}
    }
    assert b"secret internal detail" not in res.data


def test_unhandled_error_is_json_in_debug_mode(app):
    app.debug = True
    client = _boom_app(app).test_client()
    res = client.get("/api/test-boom")
    assert res.status_code == 500
    assert res.is_json
    assert b"Traceback" not in res.data and b"Werkzeug" not in res.data


def test_http_errors_keep_their_own_handlers(client):
    res = client.get("/api/no-such-route")
    assert res.status_code == 404
    assert res.get_json()["error"]["code"] == "NOT_FOUND"


def test_api_responses_carry_security_headers(client, auth_headers):
    res = client.get("/api/users/me", headers=auth_headers)
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert res.headers["Cache-Control"] == "no-store"  # personal data is never cached
    assert client.get("/api/health").headers["X-Content-Type-Options"] == "nosniff"
