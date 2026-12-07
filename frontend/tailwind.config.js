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
        // Thrift Zine (CLAUDE.md section 3, item 5): the only palette.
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

