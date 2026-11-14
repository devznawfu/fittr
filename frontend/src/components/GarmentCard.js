import React from "react";
import Link from "next/link";

export default function GarmentCard({ item }) {
  const imageUrl = item.processed_image_url || item.raw_image_url || "/placeholder-garment.png";

  return (
    <Link
      href={`/wardrobe/item/${item.id}`}
      className="group relative flex flex-col bg-[#F2ECE0]/60 rounded-xl overflow-hidden border border-[#3B322C]/10 transition-colors hover:border-[#85A389]/60 hover:bg-[#F2ECE0]"
    >
      {/* Status Dot: Indicates items needing user review */}
      {item.needs_review && (
        <div
          title="Auto-tags need your review"
          className="absolute top-2.5 right-2.5 z-10 flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-[#E27D60]/15 text-[#E27D60] text-[10px] font-medium"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#E27D60] animate-pulse"></span>
          <span>Review</span>
        </div>
      )}

      {/* Image Thumbnail Container */}
      <div className="relative aspect-square w-full flex items-center justify-center p-4 bg-transparent overflow-hidden">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={item.name}
            className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src =
                "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 24 24' fill='none' stroke='%2385A389' stroke-width='1.5'><path d='M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z'/><line x1='3' y1='6' x2='21' y2='6'/><path d='M16 10a4 4 0 0 1-8 0'/></svg>";
            }}
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-[#EAE0D0] flex items-center justify-center text-[#85A389] text-xs">
            No image
          </div>
        )}
      </div>

      {/* Card Info Details */}
      <div className="p-3 border-t border-[#3B322C]/10 flex flex-col justify-between">
        <h3 className="text-xs font-semibold text-[#3B322C] truncate mb-1">
          {item.name || "Untitled Garment"}
        </h3>

        <div className="flex items-center justify-between text-[11px] text-[#3B322C]/60">
          <span className="capitalize">{item.category}</span>
          <span className="capitalize text-[#85A389] font-medium">{item.color}</span>
        </div>

        {item.subcategory && (
          <div className="mt-1 text-[10px] text-[#3B322C]/40 capitalize truncate">
            {item.subcategory}
          </div>
        )}
      </div>
    </Link>
  );
}

