"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import SearchableTable from "./SearchableTable";
import BirthdayBanner from "@/components/BirthdayBanner";

const RSACS_RELATIVE_DIR = "files/rsacs";

type CadreFilter = "all" | "aao1" | "aao2" | "jra";

export default function SasListClient() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("q") ?? undefined;
  const initialCadre = (searchParams.get("cadre") as CadreFilter) ?? "all";
  const [toast, setToast] = useState<{ message: string; source: "cloudflare" | "info" } | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSourceToast = useCallback(() => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }

    setToast({
      message: "☁️ Using Cloudflare Worker",
      source: "cloudflare",
    });

    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const showCopyLinkToast = useCallback((message: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }

    setToast({
      message,
      source: "info",
    });

    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
    };
  }, []);

  return (
    <article className="w-full max-w-none px-0 py-3">
      <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
        <h1 className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
          RSACS Cadre List
        </h1>
        <p className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-lg font-semibold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:flex-shrink-0">
          (AAO-I, AAO-II, JRA)
        </p>
      </div>
      <p className="mb-1 text-sm text-slate-600 dark:text-slate-400">
        Search and explore the merged Rajasthan Subordinate Accounts Service cadre list sourced from all RSACS workbooks.
      </p>
      <div className="mb-1 flex flex-row items-center gap-2">
        <p className="text-xs text-slate-600 dark:text-slate-400 flex-shrink-0">
          <span className="font-medium">Source:</span> {RSACS_RELATIVE_DIR}
        </p>

        {toast ? (
          <div className="animate-pulse rounded-full border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300 px-2 py-1 text-[11px] font-semibold shadow-sm">
            {toast.message}
          </div>
        ) : (
          <div className="h-6" aria-hidden="true" />
        )}

        <div className="flex-1" />

        <div className="flex-shrink-0">
          <Link
            href="/articles/sas-list/request-edit"
            className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100 px-2 sm:px-3 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
          >
            Request Edit
          </Link>
        </div>
      </div>

      <div className="mb-0.1">
        <BirthdayBanner />
      </div>

      <SearchableTable 
        initialSearch={initialSearch}
        initialCadre={initialCadre}
        onSourceDetected={showSourceToast} 
        onShowToast={showCopyLinkToast} 
      />
    </article>
  );
}
