"use client";

import React, { createContext, useContext, useMemo } from "react";
import { usePathname } from "next/navigation";

interface PageContextType {
  filePath?: string;
}

const PageContext = createContext<PageContextType>({});

const pathToFileMap: { [key: string]: string } = {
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

export function PageProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const value = useMemo(() => {
    let path = pathToFileMap[pathname];

    // Handle dynamic routes
    if (!path) {
      if (pathname.startsWith("/articles/")) {
        // For MDX articles, use the MDX file
        const slug = pathname.split("/").pop();
        path = `/home/shekhawat2/site/src/app/articles/${slug}.mdx`;
      } else {
        // Fallback to unknown page
        path = undefined;
      }
    }

    return { filePath: path };
  }, [pathname]);

  return (
    <PageContext.Provider value={value}>
      {children}
    </PageContext.Provider>
  );
}

export function usePageContext() {
  return useContext(PageContext);
}
