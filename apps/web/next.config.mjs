const r2PublicHost = new URL(process.env.R2_PUBLIC_BASE ?? "https://dosya.kodbox.com.tr").hostname;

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
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: r2PublicHost,
      },
    ],
  },
};

export default nextConfig;
