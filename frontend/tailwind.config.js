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
      },
      fontFamily: {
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

