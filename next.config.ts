import type { NextConfig } from "next";

const workerBaseUrl = (process.env.RSACS_WORKER_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");
const offloadedFileExtensions = ["pdf", "docx", "xlsx"];

const nextConfig: NextConfig = {
  // Keep RSACS_WORKER_BASE_URL as the single Vercel setting while making the
  // public Worker URL available to the existing browser-side RSACS clients.
  env: {
    NEXT_PUBLIC_WORKER_BASE_URL: workerBaseUrl,
  },
  poweredByHeader: false,
  compress: true,
  async redirects() {
    return [
      ...(workerBaseUrl
        ? offloadedFileExtensions.map((extension) => ({
            source: `/files/:path*.${extension}`,
            destination: `${workerBaseUrl}/assets/:path*.${extension}`,
            permanent: false,
          }))
        : []),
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
        // Data files (fixation tables, snapshots) get corrected over time, so
        // they must revalidate instead of sitting behind the long-lived
        // /files/:path* cache above; otherwise a data fix is invisible until the
        // browser/CDN cache expires.
        source: "/files/:path*.json",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
          {
            key: "Vercel-CDN-Cache-Control",
            value: "public, max-age=0, must-revalidate",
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
    // Use the TypeScript API with the project's TypeScript 5 compiler. The
    // CLI path relies on detached child processes and can lose piped output in
    // constrained build environments.
    useTypeScriptCli: false,
  },
};

export default nextConfig;
