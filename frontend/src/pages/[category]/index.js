import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layout from "../../components/Layout";
import GarmentCard from "../../components/GarmentCard";
import { itemsApi } from "../../lib/api";

const CATEGORY_NAMES = {
  upperwear: "Upperwear",
  lowerwear: "Lowerwear",
  footwear: "Footwear",
  outerwear: "Outerwear",
  accessories: "Accessories",
};

export default function CategoryPage() {
  const router = useRouter();
  const { category } = router.query;

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!category) return;

    async function loadCategoryItems() {
      setLoading(true);
      try {
        const data = await itemsApi.getItems({ category: String(category).toLowerCase() });
        setItems(data.items || []);
      } catch (err) {
        console.error("Failed to load category items:", err);
      } finally {
        setLoading(false);
      }
    }

    loadCategoryItems();
  }, [category]);

  const displayName = CATEGORY_NAMES[String(category).toLowerCase()] || (category ? String(category).toUpperCase() : "Category");

  return (
    <Layout>
      <div className="space-y-8 pb-16">
        {/* Navigation Breadcrumb */}
        <div>
          <Link href="/dashboard" className="text-xs text-[#3B322C]/60 hover:text-[#3B322C]">
            &larr; Back to Dashboard
          </Link>
        </div>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#3B322C]/10 pb-6">
          <div>
            <span className="text-xs uppercase tracking-wider text-[#85A389] font-semibold">
              Wardrobe Segment
            </span>
            <h1 className="text-3xl font-semibold text-[#3B322C] mt-1">{displayName}</h1>
            <p className="text-xs text-[#3B322C]/60 mt-1">
              {items.length} {displayName.toLowerCase()} piece{items.length === 1 ? "" : "s"} indexed in your closet.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <Link
              href="/wardrobe"
              className="px-3.5 py-2 rounded-xl bg-[#F2ECE0] text-[#3B322C] text-xs font-medium border border-[#3B322C]/15 hover:border-[#3B322C]/35"
            >
              All Wardrobe
            </Link>
            <Link
              href="/wardrobe/upload"
              className="px-4 py-2 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90"
            >
              + Add {displayName}
            </Link>
          </div>
        </div>

        {/* Garment Grid */}
        {loading ? (
          <div className="py-20 text-center text-xs text-[#3B322C]/50">
            Filtering {displayName}...
          </div>
        ) : items.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {items.map((item) => (
              <GarmentCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <div className="p-16 rounded-2xl bg-[#F2ECE0]/40 border border-[#3B322C]/10 text-center space-y-3">
            <h3 className="text-sm font-semibold text-[#3B322C]">No {displayName.toLowerCase()} uploaded yet</h3>
            <p className="text-xs text-[#3B322C]/60 max-w-sm mx-auto">
              Add your favourite {displayName.toLowerCase()} items to enable versatile outfit combinations.
            </p>
            <div className="pt-2">
              <Link
                href="/wardrobe/upload"
                className="px-4 py-2 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold"
              >
                Upload to {displayName}
              </Link>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

