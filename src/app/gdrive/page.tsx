"use client";

import { useEffect, useState } from "react";

interface DriveFile {
  id: string;
  name: string;
  webViewLink: string;
  mimeType: string;
}

export default function GdrivePage() {
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchFiles() {
      const folderId = "13vw9Eu6maUy7eYXwV435K9_xOV4VZzg9";
      const apiKey = "AIzaSyA3gXvb7c2ea6Pyk-7u4YUinKbOzI5t12M";

      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q='${folderId}'+in+parents&fields=files(id,name,mimeType,webViewLink)&key=${apiKey}`
      );
      const data = await res.json();
      setDriveFiles(data.files || []);
      setLoading(false);
    }

    fetchFiles();
  }, []);

  return (
    <div className="flex-grow p-8 sm:p-20">
      <h1 className="mb-8 text-center bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-emerald-300 dark:via-teal-200 dark:to-cyan-300 sm:text-4xl">
        Google Drive Files
      </h1>

      <section className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 via-white to-cyan-50 p-6 shadow-lg shadow-teal-100 dark:border-teal-900/70 dark:from-teal-950 dark:via-slate-950 dark:to-cyan-950 dark:shadow-black/30">
        <h2 className="mb-4 text-2xl font-bold text-teal-700 dark:text-teal-300">Available Files</h2>

        {loading ? (
          <p className="text-slate-500 dark:text-slate-400">Loading files…</p>
        ) : driveFiles.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400">No files found.</p>
        ) : (
          <ul className="space-y-4">
            {driveFiles.map((file) => (
              <li
                key={file.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-teal-100 bg-white p-4 shadow-sm dark:border-teal-900/60 dark:bg-slate-900/90"
              >
                <span className="max-w-[60%] break-words text-base font-medium text-slate-800 dark:text-slate-100">
                  {file.name}
                </span>
                <div className="flex gap-2">
                  <a
                    href={file.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md bg-teal-600 px-3 py-1 text-xs text-white hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400"
                  >
                    View
                  </a>
                  <a
                    href={`https://drive.google.com/uc?export=download&id=${file.id}`}
                    download
                    className="rounded-md border border-teal-600 px-3 py-1 text-xs text-teal-700 hover:bg-teal-50 dark:border-teal-400 dark:text-teal-200 dark:hover:bg-teal-950/60"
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
