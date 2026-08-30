import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  async redirects() {
    return [
      {
        // Page renamed from "Gratuity Calculator" to "Gratuity and Pension Calculator".
        source: "/articles/gratuity-calculator",
        destination: "/articles/gratuity-and-pension-calculator",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/files/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, s-maxage=2592000, stale-while-revalidate=86400",
          },
          {
            key: "Vercel-CDN-Cache-Control",
            value: "public, s-maxage=2592000, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/rsacs/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
          },
          {
            key: "Vercel-CDN-Cache-Control",
            value: "public, s-maxage=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/postsanctioned/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, s-maxage=2592000, stale-while-revalidate=86400",
          },
          {
            key: "Vercel-CDN-Cache-Control",
            value: "public, s-maxage=2592000, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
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
