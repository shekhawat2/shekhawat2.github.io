"use client";

import { useEffect, useRef } from "react";

export function usePrefetchRsacs() {
  const hasTriedRef = useRef(false);

  useEffect(() => {
    if (hasTriedRef.current) return;
    hasTriedRef.current = true;

    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = "/api/rsacs/rows?offset=0&limit=40&q=";
    link.as = "fetch";
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);

    return () => {
      document.head.removeChild(link);
    };
  }, []);
}
