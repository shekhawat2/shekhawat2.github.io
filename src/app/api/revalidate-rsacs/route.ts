import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

// Admin-only endpoint to invalidate SAS list cache when RSACS data is published
export async function POST(req: Request) {
  const token = req.headers.get("x-revalidate-token");
  const expectedToken = process.env.REVALIDATE_SECRET_TOKEN;

  // Validate secret token (optional - set REVALIDATE_SECRET_TOKEN env var)
  if (expectedToken && token !== expectedToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Revalidate the SAS list page and API route
    revalidatePath("/articles/sas-list", "page");
    revalidatePath("/api/rsacs/rows", "layout");

    return NextResponse.json({
      revalidated: true,
      message: "SAS list page cache invalidated",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Revalidation failed:", err);
    return NextResponse.json(
      { error: "Failed to revalidate" },
      { status: 500 }
    );
  }
}
