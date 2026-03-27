import { NextResponse } from "next/server";
import { getGdriveFiles } from "@/lib/gdrive-files";

export const revalidate = 0;
export const dynamic = "force-dynamic";

export async function GET() {
  const files = await getGdriveFiles();
  return NextResponse.json(
    { files },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=10, stale-while-revalidate=20",
      },
    }
  );
}
