import type { Config } from "tailwindcss";

// Tokens live in src/styles/globals.css (docs/SPEC.md Section 11). They are
// stored as RGB channels so opacity modifiers like bg-primary/20 work.
const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: token("bg"),
        surface: token("surface"),
        "surface-hover": token("surface-hover"),
        "surface-elevated": token("surface-elevated"),
        border: token("border"),
        "text-primary": token("text-primary"),
        "text-secondary": token("text-secondary"),
        "text-muted": token("text-muted"),
        primary: token("primary"),
        "primary-hover": token("primary-hover"),
        "primary-soft": token("primary-soft"),
        "on-primary": token("on-primary"),
        success: token("success"),
        warning: token("warning"),
        danger: token("danger"),
        "danger-soft": token("danger-soft"),
        paper: token("paper"),
        ink: token("ink"),
        "ink-soft": token("ink-soft"),
        rule: token("rule"),
      },
      fontFamily: {
        sans: ['"Overpass Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
      },
      borderRadius: { card: "14px" },
      screens: { room: "1180px" },
    },
  },
  plugins: [],
} satisfies Config;
