import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const refreshSecret = (process.env.RSACS_WORKER_REFRESH_SECRET || "").trim();
  const providedSecret = (req.headers.get("x-rsacs-refresh-secret") || "").trim();

  if (!refreshSecret || providedSecret !== refreshSecret) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  revalidateTag("birthdays", { expire: 0 });
  revalidatePath("/articles/sas-list");

  return NextResponse.json({ ok: true });
}