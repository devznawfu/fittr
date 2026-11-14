import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import Layout from "../../components/Layout";
import GarmentCard from "../../components/GarmentCard";
import { itemsApi } from "../../lib/api";

const CATEGORY_CHIPS = [
  { id: "", label: "All Categories" },
  { id: "upperwear", label: "Upperwear" },
  { id: "lowerwear", label: "Lowerwear" },
  { id: "footwear", label: "Footwear" },
  { id: "outerwear", label: "Outerwear" },
  { id: "accessories", label: "Accessories" },
];

const COLOR_CHIPS = [
  { id: "", label: "All Colors" },
  { id: "black", label: "Black" },
  { id: "white", label: "White" },
  { id: "navy", label: "Navy" },
  { id: "sage", label: "Sage" },
  { id: "olive", label: "Olive" },
  { id: "terracotta", label: "Terracotta" },
  { id: "beige", label: "Beige" },
  { id: "gray", label: "Gray" },
  { id: "brown", label: "Brown" },
];

export default function WardrobePage() {
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState(router.query.category || "");
  const [selectedColor, setSelectedColor] = useState(router.query.color || "");
  const [needsReviewOnly, setNeedsReviewOnly] = useState(router.query.needs_review === "true");

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const filters = {};
      if (selectedCategory) filters.category = selectedCategory;
      if (selectedColor) filters.color = selectedColor;
      if (needsReviewOnly) filters.needs_review = true;

      const data = await itemsApi.getItems(filters);
      setItems(data.items || []);
    } catch (err) {
      console.error("Failed to load items:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, selectedColor, needsReviewOnly]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  return (
    <Layout>
      <div className="space-y-8 pb-16">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#3B322C]/10 pb-6">
          <div>
            <h1 className="text-2xl font-semibold text-[#3B322C]">Digital Wardrobe</h1>
            <p className="text-xs text-[#3B322C]/60 mt-1">
              Your indexed garments, segmented and ready for outfit formulation.
            </p>
          </div>

          <Link
            href="/wardrobe/upload"
            className="px-4 py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 transition-colors self-start sm:self-center"
          >
            + Upload Garment
          </Link>
        </div>

        {/* Thin Sage Pill Chips for Filters */}
        <div className="space-y-4">
          {/* Category Chips */}
          <div className="flex items-center space-x-2 overflow-x-auto pb-1 text-xs">
            <span className="text-[11px] font-medium text-[#3B322C]/50 mr-2 whitespace-nowrap">
              Category:
            </span>
            {CATEGORY_CHIPS.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1 rounded-full whitespace-nowrap border text-xs transition-colors ${
                  selectedCategory === cat.id
                    ? "bg-[#85A389] text-[#F9F6F0] border-[#85A389] font-medium"
                    : "bg-[#F9F6F0] text-[#3B322C]/70 border-[#85A389]/40 hover:border-[#85A389]"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Color Chips & Needs Review Pill */}
          <div className="flex items-center space-x-2 overflow-x-auto pb-1 text-xs">
            <span className="text-[11px] font-medium text-[#3B322C]/50 mr-2 whitespace-nowrap">
              Color:
            </span>
            {COLOR_CHIPS.map((col) => (
              <button
                key={col.id}
                onClick={() => setSelectedColor(col.id)}
                className={`px-3 py-1 rounded-full whitespace-nowrap border text-xs transition-colors ${
                  selectedColor === col.id
                    ? "bg-[#85A389] text-[#F9F6F0] border-[#85A389] font-medium"
                    : "bg-[#F9F6F0] text-[#3B322C]/70 border-[#85A389]/40 hover:border-[#85A389]"
                }`}
              >
                {col.label}
              </button>
            ))}

            <span className="text-[#3B322C]/20 mx-1">|</span>

            {/* Needs Review Toggle Pill */}
            <button
              onClick={() => setNeedsReviewOnly(!needsReviewOnly)}
              className={`px-3 py-1 rounded-full whitespace-nowrap border text-xs transition-colors flex items-center space-x-1.5 ${
                needsReviewOnly
                  ? "bg-[#E27D60] text-[#F9F6F0] border-[#E27D60] font-medium"
                  : "bg-[#F9F6F0] text-[#3B322C]/70 border-[#E27D60]/40 hover:border-[#E27D60]"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${needsReviewOnly ? "bg-white" : "bg-[#E27D60]"}`} />
              <span>Needs Review</span>
            </button>
          </div>
        </div>

        {/* Uniform Grid of Garment Thumbnails */}
        {loading ? (
          <div className="py-20 text-center text-xs text-[#3B322C]/50">
            Scanning digital closet...
          </div>
        ) : items.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {items.map((item) => (
              <GarmentCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <div className="p-16 rounded-2xl bg-[#F2ECE0]/40 border border-[#3B322C]/10 text-center space-y-3">
            <h3 className="text-sm font-semibold text-[#3B322C]">No garments match this filter</h3>
            <p className="text-xs text-[#3B322C]/60 max-w-sm mx-auto">
              Try resetting your category or color filters, or upload new pieces to your wardrobe.
            </p>
            <div className="pt-2">
              <Link
                href="/wardrobe/upload"
                className="px-4 py-2 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold"
              >
                Upload First Item
              </Link>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

