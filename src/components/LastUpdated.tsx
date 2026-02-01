"use client";

import { useEffect, useState } from "react";

interface LastUpdatedProps {
  filePath?: string;
}

export default function LastUpdated({ filePath }: LastUpdatedProps) {
  const [lastUpdated, setLastUpdated] = useState<string>("");

  useEffect(() => {
    if (!filePath) {
      setLastUpdated("");
      return;
    }

    fetch(`/api/file-stats?path=${encodeURIComponent(filePath)}`)
      .then((res) => res.json())
      .then((data) => setLastUpdated(data.lastUpdated || "Unknown"))
      .catch(() => setLastUpdated("Unknown"));
  }, [filePath]);

  if (!lastUpdated) return null;

  return (
    <div className="text-xs text-gray-500 text-center mt-1">
      Last updated: {lastUpdated}
    </div>
  );
}
