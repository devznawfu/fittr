"""
Google Identity (External API #1): authorization-code exchange and ID token
verification.

Flow (CLAUDE.md section 2.2):
  1. exchange_code(): POST the one-time `code` + our client secret to Google's
     token endpoint (server to server, 10 s timeout) and get back an ID token.
  2. verify_id_token(): check the ID token before trusting any claim in it:
       - RS256 signature, against Google's published signing keys (JWKS)
       - aud == our GOOGLE_CLIENT_ID   (the token was issued for *our* app)
       - iss is accounts.google.com    (Google issued it)
       - exp is in the future          (not expired)
       - email_verified is true        (no takeover through unverified emails)

Every failure raises GoogleAuthError carrying the HTTP status and error code
the API returns, so the route handler stays a thin translation layer.
"""
from typing import Any, Dict, Optional

import jwt
import requests
from jwt import PyJWKClient

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"]

TOKEN_EXCHANGE_TIMEOUT_SECONDS = 10

# Tolerance for clock differences between Google and our server when
# checking iat/exp. Without it, a server clock even one second behind
# Google's rejects fresh tokens as "issued in the future".
CLOCK_SKEW_LEEWAY_SECONDS = 60


class GoogleAuthError(Exception):
    """A sign-in failure, already mapped to an API status and error code."""

    def __init__(self, status: int, code: str, message: str, reason: str = ""):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        # Internal detail for the audit log (e.g. "Invalid audience"). Never
        # returned to the client and never contains the token itself.
        self.reason = reason


def crypto_available() -> bool:
    """RS256 (Google's ID token signature) needs the cryptography package.
    PyJWT imports without it and only fails when a token is checked."""
    return bool(getattr(jwt.algorithms, "has_crypto", False))


_jwks_client: Optional[PyJWKClient] = None


def _get_jwks_client() -> PyJWKClient:
    # Created lazily and kept for the process lifetime: PyJWKClient caches
    # Google's keys, so we don't refetch them on every sign-in.
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = PyJWKClient(
            GOOGLE_JWKS_URL,
            cache_keys=True,
            timeout=TOKEN_EXCHANGE_TIMEOUT_SECONDS,
        )
    return _jwks_client


def get_signing_key(id_token: str) -> Any:
    """Returns the Google public key matching the token header's `kid`."""
    try:
        return _get_jwks_client().get_signing_key_from_jwt(id_token).key
    except jwt.PyJWKClientConnectionError as exc:
        raise GoogleAuthError(
            502, "OAUTH_UPSTREAM_ERROR", "Unable to reach Google to verify sign-in."
        ) from exc
    except (jwt.PyJWKClientError, jwt.DecodeError) as exc:
        raise GoogleAuthError(
            401, "INVALID_ID_TOKEN", "Google ID token could not be verified.",
            reason=f"signing key: {type(exc).__name__}: {exc}",
        ) from exc


def exchange_code(code: str, client_id: str, client_secret: str, redirect_uri: str) -> str:
    """Trades the authorization code for tokens and returns the raw ID token."""
    try:
        res = requests.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=TOKEN_EXCHANGE_TIMEOUT_SECONDS,
        )
    except requests.RequestException as exc:
        raise GoogleAuthError(
            502, "OAUTH_UPSTREAM_ERROR", "Unable to reach Google authentication servers."
        ) from exc

    if res.status_code >= 500:
        raise GoogleAuthError(
            502, "OAUTH_UPSTREAM_ERROR", "Google authentication servers returned an error."
        )
    if not res.ok:
        # Usually an expired or already-used code (invalid_grant).
        raise GoogleAuthError(
            400,
            "OAUTH_EXCHANGE_FAILED",
            "Google rejected the sign-in code. Please try signing in again.",
        )

    try:
        id_token = res.json().get("id_token")
    except ValueError:
        id_token = None
    if not id_token:
        raise GoogleAuthError(401, "INVALID_ID_TOKEN", "Google did not return an ID token.")
    return id_token


def verify_id_token(id_token: str, client_id: str) -> Dict[str, Any]:
    """Verifies signature, aud, iss, exp and email_verified; returns the claims."""
    key = get_signing_key(id_token)
    try:
        claims = jwt.decode(
            id_token,
            key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=GOOGLE_ISSUERS,
            leeway=CLOCK_SKEW_LEEWAY_SECONDS,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )
    except jwt.InvalidTokenError as exc:
        raise GoogleAuthError(
            401, "INVALID_ID_TOKEN", "Google ID token could not be verified.",
            reason=f"{type(exc).__name__}: {exc}",
        ) from exc

    if claims.get("email_verified") not in (True, "true"):
        raise GoogleAuthError(
            403,
            "EMAIL_NOT_VERIFIED",
            "Your Google account email is not verified. Verify it with Google, then try again.",
        )
    return claims
