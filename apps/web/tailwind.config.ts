import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

/**
 * Tailwind teması DESIGN.md token'larına bağlanır (renk/font UYDURMA — CLAUDE.md).
 * Renkler globals.css'teki CSS değişkenlerinden gelir (light/dark + ileride brand).
 */
const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: [
    "./src/**/*.{ts,tsx}",
    "../../packages/*/src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        core: {
          bg: "var(--core-bg)",
          surface: "var(--core-surface)",
          "surface-2": "var(--core-surface-2)",
          fg: "var(--core-fg)",
          muted: "var(--core-muted)",
          border: "var(--core-border)",
          "border-strong": "var(--core-border-strong)",
          accent: "var(--core-accent)",
          "accent-hover": "var(--core-accent-hover)",
          "accent-bright": "var(--core-accent-bright)",
          "accent-soft": "var(--core-accent-soft)",
          "accent-2": "var(--core-accent-2)",
          success: "var(--core-success)",
          "success-soft": "var(--core-success-soft)",
          warn: "var(--core-warn)",
          "warn-soft": "var(--core-warn-soft)",
          danger: "var(--core-danger)",
          "danger-soft": "var(--core-danger-soft)",
        },
        rail: {
          bg: "var(--rail-bg)",
          active: "var(--rail-active)",
          ico: "var(--rail-ico)",
          muted: "var(--rail-muted)",
          sub: "var(--rail-sub)",
        },
      },
      transitionTimingFunction: {
        // Rail daralt/genişlet eğrisi: hızlı çıkış + uzun sönümlenen kuyruk.
        // Tailwind'in varsayılan `ease-in-out`undan (0.4,0,0.2,1) belirgin biçimde
        // daha "yerleşen" bir his verir; hareket sonunda sertçe durmaz.
        rail: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
      transitionDuration: {
        // Rail'in daralma/genişleme süresi. İKİ YÖN DE bu değeri kullanır — kapanma
        // açılmadan hızlı hissetmesin diye (bkz. Sidebar.tsx RAIL_* notu).
        rail: "360ms",
      },
      borderRadius: {
        sm: "6px", // --radius-sm
        md: "10px", // --radius-md
        lg: "16px", // --radius-lg
        rail: "var(--r-rail)",
      },
      boxShadow: {
        rail: "var(--shadow-rail)",
        pop: "var(--shadow-pop)",
      },
      keyframes: {
        // Talepler kartı dikkat göstergesi (Hub) — zemin+kenarlık rengi arasında
        // belirgin bir "yanıp sönme"; opacity/tüm-kart soluklaşması DEĞİL (metin
        // okunabilirliği bozulmasın diye). `motion-safe:` ile uygulanır —
        // `prefers-reduced-motion` kullanıcısında sabit soft-zemine düşer.
        "talep-blink-warn": {
          "0%, 100%": { backgroundColor: "var(--core-surface)", borderColor: "var(--core-border)" },
          "50%": { backgroundColor: "var(--core-warn-soft)", borderColor: "var(--core-warn)" },
        },
        "talep-blink-danger": {
          "0%, 100%": { backgroundColor: "var(--core-surface)", borderColor: "var(--core-border)" },
          "50%": { backgroundColor: "var(--core-danger-soft)", borderColor: "var(--core-danger)" },
        },
      },
      animation: {
        "talep-blink-warn": "talep-blink-warn 1.4s ease-in-out infinite",
        "talep-blink-danger": "talep-blink-danger 1.1s ease-in-out infinite",
      },
      fontFamily: {
        display: ["var(--font-display)"],
        body: ["var(--font-body)"],
        mono: ["var(--font-mono)"],
      },
      spacing: {
        // DESIGN.md §6 boşluk ölçeği (8px tabanlı, 4px ara adım)
        "1": "4px",
        "2": "8px",
        "3": "12px",
        "4": "16px",
        "6": "24px",
        "8": "32px",
        "12": "48px",
        "16": "64px",
        "24": "96px",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
