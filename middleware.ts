import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const offloadedFileExtensions = ["pdf", "docx", "xlsx"];

const workerBaseUrl = (process.env.RSACS_WORKER_BASE_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

const rawTrafficFraction = (process.env.R2_TRAFFIC_FRACTION ?? "").trim();

// Unset/blank keeps the previous default (half the traffic). A value that is
// set but unparseable falls back to 0 (no R2) so a typo cannot silently
// offload traffic. Valid values are clamped to the 0-1 range.
const r2TrafficFraction = (() => {
  if (rawTrafficFraction === "") return 0.5;
  const parsed = Number(rawTrafficFraction);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(1, Math.max(0, parsed));
})();

let hasWarnedMissingWorkerUrl = false;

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

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!pathname.startsWith("/files/")) return NextResponse.next();

  // Match extensions case-insensitively so uppercase names (e.g. *.PDF) are
  // offloaded too. Keep the original pathname for the R2 key because object
  // keys are case-sensitive.
  const lowerPathname = pathname.toLowerCase();
  const isOffloadedExtension = offloadedFileExtensions.some((ext) =>
    lowerPathname.endsWith(`.${ext}`)
  );
  if (!isOffloadedExtension) return NextResponse.next();

  if (!workerBaseUrl) {
    if (r2TrafficFraction > 0 && !hasWarnedMissingWorkerUrl) {
      console.warn(
        "[middleware] RSACS_WORKER_BASE_URL is not set, so /files documents are served by Vercel. Set it to route PDF/DOCX/XLSX to Cloudflare R2."
      );
      hasWarnedMissingWorkerUrl = true;
    }
    return NextResponse.next();
  }

  if (!shouldUseR2(pathname)) return NextResponse.next();

  // Redirect the browser to the Worker instead of rewriting through Vercel.
  // A rewrite still relays the file bytes through Vercel; a redirect lets the
  // browser fetch them directly from Cloudflare. Preserve the query string
  // (e.g. ?download=1) so the Worker can set Content-Disposition: attachment.
  const relativePath = pathname.replace(/^\/files/, "");
  const workerUrl = new URL(`${workerBaseUrl}/assets${relativePath}`, request.url);
  workerUrl.search = request.nextUrl.search;

  const response = NextResponse.redirect(workerUrl, 307);
  // Never cache the redirect itself, otherwise changing the fraction or the
  // worker URL would leave stale redirects in place for the cache TTL.
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Vercel-CDN-Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: ["/files/:path*"],
};