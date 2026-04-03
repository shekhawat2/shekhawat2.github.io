import { NextResponse } from "next/server";
import { getPendingEditRequestForRow } from "@/lib/feedback-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const selectedRowKey = url.searchParams.get("rowKey") || "";
  const serialNumber = url.searchParams.get("serialNumber") || "";

  if (!selectedRowKey && !serialNumber) {
    return NextResponse.json(
      { error: "rowKey or serialNumber is required." },
      { status: 400 }
    );
  }

  const pendingEditRequest = await getPendingEditRequestForRow({
    selectedRowKey,
    serialNumber,
  });

  return NextResponse.json({ pendingEditRequest }, { status: 200 });
}
