"use client";

import { useEffect, useState } from "react";

interface LastUpdatedProps {
  filePath?: string;
}

export default function LastUpdated({ filePath }: LastUpdatedProps) {
  const [lastUpdated, setLastUpdated] = useState<string>("Loading...");

  useEffect(() => {
    if (!filePath) {
      setLastUpdated("Unknown");
      return;
    }

    const fetchLastUpdated = async () => {
      try {
        const response = await fetch(`/api/file-stats?path=${encodeURIComponent(filePath)}`);
        const data = await response.json();
        setLastUpdated(data.lastUpdated || "Unknown");
      } catch (error) {
        console.error("Error fetching file stats:", error);
        setLastUpdated("Unknown");
      }
    };

    fetchLastUpdated();
  }, [filePath]);

  return (
    <div className="text-xs text-gray-500 text-center mt-4">
      Last updated: {lastUpdated}
    </div>
  );
}
