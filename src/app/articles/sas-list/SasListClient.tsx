"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import SearchableTable from "./SearchableTable";
import BirthdayBanner from "@/components/BirthdayBanner";

const RSACS_RELATIVE_DIR = "files/rsacs";
const POSTING_UPDATE_NOTICE_KEY = "sas-posting-update-notice-v1";
const postingNoticeListeners = new Set<() => void>();
let postingNoticeDismissed = false;
let postingNoticeManuallyShown = false;

function subscribeToPostingNotice(listener: () => void) {
  postingNoticeListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    postingNoticeListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getPostingNoticeSnapshot() {
  if (postingNoticeManuallyShown) return true;
  if (postingNoticeDismissed) return false;
  try {
    return localStorage.getItem(POSTING_UPDATE_NOTICE_KEY) !== "seen";
  } catch (error) {
    console.error("Could not read the posting update notice preference:", error);
    return true;
  }
}

const getPostingNoticeServerSnapshot = () => false;

function showPostingNotice() {
  postingNoticeManuallyShown = true;
  postingNoticeListeners.forEach((listener) => listener());
}

function dismissPostingNotice() {
  postingNoticeManuallyShown = false;
  postingNoticeDismissed = true;
  try {
    localStorage.setItem(POSTING_UPDATE_NOTICE_KEY, "seen");
  } catch (error) {
    console.error("Could not save the posting update notice preference:", error);
  }
  postingNoticeListeners.forEach((listener) => listener());
}

type CadreFilter = "all" | "aao1" | "aao2" | "jra";

export default function SasListClient() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("q") ?? undefined;
  const initialCadre = (searchParams.get("cadre") as CadreFilter) ?? "all";
  const [toast, setToast] = useState<{ message: string; source: "cloudflare" | "info" } | null>(null);
  const showPostingUpdateNotice = useSyncExternalStore(
    subscribeToPostingNotice,
    getPostingNoticeSnapshot,
    getPostingNoticeServerSnapshot
  );
  const [highlightNoticeButton, setHighlightNoticeButton] = useState(true);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissPostingUpdateNotice = useCallback(() => {
    dismissPostingNotice();
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setHighlightNoticeButton(false);
    }, 8000);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!showPostingUpdateNotice) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissPostingUpdateNotice();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dismissPostingUpdateNotice, showPostingUpdateNotice]);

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
      {showPostingUpdateNotice ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) dismissPostingUpdateNotice();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="posting-update-notice-title"
            className="w-full max-w-md rounded-2xl border border-orange-200 bg-white p-5 shadow-2xl dark:border-orange-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2
                id="posting-update-notice-title"
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                Update Posting Details Easily
              </h2>
              <button
                type="button"
                onClick={dismissPostingUpdateNotice}
                aria-label="Close announcement"
                className="rounded-md px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                ×
              </button>
            </div>
            <p className="text-sm leading-6 text-slate-700 dark:text-slate-300">
              Long-press or right-click a <strong>Present Posting</strong> or{" "}
              <strong>Joining at Present Posting</strong> cell to update the department
              and joining date. Select the correction and submit the update request.
              Approved changes are usually updated within <strong>24 hours</strong>.
              Please do not place duplicate requests for the same person.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={dismissPostingUpdateNotice}
                className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      ) : null}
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
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={showPostingNotice}
              aria-label="Show update notification"
              title="Show update notification"
              className={`relative inline-flex items-center rounded-md border border-orange-300 bg-orange-100 px-2 py-1 text-xs font-semibold text-orange-800 transition hover:bg-orange-200 dark:border-orange-700 dark:bg-orange-950/70 dark:text-orange-200 dark:hover:bg-orange-900/70 ${
                highlightNoticeButton ? "animate-pulse ring-4 ring-orange-300/60 dark:ring-orange-700/60" : ""
              }`}
            >
              {highlightNoticeButton ? (
                <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-ping rounded-full bg-orange-500" />
              ) : null}
              <svg
                aria-hidden="true"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V4a2 2 0 10-4 0v1.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                />
              </svg>
            </button>
            <Link
              href="/articles/sas-list/request-edit"
              className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100 px-2 sm:px-3 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
            >
              Request Edit
            </Link>
          </div>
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
