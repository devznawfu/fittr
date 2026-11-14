import React from "react";
import Link from "next/link";

export default function OutfitCard({ outfit, onToggleFavorite, showFeedbackActions = false, onFeedback }) {
  const items = outfit.items || [];
  const statusColors = {
    worn: "text-[#85A389] bg-[#85A389]/10 border-[#85A389]/30",
    accepted: "text-[#E27D60] bg-[#E27D60]/10 border-[#E27D60]/30",
    rejected: "text-[#3B322C]/40 bg-[#3B322C]/5 border-[#3B322C]/10",
    generated: "text-[#3B322C]/60 bg-[#3B322C]/5 border-[#3B322C]/10",
  };

  return (
    <div className="bg-[#F2ECE0]/60 rounded-xl p-5 border border-[#3B322C]/10 flex flex-col justify-between hover:border-[#85A389]/40 transition-colors">
      <div>
        {/* Header: Name, Occasion & Favorite Star */}
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-medium text-sm text-[#3B322C]">
              {outfit.name || "Outfit Suggestion"}
            </h3>
            <div className="flex items-center space-x-2 mt-1 text-xs text-[#3B322C]/60">
              <span className="capitalize">{outfit.occasion || "Casual"}</span>
              <span>•</span>
              <span>{outfit.weather_context?.temperature ? `${Math.round(outfit.weather_context.temperature)}°C` : "Weather aligned"}</span>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {outfit.status && (
              <span className={`text-[10px] uppercase font-semibold tracking-wider px-2 py-0.5 rounded-full border ${statusColors[outfit.status] || statusColors.generated}`}>
                {outfit.status}
              </span>
            )}
            {onToggleFavorite && (
              <button
                onClick={() => onToggleFavorite(outfit.id, !outfit.is_favorite)}
                className={`p-1.5 rounded-md hover:bg-[#F9F6F0] transition-colors ${
                  outfit.is_favorite ? "text-[#E27D60]" : "text-[#3B322C]/40"
                }`}
                title={outfit.is_favorite ? "Remove from favorites" : "Save to favorites"}
              >
                ★
              </button>
            )}
          </div>
        </div>

        {/* Outfit Grouping: Flatlay garment thumbnails stack */}
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 my-3">
          {items.map((item, idx) => (
            <Link
              key={item.id || idx}
              href={`/wardrobe/item/${item.id}`}
              className="group aspect-square rounded-lg bg-[#F9F6F0] p-2 flex flex-col items-center justify-center border border-[#3B322C]/5 hover:border-[#85A389]/50 transition-colors"
            >
              <img
                src={item.processed_image_url || item.raw_image_url}
                alt={item.name}
                className="max-h-full max-w-full object-contain"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src =
                    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 24 24' fill='none' stroke='%2385A389' stroke-width='1.5'><path d='M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z'/></svg>";
                }}
              />
              <span className="text-[9px] text-[#3B322C]/60 truncate w-full text-center mt-1">
                {item.name}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Footer / Actions */}
      <div className="mt-4 pt-3 border-t border-[#3B322C]/10 flex items-center justify-between text-xs">
        <Link
          href={`/roulette/result/${outfit.id}`}
          className="text-[#E27D60] font-medium hover:underline text-xs"
        >
          View flatlay stack &rarr;
        </Link>

        {showFeedbackActions && onFeedback && (
          <div className="flex items-center space-x-3 text-xs">
            <button
              onClick={() => onFeedback(outfit.id, "rejected")}
              className="text-[#3B322C]/50 hover:text-[#3B322C]"
            >
              Reject
            </button>
            <button
              onClick={() => onFeedback(outfit.id, "worn")}
              className="text-[#85A389] hover:underline font-medium"
            >
              Worn
            </button>
            <button
              onClick={() => onFeedback(outfit.id, "accepted")}
              className="text-[#E27D60] hover:underline font-medium"
            >
              Accept
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

