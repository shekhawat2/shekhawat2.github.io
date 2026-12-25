export interface DriveFile {
  id: string;
  name: string;
  webViewLink: string;
  mimeType: string;
}

let inFlight: Promise<DriveFile[]> | null = null;
const GDRIVE_FILES_CACHE_TAG = "gdrive-files";

async function fetchDriveFilesFromWorker(): Promise<DriveFile[]> {
  const workerUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim();
  if (!workerUrl) {
    return fetchDriveFilesFromGoogle();
  }

  try {
    const res = await fetch(`${workerUrl}/api/gdrive-files`, {
      cache: "force-cache",
      next: { tags: [GDRIVE_FILES_CACHE_TAG] },
    });

    if (!res.ok) {
      return fetchDriveFilesFromGoogle();
    }

    const data = (await res.json()) as { files?: DriveFile[] };
    return data.files ?? [];
  } catch {
    return fetchDriveFilesFromGoogle();
  }
}

async function fetchDriveFilesFromGoogle(): Promise<DriveFile[]> {
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
  const apiKey = process.env.GOOGLE_DRIVE_API_KEY;
  if (!folderId || !apiKey) {
    throw new Error("GOOGLE_DRIVE_FOLDER_ID and GOOGLE_DRIVE_API_KEY must be set.");
  }

  const params = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false`,
    fields: "files(id,name,mimeType,webViewLink)",
    orderBy: "createdTime desc",
    pageSize: "200",
    key: apiKey,
  });

  try {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      cache: "force-cache",
      next: { tags: [GDRIVE_FILES_CACHE_TAG] },
    });

    if (!res.ok) return [];

    const data = (await res.json()) as { files?: DriveFile[] };
    return data.files ?? [];
  } catch {
    // Build and request environments may temporarily have no network access.
    // ISR can retry this fetch on a later request.
    return [];
  }
}

export async function getGdriveFiles(): Promise<DriveFile[]> {
  if (!inFlight) {
    inFlight = fetchDriveFilesFromWorker()
      .finally(() => {
        inFlight = null;
      });
  }

  return inFlight;
}
