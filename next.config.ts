import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  outputFileTracingExcludes: {
    "*": [
      "public/files/SNA/**/*",
      "public/files/books/**/*",
      "public/files/rules/**/*",
    ],
  },
  experimental: {
    optimizePackageImports: ["framer-motion"],
  },
};

export default nextConfig;
