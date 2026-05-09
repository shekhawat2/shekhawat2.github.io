import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { deleteFeedbackById } from "@/lib/feedback-store";
import { deleteEditRequest, readEditRequests } from "@/lib/accepted-edits-store";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authenticated = await isAdminAuthenticated();

  if (!authenticated) {
    return NextResponse.redirect(new URL("/admin/login", req.url));
  }

  const { id } = await params;
  const deleted = await deleteFeedbackById(id);

  if (deleted) {
    const requests = await readEditRequests();
    if (requests.some((request) => request.id === id)) {
      await deleteEditRequest(id);
    }
  }

  return NextResponse.redirect(new URL("/admin/feedback", req.url));
}
