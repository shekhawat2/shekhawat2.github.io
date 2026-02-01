"use client";

import { createContext, useContext, useMemo } from "react";
import { usePathname } from "next/navigation";

const PageContext = createContext<{ filePath?: string }>({});

const PATH_MAP: Record<string, string> = {
  "/": "/home/shekhawat2/site/src/app/page.tsx",
  "/about": "/home/shekhawat2/site/src/app/about/page.tsx",
  "/articles": "/home/shekhawat2/site/src/app/articles/page.tsx",
  "/contact": "/home/shekhawat2/site/src/app/contact/page.tsx",
  "/content": "/home/shekhawat2/site/src/app/content/page.tsx",
  "/gdrive": "/home/shekhawat2/site/src/app/gdrive/page.tsx",
  "/guidelines": "/home/shekhawat2/site/src/app/guidelines/page.tsx",
  "/player": "/home/shekhawat2/site/src/app/player/page.tsx",
  "/sna2025": "/home/shekhawat2/site/src/app/sna2025/page.tsx",
};

export function PageProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const value = useMemo(() => {
    const path = PATH_MAP[pathname] ||
      (pathname.startsWith("/articles/")
        ? `/home/shekhawat2/site/src/app/articles/${pathname.split("/").pop()}.mdx`
        : undefined);
    return { filePath: path };
  }, [pathname]);

  return <PageContext.Provider value={value}>{children}</PageContext.Provider>;
}

export const usePageContext = () => useContext(PageContext);
