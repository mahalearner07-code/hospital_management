/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          50: "#EFF6FF",
          100: "#DBEAFE",
          200: "#BFDBFE",
          300: "#93C5FD",
          400: "#5B9BE0",
          500: "#1768C4",
          600: "#145DAE",
          700: "#114E93",
          800: "#0E3F76",
          900: "#102C50",
        },
        navy: {
          DEFAULT: "#102C50",
          light: "#1B3F६B",
          soft: "#E8F0FA",
        },
        ink: "#0F172A",
        muted: "#64748B",
        canvas: "#F5F8FC",
      },
      boxShadow: {
        card: "0 1px 2px rgba(16, 44, 80, 0.06), 0 8px 24px -12px rgba(16, 44, 80, 0.18)",
        lift: "0 12px 32px -12px rgba(16, 44, 80, 0.28)",
      },
      borderRadius: {
        xl: "0.9rem",
        "2xl": "1.25rem",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 180ms ease-out",
      },
    },
  },
  plugins: [],
};
