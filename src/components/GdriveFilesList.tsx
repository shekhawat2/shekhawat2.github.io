"use client";

import { useEffect, useState } from "react";
import type { DriveFile } from "@/lib/gdrive-files";
import FileActions from "@/components/FileActions";

const CACHE_KEY = "gdrive-files-cache-v1";
const CACHE_MAX_AGE_MS = 2 * 60 * 1000;

type CachedData = {
  files: DriveFile[];
  savedAt: number;
};

const EMPTY_FILES: DriveFile[] = [];

type GdriveFilesListProps = {
  initialFiles?: DriveFile[];
};

export default function GdriveFilesList({ initialFiles = EMPTY_FILES }: GdriveFilesListProps) {
  const [files, setFiles] = useState<DriveFile[]>(initialFiles);
  const [loading, setLoading] = useState(initialFiles.length === 0);

  useEffect(() => {
    let mounted = true;

    async function loadFiles() {
      try {
        const res = await fetch("/api/gdrive-files", {
          cache: "force-cache",
        });

        if (!res.ok) {
          return;
        }

        const data = (await res.json()) as { files?: DriveFile[] };
        const freshFiles = data.files ?? [];
        if (!mounted) {
          return;
        }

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
      } catch {
        // Keep showing cached data (if any) when the API is unavailable.
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    if (initialFiles.length > 0) {
      try {
        const payload: CachedData = { files: initialFiles, savedAt: Date.now() };
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload));
      } catch {
        // Storage may be disabled or full; server-provided files remain available.
      }
    } else {
      try {
        const raw = sessionStorage.getItem(CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as CachedData;
          const isFresh = Date.now() - (cached.savedAt ?? 0) < CACHE_MAX_AGE_MS;
          if (isFresh && Array.isArray(cached.files) && cached.files.length > 0) {
            void Promise.resolve().then(() => {
              if (!mounted) return;
              setFiles(cached.files);
              setLoading(false);
            });
            void loadFiles();
          } else {
            void loadFiles();
          }
        } else {
          void loadFiles();
        }
      } catch {
        void loadFiles();
      }
    }

    return () => {
      mounted = false;
    };
  }, [initialFiles]);

  const fill = 'color-mix(in srgb, var(--foreground) 8%, transparent)';
  const cardStyle = {
    borderColor: 'color-mix(in srgb, var(--line) 80%, transparent)',
    backgroundColor: 'var(--surface)',
  };

  if (loading) {
    return (
      <ul className="space-y-3 sm:space-y-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <li
            key={`skeleton-${index}`}
            className="animate-pulse rounded-lg border p-3 shadow-sm sm:p-4"
            style={cardStyle}
          >
            <div className="h-4 w-3/5 rounded" style={{ backgroundColor: fill }} />
            <div className="mt-3 flex justify-end gap-2">
              <div className="h-7 w-16 rounded" style={{ backgroundColor: fill }} />
              <div className="h-7 w-20 rounded" style={{ backgroundColor: fill }} />
            </div>
          </li>
        ))}
      </ul>
    );
  }

  if (files.length === 0) {
    return <p className="document-empty">No documents are available in this section.</p>;
  }

  return (
    <ul className="space-y-3 sm:space-y-4">
      {files.map((file) => (
        <li
          key={file.id}
          className="flex items-center justify-between gap-2 border p-3 shadow-sm sm:gap-4 sm:p-4"
          style={cardStyle}
        >
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800 dark:text-slate-100 sm:text-base">
            {file.name}
          </span>
          <FileActions
            href={`https://drive.google.com/uc?export=download&id=${encodeURIComponent(file.id)}`}
            name={file.name}
            openLabel="Open"
            compact
          />
        </li>
      ))}
    </ul>
  );
}
