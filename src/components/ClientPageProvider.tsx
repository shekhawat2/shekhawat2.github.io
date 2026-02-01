"use client";

import { PageProvider } from "./PageContext";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function ClientPageProvider({
  children,
  timestamps,
}: {
  children: React.ReactNode;
  timestamps: Record<string, string>;
}) {
  const pathname = usePathname();
  const [timestamp, setTimestamp] = useState<string | undefined>();

  useEffect(() => {
    // Direct match or check if it's an article page
    let ts = timestamps[pathname];
    
    if (!ts && pathname.startsWith("/articles/")) {
      const slug = pathname.split("/").pop();
      ts = timestamps[`/articles/${slug}`];
    }
    
    setTimestamp(ts);
  }, [pathname, timestamps]);

  return <PageProvider timestamp={timestamp}>{children}</PageProvider>;
}
