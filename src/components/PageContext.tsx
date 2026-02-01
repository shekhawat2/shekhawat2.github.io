"use client";

import { createContext, useContext, useMemo } from "react";

const PageContext = createContext<{ timestamp?: string }>({});

export function PageProvider({ 
  children, 
  timestamp 
}: { 
  children: React.ReactNode;
  timestamp?: string;
}) {
  const value = useMemo(() => ({ timestamp }), [timestamp]);
  return <PageContext.Provider value={value}>{children}</PageContext.Provider>;
}

export const usePageContext = () => useContext(PageContext);
