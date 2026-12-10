import type { Config } from "tailwindcss";

// All brand colors live as CSS variables in src/styles/theme.css.
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: v("navy"), dark: v("navy-dark"), light: v("navy-light") },
        forest: { DEFAULT: v("forest"), light: v("forest-light") },
        sand: { DEFAULT: v("sand"), light: v("sand-light"), dark: v("sand-dark") },
        desert: { DEFAULT: v("desert"), light: v("desert-light") },
        ink: v("ink"),
        muted: v("muted"),
        danger: v("danger"),
        success: v("success"),
        warn: v("warn"),
        surface: v("surface"),
      },
      fontFamily: {
        sans: ["var(--font-arabic)"],
      },
      borderRadius: { card: "1.25rem" },
      boxShadow: { card: "0 2px 12px -4px rgb(var(--navy) / 0.18)" },
    },
  },
  plugins: [],
};
export default config;
