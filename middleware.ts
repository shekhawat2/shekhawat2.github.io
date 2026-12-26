import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const offloadedFileExtensions = ["pdf", "docx", "xlsx"];

const workerBaseUrl = (process.env.RSACS_WORKER_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

const r2TrafficFraction = Number(process.env.R2_TRAFFIC_FRACTION ?? "0.5");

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

  const ext = offloadedFileExtensions.find((e) => pathname.endsWith(`.${e}`));
  if (!ext) return NextResponse.next();

  if (!workerBaseUrl) return NextResponse.next();

  if (shouldUseR2(pathname)) {
    // Proxy R2-bound file requests through the Cloudflare Worker.
    const relativePath = pathname.replace(/^\/files/, "");
    const url = new URL(`${workerBaseUrl}/assets${relativePath}`);
    return NextResponse.rewrite(url);
  }

  // Let Vercel CDN serve the file directly.
  return NextResponse.next();
}

export const config = {
  matcher: ["/files/:path*"],
};