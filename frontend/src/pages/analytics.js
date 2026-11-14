import React, { useState, useEffect } from "react";
import Link from "next/link";
import Layout from "../components/Layout";
import { analyticsApi } from "../lib/api";

const WINDOWS = [
  { days: 30, label: "Last 30 Days" },
  { days: 90, label: "Last 90 Days" },
  { days: 365, label: "Full Year" },
];

export default function AnalyticsPage() {
  const [selectedWindow, setSelectedWindow] = useState(30);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [rankingTab, setRankingTab] = useState("most"); // "most" | "least"

  useEffect(() => {
    async function loadAnalytics() {
      setLoading(true);
      setError(null);
      try {
        const res = await analyticsApi.getWardrobeAnalytics(selectedWindow);
        setAnalytics(res.analytics);
      } catch (err) {
        setError(err.message || "Failed to load wardrobe analytics.");
      } finally {
        setLoading(false);
      }
    }
    loadAnalytics();
  }, [selectedWindow]);

  return (
    <Layout>
      <div className="space-y-8 pb-16">
        {/* Header with Window Selector */}
        <div className="flex flex-col md:flex-row md:items-end justify-between border-b border-[#3B322C]/10 pb-6 gap-4">
          <div>
            <div className="flex items-center space-x-2 text-xs uppercase tracking-wider text-[#85A389] font-semibold">
              <span>Wardrobe Intelligence</span>
              <span>·</span>
              <span>Usage Telemetry</span>
            </div>
            <h1 className="text-3xl font-semibold text-[#3B322C] mt-1 tracking-tight">
              Closet Utilization & Analytics
            </h1>
            <p className="text-sm text-[#3B322C]/60 mt-1 max-w-xl">
              Track garment wear cycles, discover forgotten dormant pieces, and explore the
              chromatic balance of your personal wardrobe.
            </p>
          </div>

          {/* Time Window Buttons */}
          <div className="flex items-center bg-[#F9F6F0] p-1 border border-[#3B322C]/15 rounded-lg space-x-1 shrink-0">
            {WINDOWS.map((win) => (
              <button
                key={win.days}
                type="button"
                onClick={() => setSelectedWindow(win.days)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  selectedWindow === win.days
                    ? "bg-[#3B322C] text-[#F9F6F0] font-semibold"
                    : "text-[#3B322C]/70 hover:text-[#3B322C]"
                }`}
              >
                {win.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-4 bg-[#E27D60]/10 border border-[#E27D60]/20 rounded-xl text-xs text-[#E27D60]">
            {error}
          </div>
        )}

        {loading && (
          <div className="py-20 text-center">
            <span className="text-xs uppercase tracking-wider text-[#3B322C]/40 font-semibold animate-pulse">
              Aggregating closet wear data...
            </span>
          </div>
        )}

        {!loading && analytics && (
          <div className="space-y-8 animate-fadeIn">
            {/* Top Metrics Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Utilization Circular / Big Stat Card */}
              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-6 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider font-semibold text-[#3B322C]/60">
                    Closet Utilization
                  </span>
                  <span className="text-[11px] text-[#85A389] font-medium">
                    {selectedWindow}d Window
                  </span>
                </div>

                <div className="my-4 flex items-baseline space-x-3">
                  <span className="text-5xl font-bold tracking-tight text-[#E27D60]">
                    {analytics.utilization_rate}%
                  </span>
                  <span className="text-xs text-[#3B322C]/60">
                    {analytics.worn_items_count} of {analytics.total_items} items worn
                  </span>
                </div>

                {/* Progress bar indicator */}
                <div className="space-y-1.5">
                  <div className="w-full bg-[#3B322C]/10 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-[#E27D60] h-2 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, analytics.utilization_rate)}%` }}
                    ></div>
                  </div>
                  <div className="flex justify-between text-[10px] text-[#3B322C]/50">
                    <span>0%</span>
                    <span>50% Target</span>
                    <span>100%</span>
                  </div>
                </div>
              </div>

              {/* Total Wears & Activity */}
              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-6 flex flex-col justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-[#3B322C]/60">
                  Total Wear Events Logged
                </span>
                <div className="my-4">
                  <span className="text-5xl font-bold tracking-tight text-[#3B322C]">
                    {analytics.total_wears}
                  </span>
                  <span className="text-xs text-[#3B322C]/60 block mt-1">
                    Logged across accepted outfit pairings
                  </span>
                </div>
                <div className="text-xs text-[#85A389] flex items-center space-x-1">
                  <span>✓ Data feeds dynamic AI styling reinforcement</span>
                </div>
              </div>

              {/* Dormant Items Stat */}
              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-6 flex flex-col justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold text-[#3B322C]/60">
                  Dormant Pieces (&gt;60d Idle)
                </span>
                <div className="my-4">
                  <span className="text-5xl font-bold tracking-tight text-[#3B322C]/80">
                    {analytics.dormant_count}
                  </span>
                  <span className="text-xs text-[#3B322C]/60 block mt-1">
                    Unworn or forgotten garments
                  </span>
                </div>
                <Link
                  href="#dormant-section"
                  className="text-xs font-semibold text-[#E27D60] hover:underline"
                >
                  View Styling Prompts ↓
                </Link>
              </div>
            </div>

            {/* Dormant Pieces Discovery Section */}
            <div id="dormant-section" className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#3B322C]/10 pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#3B322C]">
                    Rediscover Dormant Pieces
                  </h2>
                  <p className="text-xs text-[#3B322C]/60">
                    Garments not logged in recent outfits. Revitalize your rotation with targeted styling ideas.
                  </p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 bg-[#E27D60]/10 text-[#E27D60] rounded-md">
                  {analytics.dormant_count} Garments
                </span>
              </div>

              {analytics.dormant_items?.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#85A389] font-medium">
                  ✓ Fantastic! No dormant garments detected. All closet pieces are in active rotation.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {analytics.dormant_items.map((item) => (
                    <div
                      key={item.id}
                      className="bg-white border border-[#3B322C]/10 rounded-lg p-3.5 flex flex-col justify-between space-y-2.5"
                    >
                      <div className="flex items-center space-x-3">
                        <div className="w-12 h-12 rounded bg-[#F9F6F0] border border-[#3B322C]/10 flex items-center justify-center shrink-0 overflow-hidden">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-semibold uppercase text-[#3B322C]/40">
                              {(item.category || "").slice(0, 2)}
                            </span>
                          )}
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-semibold text-[#3B322C] truncate">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-[#3B322C]/50 capitalize">
                            {item.category} · {item.color}
                          </p>
                          <p className="text-[10px] text-[#E27D60]">
                            {item.wear_count === 0 ? "Never worn yet" : `Last worn: ${item.last_worn_at?.slice(0, 10)}`}
                          </p>
                        </div>
                      </div>

                      <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded p-2 text-[11px] text-[#3B322C]/80 italic">
                        &ldquo;{item.styling_prompt}&rdquo;
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Wear Frequency Rankings & Closet Palette */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Wear Frequency Ranking */}
              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#3B322C]/10 pb-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#3B322C]">
                      Garment Wear Frequency
                    </h2>
                    <p className="text-xs text-[#3B322C]/60">
                      Ranked by lifetime logged wear count and recency.
                    </p>
                  </div>
                  <div className="flex items-center space-x-1 bg-white border border-[#3B322C]/15 rounded-lg p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setRankingTab("most")}
                      className={`px-2.5 py-1 rounded-md transition-colors ${
                        rankingTab === "most"
                          ? "bg-[#E27D60] text-white font-semibold"
                          : "text-[#3B322C]/70"
                      }`}
                    >
                      Most Worn
                    </button>
                    <button
                      type="button"
                      onClick={() => setRankingTab("least")}
                      className={`px-2.5 py-1 rounded-md transition-colors ${
                        rankingTab === "least"
                          ? "bg-[#E27D60] text-white font-semibold"
                          : "text-[#3B322C]/70"
                      }`}
                    >
                      Least Worn
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {(rankingTab === "most" ? analytics.most_worn : analytics.least_worn)?.slice(0, 7).map((item, idx) => (
                    <div
                      key={item.id}
                      className="bg-white border border-[#3B322C]/10 rounded-lg p-2.5 flex items-center justify-between"
                    >
                      <div className="flex items-center space-x-3 truncate">
                        <span className="text-xs font-bold text-[#3B322C]/40 w-4 text-center">
                          #{idx + 1}
                        </span>
                        <div className="w-8 h-8 rounded bg-[#F9F6F0] flex items-center justify-center shrink-0 overflow-hidden">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-[9px] font-semibold text-[#3B322C]/40 uppercase">
                              {(item.category || "").slice(0, 2)}
                            </span>
                          )}
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-medium text-[#3B322C] truncate">
                            {item.name}
                          </p>
                          <p className="text-[10px] text-[#3B322C]/50 capitalize truncate">
                            {item.category} · {item.color}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 ml-3">
                        <span className="text-xs font-bold text-[#3B322C] block">
                          {item.wear_count} {item.wear_count === 1 ? "wear" : "wears"}
                        </span>
                        <span className="text-[10px] text-[#3B322C]/40 block">
                          {item.last_worn_at ? item.last_worn_at.slice(0, 10) : "Never"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Palette & Category Distribution */}
              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-semibold text-[#3B322C]">
                    Wardrobe Palette & Category Distribution
                  </h2>
                  <p className="text-xs text-[#3B322C]/60">
                    Proportions across clothing archetypes and primary colors.
                  </p>
                </div>

                {/* Categories Breakdown */}
                <div className="space-y-3">
                  <span className="text-xs uppercase tracking-wider font-semibold text-[#3B322C]/60 block">
                    Category Proportions
                  </span>
                  <div className="space-y-2">
                    {(analytics.category_distribution || []).map((cat) => (
                      <div key={cat.category} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="capitalize font-medium text-[#3B322C]">
                            {cat.category}
                          </span>
                          <span className="text-[#3B322C]/60">
                            {cat.count} ({cat.percentage}%)
                          </span>
                        </div>
                        <div className="w-full bg-[#3B322C]/10 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-[#85A389] h-1.5 rounded-full"
                            style={{ width: `${cat.percentage}%` }}
                          ></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Color Families Breakdown */}
                <div className="space-y-3 pt-3 border-t border-[#3B322C]/10">
                  <span className="text-xs uppercase tracking-wider font-semibold text-[#3B322C]/60 block">
                    Top Primary Colors
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(analytics.color_distribution || []).slice(0, 8).map((col) => (
                      <div
                        key={col.color}
                        className="bg-white border border-[#3B322C]/10 rounded-lg px-2.5 py-1.5 flex items-center space-x-2 text-xs"
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/10 shrink-0"
                          style={{
                            backgroundColor:
                              col.color === "white"
                                ? "#F8F8F8"
                                : col.color === "cream"
                                ? "#FDFBF7"
                                : col.color === "terracotta"
                                ? "#E27D60"
                                : col.color === "sage"
                                ? "#85A389"
                                : col.color === "black"
                                ? "#1A1A1A"
                                : col.color === "denim"
                                ? "#415A77"
                                : col.color === "navy"
                                ? "#1D2D44"
                                : "#A3A3A3",
                          }}
                        ></span>
                        <span className="capitalize font-medium text-[#3B322C]">
                          {col.color}
                        </span>
                        <span className="text-[11px] text-[#3B322C]/50">
                          {col.percentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

