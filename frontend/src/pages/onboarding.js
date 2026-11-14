import React, { useState } from "react";
import { useRouter } from "next/router";
import Layout from "../components/Layout";
import { useAuth } from "../hooks/useAuth";
import { userApi } from "../lib/api";

const BODY_TYPES = [
  { id: "rectangle", label: "Rectangle", desc: "Balanced proportions, subtle waist definition" },
  { id: "athletic", label: "Athletic / V-Taper", desc: "Broader shoulders, tapered waist" },
  { id: "pear", label: "Pear", desc: "Hips and thighs wider than shoulders" },
  { id: "hourglass", label: "Hourglass", desc: "Equally proportioned chest & hips with defined waist" },
  { id: "inverted-triangle", label: "Inverted Triangle", desc: "Strong shoulders with slim waist & hips" },
  { id: "relaxed", label: "Relaxed / Oval", desc: "Softer silhouette, focus on comfort and drape" },
];

const STYLE_PREFERENCES = [
  { id: "minimalist", label: "Minimalist", desc: "Clean lines, muted earth tones, zero clutter" },
  { id: "casual", label: "Everyday Casual", desc: "Relaxed denim, cotton tees, easy sneakers" },
  { id: "smart-casual", label: "Smart Casual", desc: "Overshirts, tailored trousers, understated knits" },
  { id: "streetwear", label: "Streetwear", desc: "Boxy silhouettes, statement outerwear, skate shoes" },
  { id: "classic", label: "Classic Tailored", desc: "Timeless blazers, crisp button-downs, leather boots" },
  { id: "vintage", label: "Vintage / Retro", desc: "Textured corduroys, retro washes, relaxed fits" },
];

const TOP_SIZES = ["XS", "S", "M", "L", "XL", "XXL"];
const BOTTOM_SIZES = ["28", "30", "32", "34", "36", "38"];
const SHOE_SIZES = ["7", "8", "9", "10", "11", "12"];

export default function OnboardingPage() {
  const router = useRouter();
  const { user, updateUser } = useAuth();

  const [step, setStep] = useState(1);
  const [bodyType, setBodyType] = useState("athletic");
  const [stylePreference, setStylePreference] = useState("minimalist");
  const [topSize, setTopSize] = useState("M");
  const [bottomSize, setBottomSize] = useState("32");
  const [shoeSize, setShoeSize] = useState("10");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleNext = () => {
    if (step < 3) {
      setStep(step + 1);
    }
  };

  const handleBack = () => {
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const handleComplete = async () => {
    setLoading(true);
    setError("");

    try {
      const data = await userApi.saveOnboarding({
        body_type: bodyType,
        style_preference: stylePreference,
        sizes: {
          tops: topSize,
          bottoms: bottomSize,
          shoes: shoeSize,
        },
      });

      if (data.user) {
        updateUser(data.user);
      }
      router.push("/dashboard");
    } catch (err) {
      setError(err.message || "Failed to save style profile.");
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-xl mx-auto py-8">
        {/* Horizontal Dot Progress */}
        <div className="flex items-center justify-center space-x-3 mb-10">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className={`h-2 rounded-full transition-all duration-300 ${
                i === step
                  ? "w-8 bg-[#E27D60]"
                  : i < step
                  ? "w-2 bg-[#85A389]"
                  : "w-2 bg-[#3B322C]/15"
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="mb-6 p-3 rounded-lg bg-[#E27D60]/10 border border-[#E27D60]/30 text-xs text-[#E27D60] text-center">
            {error}
          </div>
        )}

        {/* Step 1: Body Type */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="text-center">
              <span className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
                Question 1 of 3
              </span>
              <h2 className="text-2xl font-semibold text-[#3B322C] mt-1">
                What is your body silhouette?
              </h2>
              <p className="text-xs text-[#3B322C]/60 mt-1">
                Fittr uses this to calculate proportional outfit drape and tailoring recommendations.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {BODY_TYPES.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBodyType(b.id)}
                  className={`p-4 rounded-xl text-left border transition-all ${
                    bodyType === b.id
                      ? "border-[#E27D60] bg-[#E27D60]/10"
                      : "border-[#3B322C]/10 bg-[#F2ECE0]/60 hover:bg-[#F2ECE0]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#3B322C]">{b.label}</span>
                    {bodyType === b.id && (
                      <span className="w-2 h-2 rounded-full bg-[#E27D60]"></span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#3B322C]/65 mt-1.5 leading-relaxed">
                    {b.desc}
                  </p>
                </button>
              ))}
            </div>

            <div className="flex justify-end pt-4">
              <button
                type="button"
                onClick={handleNext}
                className="px-6 py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 transition-colors"
              >
                Continue &rarr;
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Style Preference */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="text-center">
              <span className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
                Question 2 of 3
              </span>
              <h2 className="text-2xl font-semibold text-[#3B322C] mt-1">
                What is your core style aesthetic?
              </h2>
              <p className="text-xs text-[#3B322C]/60 mt-1">
                This primes the OpenFashionCLIP recommendation engine to weight your closet pairings.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {STYLE_PREFERENCES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStylePreference(s.id)}
                  className={`p-4 rounded-xl text-left border transition-all ${
                    stylePreference === s.id
                      ? "border-[#85A389] bg-[#85A389]/15"
                      : "border-[#3B322C]/10 bg-[#F2ECE0]/60 hover:bg-[#F2ECE0]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#3B322C]">{s.label}</span>
                    {stylePreference === s.id && (
                      <span className="w-2 h-2 rounded-full bg-[#85A389]"></span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#3B322C]/65 mt-1.5 leading-relaxed">
                    {s.desc}
                  </p>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-4">
              <button
                type="button"
                onClick={handleBack}
                className="text-xs text-[#3B322C]/60 hover:text-[#3B322C]"
              >
                &larr; Back
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="px-6 py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 transition-colors"
              >
                Continue &rarr;
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Sizes */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="text-center">
              <span className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
                Question 3 of 3
              </span>
              <h2 className="text-2xl font-semibold text-[#3B322C] mt-1">
                Your standard fit sizing
              </h2>
              <p className="text-xs text-[#3B322C]/60 mt-1">
                Helps flag garment fit compatibility across your collection.
              </p>
            </div>

            <div className="bg-[#F2ECE0]/60 p-6 rounded-2xl border border-[#3B322C]/10 space-y-6">
              {/* Tops */}
              <div>
                <label className="block text-xs font-semibold text-[#3B322C] mb-2">
                  Tops / Outerwear Size
                </label>
                <div className="flex flex-wrap gap-2">
                  {TOP_SIZES.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setTopSize(size)}
                      className={`px-4 py-2 rounded-xl text-xs font-medium border transition-colors ${
                        topSize === size
                          ? "bg-[#3B322C] text-[#F9F6F0] border-[#3B322C]"
                          : "bg-[#F9F6F0] text-[#3B322C] border-[#3B322C]/15 hover:border-[#3B322C]/40"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bottoms */}
              <div>
                <label className="block text-xs font-semibold text-[#3B322C] mb-2">
                  Bottoms / Waist Size (in)
                </label>
                <div className="flex flex-wrap gap-2">
                  {BOTTOM_SIZES.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setBottomSize(size)}
                      className={`px-4 py-2 rounded-xl text-xs font-medium border transition-colors ${
                        bottomSize === size
                          ? "bg-[#3B322C] text-[#F9F6F0] border-[#3B322C]"
                          : "bg-[#F9F6F0] text-[#3B322C] border-[#3B322C]/15 hover:border-[#3B322C]/40"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              {/* Shoes */}
              <div>
                <label className="block text-xs font-semibold text-[#3B322C] mb-2">
                  Footwear Size (US)
                </label>
                <div className="flex flex-wrap gap-2">
                  {SHOE_SIZES.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setShoeSize(size)}
                      className={`px-4 py-2 rounded-xl text-xs font-medium border transition-colors ${
                        shoeSize === size
                          ? "bg-[#3B322C] text-[#F9F6F0] border-[#3B322C]"
                          : "bg-[#F9F6F0] text-[#3B322C] border-[#3B322C]/15 hover:border-[#3B322C]/40"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4">
              <button
                type="button"
                onClick={handleBack}
                className="text-xs text-[#3B322C]/60 hover:text-[#3B322C]"
              >
                &larr; Back
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleComplete}
                className="px-8 py-3 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 transition-colors"
              >
                {loading ? "Personalizing Wardrobe..." : "Enter Your Wardrobe"}
              </button>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

