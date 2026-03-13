interface DriveFile {
  id: string;
  name: string;
  webViewLink: string;
  mimeType: string;
}

export const revalidate = 0;
export const dynamic = "force-dynamic";

async function getDriveFiles(): Promise<DriveFile[]> {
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

export default async function GdrivePage() {
  const driveFiles = await getDriveFiles();

  return (
    <div className="flex-grow p-4 sm:p-20">
      <h1 className="mb-5 text-center bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500 bg-clip-text text-2xl font-extrabold text-transparent dark:from-emerald-300 dark:via-teal-200 dark:to-cyan-300 sm:mb-8 sm:text-4xl">
        Google Drive Files
      </h1>

      <section className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 via-white to-cyan-50 p-4 shadow-lg shadow-teal-100 dark:border-teal-900/70 dark:from-teal-950 dark:via-slate-950 dark:to-cyan-950 dark:shadow-black/30 sm:p-6">
        <h2 className="mb-3 text-xl font-bold text-teal-700 dark:text-teal-300 sm:mb-4 sm:text-2xl">Available Files</h2>

        {driveFiles.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400">No files found.</p>
        ) : (
          <ul className="space-y-3 sm:space-y-4">
            {driveFiles.map((file) => (
              <li
                key={file.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-teal-100 bg-white p-3 shadow-sm dark:border-teal-900/60 dark:bg-slate-900/90 sm:gap-4 sm:p-4"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 dark:text-slate-100 sm:text-base">
                  {file.name}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={file.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md bg-teal-600 px-3 py-1.5 text-xs text-white hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400"
                  >
                    View
                  </a>
                  <a
                    href={`https://drive.google.com/uc?export=download&id=${file.id}`}
                    download
                    className="rounded-md border border-teal-600 px-3 py-1.5 text-xs text-teal-700 hover:bg-teal-50 dark:border-teal-400 dark:text-teal-200 dark:hover:bg-teal-950/60"
                  >
                    Download
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
