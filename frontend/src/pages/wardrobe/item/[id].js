import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layout from "../../../components/Layout";
import { itemsApi } from "../../../lib/api";

const CATEGORIES = ["upperwear", "lowerwear", "footwear", "outerwear", "accessories"];
const COLORS = ["black", "white", "navy", "sage", "olive", "terracotta", "beige", "gray", "brown", "blue", "red", "cream"];
const ALL_STYLE_TAGS = ["minimalist", "casual", "smart casual", "streetwear", "classic", "vintage", "everyday", "formal", "athletic"];

export default function ItemDetailPage() {
  const router = useRouter();
  const { id } = router.query;

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Editable fields
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [color, setColor] = useState("");
  const [styleTags, setStyleTags] = useState([]);
  const [season, setSeason] = useState("all-season");
  const [needsReview, setNeedsReview] = useState(false);

  useEffect(() => {
    if (!id) return;

    async function fetchItem() {
      try {
        const data = await itemsApi.getItem(id);
        const it = data.item;
        setItem(it);
        setName(it.name || "");
        setCategory(it.category || "upperwear");
        setSubcategory(it.subcategory || "");
        setColor(it.color || "black");
        setStyleTags(it.style_tags || []);
        setSeason(it.season || "all-season");
        setNeedsReview(it.needs_review || false);
      } catch (err) {
        setError(err.message || "Failed to load garment item.");
      } finally {
        setLoading(false);
      }
    }

    fetchItem();
  }, [id]);

  const handleToggleTag = (tag) => {
    if (styleTags.includes(tag)) {
      setStyleTags(styleTags.filter((t) => t !== tag));
    } else {
      setStyleTags([...styleTags, tag]);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSaveSuccess(false);

    try {
      const data = await itemsApi.updateItem(id, {
        name,
        category,
        subcategory,
        color,
        style_tags: styleTags,
        season,
        needs_review: false, // Clearing needs_review once confirmed
      });
      setItem(data.item);
      setNeedsReview(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      setError(err.message || "Failed to update item.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to delete this garment? This will remove it from future outfit generations.")) {
      return;
    }

    try {
      await itemsApi.deleteItem(id);
      router.push("/wardrobe");
    } catch (err) {
      alert("Failed to delete garment: " + err.message);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="py-20 text-center text-xs text-[#3B322C]/50">
          Loading garment specifications...
        </div>
      </Layout>
    );
  }

  if (error || !item) {
    return (
      <Layout>
        <div className="py-16 text-center space-y-4">
          <p className="text-xs text-[#E27D60]">{error || "Garment not found."}</p>
          <Link href="/wardrobe" className="text-xs text-[#3B322C] underline">
            Return to Wardrobe
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-3xl mx-auto py-6">
        {/* Navigation Breadcrumb */}
        <div className="mb-6">
          <Link href="/wardrobe" className="text-xs text-[#3B322C]/60 hover:text-[#3B322C]">
            &larr; Back to Wardrobe
          </Link>
        </div>

        {saveSuccess && (
          <div className="mb-6 p-3 rounded-lg bg-[#85A389]/15 border border-[#85A389]/40 text-xs text-[#85A389] font-medium text-center">
            Garment tags updated and re-indexed.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
          {/* Garment Image Canvas */}
          <div className="space-y-4">
            <div className="relative aspect-square w-full rounded-2xl bg-[#F2ECE0]/70 border border-[#3B322C]/10 p-6 flex items-center justify-center overflow-hidden">
              {needsReview && (
                <div className="absolute top-4 right-4 px-2.5 py-1 rounded-full bg-[#E27D60]/15 text-[#E27D60] text-[11px] font-medium">
                  Review Requested
                </div>
              )}
              <img
                src={item.processed_image_url || item.raw_image_url}
                alt={item.name}
                className="max-h-full max-w-full object-contain"
              />
            </div>

            {/* Say which backend really tagged this piece (CLAUDE.md 3.4). */}
            <div className="text-[11px] text-[#3B322C]/50 text-center">
              {item.cv_backend === "sam2+openfashionclip"
                ? "Cut out by SAM2 • tagged and embedded by OpenFashionCLIP"
                : "Tagged by the simple stand-in (the AI models weren't running) • please check the tags"}
            </div>
          </div>

          {/* Tag Editing Form */}
          <form onSubmit={handleSave} className="space-y-6 bg-[#F2ECE0]/40 p-6 rounded-2xl border border-[#3B322C]/10">
            <div>
              <label className="block text-xs font-semibold text-[#3B322C] mb-1">
                Garment Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#F9F6F0] border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
              />
            </div>

            {/* Category Chips */}
            <div>
              <label className="block text-xs font-semibold text-[#3B322C] mb-2">
                Category
              </label>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs capitalize border transition-colors ${
                      category === cat
                        ? "bg-[#3B322C] text-[#F9F6F0] border-[#3B322C] font-medium"
                        : "bg-[#F9F6F0] text-[#3B322C]/70 border-[#3B322C]/15 hover:border-[#3B322C]/40"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Color Selector */}
            <div>
              <label className="block text-xs font-semibold text-[#3B322C] mb-2">
                Primary Color
              </label>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setColor(col)}
                    className={`px-3 py-1 rounded-full text-xs capitalize border transition-colors ${
                      color === col
                        ? "bg-[#85A389] text-[#F9F6F0] border-[#85A389] font-medium"
                        : "bg-[#F9F6F0] text-[#3B322C]/70 border-[#85A389]/40 hover:border-[#85A389]"
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>

            {/* Subcategory */}
            <div>
              <label className="block text-xs font-semibold text-[#3B322C] mb-1">
                Subcategory / Silhouette
              </label>
              <input
                type="text"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                placeholder="e.g. Linen button-down, relaxed jeans"
                className="w-full px-3 py-2 rounded-lg bg-[#F9F6F0] border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
              />
            </div>

            {/* Style Tag Chips */}
            <div>
              <label className="block text-xs font-semibold text-[#3B322C] mb-2">
                Style Tags
              </label>
              <div className="flex flex-wrap gap-2">
                {ALL_STYLE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleToggleTag(tag)}
                    className={`px-3 py-1 rounded-full text-xs capitalize border transition-colors ${
                      styleTags.includes(tag)
                        ? "bg-[#E27D60] text-[#F9F6F0] border-[#E27D60] font-medium"
                        : "bg-[#F9F6F0] text-[#3B322C]/70 border-[#3B322C]/15 hover:border-[#3B322C]/30"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Save Action */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90 transition-colors"
              >
                {saving ? "Saving Changes..." : "Save Garment Details"}
              </button>
            </div>

            {/* Understated text link to delete */}
            <div className="pt-4 border-t border-[#3B322C]/10 text-center">
              <button
                type="button"
                onClick={handleDelete}
                className="text-xs text-[#3B322C]/40 hover:text-[#E27D60] transition-colors"
              >
                Delete this garment from wardrobe
              </button>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}

