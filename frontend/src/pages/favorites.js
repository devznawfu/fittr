import React, { useState, useEffect } from "react";
import Link from "next/link";
import Layout from "../components/Layout";
import OutfitCard from "../components/OutfitCard";
import { outfitsApi } from "../lib/api";

export default function FavoritesPage() {
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadFavorites = async () => {
    setLoading(true);
    try {
      const data = await outfitsApi.getFavorites();
      setFavorites(data.favorites || []);
    } catch (err) {
      console.error("Failed to load favorites:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFavorites();
  }, []);

  const handleToggleFavorite = async (outfitId, isFav) => {
    try {
      await outfitsApi.toggleFavorite(outfitId, isFav);
      // Remove from view if unfavorited
      setFavorites((prev) => prev.filter((f) => f.id !== outfitId));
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
            <h1 className="text-2xl font-semibold text-[#3B322C]">Saved Favorite Outfits</h1>
            <p className="text-xs text-[#3B322C]/60 mt-1">
              Curated full outfit groupings you have starred for quick reference.
            </p>
          </div>

          <Link
            href="/roulette"
            className="px-4 py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 self-start sm:self-center"
          >
            Spin New Outfit
          </Link>
        </div>

        {/* Full Outfit Groupings List */}
        {loading ? (
          <div className="py-20 text-center text-xs text-[#3B322C]/50">
            Retrieving saved combinations...
          </div>
        ) : favorites.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {favorites.map((outfit) => (
              <OutfitCard
                key={outfit.id}
                outfit={outfit}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </div>
        ) : (
          <div className="p-16 rounded-2xl bg-[#F2ECE0]/40 border border-[#3B322C]/10 text-center space-y-3">
            <h3 className="text-sm font-semibold text-[#3B322C]">No favorites saved yet</h3>
            <p className="text-xs text-[#3B322C]/60 max-w-sm mx-auto">
              When the Roulette generates a look you love, click the star icon to keep it pinned here.
            </p>
            <div className="pt-2">
              <Link
                href="/roulette"
                className="px-4 py-2 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold"
              >
                Go to Roulette
              </Link>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

