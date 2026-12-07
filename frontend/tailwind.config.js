/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: {
          DEFAULT: "#F9F6F0",
          50: "#FCFAF7",
          100: "#F9F6F0",
          200: "#F2ECE0",
          300: "#EAE0D0",
        },
        terracotta: {
          DEFAULT: "#E27D60",
          light: "#EBA08B",
          dark: "#C86347",
        },
        sage: {
          DEFAULT: "#85A389",
          light: "#A4BCA7",
          dark: "#68846C",
          subtle: "#E4EDE5",
        },
        umber: {
          DEFAULT: "#3B322C",
          muted: "#6A5D54",
          light: "#9A8C82",
          hairline: "rgba(59, 50, 44, 0.12)",
        },
        // Thrift Zine (CLAUDE.md section 3, item 5). Used by guided capture
        // (Phase 4b) first; the rest of the app moves over in Phase 4c.
        zine: {
          paper: "#EEE6D3",
          "paper-light": "#F7F2E6",
          card: "#FFFDF7",
          ink: "#1C1A17",
          "ink-muted": "#5E574D",
          tomato: "#D9432B", // fills, large type, stamps only
          "tomato-button": "#C23A24", // white text on it: 5.3:1
          "tomato-text": "#A8321E", // small tomato text
          mustard: "#E8B53A",
          cobalt: "#2747C9",
          pass: "#8FE3A1", // capture camera only
        },
      },
      fontFamily: {
        "zine-display": ["var(--font-anton)", "Impact", "sans-serif"],
        "zine-mono": ["var(--font-space-mono)", "ui-monospace", "monospace"],
        "zine-serif": ["var(--font-instrument-serif)", "Georgia", "serif"],
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
      borderRadius: {
        sm: "6px",
        DEFAULT: "8px",
        md: "10px",
        lg: "12px",
        xl: "16px",
      },
      boxShadow: {
        // Enforce ZERO drop shadows across entire app design system
        none: "none",
        DEFAULT: "none",
        sm: "none",
        md: "none",
        lg: "none",
        xl: "none",
        "2xl": "none",
      },
    },
  },
  plugins: [],
};

