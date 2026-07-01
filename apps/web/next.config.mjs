/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Workspace paketleri kaynak TS olarak tüketilir (build adımı yok).
  transpilePackages: ["@kodbox/shared-types", "@kodbox/module-contract"],
};

export default nextConfig;
