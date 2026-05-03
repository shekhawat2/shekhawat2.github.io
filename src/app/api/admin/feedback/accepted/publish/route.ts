import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { publishAcceptedEdits } from "@/lib/accepted-edits-store";

export async function POST(req: Request) {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }

  await publishAcceptedEdits();
  return NextResponse.redirect(new URL("/admin/feedback/accepted?published=1", req.url));
}
