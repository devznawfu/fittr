import React from "react";
import Link from "next/link";
import Layout from "../components/Layout";
import LineArtHero from "../components/LineArtHero";
import { useAuth } from "../hooks/useAuth";
import { authApi } from "../lib/api";

export default function LandingPage() {
  const { isAuthenticated } = useAuth();

  const handleGoogleSignIn = async () => {
    try {
      const data = await authApi.getGoogleAuthUrl();
      if (data.authorization_url) {
        window.location.href = data.authorization_url;
      }
    } catch (err) {
      alert("Could not initialize Google authentication: " + err.message);
    }
  };

  return (
    <Layout>
      <div className="flex flex-col items-center justify-center pt-6 pb-16 text-center max-w-3xl mx-auto">
        {/* Minimalist Subtitle Pill */}
        <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-[#85A389]/15 text-[#85A389] text-xs font-medium mb-6">
          <span>AI-Powered Digital Wardrobe</span>
        </div>

        {/* Headline */}
        <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-[#3B322C] mb-4 leading-tight">
          Low-effort outfit coordination powered by computer vision.
        </h1>

        {/* Tagline */}
        <p className="text-base sm:text-lg text-[#3B322C]/70 font-normal max-w-xl mx-auto mb-8">
          Upload photos of your clothes. Fittr automatically segments, categorizes, and coordinates outfits based on weather, color harmony, and your feedback.
        </p>

        {/* Call to Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full max-w-md mb-12">
          <button
            onClick={handleGoogleSignIn}
            className="flex-1 w-full h-11 flex items-center justify-center space-x-2 px-4 rounded-xl bg-[#3B322C] text-[#F9F6F0] text-xs sm:text-sm font-medium hover:bg-[#3B322C]/90 transition-colors whitespace-nowrap"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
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
            <span>Sign in with Google</span>
          </button>

          <Link
            href="/login"
            className="flex-1 w-full h-11 flex items-center justify-center px-4 rounded-xl bg-[#F2ECE0] text-[#3B322C] text-xs sm:text-sm font-medium border border-[#3B322C]/10 hover:border-[#3B322C]/30 transition-colors whitespace-nowrap"
          >
            Email Login
          </Link>
        </div>

        {/* Hero Line Art Illustration */}
        <div className="w-full my-6">
          <LineArtHero />
        </div>

        {/* 3-Step Explainer: upload -> tag -> wear */}
        <div className="w-full pt-16 border-t border-[#3B322C]/10">
          <h2 className="text-xs uppercase tracking-widest text-[#85A389] font-semibold mb-8">
            How It Works
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-left">
            {/* Step 1 */}
            <div className="p-6 rounded-xl bg-[#F2ECE0]/50 border border-[#3B322C]/5">
              <div className="text-2xl font-light text-[#E27D60] mb-3">01</div>
              <h3 className="font-semibold text-sm text-[#3B322C] mb-1.5">Upload</h3>
              <p className="text-xs text-[#3B322C]/70 leading-relaxed">
                Snap raw photos of your garments on your bed or floor. No meticulous studio lighting required.
              </p>
            </div>

            {/* Step 2 */}
            <div className="p-6 rounded-xl bg-[#F2ECE0]/50 border border-[#3B322C]/5">
              <div className="text-2xl font-light text-[#85A389] mb-3">02</div>
              <h3 className="font-semibold text-sm text-[#3B322C] mb-1.5">Auto-Tag</h3>
              <p className="text-xs text-[#3B322C]/70 leading-relaxed">
                Computer vision isolates the clothing, extracts color palettes, and indexes OpenFashionCLIP embeddings.
              </p>
            </div>

            {/* Step 3 */}
            <div className="p-6 rounded-xl bg-[#F2ECE0]/50 border border-[#3B322C]/5">
              <div className="text-2xl font-light text-[#3B322C]/60 mb-3">03</div>
              <h3 className="font-semibold text-sm text-[#3B322C] mb-1.5">Wear</h3>
              <p className="text-xs text-[#3B322C]/70 leading-relaxed">
                Spin the Daily Roulette to get weather-adaptive, color-harmonized recommendations tailored to your style.
              </p>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

