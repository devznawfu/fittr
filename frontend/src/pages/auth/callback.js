import React, { useEffect, useState, useRef } from "react";
import { useRouter } from "next/router";
import Layout from "../../components/Layout";
import { authApi, setStoredAccessToken } from "../../lib/api";
import { useAuth } from "../../hooks/useAuth";

export default function AuthCallbackPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [status, setStatus] = useState("Authenticating your session...");
  const [error, setError] = useState("");
  const hasAttemptedRef = useRef(false);

  useEffect(() => {
    if (!router.isReady || hasAttemptedRef.current) return;
    hasAttemptedRef.current = true;

    const { code, state, mock_google, email, name, error: oauthError } = router.query;

    if (oauthError) {
      setError(
        oauthError === "access_denied"
          ? "Google sign-in was cancelled."
          : `Google authentication error: ${oauthError}`
      );
      setStatus("Authentication cancelled");
      return;
    }

    async function completeOAuth() {
      try {
        const data = await authApi.handleGoogleCallback(
          code,
          state,
          mock_google === "true",
          email,
          name
        );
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
        setError(err.message || "Failed to complete authentication.");
        setStatus("Authentication error");
      }
    }

    completeOAuth();
  }, [router.isReady, router.query, refreshUser, router]);

  return (
    <Layout>
      <div className="max-w-md mx-auto py-20 text-center">
        <div className="bg-[#F2ECE0]/60 p-8 rounded-2xl border border-[#3B322C]/10">
          <div className="w-10 h-10 mx-auto rounded-full bg-[#85A389]/20 flex items-center justify-center mb-4">
            <span className="w-2.5 h-2.5 rounded-full bg-[#85A389] animate-ping"></span>
          </div>

          <h2 className="text-base font-semibold text-[#3B322C] mb-2">
            {error ? "Authentication Interrupted" : status}
          </h2>

          {error ? (
            <div className="space-y-4">
              <p className="text-xs text-[#E27D60]">{error}</p>
              <button
                onClick={() => router.push("/login")}
                className="px-4 py-2 rounded-xl bg-[#3B322C] text-[#F9F6F0] text-xs font-medium"
              >
                Return to Login
              </button>
            </div>
          ) : (
            <p className="text-xs text-[#3B322C]/60">
              Synchronizing your wardrobe profile securely...
            </p>
          )}
        </div>
      </div>
    </Layout>
  );
}

