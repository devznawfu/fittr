import React, { useState, useEffect } from "react";
import Link from "next/link";
import Layout from "../components/Layout";
import OutfitCard from "../components/OutfitCard";
import { outfitsApi } from "../lib/api";

export default function HistoryPage() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const data = await outfitsApi.getHistory();
      setHistory(data.history || []);
    } catch (err) {
      console.error("Failed to load outfit history:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleFeedback = async (outfitId, status) => {
    try {
      await outfitsApi.submitFeedback(outfitId, status);
      setHistory((prev) =>
        prev.map((o) => (o.id === outfitId ? { ...o, status } : o))
      );
    } catch (err) {
      alert("Failed to submit feedback: " + err.message);
    }
  };

  const handleToggleFavorite = async (outfitId, isFav) => {
    try {
      await outfitsApi.toggleFavorite(outfitId, isFav);
      setHistory((prev) =>
        prev.map((o) => (o.id === outfitId ? { ...o, is_favorite: isFav } : o))
      );
    } catch (err) {
      alert("Failed to update favorite: " + err.message);
    }
  };

  return (
    <Layout>
      <div className="space-y-8 pb-16">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#3B322C]/10 pb-6">
          <div>
            <h1 className="text-2xl font-semibold text-[#3B322C]">Outfit History & Logs</h1>
            <p className="text-xs text-[#3B322C]/60 mt-1">
              Complete archive of past AI outfit generations, wear signals, and training feedback.
            </p>
          </div>

          <Link
            href="/roulette"
            className="px-4 py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 self-start sm:self-center"
          >
            Roll Next Look
          </Link>
        </div>

        {/* Outfit Grouping Cards */}
        {loading ? (
          <div className="py-20 text-center text-xs text-[#3B322C]/50">
            Loading outfit history log...
          </div>
        ) : history.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {history.map((outfit) => (
              <OutfitCard
                key={outfit.id}
                outfit={outfit}
                onToggleFavorite={handleToggleFavorite}
                showFeedbackActions={true}
                onFeedback={handleFeedback}
              />
            ))}
          </div>
        ) : (
          <div className="p-16 rounded-2xl bg-[#F2ECE0]/40 border border-[#3B322C]/10 text-center space-y-3">
            <h3 className="text-sm font-semibold text-[#3B322C]">No outfit history recorded</h3>
            <p className="text-xs text-[#3B322C]/60 max-w-sm mx-auto">
              Generated looks and your wear signals will automatically accumulate here.
            </p>
            <div className="pt-2">
              <Link
                href="/roulette"
                className="px-4 py-2 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold"
              >
                Generate First Outfit
              </Link>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

