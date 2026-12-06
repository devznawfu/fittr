import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layout from "../../../components/Layout";
import { outfitsApi } from "../../../lib/api";

export default function RouletteResultPage() {
  const router = useRouter();
  const { id } = router.query;

  const [outfit, setOutfit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;

    async function loadOutfit() {
      try {
        const data = await outfitsApi.getOutfit(id);
        setOutfit(data.outfit);
      } catch (err) {
        setError(err.message || "Outfit record not found.");
      } finally {
        setLoading(false);
      }
    }

    loadOutfit();
  }, [id]);

  const handleFeedback = async (status) => {
    try {
      await outfitsApi.submitFeedback(id, status);
      setFeedbackSubmitted(status);
      setOutfit((prev) => ({ ...prev, status }));
    } catch (err) {
      alert("Failed to submit feedback: " + err.message);
    }
  };

  const handleToggleFavorite = async () => {
    try {
      const nextState = !outfit.is_favorite;
      await outfitsApi.toggleFavorite(id, nextState);
      setOutfit((prev) => ({ ...prev, is_favorite: nextState }));
    } catch (err) {
      alert("Failed to update favorite: " + err.message);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="py-24 text-center text-xs text-[#3B322C]/50">
          Synthesizing flatlay composition...
        </div>
      </Layout>
    );
  }

  if (error || !outfit) {
    return (
      <Layout>
        <div className="py-16 text-center space-y-4">
          <p className="text-xs text-[#E27D60]">{error || "Outfit not found."}</p>
          <Link href="/roulette" className="text-xs text-[#3B322C] underline">
            Return to Roulette
          </Link>
        </div>
      </Layout>
    );
  }

  const items = outfit.items || [];
  // Sort items logically into flatlay stack order:
  // Outerwear -> Upperwear -> Lowerwear -> Footwear -> Accessories
  const categoryOrder = { outerwear: 1, upperwear: 2, lowerwear: 3, footwear: 4, accessories: 5 };
  const sortedItems = [...items].sort((a, b) => {
    const orderA = categoryOrder[a.category] || 99;
    const orderB = categoryOrder[b.category] || 99;
    return orderA - orderB;
  });

  return (
    <Layout>
      <div className="max-w-2xl mx-auto py-8">
        {/* Top Navigation & Status */}
        <div className="flex items-center justify-between mb-6">
          <Link href="/roulette" className="text-xs text-[#3B322C]/60 hover:text-[#3B322C]">
            &larr; Back to Roulette
          </Link>

          <button
            onClick={handleToggleFavorite}
            className={`flex items-center space-x-1.5 text-xs px-3 py-1 rounded-full border transition-colors ${
              outfit.is_favorite
                ? "bg-[#E27D60]/15 text-[#E27D60] border-[#E27D60]/30 font-medium"
                : "bg-[#F9F6F0] text-[#3B322C]/60 border-[#3B322C]/15 hover:border-[#3B322C]/40"
            }`}
          >
            <span>{outfit.is_favorite ? "★ Starred" : "☆ Save Favorite"}</span>
          </button>
        </div>

        {/* Header Title */}
        <div className="text-center mb-8">
          <span className="text-xs uppercase tracking-widest text-[#85A389] font-semibold">
            {outfit.occasion || "Casual"} Look
          </span>
          <h1 className="text-3xl font-semibold text-[#3B322C] mt-1">
            {outfit.name || "Curated Outfit"}
          </h1>
          <div className="flex items-center justify-center space-x-2 text-xs text-[#3B322C]/60 mt-2">
            <span>
              {typeof outfit.weather_context?.temperature === "number"
                ? [
                    `${Math.round(outfit.weather_context.temperature)}°C`,
                    outfit.weather_context.condition,
                    outfit.weather_context.location,
                  ].filter(Boolean).join(" • ")
                : "Weather not recorded"}
            </span>
          </div>
        </div>

        {/* Feedback Signal Banner */}
        {feedbackSubmitted && (
          <div className="mb-6 p-3 rounded-xl bg-[#85A389]/15 border border-[#85A389]/30 text-xs text-[#85A389] font-medium text-center">
            Saved as <strong>{feedbackSubmitted}</strong>.{" "}
            {feedbackSubmitted === "rejected"
              ? "Fittr will steer away from these pieces together."
              : "Your taste profile updates in the background for the next mix."}
          </div>
        )}

        {/* FLATLAY STACK OF CLOTHES */}
        <div className="bg-[#F2ECE0]/60 rounded-2xl border border-[#3B322C]/10 p-8 mb-8 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {sortedItems.map((item) => (
              <Link
                key={item.id}
                href={`/wardrobe/item/${item.id}`}
                className="group p-4 rounded-xl bg-[#F9F6F0] border border-[#3B322C]/5 hover:border-[#85A389]/50 transition-colors flex items-center space-x-4"
              >
                <div className="w-20 h-20 flex-shrink-0 flex items-center justify-center bg-transparent">
                  <img
                    src={item.processed_image_url || item.raw_image_url}
                    alt={item.name}
                    className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src =
                        "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 24 24' fill='none' stroke='%2385A389' stroke-width='1.5'><path d='M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z'/></svg>";
                    }}
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <span className="text-[10px] uppercase font-semibold text-[#85A389] tracking-wider block">
                    {item.category}
                  </span>
                  <h3 className="text-xs font-semibold text-[#3B322C] truncate mt-0.5">
                    {item.name}
                  </h3>
                  <div className="flex items-center space-x-2 mt-1 text-[11px] text-[#3B322C]/60 capitalize">
                    <span>{item.color}</span>
                    {item.subcategory && (
                      <>
                        <span>•</span>
                        <span>{item.subcategory}</span>
                      </>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* EQUAL-WEIGHT TEXT ACTIONS: "Reject", "Worn", "Accept" */}
        <div className="border-t border-b border-[#3B322C]/10 py-6 my-6">
          <div className="text-[11px] text-center text-[#3B322C]/50 uppercase tracking-wider mb-4">
            Outfit Decision Loop
          </div>

          <div className="flex items-center justify-center divide-x divide-[#3B322C]/15">
            {/* Action 1: Reject */}
            <button
              type="button"
              onClick={() => handleFeedback("rejected")}
              className={`flex-1 text-center py-2 text-xs font-medium transition-colors ${
                outfit.status === "rejected"
                  ? "text-[#E27D60] font-bold"
                  : "text-[#3B322C]/60 hover:text-[#3B322C]"
              }`}
            >
              {outfit.status === "rejected" ? "✓ Rejected" : "Reject"}
            </button>

            {/* Action 2: Worn */}
            <button
              type="button"
              onClick={() => handleFeedback("worn")}
              className={`flex-1 text-center py-2 text-xs font-medium transition-colors ${
                outfit.status === "worn"
                  ? "text-[#85A389] font-bold"
                  : "text-[#3B322C]/60 hover:text-[#85A389]"
              }`}
            >
              {outfit.status === "worn" ? "✓ Worn Today" : "Worn"}
            </button>

            {/* Action 3: Accept */}
            <button
              type="button"
              onClick={() => handleFeedback("accepted")}
              className={`flex-1 text-center py-2 text-xs font-medium transition-colors ${
                outfit.status === "accepted"
                  ? "text-[#E27D60] font-bold"
                  : "text-[#3B322C]/60 hover:text-[#E27D60]"
              }`}
            >
              {outfit.status === "accepted" ? "✓ Accepted" : "Accept"}
            </button>
          </div>
        </div>

        {/* Spin Again CTA */}
        <div className="text-center pt-2">
          <Link
            href="/roulette"
            className="inline-block px-6 py-2.5 rounded-xl bg-[#F2ECE0] text-[#3B322C] text-xs font-medium border border-[#3B322C]/15 hover:border-[#3B322C]/35 transition-colors"
          >
            Spin A Different Combination &rarr;
          </Link>
        </div>
      </div>
    </Layout>
  );
}

