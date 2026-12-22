import type { NextConfig } from "next";

const workerBaseUrl = (process.env.RSACS_WORKER_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

// Fraction of file requests to send to Cloudflare R2 (0.0 to 1.0).
// The rest go to Vercel CDN (fast transfer). Use a hash of the path for
// deterministic distribution so caching works correctly on both origins.
// Default: 0.5 (50/50 split). Set R2_TRAFFIC_FRACTION=0 to disable R2, 1 to use only R2.
const r2TrafficFraction = Number(process.env.R2_TRAFFIC_FRACTION ?? "0.5");

const offloadedFileExtensions = ["pdf", "docx", "xlsx"];

/**
 * Deterministically decide whether a file path should be served from Cloudflare R2.
 * Uses a simple hash of the path so the same file always goes to the same origin.
 */
function shouldUseR2(path: string): boolean {
  if (r2TrafficFraction <= 0) return false;
  if (r2TrafficFraction >= 1) return true;
  // Simple FNV-1a hash of the path
  let hash = 0x811c9dc5;
  for (let i = 0; i < path.length; i++) {
    hash ^= path.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const fraction = (hash >>> 0) / 0x100000000;
  return fraction < r2TrafficFraction;
}

const nextConfig: NextConfig = {
  // Keep RSACS_WORKER_BASE_URL as the single Vercel setting while making the
  // public Worker URL available to the existing browser-side RSACS clients.
  env: {
    NEXT_PUBLIC_WORKER_BASE_URL: workerBaseUrl,
  },
  poweredByHeader: false,
  compress: true,
  async rewrites() {
    if (!workerBaseUrl) return [];

    // Proxy files destined for Cloudflare R2 through Next.js rewrites.
    // Files not matching the R2 fraction are served directly by Vercel CDN.
    return offloadedFileExtensions.flatMap((extension) => [
      {
        source: `/files/:path*.${extension}`,
        has: [
          {
            type: "header",
            key: "x-r2-file",
            value: "1",
          },
        ],
        destination: `${workerBaseUrl}/assets/:path*.${extension}`,
      },
    ]);
  },
  async redirects() {
    if (!workerBaseUrl) {
      return [
        {
          // Page renamed from "Gratuity Calculator" to "Gratuity and Pension Calculator".
          source: "/articles/gratuity-calculator",
          destination: "/articles/gratuity-and-pension-calculator",
          permanent: true,
        },
      ];
    }

    // For files going to Cloudflare R2, add a marker header and rewrite.
    // Files not going to R2 fall through to Vercel's direct CDN serving.
    return offloadedFileExtensions.flatMap((extension) => [
      {
        source: `/files/:path*.${extension}`,
        destination: ({ params }: { params: { path: string } }) => {
          const filePath = `/files/${params.path}.${extension}`;
          if (shouldUseR2(filePath)) {
            // Use a client-side redirect with a marker header so the rewrite fires.
            return {
              destination: filePath,
              permanent: false,
              headers: { "x-r2-file": "1" },
            };
          }
          // Don't redirect - let Vercel serve the file directly from its CDN.
          return false;
        },
        permanent: false,
      },
    ]);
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
