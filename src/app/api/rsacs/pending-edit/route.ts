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

export async function GET(req: Request) {
  const url = new URL(req.url);
  const selectedRowKey = url.searchParams.get("rowKey") || "";
  const serialNumber = url.searchParams.get("serialNumber") || "";

  if (!selectedRowKey && !serialNumber) {
    return NextResponse.json(
      { error: "rowKey or serialNumber is required." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const pendingEditRequest = await getPendingEditRequestForRow({
    selectedRowKey,
    serialNumber,
  });

  return NextResponse.json({ pendingEditRequest }, { status: 200, headers: NO_STORE_HEADERS });
}
