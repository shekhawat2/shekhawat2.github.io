"use client";

import { useEffect, useState } from "react";
import type { DriveFile } from "@/lib/gdrive-files";

const CACHE_KEY = "gdrive-files-cache-v1";
const CACHE_MAX_AGE_MS = 2 * 60 * 1000;

type CachedData = {
  files: DriveFile[];
  savedAt: number;
};

type GdriveFilesListProps = {
  initialFiles?: DriveFile[];
};

export default function GdriveFilesList({ initialFiles = [] }: GdriveFilesListProps) {
  const [files, setFiles] = useState<DriveFile[]>(initialFiles);
  const [loading, setLoading] = useState(initialFiles.length === 0);

  useEffect(() => {
    let active = true;
    let shouldFetch = true;

    // Show cached files instantly if available.
    try {
      if (initialFiles.length > 0) {
        setFiles(initialFiles);
        setLoading(false);
        shouldFetch = false;

        const payload: CachedData = {
          files: initialFiles,
          savedAt: Date.now(),
        };
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload));
      } else {
        const raw = sessionStorage.getItem(CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as CachedData;
          const isFresh = Date.now() - (cached.savedAt ?? 0) < CACHE_MAX_AGE_MS;
          if (isFresh && Array.isArray(cached.files) && cached.files.length > 0) {
            setFiles(cached.files);
            setLoading(false);
          }
        }
      }
    } catch {
      // Ignore cache parse errors and continue with network fetch.
    }

    async function load() {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);

      try {
        const res = await fetch("/api/gdrive-files", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) {
          return;
        }

        const data = (await res.json()) as { files?: DriveFile[] };
        if (active) {
          const freshFiles = data.files ?? [];
          setFiles(freshFiles);

          try {
            const payload: CachedData = {
              files: freshFiles,
              savedAt: Date.now(),
            };
            sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload));
          } catch {
            // Ignore storage write errors.
          }
        }
      } catch {
        // Keep showing cached data (if any) when network errors occur.
      } finally {
        clearTimeout(timeout);
        if (active) {
          setLoading(false);
        }
      }
    }

    if (shouldFetch) {
      load();
    }

    return () => {
      active = false;
    };
  }, [initialFiles]);

  if (loading) {
    return (
      <ul className="space-y-3 sm:space-y-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <li
            key={`skeleton-${index}`}
            className="animate-pulse rounded-xl border border-teal-100 bg-white p-3 shadow-sm dark:border-teal-900/60 dark:bg-slate-900/90 sm:p-4"
          >
            <div className="h-4 w-3/5 rounded bg-teal-100 dark:bg-teal-900/50" />
            <div className="mt-3 flex justify-end gap-2">
              <div className="h-7 w-16 rounded bg-teal-100 dark:bg-teal-900/50" />
              <div className="h-7 w-20 rounded bg-teal-100 dark:bg-teal-900/50" />
            </div>
          </li>
        ))}
      </ul>
    );
  }

  if (files.length === 0) {
    return <p className="text-slate-500 dark:text-slate-400">No files found.</p>;
  }

  return (
    <ul className="space-y-3 sm:space-y-4">
      {files.map((file) => (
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
  );
}
