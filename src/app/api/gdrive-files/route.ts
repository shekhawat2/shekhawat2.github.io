import { NextResponse } from "next/server";

interface DriveFile {
  id: string;
  name: string;
  webViewLink: string;
  mimeType: string;
}

export const revalidate = 0;
export const dynamic = "force-dynamic";

export async function GET() {
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID ?? "13vw9Eu6maUy7eYXwV435K9_xOV4VZzg9";
  const apiKey = process.env.GOOGLE_DRIVE_API_KEY ?? "AIzaSyA3gXvb7c2ea6Pyk-7u4YUinKbOzI5t12M";

  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false`,
    fields: "files(id,name,mimeType,webViewLink)",
    orderBy: "createdTime desc",
    pageSize: "200",
    key: apiKey,
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    cache: "no-store",
  });

  if (!res.ok) {
    return NextResponse.json({ files: [] as DriveFile[] }, { status: 200 });
  }

  const data = (await res.json()) as { files?: DriveFile[] };
  return NextResponse.json({ files: data.files ?? [] }, { status: 200 });
}
