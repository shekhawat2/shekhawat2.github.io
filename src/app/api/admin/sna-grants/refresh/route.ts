import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { fetchSnaGrantRecords, SNA_GRANTS_CACHE_TAG } from "@/lib/sna-grants";

export const runtime = "nodejs";

export async function POST() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    revalidateTag(SNA_GRANTS_CACHE_TAG, { expire: 0 });
    revalidatePath("/api/sna-grants");

    const records = await fetchSnaGrantRecords();
    return NextResponse.json({
      refreshed: true,
      allocationCount: records.length,
      refreshedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Unable to refresh SNA grant data", error);
    return NextResponse.json(
      { error: "Unable to refresh school grant data. Please try again." },
      { status: 502 }
    );
  }
}
