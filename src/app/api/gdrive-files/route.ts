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
        "Cache-Control": "public, max-age=60, s-maxage=10800, stale-while-revalidate=86400",
        "Vercel-CDN-Cache-Control": "public, s-maxage=10800, stale-while-revalidate=86400",
      },
    }
  );
}
