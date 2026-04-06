"use client";

import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/time";

interface LastUpdatedProps {
  timestamp?: string;
}

export default function LastUpdated({ timestamp }: LastUpdatedProps) {
  const [mounted, setMounted] = useState(false);
  const [formattedTime, setFormattedTime] = useState<string>("");

  useEffect(() => {
    setMounted(true);
    if (timestamp) {
      setFormattedTime(
        formatDateTime(timestamp, {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
      );
    }
  }, [timestamp]);

  if (!mounted || !formattedTime) return null;

  return (
    <div className="text-xs text-gray-500 text-center mt-0">
      Last updated: {formattedTime}
    </div>
  );
}
