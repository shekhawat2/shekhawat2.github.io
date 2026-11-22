import { NextResponse } from "next/server";
import { getPendingEditRequestForRow } from "@/lib/feedback-store";

export const runtime = "nodejs";
// Keep revalidate=0 and no-store headers for this route since pending edits must be real-time
// But remove force-dynamic to allow Next.js optimization
export const revalidate = 0;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const selectedRowKey = url.searchParams.get("rowKey") || "";
  const serialNumber = url.searchParams.get("serialNumber") || "";
  const linkNumber = url.searchParams.get("linkNumber") || "";

  if (!selectedRowKey && !serialNumber && !linkNumber) {
    return NextResponse.json(
      { error: "rowKey, serialNumber, or linkNumber is required." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const workerBaseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");
  
  if (workerBaseUrl && !linkNumber) {
    const workerUrl = `${workerBaseUrl}/api/rsacs/pending-edit?${url.search}`;
    try {
      const workerResponse = await fetchWithTimeout(workerUrl, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }, 3000);
      
      if (workerResponse.ok) {
        const data = await workerResponse.json();
        return NextResponse.json(data, { status: 200, headers: NO_STORE_HEADERS });
      }
    } catch {
      // Fall through to local implementation
    }
  }

  const pendingEditRequest = await getPendingEditRequestForRow({
    selectedRowKey,
    serialNumber,
    linkNumber,
  });

  return NextResponse.json({ pendingEditRequest }, { status: 200, headers: NO_STORE_HEADERS });
}
