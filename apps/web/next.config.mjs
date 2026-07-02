/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Docker/Coolify: kendi kendine yeten (self-contained) sunucu çıktısı
  // → .next/standalone; imaj küçük, node_modules taşımaya gerek yok.
  output: "standalone",
  // Workspace paketleri kaynak TS olarak tüketilir (build adımı yok).
  transpilePackages: ["@kodbox/shared-types", "@kodbox/module-contract", "@kodbox/capability"],
  // Düşük RAM'li VPS'te (Coolify) build sırasında webpack bellek zirvesini düşürür.
  experimental: {
    webpackMemoryOptimizations: true,
  },
};

export default nextConfig;
