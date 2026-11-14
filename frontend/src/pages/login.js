import React, { useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layout from "../components/Layout";
import { useAuth } from "../hooks/useAuth";
import { authApi } from "../lib/api";

export default function LoginPage() {
  const router = useRouter();
  const { login, register } = useAuth();
  const [tab, setTab] = useState(router.query.tab === "register" ? "register" : "login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forgot password state
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [devToken, setDevToken] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (tab === "register") {
        await register(email, password, name);
        router.push("/onboarding");
      } else {
        await login(email, password);
        router.push("/dashboard");
      }
    } catch (err) {
      setError(err.message || "Authentication failed. Please verify your credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      const data = await authApi.getGoogleAuthUrl();
      if (data.authorization_url) {
        window.location.href = data.authorization_url;
      }
    } catch (err) {
      setError("Google Auth initialization failed: " + err.message);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await authApi.forgotPassword(email);
      setForgotSent(true);
      if (data.dev_reset_token) {
        setDevToken(data.dev_reset_token);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGuestDemo = async () => {
    setLoading(true);
    setError("");
    try {
      // Try demo student login or auto-register demo user
      try {
        await login("demo_student@fittr.dev", "student123!");
        router.push("/dashboard");
      } catch (loginErr) {
        await register("demo_student@fittr.dev", "student123!", "Alex Demo");
        router.push("/onboarding");
      }
    } catch (err) {
      setError("Demo access failed: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-md mx-auto pt-8 pb-16">
        <div className="bg-[#F2ECE0]/60 p-8 rounded-2xl border border-[#3B322C]/10">
          {/* Header */}
          <div className="text-center mb-6">
            <span className="font-semibold text-lg text-[#3B322C]">fittr</span>
            <h1 className="text-2xl font-semibold text-[#3B322C] mt-2">
              {forgotMode ? "Reset Password" : tab === "login" ? "Welcome back" : "Create your wardrobe"}
            </h1>
            <p className="text-xs text-[#3B322C]/60 mt-1">
              {forgotMode
                ? "Enter your email to receive recovery instructions."
                : tab === "login"
                ? "Sign in to curate and mix your outfits"
                : "Organize your digital clothes with AI"}
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-[#E27D60]/10 border border-[#E27D60]/30 text-xs text-[#E27D60]">
              {error}
            </div>
          )}

          {forgotMode ? (
            <div>
              {forgotSent ? (
                <div className="text-center py-4">
                  <div className="text-xs text-[#85A389] font-medium mb-3">
                    Recovery link dispatched!
                  </div>
                  {devToken && (
                    <div className="p-3 bg-[#F9F6F0] rounded-lg text-[11px] text-[#3B322C]/80 border border-[#3B322C]/10 break-all mb-4">
                      Demo Reset Token: <span className="font-mono">{devToken}</span>
                    </div>
                  )}
                  <button
                    onClick={() => {
                      setForgotMode(false);
                      setForgotSent(false);
                    }}
                    className="text-xs text-[#E27D60] font-medium hover:underline"
                  >
                    Back to Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#3B322C] mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@university.edu"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#F9F6F0] border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 transition-colors"
                  >
                    {loading ? "Sending..." : "Send Reset Link"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setForgotMode(false)}
                    className="w-full text-center text-xs text-[#3B322C]/60 hover:text-[#3B322C] pt-2"
                  >
                    Cancel
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div>
              {/* Tab Selector */}
              <div className="flex border-b border-[#3B322C]/10 mb-6">
                <button
                  type="button"
                  onClick={() => setTab("login")}
                  className={`flex-1 pb-2 text-xs font-medium transition-colors ${
                    tab === "login"
                      ? "text-[#E27D60] border-b-2 border-[#E27D60]"
                      : "text-[#3B322C]/50 hover:text-[#3B322C]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setTab("register")}
                  className={`flex-1 pb-2 text-xs font-medium transition-colors ${
                    tab === "register"
                      ? "text-[#E27D60] border-b-2 border-[#E27D60]"
                      : "text-[#3B322C]/50 hover:text-[#3B322C]"
                  }`}
                >
                  Create Account
                </button>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                {tab === "register" && (
                  <div>
                    <label className="block text-xs font-medium text-[#3B322C] mb-1">
                      Your Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#F9F6F0] border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#3B322C] mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F9F6F0] border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[#3B322C]">
                      Password
                    </label>
                    {tab === "login" && (
                      <button
                        type="button"
                        onClick={() => setForgotMode(true)}
                        className="text-[11px] text-[#3B322C]/50 hover:text-[#E27D60]"
                      >
                        Forgot?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#F9F6F0] border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 transition-colors"
                >
                  {loading ? "Authenticating..." : tab === "login" ? "Sign In" : "Create Account"}
                </button>
              </form>

              {/* Divider */}
              <div className="relative my-6 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#3B322C]/10"></div>
                </div>
                <span className="relative bg-[#F2ECE0] px-3 text-[11px] text-[#3B322C]/40">
                  or continue with
                </span>
              </div>

              {/* Google OAuth & Demo Guest */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  className="w-full flex items-center justify-center space-x-2 py-2 rounded-xl bg-[#F9F6F0] border border-[#3B322C]/15 text-xs font-medium text-[#3B322C] hover:border-[#3B322C]/35 transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path
                      fill="currentColor"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="currentColor"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="currentColor"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="currentColor"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>Google Account</span>
                </button>

                <button
                  type="button"
                  onClick={handleGuestDemo}
                  className="w-full py-2 text-center text-xs text-[#85A389] hover:underline"
                >
                  Quick Explore (Demo Student Mode)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}

