"use client";

import { useEffect, useState } from "react";

interface LastUpdatedProps {
  timestamp?: string;
}

export default function LastUpdated({ timestamp }: LastUpdatedProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !timestamp) return null;

  return (
    <div className="text-xs text-gray-500 text-center mt-1">
      Last updated: {timestamp}
    </div>
  );
}
