"use client";

import { useMemo, useSyncExternalStore } from "react";
import { formatDateTime } from "@/lib/time";

interface LastUpdatedProps {
  timestamp?: string;
}

const subscribeToHydration = () => () => {};
const getClientHydrationSnapshot = () => true;
const getServerHydrationSnapshot = () => false;

export default function LastUpdated({ timestamp }: LastUpdatedProps) {
  const mounted = useSyncExternalStore(
    subscribeToHydration,
    getClientHydrationSnapshot,
    getServerHydrationSnapshot
  );
  const formattedTime = useMemo(
    () => timestamp
      ? formatDateTime(timestamp, {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
      : "",
    [timestamp]
  );

  if (!mounted || !formattedTime) return null;

  return (
    <div className="text-xs text-gray-500 text-center mt-0">
      Last updated: {formattedTime}
    </div>
  );
}
