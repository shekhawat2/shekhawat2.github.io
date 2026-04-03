"use client";

import { useEffect } from "react";
import { preloadInitialRows } from "./SearchableTable";

export default function PreloadRsacs() {
  useEffect(() => {
    preloadInitialRows();
  }, []);

  return null;
}
