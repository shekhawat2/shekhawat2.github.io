"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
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
  const [visible, setVisible] = useState(false);

  // Scroll reveal animation
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -50px 0px" }
    );
    const el = document.querySelector('[data-gdrive-list]');
    if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);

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
      <ul className="document-list" data-gdrive-list aria-label="Google Drive files">
        {Array.from({ length: 5 }).map((_, index) => (
          <motion.li
            key={`skeleton-${index}`}
            className="document-row animate-pulse"
            style={cardStyle}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.06, duration: 0.4 }}
          >
            <span className="document-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <span className="document-mark" aria-hidden="true" style={{ backgroundColor: fill }}>PDF</span>
            <div className="document-name" style={{ backgroundColor: fill, height: '1.2em', borderRadius: '4px', width: '60%' }} />
            <div className="file-actions file-actions-compact" style={{ opacity: 0.5 }}>
              <span style={{ backgroundColor: fill, height: '1.2em', borderRadius: '4px', width: '50px' }} />
              <span style={{ backgroundColor: fill, height: '1.2em', borderRadius: '4px', width: '60px' }} />
            </div>
          </motion.li>
        ))}
      </ul>
    );
  }

  if (files.length === 0) {
    return <p className="document-empty">No documents are available in this section.</p>;
  }

  return (
    <ul className="document-list" data-gdrive-list aria-label="Google Drive files">
      {files.map((file, index) => (
        <motion.li
          key={file.id}
          className="document-row"
          style={cardStyle}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: visible ? index * 0.04 : 0, duration: 0.35 }}
          whileHover={{ y: -2, boxShadow: '0 8px 24px color-mix(in srgb, var(--foreground) 10%, transparent)' }}
        >
          <span className="document-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          <span className="document-mark" aria-hidden="true">PDF</span>
          <span className="document-name" title={file.name}>{file.name}</span>
          <FileActions
            href={`https://drive.google.com/uc?export=download&id=${encodeURIComponent(file.id)}`}
            name={file.name}
            openLabel="Open"
            compact
          />
        </motion.li>
      ))}
    </ul>
  );
}
