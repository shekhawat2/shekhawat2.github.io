"use client";

import { useState, useEffect } from "react";
import { useAuth } from "./AuthProvider";

export default function LoginWidget() {
  const { user, login, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState("");
  const [dob, setDob] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener("sas-login-open", handler as EventListener);
    return () => window.removeEventListener("sas-login-open", handler as EventListener);
  }, []);

  useEffect(() => {
    if (user) {
      setOpen(false);
    }
  }, [user]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await login(mobile, dob);
      if (!res.success) {
        setError(res.message ?? "Login failed");
      } else {
        setOpen(false);
        setMobile("");
        setDob("");
      }
    } catch (err) {
      setError((err as Error)?.message ?? String(err));
    } finally {
      setLoading(false);
    }
  };

  if (user) {
    return (
      <div className="flex items-center gap-1 sm:gap-2 min-w-0">
        <span
          className="font-medium text-slate-700 dark:text-slate-200 min-w-0 whitespace-nowrap overflow-hidden"
          style={{ fontSize: "clamp(12px, 1.1vw, 14px)", maxWidth: "40vw" }}
        >
          Welcome, {user.name || user.mobile}
        </span>
        <button
          type="button"
          onClick={() => logout()}
          className="rounded-md border border-amber-300 bg-amber-100 px-2 sm:px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200"
        >
          Logout
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center rounded-md border border-amber-300 bg-amber-100 px-2 sm:px-3 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200 dark:hover:bg-amber-900/70"
      >
        Login
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <form
            onSubmit={handleSubmit}
            className="relative z-10 w-[min(480px,95%)] rounded-lg bg-white p-4 shadow-lg dark:bg-slate-900"
          >
            <h3 className="mb-2 text-lg font-semibold text-slate-800 dark:text-slate-100">Login with mobile & DOB</h3>
            <p className="mb-3 text-xs text-slate-600 dark:text-slate-400">Enter the mobile number and date of birth exactly as in the RSACS list.</p>

            <label className="mb-2 block text-xs">
              <span className="text-slate-700 dark:text-slate-200">Mobile</span>
              <input
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="mt-1 w-full rounded-md border px-2 py-1 text-sm dark:bg-slate-800 dark:border-slate-700"
                placeholder="e.g. 9876543210"
                inputMode="numeric"
              />
            </label>

            <label className="mb-2 block text-xs">
              <span className="text-slate-700 dark:text-slate-200">Date of birth</span>
              <input
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="mt-1 w-full rounded-md border px-2 py-1 text-sm dark:bg-slate-800 dark:border-slate-700"
                placeholder="DD-MM-YYYY or DD/MM/YYYY or YYYY-MM-DD"
              />
            </label>

            {error && <p className="mb-2 text-xs text-red-600">{error}</p>}

            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-md border border-amber-300 bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-200 disabled:opacity-60 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200"
              >
                {loading ? "Checking…" : "Login"}
              </button>
            </div>

            <div className="mt-3 text-xs text-slate-500">If you don&apos;t have the exact format, try 10 digits mobile and DOB with digits only.</div>
          </form>
        </div>
      )}
    </>
  );
}
