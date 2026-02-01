"use client";

import { PageProvider } from "./PageContext";
import { usePathname } from "next/navigation";

export default function ClientPageProvider({
  children,
  timestamps,
}: {
  children: React.ReactNode;
  timestamps: Record<string, string>;
}) {
  const pathname = usePathname();
  const timestamp =
    timestamps[pathname] ||
    (pathname.startsWith("/articles/")
      ? timestamps[`/articles/${pathname.split("/").pop()}`]
      : undefined);

  return <PageProvider timestamp={timestamp}>{children}</PageProvider>;
}
