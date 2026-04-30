"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "./AuthProvider";

export default function LoginReminder() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (user) return;

    try {
      const key = "sas:loginReminderShownAt";
      const last = Number(localStorage.getItem(key) || "0");
      const now = Date.now();
      const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

      if (!last || now - last > SEVEN_DAYS) {
        const t = setTimeout(() => {
          setOpen(true);
          try {
            localStorage.setItem(key, String(now));
          } catch {
            // ignore
          }
        }, 600);

        return () => clearTimeout(t);
      }
    } catch {
      // ignore
    }
  }, [user]);

  if (user) return null;
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
      <div className="relative z-10 w-[min(560px,95%)] rounded-lg bg-white p-4 shadow-lg dark:bg-slate-900">
        <h3 className="mb-2 text-lg font-semibold text-slate-800 dark:text-slate-100">See all details — please login</h3>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
          Mobile numbers are visible to everyone. To view Link No and DOB, please login with your mobile number and DOB.
        </p>
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
          If your mobile number or DOB is wrong or not updated, please <Link href="/articles/sas-list/request-edit" className="font-semibold text-amber-700">request an edit</Link>.
        </p>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200"
            onClick={() => setOpen(false)}
          >
            Not now
          </button>

          <button
            type="button"
            className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
            onClick={() => {
              try {
                window.dispatchEvent(new Event("sas-login-open"));
              } catch {
                // ignore
              }
              setOpen(false);
            }}
          >
            Login
          </button>
        </div>
      </div>
    </div>
  );
}
