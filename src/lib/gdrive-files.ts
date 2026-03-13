export interface DriveFile {
  id: string;
  name: string;
  webViewLink: string;
  mimeType: string;
}

const CACHE_TTL_MS = 2 * 60 * 1000;

type DriveCache = {
  files: DriveFile[];
  fetchedAt: number;
};

let cache: DriveCache | null = null;
let inFlight: Promise<DriveFile[]> | null = null;

async function fetchDriveFiles(): Promise<DriveFile[]> {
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
    return [];
  }

  const data = (await res.json()) as { files?: DriveFile[] };
  return data.files ?? [];
}

export async function getGdriveFiles(): Promise<DriveFile[]> {
  const now = Date.now();
  if (cache && now - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.files;
  }

  if (!inFlight) {
    inFlight = fetchDriveFiles()
      .then((files) => {
        cache = { files, fetchedAt: Date.now() };
        return files;
      })
      .finally(() => {
        inFlight = null;
      });
  }

  return inFlight;
}
