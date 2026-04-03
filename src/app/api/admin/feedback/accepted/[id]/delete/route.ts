import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { deleteAcceptedEditById } from "@/lib/accepted-edits-store";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }

  const { id } = await params;
  await deleteAcceptedEditById(id);

  return NextResponse.redirect(new URL("/admin/feedback/accepted", req.url));
}
