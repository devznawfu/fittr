import React, { useState } from "react";
import Layout from "../components/Layout";
import GoogleSignInButton from "../components/GoogleSignInButton";
import { useAuth } from "../hooks/useAuth";
import { describeSignInError } from "../lib/authErrors";

// Sign-in is Google-only (CLAUDE.md section 3.1): no passwords, no register form.
export default function LoginPage() {
  const { signInWithGoogle } = useAuth();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGoogleLogin = async () => {
    setError("");
    setLoading(true);
    try {
      await signInWithGoogle();
      // Browser is navigating to Google; leave the button in its loading state.
    } catch (err) {
      setError(describeSignInError(err));
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-md mx-auto pt-8 pb-16">
        <div className="bg-[#F2ECE0]/60 p-8 rounded-2xl border border-[#3B322C]/10">
          <div className="text-center mb-6">
            <span className="font-semibold text-lg text-[#3B322C]">fittr</span>
            <h1 className="text-2xl font-semibold text-[#3B322C] mt-2">Sign in</h1>
            <p className="text-xs text-[#3B322C]/60 mt-1">
              Use your Google account. New here? The same button creates your wardrobe.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-[#E27D60]/10 border border-[#E27D60]/30 text-xs text-[#3B322C]"
            >
              {error}
            </div>
          )}

          <GoogleSignInButton onClick={handleGoogleLogin} loading={loading} />

          <p className="text-[11px] text-[#3B322C]/50 text-center mt-4 leading-relaxed">
            fittr never sees your Google password. We only receive your name, email and
            profile photo after Google verifies you.
          </p>
        </div>
      </div>
    </Layout>
  );
}
