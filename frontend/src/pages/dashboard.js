import React, { useEffect, useState } from "react";
import Link from "next/link";
import Layout from "../components/Layout";
import WeatherChip from "../components/WeatherChip";
import OutfitCard from "../components/OutfitCard";
import { useAuth } from "../hooks/useAuth";
import { itemsApi, outfitsApi, analyticsApi } from "../lib/api";

const CATEGORIES = [
  { slug: "upperwear", label: "Upperwear", hint: "Tees, shirts & knits" },
  { slug: "lowerwear", label: "Lowerwear", hint: "Trousers, denim & shorts" },
  { slug: "footwear", label: "Footwear", hint: "Sneakers, boots & loafers" },
  { slug: "outerwear", label: "Outerwear", hint: "Jackets, coats & overshirts" },
  { slug: "accessories", label: "Accessories", hint: "Belts, bags & accents" },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const [itemsCount, setItemsCount] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [analytics, setAnalytics] = useState(null);
  const [recentOutfits, setRecentOutfits] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboardData() {
      try {
        const [itemsRes, histRes, favRes, analyticsRes] = await Promise.allSettled([
          itemsApi.getItems(),
          outfitsApi.getHistory(),
          outfitsApi.getFavorites(),
          analyticsApi.getWardrobeAnalytics(30),
        ]);

        if (itemsRes.status === "fulfilled") {
          const items = itemsRes.value.items || [];
          setItemsCount(items.length);
          setReviewCount(items.filter((it) => it.needs_review).length);
        }

        if (histRes.status === "fulfilled") {
          setRecentOutfits((histRes.value.history || []).slice(0, 2));
        }

        if (favRes.status === "fulfilled") {
          setFavorites((favRes.value.favorites || []).slice(0, 2));
        }

        if (analyticsRes.status === "fulfilled") {
          setAnalytics(analyticsRes.value.analytics || null);
        }
      } catch (err) {
        console.error("Dashboard data load error:", err);
      } finally {
        setLoading(false);
      }
    }

    loadDashboardData();
  }, []);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  return (
    <Layout>
      <div className="space-y-10 pb-16">
        {/* Top Greeting & Weather Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-[#3B322C]/10 pb-8">
          <div>
            <span className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
              Daily Hub
            </span>
            <h1 className="text-3xl font-semibold text-[#3B322C] mt-1">
              {getGreeting()}, {user?.name || "Friend"}
            </h1>
            <p className="text-xs text-[#3B322C]/60 mt-1">
              {itemsCount > 0
                ? `You have ${itemsCount} garments indexed in your digital closet.`
                : "Your digital wardrobe is ready for its first garments."}
            </p>

            {/* Closet Utilization Metric Chip */}
            {analytics && (
              <div className="mt-3">
                <Link
                  href="/analytics"
                  className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-[#85A389]/15 border border-[#85A389]/30 text-xs font-semibold text-[#85A389] hover:bg-[#85A389]/25 transition-colors"
                >
                  <span className="w-2 h-2 rounded-full bg-[#85A389]"></span>
                  <span>{analytics.utilization_rate}% Closet Utilization (30d)</span>
                  <span className="text-[#3B322C]/30">·</span>
                  <span className="text-xs font-normal text-[#3B322C]/70">
                    {analytics.worn_items_count} of {analytics.total_items} worn
                  </span>
                  <span>&rarr;</span>
                </Link>
              </div>
            )}
          </div>

          <div className="w-full md:w-auto min-w-[280px]">
            <WeatherChip />
          </div>
        </div>

        {/* Needs Review Alert Banner if any items were auto-tagged with low confidence */}
        {reviewCount > 0 && (
          <div className="p-4 rounded-xl bg-[#E27D60]/10 border border-[#E27D60]/20 flex items-center justify-between">
            <div className="flex items-center space-x-3 text-xs text-[#3B322C]">
              <span className="w-2 h-2 rounded-full bg-[#E27D60]"></span>
              <span>
                <strong>{reviewCount} item{reviewCount > 1 ? "s" : ""}</strong> need tag confirmation. Review categories and colors to boost recommendation precision.
              </span>
            </div>
            <Link
              href="/wardrobe?needs_review=true"
              className="text-xs font-semibold text-[#E27D60] hover:underline"
            >
              Review Items &rarr;
            </Link>
          </div>
        )}

        {/* Category Navigation Tiles */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
              Wardrobe Categories
            </h2>
            <Link
              href="/wardrobe"
              className="text-xs text-[#3B322C]/60 hover:text-[#3B322C] transition-colors"
            >
              View Full Closet &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {CATEGORIES.map((cat) => (
              <Link
                key={cat.slug}
                href={`/${cat.slug}`}
                className="p-4 rounded-xl bg-[#F2ECE0]/60 border border-[#3B322C]/10 hover:border-[#85A389]/60 hover:bg-[#F2ECE0] transition-all flex flex-col justify-between"
              >
                <div>
                  <span className="text-xs font-semibold text-[#3B322C]">{cat.label}</span>
                  <p className="text-[11px] text-[#3B322C]/60 mt-1">{cat.hint}</p>
                </div>
                <div className="mt-4 flex items-center text-[10px] text-[#85A389] font-medium">
                  Browse &rarr;
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Advanced Styling & Wardrobe Features Banner */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            href="/capsule"
            className="p-5 rounded-xl bg-[#F9F6F0] border border-[#3B322C]/10 hover:border-[#E27D60]/50 transition-colors flex items-center justify-between group"
          >
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#E27D60] font-semibold block">
                Travel & Itinerary
              </span>
              <span className="text-base font-semibold text-[#3B322C] group-hover:text-[#E27D60] transition-colors mt-0.5 block">
                Capsule Wardrobe Planner
              </span>
              <p className="text-xs text-[#3B322C]/60 mt-1">
                Synthesize minimal interchangeable outfits for 2 to 14 days with weather adaptation.
              </p>
            </div>
            <span className="text-sm font-bold text-[#E27D60] ml-4 group-hover:translate-x-1 transition-transform">
              &rarr;
            </span>
          </Link>

          <Link
            href="/analytics"
            className="p-5 rounded-xl bg-[#F9F6F0] border border-[#3B322C]/10 hover:border-[#85A389]/50 transition-colors flex items-center justify-between group"
          >
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[#85A389] font-semibold block">
                Wardrobe Health
              </span>
              <span className="text-base font-semibold text-[#3B322C] group-hover:text-[#85A389] transition-colors mt-0.5 block">
                Closet Analytics & Dormant Pieces
              </span>
              <p className="text-xs text-[#3B322C]/60 mt-1">
                Discover unworn items, wear frequency rankings, and wardrobe palette distribution.
              </p>
            </div>
            <span className="text-sm font-bold text-[#85A389] ml-4 group-hover:translate-x-1 transition-transform">
              &rarr;
            </span>
          </Link>
        </div>

        {/* Quick Panels: Previously Locked-In & Favorites */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Previously Locked-In */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
                Previously Locked-In
              </h2>
              <Link href="/history" className="text-xs text-[#3B322C]/60 hover:text-[#3B322C]">
                History &rarr;
              </Link>
            </div>

            {recentOutfits.length > 0 ? (
              <div className="space-y-4">
                {recentOutfits.map((outfit) => (
                  <OutfitCard key={outfit.id} outfit={outfit} />
                ))}
              </div>
            ) : (
              <div className="p-8 rounded-xl bg-[#F2ECE0]/30 border border-[#3B322C]/10 text-center">
                <p className="text-xs text-[#3B322C]/50">No outfits locked in yet.</p>
                <Link
                  href="/roulette"
                  className="mt-2 inline-block text-xs text-[#E27D60] font-medium hover:underline"
                >
                  Spin your first outfit &rarr;
                </Link>
              </div>
            )}
          </div>

          {/* Favorites */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
                Saved Favorites
              </h2>
              <Link href="/favorites" className="text-xs text-[#3B322C]/60 hover:text-[#3B322C]">
                All Favorites &rarr;
              </Link>
            </div>

            {favorites.length > 0 ? (
              <div className="space-y-4">
                {favorites.map((outfit) => (
                  <OutfitCard key={outfit.id} outfit={outfit} />
                ))}
              </div>
            ) : (
              <div className="p-8 rounded-xl bg-[#F2ECE0]/30 border border-[#3B322C]/10 text-center">
                <p className="text-xs text-[#3B322C]/50">No favorite combinations starred yet.</p>
                <p className="text-[11px] text-[#3B322C]/40 mt-1">
                  Star outfits from the Roulette to save them here.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Prominent Bottom Banner CTA for Roulette */}
        <div className="rounded-2xl bg-gradient-to-r from-[#F2ECE0] via-[#F2ECE0] to-[#EAE0D0] border border-[#3B322C]/15 p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="space-y-1 text-center sm:text-left">
            <span className="text-[11px] uppercase tracking-wider text-[#E27D60] font-semibold">
              Daily Outfit Roulette
            </span>
            <h3 className="text-xl font-semibold text-[#3B322C]">
              Need something effortless for today?
            </h3>
            <p className="text-xs text-[#3B322C]/70 max-w-md">
              Let the AI engine mix your garments based on temperature, rain probability, and harmonic color balancing.
            </p>
          </div>

          <Link
            href="/roulette"
            className="whitespace-nowrap px-6 py-3.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 transition-colors"
          >
            Mix Today&apos;s Outfit &rarr;
          </Link>
        </div>
      </div>
    </Layout>
  );
}

