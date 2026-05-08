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

    // Clear Cloudflare worker cache on-demand (triggered by base snapshot rebuild or manual revalidation)
    const workerBaseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");
    const refreshSecret = (process.env.RSACS_WORKER_REFRESH_SECRET || process.env.INTERNAL_REFRESH_SECRET || "").trim();

    if (workerBaseUrl && refreshSecret) {
      try {
        await fetch(`${workerBaseUrl}/internal/rsacs/refresh`, {
          method: "POST",
          headers: {
            "x-rsacs-refresh-secret": refreshSecret,
            "Accept": "application/json",
          },
          cache: "no-store",
        });
      } catch (error) {
        console.warn("Failed to refresh Cloudflare worker cache:", error);
        // Don't fail the request if worker refresh fails
      }
    }

    return NextResponse.json({
      revalidated: true,
      message: "SAS list page cache and Cloudflare worker cache invalidated",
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
