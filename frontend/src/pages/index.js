import React, { useState } from "react";
import Layout from "../components/Layout";
import LineArtHero from "../components/LineArtHero";
import GoogleSignInButton from "../components/GoogleSignInButton";
import { useAuth } from "../hooks/useAuth";
import { describeSignInError } from "../lib/authErrors";

export default function LandingPage() {
  const { signInWithGoogle } = useAuth();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setError("");
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(describeSignInError(err));
      setLoading(false);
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

        {/* Call to Action: sign-in is Google-only */}
        <div className="w-full max-w-xs mb-12">
          <GoogleSignInButton onClick={handleGoogleSignIn} loading={loading} />
          {error && (
            <p role="alert" className="mt-3 text-xs text-[#3B322C] bg-[#E27D60]/10 border border-[#E27D60]/30 rounded-lg p-2.5">
              {error}
            </p>
          )}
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

