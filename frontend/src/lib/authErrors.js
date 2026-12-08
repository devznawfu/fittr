// Readable messages for the sign-in error codes returned by /api/auth/google*
// (see openspec/changes/archive/2026-12-06-google-only-auth/design.md, "Error mapping").
const MESSAGES = {
  GOOGLE_NOT_CONFIGURED:
    "Google sign-in isn't set up on this server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the backend .env (see backend/.env.example).",
  CSRF_DETECTED: "Your sign-in link expired or was tampered with. Please try again.",
  MISSING_OAUTH_CODE: "Google didn't send a sign-in code back. Please try again.",
  OAUTH_EXCHANGE_FAILED: "Google rejected the sign-in (the link may have been used already). Please try again.",
  OAUTH_UPSTREAM_ERROR: "We couldn't reach Google right now. Please try again in a moment.",
  INVALID_ID_TOKEN: "We couldn't verify your Google sign-in. Please try again.",
  EMAIL_NOT_VERIFIED: "Your Google account's email isn't verified yet. Verify it with Google, then try again.",
  ACCOUNT_CONFLICT: "This email is already linked to a different Google account.",
};

export function describeSignInError(err) {
  if (err && MESSAGES[err.code]) return MESSAGES[err.code];
  return (err && err.message) || "Sign-in failed. Please try again.";
}
