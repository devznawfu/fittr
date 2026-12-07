import React, { useEffect, useState, useRef } from "react";
import { useRouter } from "next/router";
import ZineShell from "../../components/zine/ZineShell";
import { authApi, setStoredAccessToken } from "../../lib/api";
import { useAuth } from "../../hooks/useAuth";
import { describeSignInError } from "../../lib/authErrors";

export default function AuthCallbackPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [error, setError] = useState("");
  const hasAttemptedRef = useRef(false);

  useEffect(() => {
    if (!router.isReady || hasAttemptedRef.current) return;
    hasAttemptedRef.current = true;

    const { code, state, error: oauthError } = router.query;

    if (oauthError) {
      setError(
        oauthError === "access_denied"
          ? "Google sign-in was cancelled."
          : `Google authentication error: ${oauthError}`
      );
      return;
    }

    async function completeOAuth() {
      try {
        const data = await authApi.handleGoogleCallback(code, state);
        if (data.access_token) {
          setStoredAccessToken(data.access_token);
          const user = await refreshUser();
          if (user && !user.onboarding_completed) {
            router.push("/onboarding");
          } else {
            router.push("/dashboard");
          }
        } else {
          throw new Error("No access token returned from authorization.");
        }
      } catch (err) {
        setError(describeSignInError(err));
      }
    }

    completeOAuth();
  }, [router.isReady, router.query, refreshUser, router]);

  return (
    <ZineShell title="Signing in" requireAuth={false} nav={false}>
      <section aria-live="polite" className="zine-receipt zine-rot mt-10 px-5 pt-5" style={{ "--r": "-1deg" }}>
        <p className="zine-display text-2xl text-center">fittr</p>
        <p className="text-[10px] text-center text-zine-ink-muted uppercase tracking-widest">members&apos; entrance</p>
        <div className="zine-dashed my-3" />
        {error ? (
          <div className="space-y-3 text-xs">
            <p className="zine-stamp text-lg">Not signed in</p>
            <p>{error}</p>
            <button type="button" onClick={() => router.push("/login")} className="zine-btn zine-btn-primary w-full">
              Try again
            </button>
          </div>
        ) : (
          <p className="zine-note text-xl text-center pb-2">checking your pass with Google...</p>
        )}
      </section>
    </ZineShell>
  );
}
