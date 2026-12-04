"use client";

import { useState } from "react";

type RefreshStatus = {
  message: string;
  type: "error" | "success";
};

export function SnaGrantsRefreshButton() {
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<RefreshStatus | null>(null);

  async function refreshGrants() {
    setRefreshing(true);
    setStatus(null);

    try {
      const response = await fetch("/api/admin/sna-grants/refresh", { method: "POST" });
      const result = (await response.json()) as {
        error?: string;
        allocationCount?: number;
      };

      if (!response.ok) {
        throw new Error(result.error || "Unable to refresh school grant data.");
      }

      if (typeof result.allocationCount !== "number") {
        throw new Error("The refresh response did not include an allocation count.");
      }

      setStatus({
        message: `Refreshed ${result.allocationCount} grant allocations.`,
        type: "success",
      });
    } catch (error) {
      setStatus({
        message: error instanceof Error ? error.message : "Unable to refresh school grant data.",
        type: "error",
      });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={refreshGrants}
        disabled={refreshing}
        className="rounded-md border border-orange-400 px-3 py-1.5 text-sm font-semibold text-orange-800 hover:bg-orange-50 disabled:cursor-wait disabled:opacity-60 dark:border-orange-700 dark:text-orange-300 dark:hover:bg-orange-950/30"
      >
        {refreshing ? "Refreshing grants..." : "Refresh grants data"}
      </button>
      {status ? (
        <p
          role={status.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`max-w-56 text-xs ${
            status.type === "error"
              ? "text-red-700 dark:text-red-300"
              : "text-emerald-700 dark:text-emerald-300"
          }`}
        >
          {status.message}
        </p>
      ) : null}
    </div>
  );
}
