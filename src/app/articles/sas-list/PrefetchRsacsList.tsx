"use client";

import { useEffect } from "react";

export default function PrefetchRsacsList() {
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = "/api/rsacs/rows?offset=0&limit=40&q=";
    link.as = "fetch";
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);

    return () => {
      try {
        document.head.removeChild(link);
      } catch {
        // Already removed
      }
    };
  }, []);

  return null;
}
