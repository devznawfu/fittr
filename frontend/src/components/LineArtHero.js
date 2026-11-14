import React from "react";

export default function LineArtHero() {
  return (
    <div className="relative w-full max-w-md mx-auto aspect-[4/3] flex items-center justify-center">
      {/* Calm minimalist line-art illustration of wardrobe rack & clothes */}
      <svg
        className="w-full h-full text-[#3B322C]"
        viewBox="0 0 400 300"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Wardrobe Rack Stand */}
        <line x1="50" y1="260" x2="350" y2="260" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="80" y1="50" x2="80" y2="260" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="320" y1="50" x2="320" y2="260" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="70" y1="65" x2="330" y2="65" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />

        {/* Rack feet */}
        <line x1="60" y1="260" x2="100" y2="260" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="300" y1="260" x2="340" y2="260" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />

        {/* Hanger 1: Linen Shirt (Terracotta accent) */}
        <path d="M125 65 L135 78 L155 78 L165 65" stroke="#85A389" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M145 65 L145 60 C145 56 150 56 150 60" stroke="#85A389" strokeWidth="1.2" strokeLinecap="round" />
        {/* Shirt body */}
        <path
          d="M125 80 L115 105 L130 110 L135 180 L165 180 L170 110 L185 105 L175 80 Z"
          stroke="#E27D60"
          strokeWidth="1.5"
          strokeLinejoin="round"
          fill="#E27D60"
          fillOpacity="0.08"
        />
        {/* Shirt collar & placket */}
        <line x1="150" y1="80" x2="150" y2="180" stroke="#E27D60" strokeWidth="1" strokeDasharray="2 3" />

        {/* Hanger 2: Trousers / Jeans (Sage olive accent) */}
        <path d="M210 65 L215 78 L235 78 L240 65" stroke="#85A389" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M225 65 L225 60 C225 56 230 56 230 60" stroke="#85A389" strokeWidth="1.2" strokeLinecap="round" />
        {/* Trousers body */}
        <path
          d="M215 85 L212 210 L223 210 L226 125 L229 125 L232 210 L243 210 L240 85 Z"
          stroke="#85A389"
          strokeWidth="1.5"
          strokeLinejoin="round"
          fill="#85A389"
          fillOpacity="0.1"
        />

        {/* Hanger 3: Minimalist Jacket / Overshirt */}
        <path d="M275 65 L280 78 L300 78 L305 65" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M290 65 L290 60 C290 56 295 56 295 60" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        {/* Jacket body */}
        <path
          d="M270 80 L260 115 L273 120 L278 195 L307 195 L312 120 L325 115 L315 80 Z"
          stroke="#3B322C"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeOpacity="0.75"
        />

        {/* Minimal shoes at the base */}
        <ellipse cx="145" cy="250" rx="14" ry="6" stroke="#3B322C" strokeWidth="1.2" strokeOpacity="0.5" />
        <ellipse cx="170" cy="250" rx="14" ry="6" stroke="#3B322C" strokeWidth="1.2" strokeOpacity="0.5" />

        {/* Subtle decorative dot floating */}
        <circle cx="110" cy="40" r="3" fill="#E27D60" />
        <circle cx="280" cy="45" r="2.5" fill="#85A389" />
      </svg>
    </div>
  );
}

