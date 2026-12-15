import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `npm run build:single` sets SINGLE_FILE=1 to emit a static export that is
  // later inlined into the standalone `USE PLAYER.html`.
  ...(process.env.SINGLE_FILE === "1" ? { output: "export" as const } : {}),
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["music-metadata"],
  experimental: {
    serverActions: {
      bodySizeLimit: "200mb",
    },
  },
};

export default nextConfig;
