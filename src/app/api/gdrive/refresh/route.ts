import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

const GDRIVE_FILES_CACHE_TAG = "gdrive-files";

async function triggerWorkerRefresh(refreshSecret: string): Promise<void> {
  const workerBaseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");

  if (!workerBaseUrl) {
    return;
  }

  try {
    await fetch(`${workerBaseUrl}/internal/rsacs/refresh`, {
      method: "POST",
      headers: {
        "x-rsacs-refresh-secret": refreshSecret,
        Accept: "application/json",
      },
      cache: "no-store",
    });
  } catch {
    // Keep the refresh endpoint best-effort.
  }
}

export async function POST(request: Request) {
  const configuredSecret = (process.env.RSACS_WORKER_REFRESH_SECRET || "").trim();
  if (!configuredSecret) {
    return NextResponse.json({ error: "Refresh secret is not configured." }, { status: 503 });
  }

  const providedSecret = (request.headers.get("x-rsacs-refresh-secret") || "").trim();
  if (!providedSecret || providedSecret !== configuredSecret) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  revalidateTag(GDRIVE_FILES_CACHE_TAG, { expire: 0 });
  revalidatePath("/gdrive");

  await triggerWorkerRefresh(configuredSecret);

  return NextResponse.json({ refreshed: true, at: new Date().toISOString() }, { status: 200 });
}