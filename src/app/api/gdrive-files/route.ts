import { NextResponse } from "next/server";
import { getGdriveFiles } from "@/lib/gdrive-files";

// Enable ISR: revalidate every 3 hours to reduce serverless invocations
export const revalidate = 10800;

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
